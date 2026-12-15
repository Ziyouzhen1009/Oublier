mod media;
mod media_server;

use std::path::PathBuf;

use media::{classify_media, extract_display_title, supported_extensions, MediaItem, SupportedExtensions};
use media_server::MediaRegistry;
use tauri::{DragDropEvent, Emitter, Manager, State, WindowEvent};

#[tauri::command]
fn register_media_file(
    path: String,
    registry: State<'_, MediaRegistry>,
) -> Result<MediaItem, String> {
    let path_buf = PathBuf::from(&path);
    if !path_buf.exists() || !path_buf.is_file() {
        return Err("所选文件不存在或无法读取".to_string());
    }

    let (kind, mime_type, extension) = classify_media(&path_buf)
        .ok_or_else(|| "暂不支持该文件格式，请选择常见的本地视频或音频文件".to_string())?;

    let metadata = std::fs::metadata(&path_buf)
        .map_err(|e| format!("无法读取文件信息: {e}"))?;

    let (id, stream_url) = registry.register(path_buf.clone(), mime_type.to_string())?;
    let title = extract_display_title(&path_buf);

    Ok(MediaItem {
        id,
        path,
        title,
        extension,
        kind,
        mime_type: mime_type.to_string(),
        file_size: metadata.len(),
        stream_url,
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
            get_supported_extensions
        ])
        .run(tauri::generate_context!())
        .expect("error while running Oublier");
}
