mod audio_dsp;
mod audio_engine;
mod audio_meta;
mod library;
mod lyrics_online;
mod media;
mod media_server;
mod mpv_engine;
mod mpv_ffi;
mod mpv_host;
mod subtitles;
mod transcoder;
mod window_shell;

use std::collections::HashSet;
use std::path::PathBuf;

use audio_dsp::AudioDspConfig;
use audio_engine::{list_output_devices, AudioOutputConfig, AudioOutputDevice, NativeAudioEngine};
use audio_meta::{is_lyrics_file, load_external_lrc, AudioMetadataPayload, LyricLine};
use library::{
    add_library_folder, get_library_folders, remove_library_folder, scan_library, LibraryFolder,
    LibraryScanPayload,
};
use lyrics_online::{
    auto_fetch_online_lyrics, save_cached_online_lyrics, search_online_lyrics_candidates,
    OnlineLyricCandidate, OnlineLyricsResult,
};
use media::{
    classify_media, extract_display_title, extract_folder_label, scan_directory_media,
    sort_media_paths, supported_extensions, MediaItem, PlaylistPayload, SupportedExtensions,
    MAX_PLAYLIST_ITEMS,
};
use media_server::MediaRegistry;
use mpv_engine::{MpvEngine, MpvEngineStatus, VideoEqPayload};
use serde::Serialize;
use subtitles::{build_external_track, is_subtitle_file, SubtitleCue, SubtitleTrack};
use tauri::{DragDropEvent, Emitter, Manager, State, WindowEvent};
use transcoder::{find_ffmpeg_binary, install_managed_ffmpeg, PlaybackPlan};
use window_shell::{ShellMode, WindowShellState};

fn build_media_item(path_buf: &PathBuf, registry: &MediaRegistry) -> Result<MediaItem, String> {
    if !path_buf.exists() || !path_buf.is_file() {
        return Err("所选文件不存在或无法读取".to_string());
    }

    let (kind, mime_type, extension) = classify_media(path_buf)
        .ok_or_else(|| "暂不支持该文件格式，请选择常见的本地视频或音频文件".to_string())?;

    let metadata =
        std::fs::metadata(path_buf).map_err(|e| format!("无法读取文件信息: {e}"))?;

    let (id, stream_url) =
        registry.register(path_buf.clone(), mime_type.to_string(), kind, extension.clone())?;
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
fn get_media_artwork_url(
    path: String,
    registry: State<'_, MediaRegistry>,
) -> Option<String> {
    let path_buf = PathBuf::from(&path);
    if !path_buf.exists() || !path_buf.is_file() {
        return None;
    }
    let (kind, mime_type, extension) = classify_media(&path_buf)?;
    let (id, _) = registry
        .register(path_buf, mime_type.to_string(), kind, extension)
        .ok()?;
    match kind {
        media::MediaKind::Audio => Some(registry.cover_url_for(&id)),
        media::MediaKind::Video => Some(format!("{}?t=6&w=960", registry.thumb_url_for(&id))),
    }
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

#[tauri::command]
async fn prepare_media_playback(
    id: String,
    registry: State<'_, MediaRegistry>,
) -> Result<PlaybackPlan, String> {
    let reg = registry.inner().clone();
    tauri::async_runtime::spawn_blocking(move || reg.prepare_playback(&id))
        .await
        .map_err(|e| format!("媒体分析任务异常: {e}"))?
}

#[tauri::command]
fn stop_active_transcode(registry: State<'_, MediaRegistry>) {
    registry.stop_transcode();
}

#[tauri::command]
fn get_codec_engine_status() -> bool {
    find_ffmpeg_binary().is_some()
}

#[tauri::command]
async fn install_codec_engine(registry: State<'_, MediaRegistry>) -> Result<String, String> {
    let reg = registry.inner().clone();
    let installed = tauri::async_runtime::spawn_blocking(install_managed_ffmpeg)
        .await
        .map_err(|e| format!("安装解码组件任务异常: {e}"))??;
    reg.clear_probe_cache();
    Ok(installed.to_string_lossy().to_string())
}

#[tauri::command]
async fn load_subtitle_cues(
    media_id: String,
    stream_index: Option<usize>,
    file_path: Option<String>,
    registry: State<'_, MediaRegistry>,
) -> Result<Vec<SubtitleCue>, String> {
    let reg = registry.inner().clone();
    tauri::async_runtime::spawn_blocking(move || {
        reg.load_subtitle_cues(&media_id, stream_index, file_path.as_deref())
    })
    .await
    .map_err(|e| format!("字幕加载任务异常: {e}"))?
}

#[tauri::command]
fn inspect_external_subtitle(path: String) -> Result<SubtitleTrack, String> {
    let path_buf = PathBuf::from(&path);
    if !path_buf.is_file() || !is_subtitle_file(&path_buf) {
        return Err("请选择有效的字幕文件（.srt / .ass / .ssa / .vtt）".to_string());
    }
    Ok(build_external_track(&path_buf, None, 900))
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ExternalLyricsPayload {
    lines: Vec<LyricLine>,
    synced: bool,
    label: String,
}

#[tauri::command]
fn get_bitmap_subtitle_stream_base(
    media_id: String,
    stream_index: usize,
    registry: State<'_, MediaRegistry>,
) -> Result<String, String> {
    registry.bitmap_subtitle_stream_base(&media_id, stream_index)
}

#[tauri::command]
async fn get_audio_metadata(
    media_id: String,
    registry: State<'_, MediaRegistry>,
) -> Result<AudioMetadataPayload, String> {
    let reg = registry.inner().clone();
    tauri::async_runtime::spawn_blocking(move || reg.get_audio_metadata(&media_id))
        .await
        .map_err(|e| format!("音频元数据解析异常: {e}"))?
}

#[tauri::command]
fn load_external_lyrics(path: String) -> Result<ExternalLyricsPayload, String> {
    let path_buf = PathBuf::from(&path);
    if !path_buf.is_file() || !is_lyrics_file(&path_buf) {
        return Err("请选择有效的 .lrc 歌词文件".to_string());
    }
    let (lines, synced) = load_external_lrc(&path_buf)?;
    let label = path_buf
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("外挂歌词")
        .to_string();
    Ok(ExternalLyricsPayload {
        lines,
        synced,
        label,
    })
}

#[tauri::command]
async fn lyrics_auto_fetch(
    media_path: String,
    title: String,
    artist: Option<String>,
    album: Option<String>,
    duration: Option<f64>,
) -> Result<Option<OnlineLyricsResult>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        auto_fetch_online_lyrics(
            &media_path,
            &title,
            artist.as_deref(),
            album.as_deref(),
            duration,
        )
    })
    .await
    .map_err(|e| format!("在线歌词检索异常: {e}"))?
}

#[tauri::command]
async fn lyrics_search_online(
    query: String,
    duration: Option<f64>,
) -> Result<Vec<OnlineLyricCandidate>, String> {
    tauri::async_runtime::spawn_blocking(move || search_online_lyrics_candidates(&query, duration))
        .await
        .map_err(|e| format!("在线搜索歌词异常: {e}"))
}

#[tauri::command]
fn lyrics_apply_online(
    media_path: String,
    raw_lrc: String,
    source: String,
    matched_title: String,
    matched_artist: String,
) -> Result<OnlineLyricsResult, String> {
    save_cached_online_lyrics(
        &media_path,
        &raw_lrc,
        &source,
        &matched_title,
        &matched_artist,
    )
}

#[tauri::command]
fn library_get_folders() -> Vec<LibraryFolder> {
    get_library_folders()
}

#[tauri::command]
fn library_add_folder(path: String) -> Result<Vec<LibraryFolder>, String> {
    add_library_folder(path)
}

#[tauri::command]
fn library_remove_folder(path: String) -> Vec<LibraryFolder> {
    remove_library_folder(path)
}

#[tauri::command]
async fn library_scan(registry: State<'_, MediaRegistry>) -> Result<LibraryScanPayload, String> {
    let reg = registry.inner().clone();
    tauri::async_runtime::spawn_blocking(move || scan_library(&reg))
        .await
        .map_err(|e| format!("媒体库扫描异常: {e}"))
}

#[tauri::command]
fn library_open_playlist(
    paths: Vec<String>,
    active_path: String,
    source_label: String,
    registry: State<'_, MediaRegistry>,
) -> Result<PlaylistPayload, String> {
    if paths.is_empty() {
        return Err("当前媒体列表为空".to_string());
    }
    let active_key = canonical_key(&PathBuf::from(&active_path));
    let mut items = Vec::with_capacity(paths.len().min(MAX_PLAYLIST_ITEMS));
    let mut active_index = 0usize;

    for raw in paths.into_iter().take(MAX_PLAYLIST_ITEMS) {
        let pb = PathBuf::from(&raw);
        if let Ok(item) = build_media_item(&pb, &registry) {
            if canonical_key(&pb) == active_key {
                active_index = items.len();
            }
            items.push(item);
        }
    }

    if items.is_empty() {
        return Err("无法读取所选媒体文件".to_string());
    }

    Ok(PlaylistPayload {
        items,
        active_index,
        source_label: if source_label.trim().is_empty() {
            "媒体书架".to_string()
        } else {
            source_label
        },
    })
}

#[tauri::command]
fn set_window_shell_mode(
    mode: ShellMode,
    pinned: bool,
    window: tauri::WebviewWindow,
    shell: State<'_, WindowShellState>,
) {
    shell.set_mode(&window, mode, pinned);
}

#[tauri::command]
fn mpv_get_status(mpv: State<'_, MpvEngine>) -> MpvEngineStatus {
    mpv.status()
}

#[tauri::command]
async fn mpv_install_engine(mpv: State<'_, MpvEngine>) -> Result<MpvEngineStatus, String> {
    let installed = tauri::async_runtime::spawn_blocking(mpv_ffi::install_managed_libmpv)
        .await
        .map_err(|e| format!("安装 libmpv 内核任务异常: {e}"))??;
    let _ = installed;
    Ok(mpv.status())
}

#[tauri::command]
fn mpv_load_file(
    path: String,
    start_time: Option<f64>,
    volume: f64,
    muted: bool,
    speed: f64,
    hwdec: Option<String>,
    window: tauri::WebviewWindow,
    mpv: State<'_, MpvEngine>,
) -> Result<(), String> {
    mpv.load_file(
        &window,
        &path,
        start_time,
        volume,
        muted,
        speed,
        hwdec.as_deref(),
    )
}

#[tauri::command]
fn mpv_stop(window: tauri::WebviewWindow, mpv: State<'_, MpvEngine>) {
    mpv.stop(&window);
}

#[tauri::command]
fn mpv_set_surface_visible(
    visible: bool,
    window: tauri::WebviewWindow,
    mpv: State<'_, MpvEngine>,
) {
    mpv.set_surface_visible(&window, visible);
}

#[tauri::command]
fn mpv_set_paused(paused: bool, mpv: State<'_, MpvEngine>) -> Result<(), String> {
    mpv.set_paused(paused)
}

#[tauri::command]
fn mpv_seek(seconds: f64, exact: bool, mpv: State<'_, MpvEngine>) -> Result<(), String> {
    mpv.seek(seconds, exact)
}

#[tauri::command]
fn mpv_seek_relative(delta: f64, mpv: State<'_, MpvEngine>) -> Result<(), String> {
    mpv.seek_relative(delta)
}

#[tauri::command]
fn mpv_frame_step(forward: bool, mpv: State<'_, MpvEngine>) -> Result<(), String> {
    mpv.frame_step(forward)
}

#[tauri::command]
fn mpv_set_volume(volume: f64, mpv: State<'_, MpvEngine>) -> Result<(), String> {
    mpv.set_volume(volume)
}

#[tauri::command]
fn mpv_set_mute(muted: bool, mpv: State<'_, MpvEngine>) -> Result<(), String> {
    mpv.set_mute(muted)
}

#[tauri::command]
fn mpv_set_speed(speed: f64, mpv: State<'_, MpvEngine>) -> Result<(), String> {
    mpv.set_speed(speed)
}

#[tauri::command]
fn mpv_set_audio_track(id: Option<i64>, mpv: State<'_, MpvEngine>) -> Result<(), String> {
    mpv.set_audio_track(id)
}

#[tauri::command]
fn mpv_set_audio_delay(seconds: f64, mpv: State<'_, MpvEngine>) -> Result<(), String> {
    mpv.set_audio_delay(seconds)
}

#[tauri::command]
fn mpv_set_subtitle_track(id: Option<i64>, mpv: State<'_, MpvEngine>) -> Result<(), String> {
    mpv.set_subtitle_track(id)
}

#[tauri::command]
fn mpv_add_subtitle_file(path: String, mpv: State<'_, MpvEngine>) -> Result<(), String> {
    mpv.add_subtitle_file(&path)
}

#[tauri::command]
fn mpv_set_subtitle_delay(seconds: f64, mpv: State<'_, MpvEngine>) -> Result<(), String> {
    mpv.set_subtitle_delay(seconds)
}

#[tauri::command]
fn mpv_set_subtitle_scale(scale: f64, mpv: State<'_, MpvEngine>) -> Result<(), String> {
    mpv.set_subtitle_scale(scale)
}

#[tauri::command]
fn mpv_set_subtitle_pos(pos: i64, mpv: State<'_, MpvEngine>) -> Result<(), String> {
    mpv.set_subtitle_pos(pos)
}

#[tauri::command]
fn mpv_set_aspect_mode(mode: String, mpv: State<'_, MpvEngine>) -> Result<(), String> {
    mpv.set_aspect_mode(&mode)
}

#[tauri::command]
fn mpv_set_rotate(degrees: i64, mpv: State<'_, MpvEngine>) -> Result<(), String> {
    mpv.set_rotate(degrees)
}

#[tauri::command]
fn mpv_set_flip(flip_h: bool, flip_v: bool, mpv: State<'_, MpvEngine>) -> Result<(), String> {
    mpv.set_flip(flip_h, flip_v)
}

#[tauri::command]
fn mpv_set_video_eq(eq: VideoEqPayload, mpv: State<'_, MpvEngine>) -> Result<(), String> {
    mpv.set_video_eq(eq)
}

#[tauri::command]
fn mpv_set_hwdec(mode: String, mpv: State<'_, MpvEngine>) -> Result<(), String> {
    mpv.set_hwdec(&mode)
}

#[tauri::command]
fn mpv_set_deinterlace(enabled: bool, mpv: State<'_, MpvEngine>) -> Result<(), String> {
    mpv.set_deinterlace(enabled)
}

#[tauri::command]
fn mpv_set_ab_loop(
    a: Option<f64>,
    b: Option<f64>,
    mpv: State<'_, MpvEngine>,
) -> Result<(), String> {
    mpv.set_ab_loop(a, b)
}

#[tauri::command]
fn mpv_take_screenshot(
    with_subtitles: bool,
    mpv: State<'_, MpvEngine>,
) -> Result<String, String> {
    mpv.take_screenshot(with_subtitles)
}

#[tauri::command]
fn audio_list_devices() -> Vec<AudioOutputDevice> {
    list_output_devices()
}

#[tauri::command]
fn audio_load_file(
    path: String,
    volume: f32,
    muted: bool,
    speed: f64,
    crossfade: bool,
    audio: State<'_, NativeAudioEngine>,
) -> Result<(), String> {
    audio.load_file(path, volume, muted, speed, crossfade)
}

#[tauri::command]
fn audio_set_paused(paused: bool, audio: State<'_, NativeAudioEngine>) -> Result<(), String> {
    audio.set_paused(paused)
}

#[tauri::command]
fn audio_seek(seconds: f64, audio: State<'_, NativeAudioEngine>) -> Result<(), String> {
    audio.seek(seconds)
}

#[tauri::command]
fn audio_stop(audio: State<'_, NativeAudioEngine>) {
    audio.stop();
}

#[tauri::command]
fn audio_set_volume(volume: f32, audio: State<'_, NativeAudioEngine>) -> Result<(), String> {
    audio.set_volume(volume)
}

#[tauri::command]
fn audio_set_mute(muted: bool, audio: State<'_, NativeAudioEngine>) -> Result<(), String> {
    audio.set_mute(muted)
}

#[tauri::command]
fn audio_set_speed(speed: f64, audio: State<'_, NativeAudioEngine>) -> Result<(), String> {
    audio.set_speed(speed)
}

#[tauri::command]
fn audio_update_dsp(
    config: AudioDspConfig,
    audio: State<'_, NativeAudioEngine>,
) -> Result<(), String> {
    audio.update_dsp(config)
}

#[tauri::command]
fn audio_set_output_config(
    config: AudioOutputConfig,
    audio: State<'_, NativeAudioEngine>,
) -> Result<(), String> {
    audio.set_output_config(config)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let registry = MediaRegistry::start()?;
            let shell_state = WindowShellState::new();
            let mpv_engine = MpvEngine::new();
            let audio_engine = NativeAudioEngine::new(app.handle().clone());
            app.manage(registry);
            app.manage(mpv_engine);
            app.manage(audio_engine);
            if let Some(window) = app.get_webview_window("main") {
                shell_state.initialize_as_player(&window);
                let _ = window.show();
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
            app.manage(shell_state);
            Ok(())
        })
        .on_window_event(|window, event| match event {
            WindowEvent::Moved(pos) => {
                if let (Some(shell), Some(wv)) = (
                    window.try_state::<WindowShellState>(),
                    window.app_handle().get_webview_window(window.label()),
                ) {
                    shell.on_window_moved(&wv, *pos);
                }
            }
            WindowEvent::Resized(size) => {
                if let (Some(shell), Some(wv)) = (
                    window.try_state::<WindowShellState>(),
                    window.app_handle().get_webview_window(window.label()),
                ) {
                    shell.on_window_resized(&wv, *size);
                }
            }
            WindowEvent::Destroyed => {
                if let Some(audio) = window.try_state::<NativeAudioEngine>() {
                    audio.shutdown();
                }
                if let Some(mpv) = window.try_state::<MpvEngine>() {
                    mpv.shutdown();
                }
                if let Some(reg) = window.try_state::<MediaRegistry>() {
                    reg.stop_transcode();
                }
            }
            WindowEvent::DragDrop(drop_event) => match drop_event {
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
            },
            _ => {}
        })
        .invoke_handler(tauri::generate_handler![
            register_media_file,
            get_media_artwork_url,
            open_media_paths,
            get_supported_extensions,
            prepare_media_playback,
            stop_active_transcode,
            get_codec_engine_status,
            install_codec_engine,
            load_subtitle_cues,
            inspect_external_subtitle,
            get_bitmap_subtitle_stream_base,
            get_audio_metadata,
            load_external_lyrics,
            lyrics_auto_fetch,
            lyrics_search_online,
            lyrics_apply_online,
            library_get_folders,
            library_add_folder,
            library_remove_folder,
            library_scan,
            library_open_playlist,
            set_window_shell_mode,
            mpv_get_status,
            mpv_install_engine,
            mpv_load_file,
            mpv_stop,
            mpv_set_surface_visible,
            mpv_set_paused,
            mpv_seek,
            mpv_seek_relative,
            mpv_frame_step,
            mpv_set_volume,
            mpv_set_mute,
            mpv_set_speed,
            mpv_set_audio_track,
            mpv_set_audio_delay,
            mpv_set_subtitle_track,
            mpv_add_subtitle_file,
            mpv_set_subtitle_delay,
            mpv_set_subtitle_scale,
            mpv_set_subtitle_pos,
            mpv_set_aspect_mode,
            mpv_set_rotate,
            mpv_set_flip,
            mpv_set_video_eq,
            mpv_set_hwdec,
            mpv_set_deinterlace,
            mpv_set_ab_loop,
            mpv_take_screenshot,
            audio_list_devices,
            audio_load_file,
            audio_set_paused,
            audio_seek,
            audio_stop,
            audio_set_volume,
            audio_set_mute,
            audio_set_speed,
            audio_update_dsp,
            audio_set_output_config
        ])
        .run(tauri::generate_context!())
        .expect("error while running Oublier");
}
