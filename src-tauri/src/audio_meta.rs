use serde::Serialize;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use crate::subtitles::decode_subtitle_bytes;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LyricLine {
    pub time: Option<f64>,
    pub text: String,
    pub sub_text: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioMetadataPayload {
    pub artist: Option<String>,
    pub album: Option<String>,
    pub cover_url: Option<String>,
    pub lyrics: Vec<LyricLine>,
    pub lyrics_synced: bool,
    pub lyrics_source: Option<String>,
}

#[derive(Debug, Clone, Default)]
pub struct ExtractedAudioMeta {
    pub artist: Option<String>,
    pub album: Option<String>,
    pub embedded_lyrics: Option<String>,
}

pub fn is_lyrics_file(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| e.eq_ignore_ascii_case("lrc"))
        .unwrap_or(false)
}

fn configure_hidden_command(cmd: &mut Command) {
    cmd.stdin(Stdio::null());
    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
}

/// Discovers matching `.lrc` file in the same directory as the audio track.
pub fn discover_external_lrc(audio_path: &Path) -> Option<PathBuf> {
    let parent_dir = audio_path.parent()?;
    let stem = audio_path.file_stem()?.to_str()?;
    if stem.is_empty() {
        return None;
    }

    let stem_lower = stem.to_ascii_lowercase();
    let exact = parent_dir.join(format!("{stem}.lrc"));
    if exact.is_file() {
        return Some(exact);
    }

    let Ok(read_dir) = std::fs::read_dir(parent_dir) else {
        return None;
    };

    let mut exact_ci: Option<PathBuf> = None;
    let mut prefix_matches: Vec<PathBuf> = Vec::new();

    for entry in read_dir.flatten() {
        let path = entry.path();
        if !path.is_file() || !is_lyrics_file(&path) {
            continue;
        }
        let Some(sub_stem) = path.file_stem().and_then(|s| s.to_str()) else {
            continue;
        };
        let sub_lower = sub_stem.to_ascii_lowercase();
        if sub_lower == stem_lower {
            exact_ci = Some(path);
            break;
        }
        if sub_lower.starts_with(&stem_lower)
            && matches!(
                sub_lower.as_bytes().get(stem_lower.len()),
                Some(b'.' | b'_' | b'-' | b' ')
            )
        {
            prefix_matches.push(path);
        }
    }

    if exact_ci.is_some() {
        return exact_ci;
    }

    prefix_matches.sort();
    prefix_matches.into_iter().next()
}

pub fn load_external_lrc(path: &Path) -> Result<(Vec<LyricLine>, bool), String> {
    let bytes = std::fs::read(path).map_err(|e| format!("无法读取歌词文件: {e}"))?;
    let text = decode_subtitle_bytes(&bytes);
    let (lines, synced) = parse_lyrics_text(&text);
    if lines.is_empty() {
        return Err("歌词文件中没有有效歌词内容".to_string());
    }
    Ok((lines, synced))
}

/// Extracts artist, album, and embedded lyrics (`USLT`/`LYRICS`/`©lyr`) via FFmpeg `ffmetadata`.
pub fn extract_embedded_audio_meta(ffmpeg_bin: &Path, audio_path: &Path) -> ExtractedAudioMeta {
    let mut cmd = Command::new(ffmpeg_bin);
    configure_hidden_command(&mut cmd);
    cmd.arg("-hide_banner")
        .arg("-loglevel")
        .arg("error")
        .arg("-nostdin")
        .arg("-i")
        .arg(audio_path)
        .arg("-f")
        .arg("ffmetadata")
        .arg("pipe:1")
        .stdout(Stdio::piped())
        .stderr(Stdio::null());

    let Ok(output) = cmd.output() else {
        return ExtractedAudioMeta::default();
    };
    if output.stdout.is_empty() {
        return ExtractedAudioMeta::default();
    }

    let raw = decode_subtitle_bytes(&output.stdout);
    parse_ffmetadata(&raw)
}

/// Parses FFmpeg `ffmetadata` format, properly handling backslash-escaped multiline tag values.
pub fn parse_ffmetadata(raw: &str) -> ExtractedAudioMeta {
    let mut meta = ExtractedAudioMeta::default();
    let normalized = raw.replace("\r\n", "\n");
    let mut chars = normalized.chars().peekable();
    let mut current_key = String::new();
    let mut current_val = String::new();
    let mut reading_val = false;
    let mut in_section = false;

    let flush_pair = |key: &str, val: &str, out: &mut ExtractedAudioMeta| {
        let k = key.trim().to_ascii_lowercase();
        let v = val.trim();
        if k.is_empty() || v.is_empty() {
            return;
        }
        match k.as_str() {
            "artist" | "album_artist" if out.artist.is_none() => {
                out.artist = Some(v.to_string());
            }
            "album" if out.album.is_none() => {
                out.album = Some(v.to_string());
            }
            _ => {
                let is_lyrics_key = k == "lyrics"
                    || k == "lyric"
                    || k == "unsyncedlyrics"
                    || k == "syncedlyrics"
                    || k.starts_with("lyrics-")
                    || k.starts_with("unsyncedlyrics-")
                    || k.starts_with("syncedlyrics-");
                if is_lyrics_key {
                    // Prefer synced lyrics if multiple lyric tags exist
                    let next_has_ts = v.contains('[') && v.contains(']');
                    let prev_has_ts = out
                        .embedded_lyrics
                        .as_deref()
                        .map(|p| p.contains('[') && p.contains(']'))
                        .unwrap_or(false);
                    if out.embedded_lyrics.is_none() || (next_has_ts && !prev_has_ts) {
                        out.embedded_lyrics = Some(v.to_string());
                    }
                }
            }
        }
    };

    while let Some(ch) = chars.next() {
        if !reading_val {
            // Skip comment / header lines starting with `;` or `#`
            if current_key.is_empty() && (ch == ';' || ch == '#') {
                while let Some(c) = chars.next() {
                    if c == '\n' {
                        break;
                    }
                }
                continue;
            }
            if current_key.is_empty() && ch == '[' {
                // Section header like `[CHAPTER]` or `[STREAM]` — stop reading global tags
                in_section = true;
                while let Some(c) = chars.next() {
                    if c == '\n' {
                        break;
                    }
                }
                continue;
            }
            if ch == '\n' {
                current_key.clear();
                continue;
            }
            if ch == '=' {
                reading_val = true;
                current_val.clear();
                continue;
            }
            if ch == '\\' {
                if let Some(escaped) = chars.next() {
                    current_key.push(escaped);
                }
            } else {
                current_key.push(ch);
            }
        } else if ch == '\\' {
            if let Some(escaped) = chars.next() {
                current_val.push(escaped);
            }
        } else if ch == '\n' {
            if !in_section {
                flush_pair(&current_key, &current_val, &mut meta);
            }
            current_key.clear();
            current_val.clear();
            reading_val = false;
        } else {
            current_val.push(ch);
        }
    }

    if reading_val && !in_section {
        flush_pair(&current_key, &current_val, &mut meta);
    }

    meta
}

/// Extracts embedded album artwork bytes via FFmpeg (or falls back to matching folder artwork).
pub fn extract_audio_cover(
    ffmpeg_bin: Option<&Path>,
    audio_path: &Path,
) -> Option<(Vec<u8>, &'static str)> {
    // 1. Try embedded artwork via FFmpeg stream copy (lossless & fast ~15ms)
    if let Some(bin) = ffmpeg_bin {
        let mut cmd = Command::new(bin);
        configure_hidden_command(&mut cmd);
        cmd.arg("-hide_banner")
            .arg("-loglevel")
            .arg("error")
            .arg("-nostdin")
            .arg("-i")
            .arg(audio_path)
            .arg("-an")
            .arg("-map")
            .arg("0:v:0")
            .arg("-frames:v")
            .arg("1")
            .arg("-c:v")
            .arg("copy")
            .arg("-f")
            .arg("image2pipe")
            .arg("pipe:1")
            .stdout(Stdio::piped())
            .stderr(Stdio::null());

        if let Ok(out) = cmd.output() {
            if out.stdout.len() >= 16 {
                if let Some(mime) = detect_image_mime(&out.stdout) {
                    return Some((out.stdout, mime));
                }
                // Fallback: re-encode exotic embedded image (BMP/TIFF) to JPEG
                let mut reenc = Command::new(bin);
                configure_hidden_command(&mut reenc);
                reenc
                    .arg("-hide_banner")
                    .arg("-loglevel")
                    .arg("error")
                    .arg("-nostdin")
                    .arg("-i")
                    .arg(audio_path)
                    .arg("-an")
                    .arg("-map")
                    .arg("0:v:0")
                    .arg("-frames:v")
                    .arg("1")
                    .arg("-c:v")
                    .arg("mjpeg")
                    .arg("-q:v")
                    .arg("3")
                    .arg("-f")
                    .arg("image2pipe")
                    .arg("pipe:1")
                    .stdout(Stdio::piped())
                    .stderr(Stdio::null());
                if let Ok(jpg) = reenc.output() {
                    if jpg.stdout.len() >= 16 && detect_image_mime(&jpg.stdout).is_some() {
                        return Some((jpg.stdout, "image/jpeg"));
                    }
                }
            }
        }
    }

    // 2. Fallback: matching sidecar artwork (`<stem>.jpg/.png` or `cover.jpg/.png` / `folder.jpg`)
    let parent = audio_path.parent()?;
    let stem = audio_path.file_stem().and_then(|s| s.to_str()).unwrap_or("");
    let mut candidates: Vec<PathBuf> = Vec::new();
    if !stem.is_empty() {
        candidates.push(parent.join(format!("{stem}.jpg")));
        candidates.push(parent.join(format!("{stem}.jpeg")));
        candidates.push(parent.join(format!("{stem}.png")));
        candidates.push(parent.join(format!("{stem}.webp")));
    }
    for common in ["cover.jpg", "cover.png", "folder.jpg", "folder.png", "front.jpg"] {
        candidates.push(parent.join(common));
    }

    for candidate in candidates {
        if let Ok(bytes) = std::fs::read(&candidate) {
            if bytes.len() >= 16 && bytes.len() <= 15 * 1024 * 1024 {
                if let Some(mime) = detect_image_mime(&bytes) {
                    return Some((bytes, mime));
                }
            }
        }
    }

    None
}

fn detect_image_mime(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(&[0xFF, 0xD8, 0xFF]) {
        Some("image/jpeg")
    } else if bytes.starts_with(&[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]) {
        Some("image/png")
    } else if bytes.len() >= 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        Some("image/webp")
    } else if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        Some("image/gif")
    } else {
        None
    }
}

/// Parses synced `.lrc` lyrics (including multi-timestamp, `[offset:]`, enhanced word tags,
/// and bilingual same-timestamp translations) or falls back cleanly to plain unsynced lyrics.
pub fn parse_lyrics_text(input: &str) -> (Vec<LyricLine>, bool) {
    let normalized = input.replace("\r\n", "\n").replace('\r', "\n");
    let mut offset_secs: f64 = 0.0;
    let mut raw_timed: Vec<(f64, String)> = Vec::new();

    for raw_line in normalized.lines() {
        let line = raw_line.trim();
        if line.is_empty() {
            continue;
        }

        // Parse global `[offset:500]` (milliseconds; positive shifts lyrics earlier per LRC spec)
        if let Some(rest) = line.strip_prefix("[offset:").or_else(|| line.strip_prefix("[OFFSET:"))
        {
            if let Some(ms_str) = rest.strip_suffix(']') {
                if let Ok(ms) = ms_str.trim().parse::<f64>() {
                    offset_secs = ms / 1000.0;
                }
            }
            continue;
        }

        let (timestamps, remainder) = extract_lrc_timestamps(line);
        if timestamps.is_empty() {
            continue;
        }

        let cleaned = clean_lrc_inline_tags(remainder);
        if cleaned.is_empty() {
            continue;
        }

        for ts in timestamps {
            let adjusted = (ts - offset_secs).max(0.0);
            raw_timed.push((adjusted, cleaned.clone()));
        }
    }

    if !raw_timed.is_empty() {
        raw_timed.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(std::cmp::Ordering::Equal));

        // Merge bilingual lines sharing the same timestamp (within 50ms) into `sub_text`
        let mut merged: Vec<LyricLine> = Vec::with_capacity(raw_timed.len());
        for (time, text) in raw_timed {
            if let Some(last) = merged.last_mut() {
                if let Some(last_t) = last.time {
                    if (time - last_t).abs() <= 0.05 {
                        if last.text != text {
                            match &mut last.sub_text {
                                None => last.sub_text = Some(text),
                                Some(existing) if !existing.contains(&text) => {
                                    existing.push('\n');
                                    existing.push_str(&text);
                                }
                                _ => {}
                            }
                        }
                        continue;
                    }
                }
            }
            merged.push(LyricLine {
                time: Some(time),
                text,
                sub_text: None,
            });
        }

        return (merged, true);
    }

    // Fallback: plain unsynced lyrics (strip metadata lines like `[ti:...]`)
    let plain: Vec<LyricLine> = normalized
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty() && !(l.starts_with('[') && l.ends_with(']')))
        .map(|l| LyricLine {
            time: None,
            text: l.to_string(),
            sub_text: None,
        })
        .collect();

    (plain, false)
}

fn extract_lrc_timestamps(mut line: &str) -> (Vec<f64>, &str) {
    let mut times = Vec::new();
    while let Some(after_open) = line.strip_prefix('[') {
        let Some(close_idx) = after_open.find(']') else {
            break;
        };
        let inside = &after_open[..close_idx];
        let Some(ts) = parse_lrc_time(inside) else {
            break;
        };
        times.push(ts);
        line = &after_open[close_idx + 1..];
    }
    (times, line.trim())
}

fn parse_lrc_time(token: &str) -> Option<f64> {
    let trimmed = token.trim();
    let (mins_str, rest) = trimmed.split_once(':')?;
    let mins: f64 = mins_str.trim().parse().ok()?;
    if mins < 0.0 {
        return None;
    }

    // Supports `ss.xx`, `ss.xxx`, `ss:xx`, or integer `ss`
    let secs: f64 = if let Some((whole, frac)) = rest.split_once('.').or_else(|| rest.split_once(':'))
    {
        let w: f64 = whole.trim().parse().ok()?;
        let frac_trimmed = frac.trim();
        let f_num: f64 = frac_trimmed.parse().ok()?;
        let divisor = match frac_trimmed.len() {
            1 => 10.0,
            2 => 100.0,
            3 => 1000.0,
            n => 10f64.powi(n as i32),
        };
        w + f_num / divisor
    } else {
        rest.trim().parse().ok()?
    };

    let total = mins * 60.0 + secs;
    if total.is_finite() && total >= 0.0 {
        Some(total)
    } else {
        None
    }
}

/// Strips enhanced LRC word-level timestamps like `<00:12.34>` cleanly.
fn clean_lrc_inline_tags(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut in_angle = false;
    let mut tag_buf = String::new();

    for ch in s.chars() {
        if ch == '<' {
            in_angle = true;
            tag_buf.clear();
            continue;
        }
        if ch == '>' && in_angle {
            in_angle = false;
            if parse_lrc_time(&tag_buf).is_none() {
                // Keep non-timestamp angle brackets (e.g. `<3`)
                out.push('<');
                out.push_str(&tag_buf);
                out.push('>');
            }
            continue;
        }
        if in_angle {
            tag_buf.push(ch);
        } else {
            out.push(ch);
        }
    }
    if in_angle {
        out.push('<');
        out.push_str(&tag_buf);
    }

    out.trim().to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_synced_multi_timestamp_and_bilingual_lrc() {
        let lrc = r#"
[ti:Test Song]
[ar:Artist]
[offset:0]
[00:05.50][00:30.00] 君の名は
[00:05.50] 你的名字
[00:12.345] <00:12.345>Hello <00:13.000>World
"#;
        let (lines, synced) = parse_lyrics_text(lrc);
        assert!(synced);
        assert_eq!(lines.len(), 3);
        assert!((lines[0].time.unwrap() - 5.5).abs() < 0.001);
        assert_eq!(lines[0].text, "君の名は");
        assert_eq!(lines[0].sub_text.as_deref(), Some("你的名字"));
        assert!((lines[1].time.unwrap() - 12.345).abs() < 0.001);
        assert_eq!(lines[1].text, "Hello World");
        assert!((lines[2].time.unwrap() - 30.0).abs() < 0.001);
        assert_eq!(lines[2].text, "君の名は");
    }

    #[test]
    fn parses_multiline_ffmetadata_lyrics() {
        let ffmeta = ";FFMETADATA1\nartist=周杰伦\nalbum=十一月的萧邦\nlyrics-chi=[00:01.00]第一句\\\n[00:05.00]第二句\n";
        let meta = parse_ffmetadata(ffmeta);
        assert_eq!(meta.artist.as_deref(), Some("周杰伦"));
        assert_eq!(meta.album.as_deref(), Some("十一月的萧邦"));
        let (lines, synced) = parse_lyrics_text(meta.embedded_lyrics.as_deref().unwrap());
        assert!(synced);
        assert_eq!(lines.len(), 2);
        assert_eq!(lines[0].text, "第一句");
        assert_eq!(lines[1].text, "第二句");
    }

    #[test]
    fn parses_plain_unsynced_lyrics_fallback() {
        let plain = "First line\nSecond line\n";
        let (lines, synced) = parse_lyrics_text(plain);
        assert!(!synced);
        assert_eq!(lines.len(), 2);
        assert_eq!(lines[0].time, None);
        assert_eq!(lines[0].text, "First line");
    }
}
