use serde::Serialize;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub const SUBTITLE_EXTENSIONS: &[&str] = &["srt", "vtt", "ass", "ssa"];

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum SubtitleSource {
    External,
    Embedded,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SubtitleTrack {
    pub id: String,
    pub label: String,
    pub format: String,
    pub language: Option<String>,
    pub source: SubtitleSource,
    pub is_text: bool,
    pub is_default: bool,
    pub stream_index: Option<usize>,
    pub file_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SubtitleCue {
    pub start: f64,
    pub end: f64,
    pub text: String,
}

#[derive(Debug, Clone)]
pub struct EmbeddedSubtitleMeta {
    pub stream_index: usize,
    pub codec: String,
    pub language: Option<String>,
    pub title: Option<String>,
    pub is_default: bool,
    pub is_text: bool,
}

pub fn is_subtitle_file(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| {
            let lower = e.to_ascii_lowercase();
            SUBTITLE_EXTENSIONS.contains(&lower.as_str())
        })
        .unwrap_or(false)
}

pub fn is_text_subtitle_codec(codec: &str) -> bool {
    matches!(
        codec.to_ascii_lowercase().as_str(),
        "subrip"
            | "srt"
            | "ass"
            | "ssa"
            | "webvtt"
            | "mov_text"
            | "text"
            | "sami"
            | "microdvd"
            | "mpl2"
            | "subviewer"
            | "subviewer1"
            | "realtext"
            | "vplayer"
            | "jacosub"
            | "pjs"
            | "stl"
            | "ttml"
            | "eia_608"
    )
}

fn friendly_language_name(lang: &str) -> Option<&'static str> {
    match lang.trim().to_ascii_lowercase().as_str() {
        "chi" | "zho" | "zh" | "cn" => Some("中文"),
        "chs" | "sc" | "zh-cn" | "zh-hans" | "hans" => Some("简体中文"),
        "cht" | "tc" | "zh-tw" | "zh-hk" | "zh-hant" | "hant" => Some("繁体中文"),
        "eng" | "en" => Some("English"),
        "jpn" | "ja" | "jp" => Some("日本語"),
        "kor" | "ko" | "kr" => Some("한국어"),
        "fre" | "fra" | "fr" => Some("Français"),
        "ger" | "deu" | "de" => Some("Deutsch"),
        "spa" | "es" => Some("Español"),
        "rus" | "ru" => Some("Русский"),
        _ => None,
    }
}

pub fn build_embedded_track(meta: &EmbeddedSubtitleMeta) -> SubtitleTrack {
    let fmt_upper = match meta.codec.as_str() {
        "subrip" => "SRT".to_string(),
        "mov_text" => "TX3G".to_string(),
        "hdmv_pgs_subtitle" => "PGS".to_string(),
        "dvd_subtitle" => "VobSub".to_string(),
        "dvb_subtitle" => "DVB".to_string(),
        other => other.to_ascii_uppercase(),
    };

    let lang_label = meta
        .language
        .as_deref()
        .and_then(|l| friendly_language_name(l).map(str::to_string).or_else(|| {
            if l.eq_ignore_ascii_case("und") {
                None
            } else {
                Some(l.to_ascii_uppercase())
            }
        }));

    let base_label = match (meta.title.as_deref(), lang_label.as_deref()) {
        (Some(title), Some(lang)) if !title.to_ascii_lowercase().contains(&lang.to_ascii_lowercase()) => {
            format!("{title} · {lang}")
        }
        (Some(title), _) => title.to_string(),
        (None, Some(lang)) => format!("{lang} · {fmt_upper}"),
        (None, None) => format!("内封字幕 {} · {fmt_upper}", meta.stream_index + 1),
    };

    let label = if meta.is_text {
        base_label
    } else {
        format!("{base_label} (图形)")
    };

    SubtitleTrack {
        id: format!("emb-{}", meta.stream_index),
        label,
        format: fmt_upper,
        language: meta.language.clone(),
        source: SubtitleSource::Embedded,
        is_text: meta.is_text,
        is_default: meta.is_default,
        stream_index: Some(meta.stream_index),
        file_path: None,
    }
}

pub fn build_external_track(sub_path: &Path, video_stem: Option<&str>, idx: usize) -> SubtitleTrack {
    let ext = sub_path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("srt")
        .to_ascii_uppercase();
    let sub_stem = sub_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("外挂字幕");

    let mut suffix_tag = String::new();
    if let Some(v_stem) = video_stem {
        let lower_sub = sub_stem.to_ascii_lowercase();
        let lower_vid = v_stem.to_ascii_lowercase();
        if lower_sub.starts_with(&lower_vid) && sub_stem.len() > v_stem.len() {
            let trimmed = sub_stem[v_stem.len()..]
                .trim_start_matches(['.', '_', '-', ' '])
                .trim();
            if !trimmed.is_empty() {
                suffix_tag = trimmed.to_string();
            }
        }
    }

    let friendly_tag = if !suffix_tag.is_empty() {
        friendly_language_name(&suffix_tag)
            .map(str::to_string)
            .unwrap_or_else(|| suffix_tag.clone())
    } else {
        String::new()
    };

    let label = if !friendly_tag.is_empty() {
        format!("外挂 · {friendly_tag} ({ext})")
    } else if video_stem.is_some() {
        format!("外挂 · 同名字幕 ({ext})")
    } else {
        format!("外挂 · {sub_stem} ({ext})")
    };

    SubtitleTrack {
        id: format!("ext-{idx}-{}", sub_path.to_string_lossy()),
        label,
        format: ext,
        language: if suffix_tag.is_empty() {
            None
        } else {
            Some(suffix_tag)
        },
        source: SubtitleSource::External,
        is_text: true,
        is_default: false,
        stream_index: None,
        file_path: Some(sub_path.to_string_lossy().to_string()),
    }
}

/// Discovers external `.srt`/`.vtt`/`.ass`/`.ssa` files in the same folder matching the video's stem.
pub fn discover_external_subtitles(video_path: &Path) -> Vec<SubtitleTrack> {
    let Some(parent_dir) = video_path.parent() else {
        return Vec::new();
    };
    let Some(video_stem) = video_path.file_stem().and_then(|s| s.to_str()) else {
        return Vec::new();
    };
    if video_stem.is_empty() {
        return Vec::new();
    }

    let video_stem_lower = video_stem.to_ascii_lowercase();
    let Ok(read_dir) = std::fs::read_dir(parent_dir) else {
        return Vec::new();
    };

    let mut matched_paths: Vec<PathBuf> = Vec::new();
    for entry in read_dir.flatten() {
        let path = entry.path();
        if !path.is_file() || !is_subtitle_file(&path) {
            continue;
        }
        let Some(sub_stem) = path.file_stem().and_then(|s| s.to_str()) else {
            continue;
        };
        let sub_stem_lower = sub_stem.to_ascii_lowercase();
        let matches = if sub_stem_lower == video_stem_lower {
            true
        } else if sub_stem_lower.starts_with(&video_stem_lower) {
            matches!(
                sub_stem_lower.as_bytes().get(video_stem_lower.len()),
                Some(b'.' | b'_' | b'-' | b' ')
            )
        } else {
            false
        };
        if matches {
            matched_paths.push(path);
        }
    }

    matched_paths.sort();

    matched_paths
        .iter()
        .enumerate()
        .map(|(i, p)| build_external_track(p, Some(video_stem), i))
        .collect()
}

/// Decodes raw subtitle file bytes supporting UTF-8 (with/without BOM), UTF-16 LE/BE,
/// and Windows Chinese GB18030/GBK / system ANSI codepages without external dependencies.
pub fn decode_subtitle_bytes(bytes: &[u8]) -> String {
    if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        return String::from_utf8_lossy(&bytes[3..]).into_owned();
    }
    if bytes.starts_with(&[0xFF, 0xFE]) {
        let units: Vec<u16> = bytes[2..]
            .chunks_exact(2)
            .map(|c| u16::from_le_bytes([c[0], c[1]]))
            .collect();
        return String::from_utf16_lossy(&units);
    }
    if bytes.starts_with(&[0xFE, 0xFF]) {
        let units: Vec<u16> = bytes[2..]
            .chunks_exact(2)
            .map(|c| u16::from_be_bytes([c[0], c[1]]))
            .collect();
        return String::from_utf16_lossy(&units);
    }
    if let Ok(utf8) = std::str::from_utf8(bytes) {
        return utf8.to_string();
    }

    #[cfg(target_os = "windows")]
    {
        // Try GB18030 (54936, superset of GBK/GB2312) first, then system ANSI codepage (CP_ACP = 0)
        if let Some(decoded) = decode_windows_codepage(bytes, 54936) {
            return decoded;
        }
        if let Some(decoded) = decode_windows_codepage(bytes, 0) {
            return decoded;
        }
    }

    String::from_utf8_lossy(bytes).into_owned()
}

#[cfg(target_os = "windows")]
fn decode_windows_codepage(bytes: &[u8], codepage: u32) -> Option<String> {
    if bytes.is_empty() {
        return Some(String::new());
    }
    #[link(name = "kernel32")]
    extern "system" {
        fn MultiByteToWideChar(
            code_page: u32,
            dw_flags: u32,
            lp_multi_byte_str: *const u8,
            cb_multi_byte: i32,
            lp_wide_char_str: *mut u16,
            cch_wide_char: i32,
        ) -> i32;
    }

    let len = i32::try_from(bytes.len()).ok()?;
    let needed = unsafe {
        MultiByteToWideChar(codepage, 0, bytes.as_ptr(), len, std::ptr::null_mut(), 0)
    };
    if needed <= 0 {
        return None;
    }
    let mut wide = vec![0u16; needed as usize];
    let written = unsafe {
        MultiByteToWideChar(codepage, 0, bytes.as_ptr(), len, wide.as_mut_ptr(), needed)
    };
    if written <= 0 {
        return None;
    }
    wide.truncate(written as usize);
    Some(String::from_utf16_lossy(&wide))
}

pub fn load_external_subtitle_cues(path: &Path) -> Result<Vec<SubtitleCue>, String> {
    let bytes = std::fs::read(path).map_err(|e| format!("无法读取字幕文件: {e}"))?;
    let text = decode_subtitle_bytes(&bytes);
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();

    let cues = match ext.as_str() {
        "ass" | "ssa" => parse_ass(&text),
        "vtt" => parse_srt_or_vtt(&text),
        _ => parse_srt_or_vtt(&text),
    };

    if cues.is_empty() {
        return Err("字幕文件中未解析到有效字幕内容".to_string());
    }
    Ok(cues)
}

/// Extracts an embedded text subtitle track directly to WebVTT via FFmpeg (no temp file needed).
pub fn extract_embedded_subtitle_cues(
    ffmpeg_bin: &Path,
    video_path: &Path,
    sub_stream_index: usize,
) -> Result<Vec<SubtitleCue>, String> {
    let mut cmd = Command::new(ffmpeg_bin);
    cmd.stdin(Stdio::null());
    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    cmd.arg("-hide_banner")
        .arg("-loglevel")
        .arg("error")
        .arg("-nostdin")
        .arg("-i")
        .arg(video_path)
        .arg("-vn")
        .arg("-an")
        .arg("-dn")
        .arg("-map")
        .arg(format!("0:s:{sub_stream_index}"))
        .arg("-f")
        .arg("webvtt")
        .arg("pipe:1")
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    let output = cmd
        .output()
        .map_err(|e| format!("无法调用 FFmpeg 提取内封字幕: {e}"))?;

    if !output.status.success() && output.stdout.is_empty() {
        let err = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(format!("提取内封字幕失败: {err}"));
    }

    let text = decode_subtitle_bytes(&output.stdout);
    let cues = parse_srt_or_vtt(&text);
    if cues.is_empty() {
        return Err("内封字幕轨为空或不支持文本提取".to_string());
    }
    Ok(cues)
}

pub fn parse_srt_or_vtt(input: &str) -> Vec<SubtitleCue> {
    let normalized = input.replace("\r\n", "\n").replace('\r', "\n");
    let lines: Vec<&str> = normalized.lines().collect();
    let mut cues: Vec<SubtitleCue> = Vec::new();
    let mut i = 0usize;

    while i < lines.len() {
        let line = lines[i].trim();
        if let Some((start, end)) = parse_cue_timing_line(line) {
            i += 1;
            let mut text_lines: Vec<String> = Vec::new();
            while i < lines.len() {
                let raw = lines[i];
                if raw.trim().is_empty() {
                    break;
                }
                // Guard against malformed files missing blank separator before next cue
                if parse_cue_timing_line(raw.trim()).is_some() {
                    i = i.saturating_sub(1);
                    break;
                }
                let cleaned = clean_markup_text(raw);
                if !cleaned.is_empty() {
                    text_lines.push(cleaned);
                }
                i += 1;
            }
            if !text_lines.is_empty() && end > start {
                cues.push(SubtitleCue {
                    start,
                    end,
                    text: text_lines.join("\n"),
                });
            }
        }
        i += 1;
    }

    finalize_cues(cues)
}

pub fn parse_ass(input: &str) -> Vec<SubtitleCue> {
    let normalized = input.replace("\r\n", "\n").replace('\r', "\n");
    let mut in_events = false;
    let mut start_idx: usize = 1;
    let mut end_idx: usize = 2;
    let mut text_idx: usize = 9;
    let mut cues: Vec<SubtitleCue> = Vec::new();

    for raw_line in normalized.lines() {
        let line = raw_line.trim();
        if line.is_empty() || line.starts_with(';') {
            continue;
        }
        if line.starts_with('[') && line.ends_with(']') {
            in_events = line.eq_ignore_ascii_case("[Events]");
            continue;
        }
        if !in_events {
            continue;
        }

        if let Some(rest) = strip_prefix_ignore_case(line, "Format:") {
            let cols: Vec<String> = rest
                .split(',')
                .map(|c| c.trim().to_ascii_lowercase())
                .collect();
            for (idx, col) in cols.iter().enumerate() {
                match col.as_str() {
                    "start" => start_idx = idx,
                    "end" => end_idx = idx,
                    "text" => text_idx = idx,
                    _ => {}
                }
            }
            continue;
        }

        let Some(rest) = strip_prefix_ignore_case(line, "Dialogue:") else {
            continue;
        };

        let fields: Vec<&str> = rest.splitn(text_idx + 1, ',').collect();
        if fields.len() <= text_idx || fields.len() <= start_idx || fields.len() <= end_idx {
            continue;
        }

        let Some(start) = parse_timestamp(fields[start_idx].trim()) else {
            continue;
        };
        let Some(end) = parse_timestamp(fields[end_idx].trim()) else {
            continue;
        };
        if end <= start {
            continue;
        }

        let raw_text = fields[text_idx];
        if let Some(cleaned) = clean_ass_text(raw_text) {
            cues.push(SubtitleCue {
                start,
                end,
                text: cleaned,
            });
        }
    }

    finalize_cues(cues)
}

fn finalize_cues(mut cues: Vec<SubtitleCue>) -> Vec<SubtitleCue> {
    cues.sort_by(|a, b| {
        a.start
            .partial_cmp(&b.start)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.end.partial_cmp(&b.end).unwrap_or(std::cmp::Ordering::Equal))
    });
    cues.dedup_by(|a, b| {
        (a.start - b.start).abs() < 0.01 && (a.end - b.end).abs() < 0.01 && a.text == b.text
    });
    cues
}

fn strip_prefix_ignore_case<'a>(s: &'a str, prefix: &str) -> Option<&'a str> {
    if s.len() >= prefix.len() && s[..prefix.len()].eq_ignore_ascii_case(prefix) {
        Some(&s[prefix.len()..])
    } else {
        None
    }
}

fn parse_cue_timing_line(line: &str) -> Option<(f64, f64)> {
    let (left, right) = line.split_once("-->")?;
    let start_token = left.trim().split_whitespace().last()?;
    let end_token = right.trim().split_whitespace().next()?;
    let start = parse_timestamp(start_token)?;
    let end = parse_timestamp(end_token)?;
    Some((start, end))
}

fn parse_timestamp(token: &str) -> Option<f64> {
    let normalized = token.trim().replace(',', ".");
    let parts: Vec<&str> = normalized.split(':').collect();
    let total = match parts.len() {
        3 => {
            let h: f64 = parts[0].trim().parse().ok()?;
            let m: f64 = parts[1].trim().parse().ok()?;
            let s: f64 = parts[2].trim().parse().ok()?;
            h * 3600.0 + m * 60.0 + s
        }
        2 => {
            let m: f64 = parts[0].trim().parse().ok()?;
            let s: f64 = parts[1].trim().parse().ok()?;
            m * 60.0 + s
        }
        _ => return None,
    };
    if total.is_finite() && total >= 0.0 {
        Some(total)
    } else {
        None
    }
}

fn clean_ass_text(raw: &str) -> Option<String> {
    // Strip ASS override blocks `{...}` and skip vector drawing commands (`\p1`..`\p9`)
    let mut stripped = String::with_capacity(raw.len());
    let mut in_brace = false;
    let mut brace_buf = String::new();
    let mut drawing_mode = false;

    for ch in raw.chars() {
        if ch == '{' {
            in_brace = true;
            brace_buf.clear();
            continue;
        }
        if ch == '}' && in_brace {
            in_brace = false;
            if contains_ass_drawing_start(&brace_buf) {
                drawing_mode = true;
            } else if brace_buf.contains("\\p0") {
                drawing_mode = false;
            }
            continue;
        }
        if in_brace {
            brace_buf.push(ch);
        } else if !drawing_mode {
            stripped.push(ch);
        }
    }

    let replaced = stripped
        .replace("\\N", "\n")
        .replace("\\n", "\n")
        .replace("\\h", " ");

    let cleaned_lines: Vec<String> = replaced
        .lines()
        .map(|l| l.trim().to_string())
        .filter(|l| !l.is_empty())
        .collect();

    if cleaned_lines.is_empty() {
        None
    } else {
        Some(cleaned_lines.join("\n"))
    }
}

fn contains_ass_drawing_start(tag_block: &str) -> bool {
    let bytes = tag_block.as_bytes();
    for i in 0..bytes.len().saturating_sub(2) {
        if bytes[i] == b'\\' && bytes[i + 1] == b'p' && (b'1'..=b'9').contains(&bytes[i + 2]) {
            return true;
        }
    }
    false
}

fn clean_markup_text(raw: &str) -> String {
    // Strip inline ASS `{...}` blocks (FFmpeg WebVTT conversion can occasionally leave some) and HTML/VTT `<...>` tags
    let mut out = String::with_capacity(raw.len());
    let mut in_angle = false;
    let mut in_brace = false;
    for ch in raw.chars() {
        match ch {
            '<' if !in_brace => in_angle = true,
            '>' if in_angle => in_angle = false,
            '{' if !in_angle => in_brace = true,
            '}' if in_brace => in_brace = false,
            _ if !in_angle && !in_brace => out.push(ch),
            _ => {}
        }
    }

    out.replace("&nbsp;", " ")
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("\\N", "\n")
        .trim()
        .to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_srt_and_strips_html() {
        let srt = "1\r\n00:00:01,500 --> 00:00:04,200\r\n<i>你好</i>，世界\r\n第二行 &amp; 测试\r\n\r\n2\r\n00:00:05,000 --> 00:00:07,000\r\nHello\r\n";
        let cues = parse_srt_or_vtt(srt);
        assert_eq!(cues.len(), 2);
        assert!((cues[0].start - 1.5).abs() < 0.001);
        assert!((cues[0].end - 4.2).abs() < 0.001);
        assert_eq!(cues[0].text, "你好，世界\n第二行 & 测试");
        assert_eq!(cues[1].text, "Hello");
    }

    #[test]
    fn parses_ass_and_skips_vector_drawings() {
        let ass = r#"
[Script Info]
Title: Test

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:02.10,0:00:05.40,Default,,0,0,0,,{\fad(200,200)\pos(960,980)}你好世界\NHello World
Dialogue: 0,0:00:03.00,0:00:06.00,Sign,,0,0,0,,{\p1}m 0 0 l 100 0 100 100 0 100{\p0}
"#;
        let cues = parse_ass(ass);
        assert_eq!(cues.len(), 1);
        assert!((cues[0].start - 2.1).abs() < 0.01);
        assert_eq!(cues[0].text, "你好世界\nHello World");
    }

    #[test]
    fn decodes_utf16_le_bom() {
        let mut bytes = vec![0xFF, 0xFE];
        for unit in "你好字幕".encode_utf16() {
            bytes.extend_from_slice(&unit.to_le_bytes());
        }
        assert_eq!(decode_subtitle_bytes(&bytes), "你好字幕");
    }
}
