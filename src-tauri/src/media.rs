use serde::Serialize;
use std::path::Path;

pub const VIDEO_EXTENSIONS: &[&str] = &["mp4", "m4v", "mov", "webm", "mkv", "ogv", "avi"];
pub const AUDIO_EXTENSIONS: &[&str] = &["mp3", "flac", "wav", "m4a", "aac", "ogg", "opus", "weba"];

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
        "mp4" | "m4v" => Some((MediaKind::Video, "video/mp4", ext)),
        "mov" => Some((MediaKind::Video, "video/quicktime", ext)),
        "webm" => Some((MediaKind::Video, "video/webm", ext)),
        "mkv" => Some((MediaKind::Video, "video/x-matroska", ext)),
        "ogv" => Some((MediaKind::Video, "video/ogg", ext)),
        "avi" => Some((MediaKind::Video, "video/x-msvideo", ext)),
        "mp3" => Some((MediaKind::Audio, "audio/mpeg", ext)),
        "flac" => Some((MediaKind::Audio, "audio/flac", ext)),
        "wav" => Some((MediaKind::Audio, "audio/wav", ext)),
        "m4a" => Some((MediaKind::Audio, "audio/mp4", ext)),
        "aac" => Some((MediaKind::Audio, "audio/aac", ext)),
        "ogg" => Some((MediaKind::Audio, "audio/ogg", ext)),
        "opus" => Some((MediaKind::Audio, "audio/opus", ext)),
        "weba" => Some((MediaKind::Audio, "audio/webm", ext)),
        _ => None,
    }
}

pub fn extract_display_title(path: &Path) -> String {
    path.file_stem()
        .or_else(|| path.file_name())
        .map(|s| s.to_string_lossy().trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Untitled Media".to_string())
}
