use serde::Serialize;
use std::cmp::Ordering;
use std::path::{Path, PathBuf};

pub const VIDEO_EXTENSIONS: &[&str] = &[
    "mp4", "m4v", "mov", "webm", "mkv", "avi", "flv", "ts", "m2ts", "mts", "wmv", "asf", "mpg",
    "mpeg", "vob", "rmvb", "rm", "3gp", "3g2", "ogv", "f4v", "mxf", "divx",
];
pub const AUDIO_EXTENSIONS: &[&str] = &[
    "mp3", "flac", "wav", "m4a", "aac", "ogg", "opus", "weba", "wma", "ape", "aiff", "aif", "ac3",
    "dts", "mka", "wv",
];
pub const MAX_PLAYLIST_ITEMS: usize = 500;

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum MediaKind {
    Video,
    Audio,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaItem {
    pub id: String,
    pub path: String,
    pub title: String,
    pub extension: String,
    pub kind: MediaKind,
    pub mime_type: String,
    pub file_size: u64,
    pub stream_url: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaylistPayload {
    pub items: Vec<MediaItem>,
    pub active_index: usize,
    pub source_label: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SupportedExtensions {
    pub video: Vec<String>,
    pub audio: Vec<String>,
}

pub fn supported_extensions() -> SupportedExtensions {
    SupportedExtensions {
        video: VIDEO_EXTENSIONS.iter().map(|s| (*s).to_string()).collect(),
        audio: AUDIO_EXTENSIONS.iter().map(|s| (*s).to_string()).collect(),
    }
}

pub fn classify_media(path: &Path) -> Option<(MediaKind, &'static str, String)> {
    let ext = path.extension()?.to_string_lossy().to_ascii_lowercase();
    match ext.as_str() {
        // Serve .mov as video/mp4 so Chromium/WebView2 accepts ISO-BMFF H.264/AAC natively
        "mp4" | "m4v" | "mov" | "3gp" | "3g2" => Some((MediaKind::Video, "video/mp4", ext)),
        "webm" | "mkv" => Some((MediaKind::Video, "video/webm", ext)),
        "ogv" => Some((MediaKind::Video, "video/ogg", ext)),
        "avi" | "divx" => Some((MediaKind::Video, "video/x-msvideo", ext)),
        "flv" | "f4v" => Some((MediaKind::Video, "video/x-flv", ext)),
        "ts" | "m2ts" | "mts" => Some((MediaKind::Video, "video/mp2t", ext)),
        "wmv" | "asf" => Some((MediaKind::Video, "video/x-ms-wmv", ext)),
        "mpg" | "mpeg" | "vob" => Some((MediaKind::Video, "video/mpeg", ext)),
        "rmvb" | "rm" => Some((MediaKind::Video, "application/vnd.rn-realmedia-vbr", ext)),
        "mxf" => Some((MediaKind::Video, "application/mxf", ext)),
        "mp3" => Some((MediaKind::Audio, "audio/mpeg", ext)),
        "flac" => Some((MediaKind::Audio, "audio/flac", ext)),
        "wav" => Some((MediaKind::Audio, "audio/wav", ext)),
        "m4a" => Some((MediaKind::Audio, "audio/mp4", ext)),
        "aac" => Some((MediaKind::Audio, "audio/aac", ext)),
        "ogg" => Some((MediaKind::Audio, "audio/ogg", ext)),
        "opus" => Some((MediaKind::Audio, "audio/opus", ext)),
        "weba" | "mka" => Some((MediaKind::Audio, "audio/webm", ext)),
        "wma" => Some((MediaKind::Audio, "audio/x-ms-wma", ext)),
        "ape" => Some((MediaKind::Audio, "audio/x-ape", ext)),
        "aiff" | "aif" => Some((MediaKind::Audio, "audio/aiff", ext)),
        "ac3" => Some((MediaKind::Audio, "audio/ac3", ext)),
        "dts" => Some((MediaKind::Audio, "audio/vnd.dts", ext)),
        "wv" => Some((MediaKind::Audio, "audio/wavpack", ext)),
        _ => None,
    }
}

pub fn extract_display_title(path: &Path) -> String {
    path.file_stem()
        .or_else(|| path.file_name())
        .map(|s| s.to_string_lossy().trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "未命名媒体".to_string())
}

pub fn extract_folder_label(path: &Path) -> String {
    path.file_name()
        .map(|s| s.to_string_lossy().trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "本地列表".to_string())
}

/// Natural human-friendly comparison: sorts "E2" before "E10" and "第2集" before "第10集".
pub fn natural_cmp(a: &str, b: &str) -> Ordering {
    let mut a_chars = a.chars().peekable();
    let mut b_chars = b.chars().peekable();

    loop {
        match (a_chars.peek(), b_chars.peek()) {
            (None, None) => return Ordering::Equal,
            (None, Some(_)) => return Ordering::Less,
            (Some(_), None) => return Ordering::Greater,
            (Some(&ac), Some(&bc)) => {
                if ac.is_ascii_digit() && bc.is_ascii_digit() {
                    let a_num = consume_digits(&mut a_chars);
                    let b_num = consume_digits(&mut b_chars);

                    let a_trimmed = a_num.trim_start_matches('0');
                    let b_trimmed = b_num.trim_start_matches('0');

                    let cmp = a_trimmed
                        .len()
                        .cmp(&b_trimmed.len())
                        .then_with(|| a_trimmed.cmp(b_trimmed))
                        .then_with(|| a_num.len().cmp(&b_num.len()));
                    if cmp != Ordering::Equal {
                        return cmp;
                    }
                } else {
                    a_chars.next();
                    b_chars.next();
                    let cmp = ac
                        .to_lowercase()
                        .cmp(bc.to_lowercase())
                        .then_with(|| ac.cmp(&bc));
                    if cmp != Ordering::Equal {
                        return cmp;
                    }
                }
            }
        }
    }
}

fn consume_digits<I: Iterator<Item = char>>(iter: &mut std::iter::Peekable<I>) -> String {
    let mut out = String::new();
    while let Some(&c) = iter.peek() {
        if c.is_ascii_digit() {
            out.push(c);
            iter.next();
        } else {
            break;
        }
    }
    out
}

/// Collects supported media files inside a directory (1 level deep), optionally filtered by MediaKind.
pub fn scan_directory_media(dir: &Path, filter_kind: Option<MediaKind>) -> Vec<PathBuf> {
    let Ok(read_dir) = std::fs::read_dir(dir) else {
        return Vec::new();
    };

    let mut found: Vec<PathBuf> = Vec::new();
    for entry in read_dir.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        if let Some((kind, _, _)) = classify_media(&path) {
            if filter_kind.map_or(true, |expected| expected == kind) {
                found.push(path);
            }
        }
    }

    sort_media_paths(&mut found);
    found.truncate(MAX_PLAYLIST_ITEMS);
    found
}

pub fn sort_media_paths(paths: &mut [PathBuf]) {
    paths.sort_by(|a, b| {
        let a_name = a
            .file_name()
            .map(|s| s.to_string_lossy())
            .unwrap_or_default();
        let b_name = b
            .file_name()
            .map(|s| s.to_string_lossy())
            .unwrap_or_default();
        natural_cmp(&a_name, &b_name)
            .then_with(|| a.to_string_lossy().cmp(&b.to_string_lossy()))
    });
}
