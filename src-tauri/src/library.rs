use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs::File;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

use symphonia::core::codecs::CODEC_TYPE_NULL;
use symphonia::core::formats::FormatOptions;
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::{MetadataOptions, MetadataRevision, StandardTagKey};
use symphonia::core::probe::Hint;

use crate::lyrics_online::extract_clean_song_query;
use crate::media::{classify_media, extract_display_title, extract_folder_label, natural_cmp, MediaKind};
use crate::media_server::MediaRegistry;

const MAX_SCAN_DEPTH: usize = 4;
const MAX_LIBRARY_ITEMS: usize = 1800;

const IGNORED_DIR_NAMES: &[&str] = &[
    ".git",
    ".svn",
    ".hg",
    "node_modules",
    "target",
    "$recycle.bin",
    "system volume information",
    "appdata",
    "programdata",
    "windows",
    "__pycache__",
];

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryFolder {
    pub path: String,
    pub label: String,
    pub exists: bool,
    pub is_default: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryMediaItem {
    pub id: String,
    pub path: String,
    pub title: String,
    pub extension: String,
    pub kind: MediaKind,
    pub mime_type: String,
    pub file_size: u64,
    pub stream_url: String,
    pub cover_url: Option<String>,
    pub thumb_url: Option<String>,
    pub folder_path: String,
    pub folder_label: String,
    pub parent_name: String,
    pub modified_ms: u64,
    pub artist: Option<String>,
    pub album: Option<String>,
    pub track_number: Option<u32>,
    pub duration_sec: Option<f64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LibraryScanPayload {
    pub folders: Vec<LibraryFolder>,
    pub items: Vec<LibraryMediaItem>,
    pub truncated: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct PersistedLibraryConfig {
    initialized: bool,
    folders: Vec<PersistedFolderEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct PersistedFolderEntry {
    path: String,
    label: Option<String>,
    is_default: bool,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct CachedAudioTags {
    file_size: u64,
    modified_ms: u64,
    title: Option<String>,
    artist: Option<String>,
    album: Option<String>,
    track_number: Option<u32>,
    duration_sec: Option<f64>,
}

fn app_data_dir() -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    {
        std::env::var_os("LOCALAPPDATA")
            .map(PathBuf::from)
            .map(|dir| dir.join("Oublier"))
    }
    #[cfg(not(target_os = "windows"))]
    {
        std::env::var_os("HOME")
            .map(PathBuf::from)
            .map(|dir| dir.join(".local").join("share").join("oublier"))
    }
}

fn config_file_path() -> Option<PathBuf> {
    Some(app_data_dir()?.join("library-folders.json"))
}

fn meta_cache_file_path() -> Option<PathBuf> {
    Some(app_data_dir()?.join("library-meta-cache.json"))
}

fn load_tag_cache() -> HashMap<String, CachedAudioTags> {
    let Some(path) = meta_cache_file_path() else {
        return HashMap::new();
    };
    let Ok(raw) = std::fs::read_to_string(path) else {
        return HashMap::new();
    };
    serde_json::from_str(&raw).unwrap_or_default()
}

fn save_tag_cache(cache: &HashMap<String, CachedAudioTags>) {
    let Some(path) = meta_cache_file_path() else {
        return;
    };
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string(cache) {
        let _ = std::fs::write(path, json);
    }
}

fn default_system_folders() -> Vec<PersistedFolderEntry> {
    let home = std::env::var_os("USERPROFILE")
        .or_else(|| std::env::var_os("HOME"))
        .map(PathBuf::from);
    let Some(home) = home else {
        return Vec::new();
    };

    let specs = [
        ("Videos", "系统视频"),
        ("Music", "系统音乐"),
        ("Downloads", "下载"),
        ("Desktop", "桌面"),
    ];

    let mut out = Vec::new();
    for (sub, label) in specs {
        let dir = home.join(sub);
        if dir.is_dir() {
            out.push(PersistedFolderEntry {
                path: dir.to_string_lossy().to_string(),
                label: Some(label.to_string()),
                is_default: true,
            });
        }
    }
    out
}

fn normalize_path_key(path: &Path) -> String {
    let canonical = std::fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    canonical
        .to_string_lossy()
        .trim_end_matches(['\\', '/'])
        .to_ascii_lowercase()
}

fn load_config() -> PersistedLibraryConfig {
    if let Some(cfg_path) = config_file_path() {
        if let Ok(raw) = std::fs::read_to_string(&cfg_path) {
            if let Ok(parsed) = serde_json::from_str::<PersistedLibraryConfig>(&raw) {
                if parsed.initialized {
                    return parsed;
                }
            }
        }
    }

    let fresh = PersistedLibraryConfig {
        initialized: true,
        folders: default_system_folders(),
    };
    save_config(&fresh);
    fresh
}

fn save_config(cfg: &PersistedLibraryConfig) {
    let Some(cfg_path) = config_file_path() else {
        return;
    };
    if let Some(parent) = cfg_path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string_pretty(cfg) {
        let _ = std::fs::write(cfg_path, json);
    }
}

fn to_public_folders(entries: &[PersistedFolderEntry]) -> Vec<LibraryFolder> {
    entries
        .iter()
        .map(|e| {
            let p = PathBuf::from(&e.path);
            let label = e
                .label
                .clone()
                .filter(|s| !s.trim().is_empty())
                .unwrap_or_else(|| extract_folder_label(&p));
            LibraryFolder {
                path: e.path.clone(),
                label,
                exists: p.is_dir(),
                is_default: e.is_default,
            }
        })
        .collect()
}

pub fn get_library_folders() -> Vec<LibraryFolder> {
    let cfg = load_config();
    to_public_folders(&cfg.folders)
}

pub fn add_library_folder(raw_path: String) -> Result<Vec<LibraryFolder>, String> {
    let path_buf = PathBuf::from(raw_path.trim());
    if !path_buf.is_dir() {
        return Err("所选路径不是有效的本地文件夹".to_string());
    }

    let mut cfg = load_config();
    let new_key = normalize_path_key(&path_buf);
    if !cfg
        .folders
        .iter()
        .any(|f| normalize_path_key(Path::new(&f.path)) == new_key)
    {
        cfg.folders.push(PersistedFolderEntry {
            path: path_buf.to_string_lossy().to_string(),
            label: Some(extract_folder_label(&path_buf)),
            is_default: false,
        });
        save_config(&cfg);
    }

    Ok(to_public_folders(&cfg.folders))
}

pub fn remove_library_folder(raw_path: String) -> Vec<LibraryFolder> {
    let mut cfg = load_config();
    let target_key = normalize_path_key(Path::new(raw_path.trim()));
    cfg.folders.retain(|f| {
        normalize_path_key(Path::new(&f.path)) != target_key
            && !f.path.eq_ignore_ascii_case(raw_path.trim())
    });
    save_config(&cfg);
    to_public_folders(&cfg.folders)
}

/// Fast pure-Rust audio tag & duration extraction via Symphonia (~0.3ms/file).
fn probe_audio_tags_fast(
    path: &Path,
    ext: &str,
    fallback_stem: &str,
    file_size: u64,
    modified_ms: u64,
) -> CachedAudioTags {
    let mut out = CachedAudioTags {
        file_size,
        modified_ms,
        ..Default::default()
    };

    if let Ok(file) = File::open(path) {
        let mss = MediaSourceStream::new(Box::new(file), Default::default());
        let mut hint = Hint::new();
        if !ext.is_empty() {
            hint.with_extension(ext);
        }

        if let Ok(mut probed) = symphonia::default::get_probe().format(
            &hint,
            mss,
            &FormatOptions::default(),
            &MetadataOptions::default(),
        ) {
            if let Some(meta) = probed.metadata.get() {
                if let Some(rev) = meta.current() {
                    apply_revision_tags(rev, &mut out);
                }
            }
            if let Some(rev) = probed.format.metadata().current() {
                apply_revision_tags(rev, &mut out);
            }

            if let Some(track) = probed
                .format
                .tracks()
                .iter()
                .find(|t| t.codec_params.codec != CODEC_TYPE_NULL)
            {
                if let (Some(n_frames), Some(sr)) =
                    (track.codec_params.n_frames, track.codec_params.sample_rate)
                {
                    if sr > 0 && n_frames > 0 {
                        let secs = (n_frames as f64) / (sr as f64);
                        if secs.is_finite() && secs > 0.5 && secs < 86400.0 {
                            out.duration_sec = Some(secs);
                        }
                    }
                }
            }
        }
    }

    // Fallback: infer artist & clean title from `Artist - Title` filenames when tags are missing
    if out.artist.is_none() || out.title.is_none() {
        let (clean_t, inferred_a) =
            extract_clean_song_query(fallback_stem, out.artist.as_deref());
        if out.title.is_none() && !clean_t.is_empty() {
            out.title = Some(clean_t);
        }
        if out.artist.is_none() {
            out.artist = inferred_a;
        }
    }

    out
}

fn apply_revision_tags(rev: &MetadataRevision, out: &mut CachedAudioTags) {
    let mut album_artist: Option<String> = None;
    for tag in rev.tags() {
        let val = tag.value.to_string();
        let trimmed = val.trim();
        if trimmed.is_empty() {
            continue;
        }
        match tag.std_key {
            Some(StandardTagKey::TrackTitle) if out.title.is_none() => {
                out.title = Some(trimmed.to_string());
            }
            Some(StandardTagKey::Artist) if out.artist.is_none() => {
                out.artist = Some(trimmed.to_string());
            }
            Some(StandardTagKey::AlbumArtist) if album_artist.is_none() => {
                album_artist = Some(trimmed.to_string());
            }
            Some(StandardTagKey::Album) if out.album.is_none() => {
                out.album = Some(trimmed.to_string());
            }
            Some(StandardTagKey::TrackNumber) if out.track_number.is_none() => {
                // Handle both `"3"` and `"3/12"`
                let num_part = trimmed.split('/').next().unwrap_or("").trim();
                if let Ok(n) = num_part.parse::<u32>() {
                    if n > 0 {
                        out.track_number = Some(n);
                    }
                }
            }
            _ => {}
        }
    }
    if out.artist.is_none() {
        out.artist = album_artist;
    }
}

pub fn scan_library(registry: &MediaRegistry) -> LibraryScanPayload {
    let cfg = load_config();
    let folders = to_public_folders(&cfg.folders);

    let mut tag_cache = load_tag_cache();
    let mut cache_dirty = false;
    let mut seen_files: HashSet<String> = HashSet::new();
    let mut items: Vec<LibraryMediaItem> = Vec::new();
    let mut truncated = false;

    for folder in &folders {
        if !folder.exists {
            continue;
        }
        let root = PathBuf::from(&folder.path);
        scan_recursive(
            &root,
            &folder.path,
            &folder.label,
            0,
            registry,
            &mut tag_cache,
            &mut cache_dirty,
            &mut seen_files,
            &mut items,
            &mut truncated,
        );
        if truncated {
            break;
        }
    }

    if cache_dirty {
        if tag_cache.len() > 4000 {
            tag_cache.retain(|k, _| seen_files.contains(k));
        }
        save_tag_cache(&tag_cache);
    }

    items.sort_by(|a, b| {
        b.modified_ms
            .cmp(&a.modified_ms)
            .then_with(|| natural_cmp(&a.title, &b.title))
    });

    LibraryScanPayload {
        folders,
        items,
        truncated,
    }
}

#[allow(clippy::too_many_arguments)]
fn scan_recursive(
    dir: &Path,
    root_path: &str,
    root_label: &str,
    depth: usize,
    registry: &MediaRegistry,
    tag_cache: &mut HashMap<String, CachedAudioTags>,
    cache_dirty: &mut bool,
    seen_files: &mut HashSet<String>,
    out: &mut Vec<LibraryMediaItem>,
    truncated: &mut bool,
) {
    if depth > MAX_SCAN_DEPTH || *truncated {
        return;
    }

    let Ok(read_dir) = std::fs::read_dir(dir) else {
        return;
    };

    let mut subdirs: Vec<PathBuf> = Vec::new();
    for entry in read_dir.flatten() {
        if out.len() >= MAX_LIBRARY_ITEMS {
            *truncated = true;
            return;
        }

        let path = entry.path();
        let Ok(file_type) = entry.file_type() else {
            continue;
        };

        if file_type.is_symlink() {
            continue;
        }

        if file_type.is_dir() {
            if depth < MAX_SCAN_DEPTH {
                if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
                    let lower = name.to_ascii_lowercase();
                    if !name.starts_with('.') && !IGNORED_DIR_NAMES.contains(&lower.as_str()) {
                        subdirs.push(path);
                    }
                }
            }
            continue;
        }

        if !file_type.is_file() {
            continue;
        }

        let Some((kind, mime_type, extension)) = classify_media(&path) else {
            continue;
        };

        let key = normalize_path_key(&path);
        if !seen_files.insert(key.clone()) {
            continue;
        }

        let Ok(meta) = entry.metadata() else {
            continue;
        };
        let file_size = meta.len();
        if file_size < 1024 {
            continue;
        }
        let modified_ms = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);

        let Ok((id, stream_url)) =
            registry.register(path.clone(), mime_type.to_string(), kind, extension.clone())
        else {
            continue;
        };

        let fallback_title = extract_display_title(&path);
        let (title, artist, album, track_number, duration_sec) = if kind == MediaKind::Audio {
            let cached_hit = tag_cache
                .get(&key)
                .filter(|c| c.file_size == file_size && c.modified_ms == modified_ms)
                .cloned();
            let tags = match cached_hit {
                Some(hit) => hit,
                None => {
                    let fresh =
                        probe_audio_tags_fast(&path, &extension, &fallback_title, file_size, modified_ms);
                    tag_cache.insert(key, fresh.clone());
                    *cache_dirty = true;
                    fresh
                }
            };
            (
                tags.title.unwrap_or(fallback_title),
                tags.artist,
                tags.album,
                tags.track_number,
                tags.duration_sec,
            )
        } else {
            (fallback_title, None, None, None, None)
        };

        let cover_url = if kind == MediaKind::Audio {
            Some(registry.cover_url_for(&id))
        } else {
            None
        };
        let thumb_url = if kind == MediaKind::Video {
            Some(format!("{}?t=3", registry.thumb_url_for(&id)))
        } else {
            None
        };

        let parent_name = path
            .parent()
            .map(extract_folder_label)
            .unwrap_or_else(|| root_label.to_string());

        out.push(LibraryMediaItem {
            id,
            path: path.to_string_lossy().to_string(),
            title,
            extension,
            kind,
            mime_type: mime_type.to_string(),
            file_size,
            stream_url,
            cover_url,
            thumb_url,
            folder_path: root_path.to_string(),
            folder_label: root_label.to_string(),
            parent_name,
            modified_ms,
            artist,
            album,
            track_number,
            duration_sec,
        });
    }

    for sub in subdirs {
        if *truncated {
            break;
        }
        scan_recursive(
            &sub,
            root_path,
            root_label,
            depth + 1,
            registry,
            tag_cache,
            cache_dirty,
            seen_files,
            out,
            truncated,
        );
    }
}
