use serde::Serialize;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};

use crate::media::MediaKind;
use crate::subtitles::{is_text_subtitle_codec, EmbeddedSubtitleMeta, SubtitleTrack};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "kebab-case")]
pub enum PlaybackMode {
    Direct,
    RemuxCopy,
    RemuxAudio,
    Transcode,
    AudioTranscode,
}

impl PlaybackMode {
    pub fn as_query_str(self) -> &'static str {
        match self {
            PlaybackMode::Direct => "direct",
            PlaybackMode::RemuxCopy => "remux-copy",
            PlaybackMode::RemuxAudio => "remux-audio",
            PlaybackMode::Transcode => "transcode",
            PlaybackMode::AudioTranscode => "audio-transcode",
        }
    }

    pub fn from_query_str(raw: &str) -> Option<Self> {
        match raw {
            "remux-copy" => Some(PlaybackMode::RemuxCopy),
            "remux-audio" => Some(PlaybackMode::RemuxAudio),
            "transcode" => Some(PlaybackMode::Transcode),
            "audio-transcode" => Some(PlaybackMode::AudioTranscode),
            _ => None,
        }
    }

    pub fn is_streamed(self) -> bool {
        !matches!(self, PlaybackMode::Direct)
    }
}

#[derive(Debug, Clone, Default)]
pub struct MediaProbeInfo {
    pub duration_secs: Option<f64>,
    pub video_codec: Option<String>,
    pub video_pix_fmt: Option<String>,
    pub audio_codec: Option<String>,
    pub subtitles: Vec<EmbeddedSubtitleMeta>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaybackPlan {
    pub mode: PlaybackMode,
    pub is_streamed: bool,
    pub stream_url: String,
    pub stream_base_url: Option<String>,
    pub fallback_base_url: Option<String>,
    pub duration_hint: Option<f64>,
    pub ffmpeg_available: bool,
    pub video_codec: Option<String>,
    pub audio_codec: Option<String>,
    pub subtitle_tracks: Vec<SubtitleTrack>,
    pub default_subtitle_id: Option<String>,
}

/// Returns `%LOCALAPPDATA%\Oublier\bin\ffmpeg.exe` on Windows.
pub fn managed_ffmpeg_path() -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    {
        std::env::var_os("LOCALAPPDATA")
            .map(PathBuf::from)
            .map(|dir| dir.join("Oublier").join("bin").join("ffmpeg.exe"))
    }
    #[cfg(not(target_os = "windows"))]
    {
        std::env::var_os("HOME")
            .map(PathBuf::from)
            .map(|dir| dir.join(".local").join("share").join("oublier").join("bin").join("ffmpeg"))
    }
}

/// Locates an available FFmpeg binary:
/// 1. Adjacent to the app executable (`ffmpeg.exe`, `bin/ffmpeg.exe`, `resources/ffmpeg.exe`)
/// 2. Managed app-data path (`%LOCALAPPDATA%\Oublier\bin\ffmpeg.exe`)
/// 3. System `PATH`
/// 4. Common Windows package manager paths (WinGet / Scoop / Chocolatey / C:\ffmpeg)
pub fn find_ffmpeg_binary() -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    let bin_name = "ffmpeg.exe";
    #[cfg(not(target_os = "windows"))]
    let bin_name = "ffmpeg";

    // 1. Next to current executable
    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(exe_dir) = exe_path.parent() {
            let local_candidates = [
                exe_dir.join(bin_name),
                exe_dir.join("bin").join(bin_name),
                exe_dir.join("resources").join(bin_name),
            ];
            for candidate in local_candidates {
                if candidate.is_file() {
                    return Some(candidate);
                }
            }
        }
    }

    // 2. Managed Oublier app-data directory
    if let Some(managed) = managed_ffmpeg_path() {
        if managed.is_file() {
            return Some(managed);
        }
    }

    // 3. System PATH
    if let Some(path_var) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&path_var) {
            let candidate = dir.join(bin_name);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }

    // 4. Common Windows install directories
    #[cfg(target_os = "windows")]
    {
        let mut extra_candidates: Vec<PathBuf> = vec![
            PathBuf::from(r"C:\ffmpeg\bin\ffmpeg.exe"),
            PathBuf::from(r"C:\Program Files\ffmpeg\bin\ffmpeg.exe"),
            PathBuf::from(r"C:\ProgramData\chocolatey\bin\ffmpeg.exe"),
        ];
        if let Some(local_app_data) = std::env::var_os("LOCALAPPDATA") {
            extra_candidates.push(
                PathBuf::from(&local_app_data)
                    .join("Microsoft")
                    .join("WinGet")
                    .join("Links")
                    .join("ffmpeg.exe"),
            );
        }
        if let Some(profile) = std::env::var_os("USERPROFILE") {
            extra_candidates.push(
                PathBuf::from(profile)
                    .join("scoop")
                    .join("shims")
                    .join("ffmpeg.exe"),
            );
        }
        for candidate in extra_candidates {
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }

    None
}

fn configure_hidden_command(cmd: &mut Command) {
    cmd.stdin(Stdio::null());
    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
}

/// Fast metadata probe using `ffmpeg -hide_banner -i <file>` (~25-50ms, needs only ffmpeg.exe).
pub fn probe_media(ffmpeg_bin: &Path, input_path: &Path) -> MediaProbeInfo {
    let mut cmd = Command::new(ffmpeg_bin);
    configure_hidden_command(&mut cmd);
    cmd.arg("-hide_banner")
        .arg("-i")
        .arg(input_path)
        .stdout(Stdio::null())
        .stderr(Stdio::piped());

    let Ok(output) = cmd.output() else {
        return MediaProbeInfo::default();
    };

    let stderr_text = String::from_utf8_lossy(&output.stderr);
    parse_ffmpeg_probe_output(&stderr_text)
}

pub fn parse_ffmpeg_probe_output(stderr: &str) -> MediaProbeInfo {
    let mut info = MediaProbeInfo::default();
    let mut active_sub_idx: Option<usize> = None;

    for raw_line in stderr.lines() {
        let line = raw_line.trim();

        if info.duration_secs.is_none() {
            if let Some(rest) = line.strip_prefix("Duration:") {
                let dur_token = rest.split(',').next().unwrap_or("").trim();
                if let Some(secs) = parse_hms_duration(dur_token) {
                    if secs > 0.0 {
                        info.duration_secs = Some(secs);
                    }
                }
            }
        }

        if line.starts_with("Stream #") {
            active_sub_idx = None;

            if info.video_codec.is_none() {
                if let Some(video_idx) = line.find("Video:") {
                    // Skip embedded album art / poster images
                    let lower_line = line.to_ascii_lowercase();
                    if !lower_line.contains("(attached pic)") && !lower_line.contains("attached pic")
                    {
                        let after_video = line[video_idx + "Video:".len()..].trim();
                        let codec = extract_first_token(after_video);
                        if !codec.is_empty() {
                            info.video_codec = Some(codec);
                            info.video_pix_fmt = extract_pixel_format(after_video);
                        }
                    }
                }
            }

            if info.audio_codec.is_none() {
                if let Some(audio_idx) = line.find("Audio:") {
                    let after_audio = line[audio_idx + "Audio:".len()..].trim();
                    let codec = extract_first_token(after_audio);
                    if !codec.is_empty() {
                        info.audio_codec = Some(codec);
                    }
                }
            }

            if let Some(sub_pos) = line.find("Subtitle:") {
                let after_sub = line[sub_pos + "Subtitle:".len()..].trim();
                let codec = extract_first_token(after_sub);
                if !codec.is_empty() {
                    let stream_index = info.subtitles.len();
                    let language = extract_stream_language(&line[..sub_pos]);
                    let lower_after = after_sub.to_ascii_lowercase();
                    let is_default = lower_after.contains("(default)");
                    let is_text = is_text_subtitle_codec(&codec);
                    info.subtitles.push(EmbeddedSubtitleMeta {
                        stream_index,
                        codec,
                        language,
                        title: None,
                        is_default,
                        is_text,
                    });
                    active_sub_idx = Some(stream_index);
                }
            }
            continue;
        }

        // Capture Metadata `title : ...` belonging to the currently parsed Subtitle stream
        if let Some(sub_idx) = active_sub_idx {
            if line.starts_with("Chapter #") || line.starts_with("Output #") {
                active_sub_idx = None;
            } else if let Some((k, v)) = line.split_once(':') {
                if k.trim().eq_ignore_ascii_case("title") {
                    let title = v.trim();
                    if !title.is_empty() {
                        if let Some(meta) = info.subtitles.get_mut(sub_idx) {
                            meta.title = Some(title.to_string());
                        }
                    }
                }
            }
        }
    }

    info
}

fn extract_stream_language(stream_prefix: &str) -> Option<String> {
    // Matches `Stream #0:2(chi):` or `Stream #0:2[0x3](jpn):`
    let open = stream_prefix.rfind('(')?;
    let close = stream_prefix[open + 1..].find(')')?;
    let lang = stream_prefix[open + 1..open + 1 + close].trim();
    if lang.is_empty() || lang.len() > 12 || lang.eq_ignore_ascii_case("und") {
        None
    } else {
        Some(lang.to_ascii_lowercase())
    }
}

fn parse_hms_duration(token: &str) -> Option<f64> {
    if token.is_empty() || token.eq_ignore_ascii_case("N/A") {
        return None;
    }
    let mut parts = token.split(':');
    let hours: f64 = parts.next()?.trim().parse().ok()?;
    let mins: f64 = parts.next()?.trim().parse().ok()?;
    let secs: f64 = parts.next()?.trim().parse().ok()?;
    let total = hours * 3600.0 + mins * 60.0 + secs;
    if total.is_finite() && total >= 0.0 {
        Some(total)
    } else {
        None
    }
}

fn extract_first_token(s: &str) -> String {
    s.split(|c: char| c.is_whitespace() || c == ',' || c == '(')
        .next()
        .unwrap_or("")
        .trim()
        .to_ascii_lowercase()
}

fn strip_parentheses(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut depth = 0u32;
    for ch in s.chars() {
        match ch {
            '(' => depth = depth.saturating_add(1),
            ')' => depth = depth.saturating_sub(1),
            _ if depth == 0 => out.push(ch),
            _ => {}
        }
    }
    out
}

fn extract_pixel_format(after_video: &str) -> Option<String> {
    let cleaned = strip_parentheses(after_video);
    for segment in cleaned.split(',').skip(1) {
        let token = segment
            .split_whitespace()
            .next()
            .unwrap_or("")
            .trim()
            .to_ascii_lowercase();
        if token.is_empty() {
            continue;
        }
        let looks_like_pix_fmt = token.starts_with("yuv")
            || token.starts_with("nv12")
            || token.starts_with("nv21")
            || token.starts_with("p010")
            || token.starts_with("p016")
            || token.starts_with("gbr")
            || token.starts_with("rgb")
            || token.starts_with("bgr")
            || token.starts_with("argb")
            || token.starts_with("rgba")
            || token.starts_with("bgra")
            || token.starts_with("gray")
            || token == "pal8"
            || token.starts_with("uyvy")
            || token.starts_with("yuyv");
        if looks_like_pix_fmt {
            return Some(token);
        }
    }
    None
}

fn is_8bit_420_pix_fmt(pix_fmt: Option<&str>) -> bool {
    match pix_fmt {
        None => true,
        Some(fmt) => matches!(fmt, "yuv420p" | "yuvj420p" | "nv12"),
    }
}

/// Chooses the fastest lossless playback mode compatible with Windows WebView2,
/// falling back to real-time FFmpeg remuxing or transcoding whenever needed.
pub fn decide_playback_mode(
    kind: MediaKind,
    extension: &str,
    probe: &MediaProbeInfo,
    ffmpeg_available: bool,
) -> PlaybackMode {
    if !ffmpeg_available {
        return PlaybackMode::Direct;
    }

    let ext = extension.to_ascii_lowercase();

    if kind == MediaKind::Audio {
        let is_direct_audio_ext = matches!(
            ext.as_str(),
            "mp3" | "flac" | "wav" | "ogg" | "opus" | "weba" | "aac" | "m4a"
        );
        let audio_codec = probe.audio_codec.as_deref().unwrap_or("");
        let is_direct_audio_codec = audio_codec.is_empty()
            || matches!(
                audio_codec,
                "mp3" | "flac" | "opus" | "vorbis" | "aac" | "pcm_s16le" | "pcm_s24le" | "pcm_f32le" | "pcm_u8"
            );

        // .m4a files can contain Apple Lossless (ALAC), which Chromium/WebView2 cannot decode natively
        if is_direct_audio_ext && is_direct_audio_codec && audio_codec != "alac" {
            return PlaybackMode::Direct;
        }
        return PlaybackMode::AudioTranscode;
    }

    // Video playback strategy
    let v_codec = probe.video_codec.as_deref().unwrap_or("");
    let a_codec = probe.audio_codec.as_deref();
    let v_pix_ok = is_8bit_420_pix_fmt(probe.video_pix_fmt.as_deref());

    let is_direct_container = matches!(ext.as_str(), "mp4" | "m4v" | "mov" | "webm" | "ogv");

    let is_direct_video = match ext.as_str() {
        "mp4" | "m4v" | "mov" => {
            v_pix_ok && matches!(v_codec, "h264" | "av1" | "vp9")
        }
        "webm" => v_pix_ok && matches!(v_codec, "vp8" | "vp9" | "av1"),
        "ogv" => matches!(v_codec, "theora"),
        _ => false,
    };

    let is_direct_audio = match a_codec {
        None => true,
        Some(ac) => match ext.as_str() {
            "mp4" | "m4v" | "mov" => matches!(ac, "aac" | "mp3" | "opus" | "flac"),
            "webm" => matches!(ac, "opus" | "vorbis"),
            "ogv" => matches!(ac, "vorbis" | "opus"),
            _ => false,
        },
    };

    // Fast path: native zero-CPU Byte-Range direct streaming
    if is_direct_container && is_direct_video && is_direct_audio {
        return PlaybackMode::Direct;
    }

    // Check if video track can be losslessly stream-copied into fragmented MP4
    // (Exclude .avi/.rmvb/.wmv/.asf/.vob/.mpg where raw timestamps/packed B-frames can break copy-mux)
    let remux_safe_container = !matches!(
        ext.as_str(),
        "avi" | "rmvb" | "rm" | "wmv" | "asf" | "vob" | "mpg" | "mpeg" | "divx"
    );
    let can_copy_video = remux_safe_container && v_pix_ok && v_codec == "h264";

    if can_copy_video {
        // MPEG-TS containers often carry ADTS-framed AAC; transcoding audio avoids ADTS->ASC mux issues
        let is_mpeg_ts = matches!(ext.as_str(), "ts" | "m2ts" | "mts");
        let can_copy_audio = match a_codec {
            None => true,
            Some(ac) => !is_mpeg_ts && matches!(ac, "aac" | "mp3"),
        };
        if can_copy_audio {
            return PlaybackMode::RemuxCopy;
        }
        return PlaybackMode::RemuxAudio;
    }

    // Universal real-time transcode path (HEVC/H.265, H.264 10-bit Hi10P, AVI/DivX/Xvid,
    // WMV/VC-1, RMVB/RV40, MPEG-2/VOB, ProRes, FLV/VP6, MXF, AC-3/DTS/TrueHD/PCM/etc.)
    PlaybackMode::Transcode
}

/// Spawns FFmpeg writing a fragmented MP4 stream directly to stdout (`pipe:1`).
/// When `burn_sub_index` is provided (for bitmap PGS/VobSub tracks), overlays the
/// graphical subtitle stream onto the video frame during real-time transcoding.
pub fn spawn_ffmpeg_stream(
    ffmpeg_bin: &Path,
    input_path: &Path,
    mode: PlaybackMode,
    start_secs: f64,
    burn_sub_index: Option<usize>,
) -> std::io::Result<Child> {
    let mut cmd = Command::new(ffmpeg_bin);
    configure_hidden_command(&mut cmd);

    cmd.arg("-hide_banner")
        .arg("-loglevel")
        .arg("error")
        .arg("-nostdin");

    // Fast keyframe input seek before `-i` (sub-second even on 20GB+ 4K files)
    if start_secs.is_finite() && start_secs > 0.05 {
        cmd.arg("-ss").arg(format!("{start_secs:.3}"));
    }

    cmd.arg("-fflags")
        .arg("+genpts+discardcorrupt")
        .arg("-i")
        .arg(input_path);

    let effective_mode = if burn_sub_index.is_some() {
        PlaybackMode::Transcode
    } else {
        mode
    };

    match effective_mode {
        PlaybackMode::AudioTranscode => {
            cmd.arg("-vn")
                .arg("-map")
                .arg("0:a:0")
                .arg("-c:a")
                .arg("aac")
                .arg("-b:a")
                .arg("256k")
                .arg("-ac")
                .arg("2")
                .arg("-ar")
                .arg("48000");
        }
        PlaybackMode::RemuxCopy => {
            cmd.arg("-map")
                .arg("0:V:0?")
                .arg("-map")
                .arg("0:a:0?")
                .arg("-sn")
                .arg("-dn")
                .arg("-c:v")
                .arg("copy")
                .arg("-c:a")
                .arg("copy");
        }
        PlaybackMode::RemuxAudio => {
            cmd.arg("-map")
                .arg("0:V:0?")
                .arg("-map")
                .arg("0:a:0?")
                .arg("-sn")
                .arg("-dn")
                .arg("-c:v")
                .arg("copy")
                .arg("-c:a")
                .arg("aac")
                .arg("-b:a")
                .arg("192k")
                .arg("-ac")
                .arg("2")
                .arg("-ar")
                .arg("48000");
        }
        PlaybackMode::Transcode | PlaybackMode::Direct => {
            if let Some(sub_idx) = burn_sub_index {
                let filter = format!(
                    "[0:V:0]scale=trunc(iw/2)*2:trunc(ih/2)*2[v0];\
                     [0:s:{sub_idx}][v0]scale2ref[sub][v1];\
                     [v1][sub]overlay=eof_action=pass[v]"
                );
                cmd.arg("-filter_complex")
                    .arg(filter)
                    .arg("-map")
                    .arg("[v]")
                    .arg("-map")
                    .arg("0:a:0?");
            } else {
                cmd.arg("-map")
                    .arg("0:V:0?")
                    .arg("-map")
                    .arg("0:a:0?")
                    .arg("-sn")
                    // Ensure even width/height required by yuv420p H.264 encoder
                    .arg("-vf")
                    .arg("scale=trunc(iw/2)*2:trunc(ih/2)*2");
            }
            cmd.arg("-dn")
                .arg("-c:v")
                .arg("libx264")
                .arg("-preset")
                .arg("veryfast")
                .arg("-tune")
                .arg("zerolatency")
                .arg("-profile:v")
                .arg("high")
                .arg("-level")
                .arg("4.2")
                .arg("-pix_fmt")
                .arg("yuv420p")
                .arg("-crf")
                .arg("20")
                .arg("-g")
                .arg("48")
                .arg("-c:a")
                .arg("aac")
                .arg("-b:a")
                .arg("192k")
                .arg("-ac")
                .arg("2")
                .arg("-ar")
                .arg("48000");
        }
    }

    cmd.arg("-avoid_negative_ts")
        .arg("make_zero")
        .arg("-movflags")
        .arg("frag_keyframe+empty_moov+default_base_moof")
        .arg("-frag_duration")
        .arg("500000")
        .arg("-f")
        .arg("mp4")
        .arg("pipe:1")
        .stdout(Stdio::piped())
        .stderr(Stdio::null());

    cmd.spawn()
}

/// Downloads and extracts `ffmpeg.exe` into `%LOCALAPPDATA%\Oublier\bin\ffmpeg.exe`
/// using Windows built-in `curl.exe` and .NET ZipFile (zero external dependencies).
#[cfg(target_os = "windows")]
pub fn install_managed_ffmpeg() -> Result<PathBuf, String> {
    if let Some(existing) = find_ffmpeg_binary() {
        return Ok(existing);
    }

    let target_exe = managed_ffmpeg_path()
        .ok_or_else(|| "无法定位本地应用数据目录（LOCALAPPDATA）".to_string())?;
    let target_dir = target_exe
        .parent()
        .ok_or_else(|| "无效的目标安装目录".to_string())?;
    std::fs::create_dir_all(target_dir)
        .map_err(|e| format!("无法创建解码组件目录: {e}"))?;

    let temp_zip = target_dir.join("ffmpeg-download.tmp.zip");
    let _ = std::fs::remove_file(&temp_zip);

    let download_urls = [
        "https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip",
        "https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip",
    ];

    let mut downloaded = false;
    let mut last_err = String::new();

    for url in download_urls {
        let mut curl = Command::new("curl.exe");
        configure_hidden_command(&mut curl);
        curl.args(["-fL", "--connect-timeout", "20", "-o"])
            .arg(&temp_zip)
            .arg(url)
            .stdout(Stdio::null())
            .stderr(Stdio::piped());

        match curl.output() {
            Ok(out) if out.status.success() && temp_zip.is_file() => {
                downloaded = true;
                break;
            }
            Ok(out) => {
                last_err = String::from_utf8_lossy(&out.stderr).trim().to_string();
                let _ = std::fs::remove_file(&temp_zip);
            }
            Err(e) => {
                last_err = e.to_string();
            }
        }
    }

    if !downloaded {
        return Err(format!(
            "下载万能解码组件失败，请检查网络连接后重试（{last_err}）"
        ));
    }

    // Extract only `ffmpeg.exe` from the downloaded archive using .NET ZipFile
    let ps_script = r#"
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::OpenRead($env:OUBLIER_ZIP_PATH)
try {
  $entry = $zip.Entries | Where-Object { $_.FullName -match '(^|/|\\)ffmpeg\.exe$' } | Select-Object -First 1
  if (-not $entry) { throw '压缩包内未找到 ffmpeg.exe' }
  [System.IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $env:OUBLIER_TARGET_EXE, $true)
} finally {
  $zip.Dispose()
}
"#;

    let mut ps = Command::new("powershell.exe");
    configure_hidden_command(&mut ps);
    ps.args(["-NoProfile", "-NonInteractive", "-Command", ps_script])
        .env("OUBLIER_ZIP_PATH", &temp_zip)
        .env("OUBLIER_TARGET_EXE", &target_exe)
        .stdout(Stdio::null())
        .stderr(Stdio::piped());

    let extract_result = ps.output();
    let _ = std::fs::remove_file(&temp_zip);

    match extract_result {
        Ok(out) if out.status.success() && target_exe.is_file() => Ok(target_exe),
        Ok(out) => {
            let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
            Err(format!("解压解码组件失败: {err}"))
        }
        Err(e) => Err(format!("调用解压程序失败: {e}")),
    }
}

#[cfg(not(target_os = "windows"))]
pub fn install_managed_ffmpeg() -> Result<PathBuf, String> {
    find_ffmpeg_binary().ok_or_else(|| "请通过系统包管理器安装 ffmpeg".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_hevc_10bit_mkv_with_attached_pic() {
        let sample = r#"
Input #0, matroska,webm, from 'sample.mkv':
  Duration: 00:24:12.48, start: 0.000000, bitrate: 3421 kb/s
  Stream #0:0(jpn): Video: hevc (Main 10), yuv420p10le(tv, bt709), 1920x1080 [SAR 1:1 DAR 16:9], 23.98 fps
  Stream #0:1(jpn): Audio: dts (DTS-HD MA), 48000 Hz, 5.1(side), s32p
  Stream #0:2: Video: mjpeg (Baseline), yuvj444p(pc), 600x900, 90k tbn (attached pic)
"#;
        let info = parse_ffmpeg_probe_output(sample);
        assert!((info.duration_secs.unwrap() - 1452.48).abs() < 0.01);
        assert_eq!(info.video_codec.as_deref(), Some("hevc"));
        assert_eq!(info.video_pix_fmt.as_deref(), Some("yuv420p10le"));
        assert_eq!(info.audio_codec.as_deref(), Some("dts"));
        assert_eq!(
            decide_playback_mode(MediaKind::Video, "mkv", &info, true),
            PlaybackMode::Transcode
        );
    }

    #[test]
    fn remuxes_h264_ac3_mkv_losslessly_for_video() {
        let info = MediaProbeInfo {
            duration_secs: Some(600.0),
            video_codec: Some("h264".into()),
            video_pix_fmt: Some("yuv420p".into()),
            audio_codec: Some("ac3".into()),
            subtitles: Vec::new(),
        };
        assert_eq!(
            decide_playback_mode(MediaKind::Video, "mkv", &info, true),
            PlaybackMode::RemuxAudio
        );
        assert_eq!(
            decide_playback_mode(MediaKind::Video, "mp4", &info, true),
            PlaybackMode::RemuxAudio
        );
    }

    #[test]
    fn direct_plays_standard_mp4_h264_aac() {
        let info = MediaProbeInfo {
            duration_secs: Some(120.0),
            video_codec: Some("h264".into()),
            video_pix_fmt: Some("yuv420p".into()),
            audio_codec: Some("aac".into()),
            subtitles: Vec::new(),
        };
        assert_eq!(
            decide_playback_mode(MediaKind::Video, "mp4", &info, true),
            PlaybackMode::Direct
        );
    }

    #[test]
    fn parses_embedded_subtitles_with_titles_and_languages() {
        let sample = r#"
  Duration: 00:10:00.00, start: 0.000000
  Stream #0:0: Video: h264 (High), yuv420p, 1920x1080
  Stream #0:1(jpn): Audio: aac, 48000 Hz, stereo
  Stream #0:2(chi): Subtitle: ass (default)
    Metadata:
      title           : 简日双语
  Stream #0:3(eng): Subtitle: subrip
  Stream #0:4(jpn): Subtitle: hdmv_pgs_subtitle
"#;
        let info = parse_ffmpeg_probe_output(sample);
        assert_eq!(info.subtitles.len(), 3);
        assert_eq!(info.subtitles[0].codec, "ass");
        assert_eq!(info.subtitles[0].language.as_deref(), Some("chi"));
        assert_eq!(info.subtitles[0].title.as_deref(), Some("简日双语"));
        assert!(info.subtitles[0].is_default);
        assert!(info.subtitles[0].is_text);
        assert_eq!(info.subtitles[1].codec, "subrip");
        assert!(info.subtitles[1].is_text);
        assert_eq!(info.subtitles[2].codec, "hdmv_pgs_subtitle");
        assert!(!info.subtitles[2].is_text);
    }
}
