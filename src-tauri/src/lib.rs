mod media;
mod media_server;

use std::collections::HashSet;
use std::path::PathBuf;

use media::{
    classify_media, extract_display_title, extract_folder_label, scan_directory_media,
    sort_media_paths, supported_extensions, MediaItem, PlaylistPayload, SupportedExtensions,
    MAX_PLAYLIST_ITEMS,
};
use media_server::MediaRegistry;
use tauri::{DragDropEvent, Emitter, Manager, State, WindowEvent};

#[cfg(target_os = "windows")]
fn configure_windows_shell_surface(window: &tauri::WebviewWindow) {
    use tauri::window::{Color, Effect, EffectsBuilder};

    // Neutral Apple Music-style light frosted Acrylic for translucent left sidebar
    let _ = window.set_effects(
        EffectsBuilder::new()
            .effect(Effect::Acrylic)
            .color(Color(246, 247, 250, 150))
            .build(),
    );

    // Ensure Windows 11 DWM clips Acrylic backdrop and drop shadow cleanly to rounded corners
    #[link(name = "dwmapi")]
    extern "system" {
        fn DwmSetWindowAttribute(
            hwnd: isize,
            dw_attribute: u32,
            pv_attribute: *const u32,
            cb_attribute: u32,
        ) -> i32;
    }
    const DWMWA_WINDOW_CORNER_PREFERENCE: u32 = 33;
    const DWMWCP_ROUND: u32 = 2;

    if let Ok(hwnd) = window.hwnd() {
        let preference = DWMWCP_ROUND;
        unsafe {
            let _ = DwmSetWindowAttribute(
                hwnd.0 as isize,
                DWMWA_WINDOW_CORNER_PREFERENCE,
                &preference,
                std::mem::size_of::<u32>() as u32,
            );
        }
    }
}

fn build_media_item(path_buf: &PathBuf, registry: &MediaRegistry) -> Result<MediaItem, String> {
    if !path_buf.exists() || !path_buf.is_file() {
        return Err("所选文件不存在或无法读取".to_string());
    }

    let (kind, mime_type, extension) = classify_media(path_buf)
        .ok_or_else(|| "暂不支持该文件格式，请选择常见的本地视频或音频文件".to_string())?;

    let metadata =
        std::fs::metadata(path_buf).map_err(|e| format!("无法读取文件信息: {e}"))?;

    let (id, stream_url) = registry.register(path_buf.clone(), mime_type.to_string())?;
    let title = extract_display_title(path_buf);

    Ok(MediaItem {
        id,
        path: path_buf.to_string_lossy().to_string(),
        title,
        extension,
        kind,
        mime_type: mime_type.to_string(),
        file_size: metadata.len(),
        stream_url,
    })
}

fn canonical_key(path: &PathBuf) -> PathBuf {
    std::fs::canonicalize(path).unwrap_or_else(|_| path.clone())
}

#[tauri::command]
fn register_media_file(
    path: String,
    registry: State<'_, MediaRegistry>,
) -> Result<MediaItem, String> {
    let path_buf = PathBuf::from(&path);
    build_media_item(&path_buf, &registry)
}

#[tauri::command]
fn open_media_paths(
    paths: Vec<String>,
    registry: State<'_, MediaRegistry>,
) -> Result<PlaylistPayload, String> {
    if paths.is_empty() {
        return Err("未选择任何媒体文件".to_string());
    }

    // Case 1: Single file selected/dropped -> auto-discover sibling files of same MediaKind
    if paths.len() == 1 {
        let single_path = PathBuf::from(&paths[0]);
        if single_path.is_dir() {
            let scanned = scan_directory_media(&single_path, None);
            if scanned.is_empty() {
                return Err("该文件夹内没有可播放的本地视频或音频文件".to_string());
            }
            let items: Vec<MediaItem> = scanned
                .iter()
                .filter_map(|p| build_media_item(p, &registry).ok())
                .collect();
            if items.is_empty() {
                return Err("无法读取文件夹中的媒体文件".to_string());
            }
            return Ok(PlaylistPayload {
                items,
                active_index: 0,
                source_label: extract_folder_label(&single_path),
            });
        }

        let (kind, _, _) = classify_media(&single_path)
            .ok_or_else(|| "暂不支持该文件格式，请选择常见的本地视频或音频文件".to_string())?;

        let target_key = canonical_key(&single_path);
        let parent_dir = single_path.parent();
        let source_label = parent_dir
            .map(extract_folder_label)
            .unwrap_or_else(|| "本地列表".to_string());

        let mut candidate_paths = parent_dir
            .map(|dir| scan_directory_media(dir, Some(kind)))
            .unwrap_or_default();

        if !candidate_paths.iter().any(|p| canonical_key(p) == target_key) {
            candidate_paths.push(single_path.clone());
            sort_media_paths(&mut candidate_paths);
        }

        let mut items = Vec::with_capacity(candidate_paths.len());
        let mut active_index = 0usize;

        for p in &candidate_paths {
            if let Ok(item) = build_media_item(p, &registry) {
                if canonical_key(p) == target_key {
                    active_index = items.len();
                }
                items.push(item);
            }
        }

        if items.is_empty() {
            let fallback = build_media_item(&single_path, &registry)?;
            return Ok(PlaylistPayload {
                items: vec![fallback],
                active_index: 0,
                source_label,
            });
        }

        return Ok(PlaylistPayload {
            items,
            active_index,
            source_label,
        });
    }

    // Case 2: Multiple files / mixed folders selected or dropped
    let mut seen: HashSet<PathBuf> = HashSet::new();
    let mut collected: Vec<PathBuf> = Vec::new();

    for raw in &paths {
        let p = PathBuf::from(raw);
        if p.is_dir() {
            for child in scan_directory_media(&p, None) {
                let key = canonical_key(&child);
                if seen.insert(key) {
                    collected.push(child);
                }
            }
        } else if p.is_file() && classify_media(&p).is_some() {
            let key = canonical_key(&p);
            if seen.insert(key) {
                collected.push(p);
            }
        }
    }

    if collected.is_empty() {
        return Err("所选内容中没有可播放的本地视频或音频文件".to_string());
    }

    sort_media_paths(&mut collected);
    collected.truncate(MAX_PLAYLIST_ITEMS);

    let items: Vec<MediaItem> = collected
        .iter()
        .filter_map(|p| build_media_item(p, &registry).ok())
        .collect();

    if items.is_empty() {
        return Err("无法读取所选的本地媒体文件".to_string());
    }

    let source_label = collected
        .first()
        .and_then(|p| p.parent())
        .map(extract_folder_label)
        .unwrap_or_else(|| "播放列表".to_string());

    Ok(PlaylistPayload {
        items,
        active_index: 0,
        source_label,
    })
}

#[tauri::command]
fn get_supported_extensions() -> SupportedExtensions {
    supported_extensions()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let registry = MediaRegistry::start()?;
            app.manage(registry);
            if let Some(window) = app.get_webview_window("main") {
                #[cfg(target_os = "windows")]
                configure_windows_shell_surface(&window);
                let _ = window.show();
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::DragDrop(drop_event) = event {
                match drop_event {
                    DragDropEvent::Enter { .. } => {
                        let _ = window.emit("oublier://drag-enter", ());
                    }
                    DragDropEvent::Leave => {
                        let _ = window.emit("oublier://drag-leave", ());
                    }
                    DragDropEvent::Drop { paths, .. } => {
                        let _ = window.emit("oublier://drag-leave", ());
                        let path_strings: Vec<String> = paths
                            .iter()
                            .map(|p| p.to_string_lossy().to_string())
                            .collect();
                        if !path_strings.is_empty() {
                            let _ = window.emit("oublier://file-drop", path_strings);
                        }
                    }
                    DragDropEvent::Over { .. } => {}
                    _ => {}
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            register_media_file,
            open_media_paths,
            get_supported_extensions
        ])
        .run(tauri::generate_context!())
        .expect("error while running Oublier");
}
