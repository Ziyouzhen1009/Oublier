use std::ffi::CStr;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};

use crate::mpv_ffi::{
    find_libmpv_binary, get_or_load_libmpv, LibMpv, MpvEventEndFile,
    MpvEventProperty, MpvHandle, MPV_END_FILE_REASON_ERROR, MPV_EVENT_END_FILE,
    MPV_EVENT_FILE_LOADED, MPV_EVENT_NONE, MPV_EVENT_PLAYBACK_RESTART, MPV_EVENT_PROPERTY_CHANGE,
    MPV_EVENT_SEEK, MPV_EVENT_SHUTDOWN, MPV_EVENT_START_FILE, MPV_EVENT_VIDEO_RECONFIG,
    MPV_FORMAT_DOUBLE, MPV_FORMAT_FLAG, MPV_FORMAT_INT64, MPV_FORMAT_STRING,
};
use crate::mpv_host::MpvHost;

#[derive(Clone, Copy)]
struct MpvCtxPtr(*mut MpvHandle);

unsafe impl Send for MpvCtxPtr {}
unsafe impl Sync for MpvCtxPtr {}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MpvTrack {
    pub id: i64,
    pub track_type: String,
    pub title: Option<String>,
    pub lang: Option<String>,
    pub codec: Option<String>,
    pub external: bool,
    pub selected: bool,
    pub default_track: bool,
    pub label: String,
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MpvStateSnapshot {
    pub active: bool,
    pub current_time: f64,
    pub duration: f64,
    pub buffered: f64,
    pub paused: bool,
    pub loading: bool,
    pub eof_reached: bool,
    pub volume: f64,
    pub muted: bool,
    pub speed: f64,
    pub ab_loop_a: Option<f64>,
    pub ab_loop_b: Option<f64>,
    pub audio_tracks: Vec<MpvTrack>,
    pub subtitle_tracks: Vec<MpvTrack>,
    pub active_audio_id: Option<i64>,
    pub active_subtitle_id: Option<i64>,
    pub sub_visible: bool,
    pub video_width: i64,
    pub video_height: i64,
    pub fps: f64,
    pub video_codec: Option<String>,
    pub audio_codec: Option<String>,
    pub hwdec_current: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MpvEngineStatus {
    pub available: bool,
    pub dll_path: Option<String>,
    pub api_version: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoEqPayload {
    pub brightness: i64,
    pub contrast: i64,
    pub saturation: i64,
    pub gamma: i64,
}

struct MpvSession {
    lib: &'static LibMpv,
    ctx: MpvCtxPtr,
    shutdown: Arc<AtomicBool>,
    event_thread: Option<JoinHandle<()>>,
    flip_h: bool,
    flip_v: bool,
}

pub struct MpvEngine {
    session: Mutex<Option<MpvSession>>,
}

impl MpvEngine {
    pub fn new() -> Self {
        Self {
            session: Mutex::new(None),
        }
    }

    pub fn status(&self) -> MpvEngineStatus {
        if let Some(path) = find_libmpv_binary() {
            let api_version = get_or_load_libmpv().ok().map(|lib| {
                let raw = unsafe { (lib.client_api_version)() };
                format!("{}.{}", raw >> 16, raw & 0xFFFF)
            });
            MpvEngineStatus {
                available: true,
                dll_path: Some(path.to_string_lossy().to_string()),
                api_version,
            }
        } else {
            MpvEngineStatus {
                available: false,
                dll_path: None,
                api_version: None,
            }
        }
    }

    fn ensure_session(&self, window: &WebviewWindow) -> Result<(), String> {
        let mut guard = self
            .session
            .lock()
            .map_err(|_| "libmpv 状态锁异常".to_string())?;
        if guard.is_some() {
            return Ok(());
        }

        let lib = get_or_load_libmpv()?;

        // Create (or retrieve) the Win32 video host window on the main UI thread
        let video_hwnd = create_host_on_ui_thread(window)?;

        // Try `vo=gpu-next` first (best HDR / libplacebo / D3D11 quality), fall back to `vo=gpu`
        let ctx = init_mpv_handle(lib, video_hwnd, "gpu-next")
            .or_else(|_| init_mpv_handle(lib, video_hwnd, "gpu"))?;

        let shutdown = Arc::new(AtomicBool::new(false));
        let shutdown_clone = Arc::clone(&shutdown);
        let app_handle = window.app_handle().clone();
        let ctx_ptr = MpvCtxPtr(ctx);

        let event_thread = thread::Builder::new()
            .name("oublier-mpv-events".to_string())
            .spawn(move || {
                run_mpv_event_loop(lib, ctx_ptr, shutdown_clone, app_handle);
            })
            .map_err(|e| format!("无法启动 mpv 事件线程: {e}"))?;

        *guard = Some(MpvSession {
            lib,
            ctx: ctx_ptr,
            shutdown,
            event_thread: Some(event_thread),
            flip_h: false,
            flip_v: false,
        });

        Ok(())
    }

    fn with_session<T>(
        &self,
        f: impl FnOnce(&mut MpvSession) -> Result<T, String>,
    ) -> Result<T, String> {
        let mut guard = self
            .session
            .lock()
            .map_err(|_| "libmpv 状态锁异常".to_string())?;
        let session = guard
            .as_mut()
            .ok_or_else(|| "libmpv 内核尚未初始化".to_string())?;
        f(session)
    }

    pub fn load_file(
        &self,
        window: &WebviewWindow,
        path: &str,
        start_time: Option<f64>,
        volume: f64,
        muted: bool,
        speed: f64,
        hwdec: Option<&str>,
    ) -> Result<(), String> {
        self.ensure_session(window)?;

        // Show and sync the native video surface right behind the player window
        sync_host_visibility_on_ui_thread(window, true);

        self.with_session(|s| {
            if let Some(hw) = hwdec {
                let _ = s.lib.set_prop_str(s.ctx.0, "hwdec", hw);
            }
            let _ = s.lib.set_prop_f64(s.ctx.0, "volume", volume.clamp(0.0, 150.0));
            let _ = s.lib.set_prop_flag(s.ctx.0, "mute", muted);
            let _ = s.lib.set_prop_f64(s.ctx.0, "speed", speed.clamp(0.25, 4.0));
            let _ = s.lib.set_prop_str(s.ctx.0, "ab-loop-a", "no");
            let _ = s.lib.set_prop_str(s.ctx.0, "ab-loop-b", "no");

            if let Some(t) = start_time {
                if t > 0.5 {
                    let start_str = format!("{t:.2}");
                    let _ = s.lib.set_prop_str(s.ctx.0, "start", &start_str);
                } else {
                    let _ = s.lib.set_prop_str(s.ctx.0, "start", "none");
                }
            } else {
                let _ = s.lib.set_prop_str(s.ctx.0, "start", "none");
            }

            let _ = s.lib.set_prop_flag(s.ctx.0, "pause", false);
            s.lib.run_command(s.ctx.0, &["loadfile", path, "replace"])
        })
    }

    pub fn stop(&self, window: &WebviewWindow) {
        if let Ok(mut guard) = self.session.lock() {
            if let Some(s) = guard.as_mut() {
                let _ = s.lib.set_prop_str(s.ctx.0, "ab-loop-a", "no");
                let _ = s.lib.set_prop_str(s.ctx.0, "ab-loop-b", "no");
                let _ = s.lib.run_command(s.ctx.0, &["stop"]);
            }
        }
        sync_host_visibility_on_ui_thread(window, false);
    }

    pub fn set_surface_visible(&self, window: &WebviewWindow, visible: bool) {
        sync_host_visibility_on_ui_thread(window, visible);
    }

    pub fn set_paused(&self, paused: bool) -> Result<(), String> {
        self.with_session(|s| s.lib.set_prop_flag(s.ctx.0, "pause", paused))
    }

    pub fn seek(&self, seconds: f64, exact: bool) -> Result<(), String> {
        let sec = format!("{:.3}", seconds.max(0.0));
        let mode = if exact {
            "absolute+exact"
        } else {
            "absolute+keyframes"
        };
        self.with_session(|s| s.lib.run_command(s.ctx.0, &["seek", &sec, mode]))
    }

    pub fn seek_relative(&self, delta: f64) -> Result<(), String> {
        let sec = format!("{:.3}", delta);
        self.with_session(|s| s.lib.run_command(s.ctx.0, &["seek", &sec, "relative+exact"]))
    }

    pub fn frame_step(&self, forward: bool) -> Result<(), String> {
        let cmd = if forward {
            "frame-step"
        } else {
            "frame-back-step"
        };
        self.with_session(|s| s.lib.run_command(s.ctx.0, &[cmd]))
    }

    pub fn set_volume(&self, volume_0_to_150: f64) -> Result<(), String> {
        self.with_session(|s| {
            s.lib
                .set_prop_f64(s.ctx.0, "volume", volume_0_to_150.clamp(0.0, 150.0))
        })
    }

    pub fn set_mute(&self, muted: bool) -> Result<(), String> {
        self.with_session(|s| s.lib.set_prop_flag(s.ctx.0, "mute", muted))
    }

    pub fn set_speed(&self, speed: f64) -> Result<(), String> {
        self.with_session(|s| s.lib.set_prop_f64(s.ctx.0, "speed", speed.clamp(0.25, 4.0)))
    }

    pub fn set_audio_track(&self, id: Option<i64>) -> Result<(), String> {
        let val = match id {
            Some(v) if v > 0 => v.to_string(),
            _ => "no".to_string(),
        };
        self.with_session(|s| s.lib.set_prop_str(s.ctx.0, "aid", &val))
    }

    pub fn set_audio_delay(&self, seconds: f64) -> Result<(), String> {
        self.with_session(|s| {
            s.lib
                .set_prop_f64(s.ctx.0, "audio-delay", seconds.clamp(-10.0, 10.0))
        })
    }

    pub fn set_subtitle_track(&self, id: Option<i64>) -> Result<(), String> {
        self.with_session(|s| match id {
            Some(v) if v > 0 => {
                let _ = s.lib.set_prop_flag(s.ctx.0, "sub-visibility", true);
                s.lib.set_prop_str(s.ctx.0, "sid", &v.to_string())
            }
            _ => s.lib.set_prop_str(s.ctx.0, "sid", "no"),
        })
    }

    pub fn add_subtitle_file(&self, path: &str) -> Result<(), String> {
        self.with_session(|s| {
            let _ = s.lib.set_prop_flag(s.ctx.0, "sub-visibility", true);
            s.lib.run_command(s.ctx.0, &["sub-add", path, "select"])
        })
    }

    pub fn set_subtitle_delay(&self, seconds: f64) -> Result<(), String> {
        self.with_session(|s| {
            s.lib
                .set_prop_f64(s.ctx.0, "sub-delay", seconds.clamp(-60.0, 60.0))
        })
    }

    pub fn set_subtitle_scale(&self, scale: f64) -> Result<(), String> {
        self.with_session(|s| {
            s.lib
                .set_prop_f64(s.ctx.0, "sub-scale", scale.clamp(0.4, 2.5))
        })
    }

    pub fn set_subtitle_pos(&self, pos_0_to_100: i64) -> Result<(), String> {
        self.with_session(|s| {
            s.lib
                .set_prop_i64(s.ctx.0, "sub-pos", pos_0_to_100.clamp(10, 100))
        })
    }

    pub fn set_aspect_mode(&self, mode: &str) -> Result<(), String> {
        self.with_session(|s| match mode {
            "fill" => {
                let _ = s.lib.set_prop_str(s.ctx.0, "video-aspect-override", "-1");
                s.lib.set_prop_f64(s.ctx.0, "panscan", 1.0)
            }
            "16:9" | "4:3" | "21:9" | "1:1" => {
                let _ = s.lib.set_prop_f64(s.ctx.0, "panscan", 0.0);
                s.lib.set_prop_str(s.ctx.0, "video-aspect-override", mode)
            }
            _ => {
                let _ = s.lib.set_prop_f64(s.ctx.0, "panscan", 0.0);
                s.lib.set_prop_str(s.ctx.0, "video-aspect-override", "-1")
            }
        })
    }

    pub fn set_rotate(&self, degrees: i64) -> Result<(), String> {
        let norm = ((degrees % 360) + 360) % 360;
        self.with_session(|s| s.lib.set_prop_i64(s.ctx.0, "video-rotate", norm))
    }

    pub fn set_flip(&self, flip_h: bool, flip_v: bool) -> Result<(), String> {
        self.with_session(|s| {
            s.flip_h = flip_h;
            s.flip_v = flip_v;
            let mut filters = Vec::new();
            if flip_h {
                filters.push("hflip");
            }
            if flip_v {
                filters.push("vflip");
            }
            let vf = filters.join(",");
            s.lib.set_prop_str(s.ctx.0, "vf", &vf)
        })
    }

    pub fn set_video_eq(&self, eq: VideoEqPayload) -> Result<(), String> {
        self.with_session(|s| {
            let _ = s
                .lib
                .set_prop_i64(s.ctx.0, "brightness", eq.brightness.clamp(-100, 100));
            let _ = s
                .lib
                .set_prop_i64(s.ctx.0, "contrast", eq.contrast.clamp(-100, 100));
            let _ = s
                .lib
                .set_prop_i64(s.ctx.0, "saturation", eq.saturation.clamp(-100, 100));
            s.lib
                .set_prop_i64(s.ctx.0, "gamma", eq.gamma.clamp(-100, 100))
        })
    }

    pub fn set_hwdec(&self, mode: &str) -> Result<(), String> {
        let valid = match mode {
            "auto-safe" | "d3d11va" | "d3d11va-copy" | "no" => mode,
            _ => "auto-safe",
        };
        self.with_session(|s| s.lib.set_prop_str(s.ctx.0, "hwdec", valid))
    }

    pub fn set_deinterlace(&self, enabled: bool) -> Result<(), String> {
        self.with_session(|s| s.lib.set_prop_flag(s.ctx.0, "deinterlace", enabled))
    }

    pub fn set_ab_loop(&self, a: Option<f64>, b: Option<f64>) -> Result<(), String> {
        self.with_session(|s| {
            match a {
                Some(val) if val >= 0.0 => {
                    s.lib.set_prop_f64(s.ctx.0, "ab-loop-a", val)?;
                }
                _ => {
                    let _ = s.lib.set_prop_str(s.ctx.0, "ab-loop-a", "no");
                }
            }
            match b {
                Some(val) if val >= 0.0 => {
                    s.lib.set_prop_f64(s.ctx.0, "ab-loop-b", val)?;
                }
                _ => {
                    let _ = s.lib.set_prop_str(s.ctx.0, "ab-loop-b", "no");
                }
            }
            Ok(())
        })
    }

    pub fn take_screenshot(&self, with_subtitles: bool) -> Result<String, String> {
        let dir = screenshots_dir();
        let _ = std::fs::create_dir_all(&dir);
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
        let file_path = dir.join(format!("Oublier-{stamp}.png"));
        let path_str = file_path.to_string_lossy().to_string();
        let flags = if with_subtitles { "subtitles" } else { "video" };

        self.with_session(|s| {
            s.lib
                .run_command(s.ctx.0, &["screenshot-to-file", &path_str, flags])
        })?;

        Ok(path_str)
    }

    pub fn shutdown(&self) {
        let taken = self.session.lock().ok().and_then(|mut g| g.take());
        if let Some(mut s) = taken {
            s.shutdown.store(true, Ordering::Release);
            unsafe {
                (s.lib.wakeup)(s.ctx.0);
                let _ = s.lib.run_command(s.ctx.0, &["quit"]);
            }
            if let Some(handle) = s.event_thread.take() {
                let _ = handle.join();
            }
            unsafe {
                (s.lib.terminate_destroy)(s.ctx.0);
            }
        }
        MpvHost::destroy();
    }
}

fn screenshots_dir() -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        if let Some(profile) = std::env::var_os("USERPROFILE") {
            return PathBuf::from(profile).join("Pictures").join("Oublier");
        }
    }
    std::env::temp_dir().join("Oublier-Screenshots")
}

fn create_host_on_ui_thread(window: &WebviewWindow) -> Result<isize, String> {
    let existing = MpvHost::video_hwnd();
    if existing != 0 {
        return Ok(existing);
    }

    #[cfg(target_os = "windows")]
    let main_hwnd = window
        .hwnd()
        .map_err(|e| format!("无法获取主窗口句柄: {e}"))?
        .0 as isize;

    #[cfg(not(target_os = "windows"))]
    let main_hwnd: isize = 0;

    let (tx, rx) = mpsc::channel::<Result<isize, String>>();
    window
        .run_on_main_thread(move || {
            let res = MpvHost::ensure_created(main_hwnd);
            let _ = tx.send(res);
        })
        .map_err(|e| format!("无法调度主线程创建视频宿主: {e}"))?;

    rx.recv_timeout(Duration::from_secs(5))
        .map_err(|_| "创建视频宿主窗口超时".to_string())?
}

fn sync_host_visibility_on_ui_thread(window: &WebviewWindow, visible: bool) {
    let _ = window.run_on_main_thread(move || {
        MpvHost::set_visible(visible);
    });
}

fn init_mpv_handle(lib: &'static LibMpv, wid: isize, vo: &str) -> Result<*mut MpvHandle, String> {
    let ctx = unsafe { (lib.create)() };
    if ctx.is_null() {
        return Err("mpv_create 返回空指针".to_string());
    }

    let _ = lib.set_opt_i64(ctx, "wid", wid as i64);
    let _ = lib.set_opt_str(ctx, "vo", vo);
    let _ = lib.set_opt_str(ctx, "gpu-api", "d3d11");
    let _ = lib.set_opt_str(ctx, "gpu-context", "d3d11");
    let _ = lib.set_opt_str(ctx, "hwdec", "auto-safe");
    let _ = lib.set_opt_str(ctx, "keep-open", "yes");
    let _ = lib.set_opt_str(ctx, "idle", "yes");
    let _ = lib.set_opt_str(ctx, "osc", "no");
    let _ = lib.set_opt_str(ctx, "osd-level", "0");
    let _ = lib.set_opt_str(ctx, "input-default-bindings", "no");
    let _ = lib.set_opt_str(ctx, "input-vo-keyboard", "no");
    let _ = lib.set_opt_str(ctx, "cursor-autohide", "no");
    let _ = lib.set_opt_str(ctx, "sub-auto", "fuzzy");
    let _ = lib.set_opt_str(ctx, "sub-font", "Microsoft YaHei UI");
    let _ = lib.set_opt_str(ctx, "sub-font-size", "44");
    let _ = lib.set_opt_str(ctx, "sub-border-size", "2.4");
    let _ = lib.set_opt_str(ctx, "sub-border-color", "#D0000000");
    let _ = lib.set_opt_str(ctx, "sub-shadow-offset", "1.2");
    let _ = lib.set_opt_str(ctx, "sub-shadow-color", "#88000000");
    let _ = lib.set_opt_str(ctx, "sub-margin-y", "48");
    let _ = lib.set_opt_str(ctx, "sub-ass-override", "no");
    let _ = lib.set_opt_str(ctx, "audio-pitch-correction", "yes");
    let _ = lib.set_opt_str(ctx, "volume-max", "150");
    let _ = lib.set_opt_str(ctx, "hr-seek", "yes");
    let _ = lib.set_opt_str(ctx, "demuxer-max-bytes", "150MiB");
    let _ = lib.set_opt_str(ctx, "demuxer-max-back-bytes", "75MiB");
    let _ = lib.set_opt_str(ctx, "screenshot-format", "png");
    let _ = lib.set_opt_str(
        ctx,
        "screenshot-directory",
        &screenshots_dir().to_string_lossy(),
    );

    let rc = unsafe { (lib.initialize)(ctx) };
    if rc < 0 {
        let msg = lib.err_str(rc);
        unsafe { (lib.terminate_destroy)(ctx) };
        return Err(format!("mpv_initialize ({vo}) 失败: {msg}"));
    }

    // Observe properties for real-time reactive HUD sync
    lib.observe(ctx, 1, "time-pos", MPV_FORMAT_DOUBLE);
    lib.observe(ctx, 2, "duration", MPV_FORMAT_DOUBLE);
    lib.observe(ctx, 3, "demuxer-cache-time", MPV_FORMAT_DOUBLE);
    lib.observe(ctx, 4, "pause", MPV_FORMAT_FLAG);
    lib.observe(ctx, 5, "eof-reached", MPV_FORMAT_FLAG);
    lib.observe(ctx, 6, "core-idle", MPV_FORMAT_FLAG);
    lib.observe(ctx, 7, "paused-for-cache", MPV_FORMAT_FLAG);
    lib.observe(ctx, 8, "volume", MPV_FORMAT_DOUBLE);
    lib.observe(ctx, 9, "mute", MPV_FORMAT_FLAG);
    lib.observe(ctx, 10, "speed", MPV_FORMAT_DOUBLE);
    lib.observe(ctx, 11, "aid", MPV_FORMAT_STRING);
    lib.observe(ctx, 12, "sid", MPV_FORMAT_STRING);
    lib.observe(ctx, 13, "sub-visibility", MPV_FORMAT_FLAG);
    lib.observe(ctx, 14, "ab-loop-a", MPV_FORMAT_STRING);
    lib.observe(ctx, 15, "ab-loop-b", MPV_FORMAT_STRING);
    lib.observe(ctx, 16, "hwdec-current", MPV_FORMAT_STRING);
    lib.observe(ctx, 17, "video-codec", MPV_FORMAT_STRING);
    lib.observe(ctx, 18, "audio-codec-name", MPV_FORMAT_STRING);
    lib.observe(ctx, 19, "video-params/w", MPV_FORMAT_INT64);
    lib.observe(ctx, 20, "video-params/h", MPV_FORMAT_INT64);
    lib.observe(ctx, 21, "container-fps", MPV_FORMAT_DOUBLE);
    lib.observe(ctx, 22, "track-list/count", MPV_FORMAT_INT64);

    Ok(ctx)
}

fn run_mpv_event_loop(
    lib: &'static LibMpv,
    ctx: MpvCtxPtr,
    shutdown: Arc<AtomicBool>,
    app: AppHandle,
) {
    let mut state = MpvStateSnapshot {
        volume: 85.0,
        speed: 1.0,
        sub_visible: true,
        ..Default::default()
    };

    let mut last_time_emit = Instant::now() - Duration::from_secs(1);
    let mut dirty_time = false;
    let mut prev_eof = false;

    while !shutdown.load(Ordering::Acquire) {
        let ev_ptr = unsafe { (lib.wait_event)(ctx.0, 0.05) };
        if ev_ptr.is_null() {
            continue;
        }
        let ev = unsafe { &*ev_ptr };
        let mut emit_immediately = false;

        match ev.event_id {
            MPV_EVENT_SHUTDOWN => break,
            MPV_EVENT_NONE => {
                if dirty_time && last_time_emit.elapsed() >= Duration::from_millis(33) {
                    let _ = app.emit("oublier://mpv-state", &state);
                    last_time_emit = Instant::now();
                    dirty_time = false;
                }
                continue;
            }
            MPV_EVENT_START_FILE => {
                state.active = true;
                state.loading = true;
                state.eof_reached = false;
                prev_eof = false;
                emit_immediately = true;
            }
            MPV_EVENT_FILE_LOADED | MPV_EVENT_VIDEO_RECONFIG => {
                state.active = true;
                state.loading = false;
                refresh_tracks_and_meta(lib, ctx.0, &mut state);
                emit_immediately = true;
            }
            MPV_EVENT_SEEK => {
                state.loading = true;
                emit_immediately = true;
            }
            MPV_EVENT_PLAYBACK_RESTART => {
                state.loading = false;
                if let Some(pos) = lib.get_prop_f64(ctx.0, "time-pos") {
                    state.current_time = pos.max(0.0);
                }
                emit_immediately = true;
            }
            MPV_EVENT_END_FILE => {
                state.loading = false;
                if !ev.data.is_null() {
                    let end = unsafe { &*(ev.data as *const MpvEventEndFile) };
                    if end.reason == MPV_END_FILE_REASON_ERROR {
                        let msg = lib.err_str(end.error);
                        let _ = app.emit(
                            "oublier://mpv-error",
                            format!("libmpv 无法加载该视频（{msg}）"),
                        );
                    }
                }
                emit_immediately = true;
            }
            MPV_EVENT_PROPERTY_CHANGE => {
                if !ev.data.is_null() {
                    let prop = unsafe { &*(ev.data as *const MpvEventProperty) };
                    if !prop.name.is_null() {
                        let name = unsafe { CStr::from_ptr(prop.name) }.to_string_lossy();
                        let immediate = apply_property_update(
                            lib,
                            ctx.0,
                            &name,
                            prop.format,
                            prop.data,
                            &mut state,
                        );
                        if immediate {
                            emit_immediately = true;
                        } else {
                            dirty_time = true;
                        }
                    }
                }
            }
            _ => {}
        }

        // Detect rising edge of eof-reached (keep-open=yes holds last frame and flips eof-reached)
        if state.eof_reached && !prev_eof {
            prev_eof = true;
            let _ = app.emit("oublier://mpv-eof", ());
        } else if !state.eof_reached {
            prev_eof = false;
        }

        if emit_immediately
            || (dirty_time && last_time_emit.elapsed() >= Duration::from_millis(33))
        {
            let _ = app.emit("oublier://mpv-state", &state);
            last_time_emit = Instant::now();
            dirty_time = false;
        }
    }
}

fn apply_property_update(
    lib: &'static LibMpv,
    ctx: *mut MpvHandle,
    name: &str,
    format: i32,
    data: *mut std::ffi::c_void,
    state: &mut MpvStateSnapshot,
) -> bool {
    let read_f64 = || -> Option<f64> {
        if format == MPV_FORMAT_DOUBLE && !data.is_null() {
            Some(unsafe { *(data as *const f64) })
        } else {
            None
        }
    };
    let read_i64 = || -> Option<i64> {
        if format == MPV_FORMAT_INT64 && !data.is_null() {
            Some(unsafe { *(data as *const i64) })
        } else {
            None
        }
    };
    let read_flag = || -> Option<bool> {
        if format == MPV_FORMAT_FLAG && !data.is_null() {
            Some(unsafe { *(data as *const i32) } != 0)
        } else {
            None
        }
    };
    let read_str = || -> Option<String> {
        if format == MPV_FORMAT_STRING && !data.is_null() {
            let ptr = unsafe { *(data as *const *const std::ffi::c_char) };
            if !ptr.is_null() {
                return Some(unsafe { CStr::from_ptr(ptr) }.to_string_lossy().into_owned());
            }
        }
        None
    };

    match name {
        "time-pos" => {
            if let Some(v) = read_f64() {
                state.current_time = v.max(0.0);
            }
            false
        }
        "demuxer-cache-time" => {
            if let Some(v) = read_f64() {
                state.buffered = v.max(0.0);
            }
            false
        }
        "duration" => {
            if let Some(v) = read_f64() {
                state.duration = v.max(0.0);
            }
            true
        }
        "pause" => {
            if let Some(v) = read_flag() {
                state.paused = v;
            }
            true
        }
        "eof-reached" => {
            if let Some(v) = read_flag() {
                state.eof_reached = v;
            }
            true
        }
        "paused-for-cache" => {
            if let Some(v) = read_flag() {
                state.loading = v;
            }
            true
        }
        "volume" => {
            if let Some(v) = read_f64() {
                state.volume = v;
            }
            true
        }
        "mute" => {
            if let Some(v) = read_flag() {
                state.muted = v;
            }
            true
        }
        "speed" => {
            if let Some(v) = read_f64() {
                state.speed = v;
            }
            true
        }
        "aid" => {
            state.active_audio_id = read_str().and_then(|s| s.parse::<i64>().ok());
            true
        }
        "sid" => {
            state.active_subtitle_id = read_str().and_then(|s| s.parse::<i64>().ok());
            true
        }
        "sub-visibility" => {
            if let Some(v) = read_flag() {
                state.sub_visible = v;
            }
            true
        }
        "ab-loop-a" => {
            state.ab_loop_a = read_str().and_then(|s| s.parse::<f64>().ok());
            true
        }
        "ab-loop-b" => {
            state.ab_loop_b = read_str().and_then(|s| s.parse::<f64>().ok());
            true
        }
        "hwdec-current" => {
            state.hwdec_current = read_str().filter(|s| !s.is_empty() && s != "no");
            true
        }
        "video-codec" => {
            state.video_codec = read_str().filter(|s| !s.is_empty());
            true
        }
        "audio-codec-name" => {
            state.audio_codec = read_str().filter(|s| !s.is_empty());
            true
        }
        "video-params/w" => {
            if let Some(v) = read_i64() {
                state.video_width = v;
            }
            true
        }
        "video-params/h" => {
            if let Some(v) = read_i64() {
                state.video_height = v;
            }
            true
        }
        "container-fps" => {
            if let Some(v) = read_f64() {
                state.fps = v;
            }
            true
        }
        "track-list/count" => {
            refresh_tracks_and_meta(lib, ctx, state);
            true
        }
        _ => false,
    }
}

#[derive(Debug, Deserialize)]
struct RawMpvTrack {
    id: i64,
    #[serde(rename = "type")]
    track_type: String,
    title: Option<String>,
    lang: Option<String>,
    codec: Option<String>,
    #[serde(default)]
    external: bool,
    #[serde(default)]
    selected: bool,
    #[serde(default, rename = "default")]
    default_track: bool,
    #[serde(rename = "external-filename")]
    external_filename: Option<String>,
}

fn refresh_tracks_and_meta(lib: &'static LibMpv, ctx: *mut MpvHandle, state: &mut MpvStateSnapshot) {
    if let Some(dur) = lib.get_prop_f64(ctx, "duration") {
        state.duration = dur.max(0.0);
    }
    if let Some(w) = lib.get_prop_i64(ctx, "video-params/w") {
        state.video_width = w;
    }
    if let Some(h) = lib.get_prop_i64(ctx, "video-params/h") {
        state.video_height = h;
    }
    if let Some(fps) = lib.get_prop_f64(ctx, "container-fps") {
        state.fps = fps;
    }
    state.hwdec_current = lib
        .get_prop_str(ctx, "hwdec-current")
        .filter(|s| !s.is_empty() && s != "no");
    state.video_codec = lib
        .get_prop_str(ctx, "video-codec")
        .filter(|s| !s.is_empty());
    state.audio_codec = lib
        .get_prop_str(ctx, "audio-codec-name")
        .filter(|s| !s.is_empty());
    state.active_audio_id = lib
        .get_prop_str(ctx, "aid")
        .and_then(|s| s.parse::<i64>().ok());
    state.active_subtitle_id = lib
        .get_prop_str(ctx, "sid")
        .and_then(|s| s.parse::<i64>().ok());
    state.sub_visible = lib.get_prop_flag(ctx, "sub-visibility").unwrap_or(true);

    let Some(raw_json) = lib.get_prop_str(ctx, "track-list") else {
        return;
    };
    let Ok(raw_tracks) = serde_json::from_str::<Vec<RawMpvTrack>>(&raw_json) else {
        return;
    };

    let mut audio = Vec::new();
    let mut subs = Vec::new();

    for t in raw_tracks {
        let label = format_track_label(&t);
        let item = MpvTrack {
            id: t.id,
            track_type: t.track_type.clone(),
            title: t.title,
            lang: t.lang,
            codec: t.codec,
            external: t.external,
            selected: t.selected,
            default_track: t.default_track,
            label,
        };
        if item.track_type == "audio" {
            if item.selected {
                state.active_audio_id = Some(item.id);
            }
            audio.push(item);
        } else if item.track_type == "sub" {
            if item.selected {
                state.active_subtitle_id = Some(item.id);
            }
            subs.push(item);
        }
    }

    state.audio_tracks = audio;
    state.subtitle_tracks = subs;
}

fn format_track_label(t: &RawMpvTrack) -> String {
    let lang_cn = t.lang.as_deref().map(pretty_lang).unwrap_or_default();
    let title = t
        .title
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToString::to_string)
        .or_else(|| {
            t.external_filename.as_deref().and_then(|p| {
                std::path::Path::new(p)
                    .file_name()
                    .and_then(|n| n.to_str())
                    .map(ToString::to_string)
            })
        });

    let mut parts: Vec<String> = Vec::new();
    if let Some(tt) = title {
        parts.push(tt);
    }
    if !lang_cn.is_empty()
        && !parts
            .iter()
            .any(|p| p.to_lowercase().contains(&lang_cn.to_lowercase()))
    {
        parts.push(lang_cn);
    }
    if parts.is_empty() {
        let prefix = if t.track_type == "audio" {
            "音轨"
        } else {
            "字幕"
        };
        parts.push(format!("{prefix} #{}", t.id));
    }
    if let Some(codec) = t.codec.as_deref().filter(|c| !c.is_empty()) {
        let lower = codec.to_lowercase();
        let short = match lower.as_str() {
            "subrip" | "srt" => "SRT",
            "ass" | "ssa" => "ASS",
            "hdmv_pgs_subtitle" => "PGS",
            "dvd_subtitle" => "VobSub",
            "webvtt" => "VTT",
            "aac" => "AAC",
            "ac3" => "AC-3",
            "eac3" => "E-AC-3",
            "dts" => "DTS",
            "truehd" => "TrueHD",
            "flac" => "FLAC",
            "opus" => "Opus",
            other => other,
        };
        parts.push(short.to_uppercase());
    }
    if t.external {
        parts.push("外挂".to_string());
    }
    parts.join(" · ")
}

fn pretty_lang(code: &str) -> String {
    match code.to_lowercase().as_str() {
        "zh" | "zho" | "chi" | "zh-cn" | "zh-hans" | "chs" => "简体中文".to_string(),
        "zh-tw" | "zh-hk" | "zh-hant" | "cht" => "繁体中文".to_string(),
        "en" | "eng" => "英语".to_string(),
        "ja" | "jpn" => "日语".to_string(),
        "ko" | "kor" => "韩语".to_string(),
        "fr" | "fre" | "fra" => "法语".to_string(),
        "de" | "ger" | "deu" => "德语".to_string(),
        "es" | "spa" => "西班牙语".to_string(),
        "ru" | "rus" => "俄语".to_string(),
        "und" => String::new(),
        other => other.to_uppercase(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn loads_installed_libmpv_and_reads_api_version() {
        let Some(dll) = find_libmpv_binary() else {
            return;
        };
        assert!(dll.is_file());
        let lib = get_or_load_libmpv().expect("load libmpv-2.dll");
        let ver = unsafe { (lib.client_api_version)() };
        assert!(ver >= (2 << 16), "expected libmpv API >= 2.0, got {ver:#x}");
    }
}
