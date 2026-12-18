use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{LogicalSize, PhysicalPosition, PhysicalSize, Position, Size, WebviewWindow};

pub const WIDGET_WIDTH: f64 = 176.0;
pub const WIDGET_HEIGHT: f64 = 212.0;
const WIDGET_RIGHT_MARGIN_LOGICAL: f64 = 26.0;

pub const DEFAULT_PLAYER_WIDTH: f64 = 1180.0;
pub const DEFAULT_PLAYER_HEIGHT: f64 = 740.0;
const PLAYER_MIN_WIDTH: f64 = 680.0;
const PLAYER_MIN_HEIGHT: f64 = 460.0;

pub const DEFAULT_PIP_WIDTH: f64 = 480.0;
pub const DEFAULT_PIP_HEIGHT: f64 = 270.0;
const PIP_MIN_WIDTH: f64 = 320.0;
const PIP_MIN_HEIGHT: f64 = 180.0;
const PIP_MARGIN_LOGICAL: f64 = 24.0;

pub const AUDIO_MINI_WIDTH: f64 = 408.0;
pub const AUDIO_MINI_HEIGHT: f64 = 128.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ShellMode {
    Widget,
    Player,
    Pip,
    AudioMini,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct PersistedWidgetPos {
    x: i32,
    y: i32,
}

struct ShellInner {
    mode: ShellMode,
    widget_pos: Option<(i32, i32)>,
    audio_mini_pos: Option<(i32, i32)>,
    player_size: (f64, f64),
    suppress_tracking: bool,
}

pub struct WindowShellState {
    inner: Mutex<ShellInner>,
}

impl WindowShellState {
    pub fn new() -> Self {
        let saved_pos = load_persisted_widget_pos();
        Self {
            inner: Mutex::new(ShellInner {
                mode: ShellMode::Player,
                widget_pos: saved_pos,
                audio_mini_pos: None,
                player_size: (DEFAULT_PLAYER_WIDTH, DEFAULT_PLAYER_HEIGHT),
                suppress_tracking: false,
            }),
        }
    }

    pub fn initialize_as_player(&self, window: &WebviewWindow) {
        self.apply_player_mode(window, false, true);
    }

    pub fn set_mode(&self, window: &WebviewWindow, mode: ShellMode, player_pinned: bool) {
        match mode {
            ShellMode::Widget => self.apply_widget_mode(window, false),
            ShellMode::Player => self.apply_player_mode(window, player_pinned, false),
            ShellMode::Pip => self.apply_pip_mode(window),
            ShellMode::AudioMini => self.apply_audio_mini_mode(window),
        }
    }

    pub fn on_window_moved(&self, window: &WebviewWindow, pos: PhysicalPosition<i32>) {
        let Ok(mut guard) = self.inner.lock() else {
            return;
        };
        if guard.suppress_tracking {
            return;
        }
        // Ignore minimized/off-screen Win32 sentinel coordinates like (-32000, -32000)
        if pos.x <= -10000 || pos.y <= -10000 {
            return;
        }
        if window.is_minimized().unwrap_or(false) {
            return;
        }
        match guard.mode {
            ShellMode::Widget => {
                guard.widget_pos = Some((pos.x, pos.y));
                save_persisted_widget_pos(pos.x, pos.y);
            }
            ShellMode::AudioMini => {
                guard.audio_mini_pos = Some((pos.x, pos.y));
            }
            _ => {}
        }
    }

    pub fn on_window_resized(&self, window: &WebviewWindow, size: PhysicalSize<u32>) {
        let Ok(mut guard) = self.inner.lock() else {
            return;
        };
        if guard.suppress_tracking || guard.mode != ShellMode::Player {
            return;
        }
        if window.is_minimized().unwrap_or(false)
            || window.is_maximized().unwrap_or(false)
            || window.is_fullscreen().unwrap_or(false)
        {
            return;
        }
        let scale = window.scale_factor().unwrap_or(1.0).max(0.5);
        let logical_w = (size.width as f64) / scale;
        let logical_h = (size.height as f64) / scale;
        if logical_w >= PLAYER_MIN_WIDTH && logical_h >= PLAYER_MIN_HEIGHT {
            guard.player_size = (logical_w, logical_h);
        }
    }

    fn apply_widget_mode(&self, window: &WebviewWindow, is_initial: bool) {
        let saved_pos = {
            let Ok(mut guard) = self.inner.lock() else {
                return;
            };
            // Snapshot player size before collapsing back into the floating sprite
            if !is_initial
                && guard.mode == ShellMode::Player
                && !window.is_maximized().unwrap_or(false)
                && !window.is_fullscreen().unwrap_or(false)
                && !window.is_minimized().unwrap_or(false)
            {
                if let Ok(outer) = window.inner_size() {
                    let scale = window.scale_factor().unwrap_or(1.0).max(0.5);
                    let lw = (outer.width as f64) / scale;
                    let lh = (outer.height as f64) / scale;
                    if lw >= PLAYER_MIN_WIDTH && lh >= PLAYER_MIN_HEIGHT {
                        guard.player_size = (lw, lh);
                    }
                }
            }
            if guard.mode == ShellMode::AudioMini {
                if let Ok(pos) = window.outer_position() {
                    if pos.x > -10000 && pos.y > -10000 {
                        let scale = window.scale_factor().unwrap_or(1.0).max(0.5);
                        let morph_x = pos.x - (24.0 * scale).round() as i32;
                        let morph_y = pos.y - (26.0 * scale).round() as i32;
                        guard.widget_pos = Some((morph_x, morph_y));
                        save_persisted_widget_pos(morph_x, morph_y);
                    }
                }
            }
            guard.suppress_tracking = true;
            guard.mode = ShellMode::Widget;
            guard.widget_pos
        };

        if window.is_fullscreen().unwrap_or(false) {
            let _ = window.set_fullscreen(false);
        }
        if window.is_maximized().unwrap_or(false) {
            let _ = window.unmaximize();
        }

        let _ = window.set_min_size(None::<Size>);
        let _ = window.set_resizable(false);
        let _ = window.set_shadow(false);
        let _ = window.set_always_on_top(true);

        crate::mpv_host::MpvHost::set_visible(false);

        #[cfg(target_os = "windows")]
        configure_windows_dwm_surface(window, true);

        let _ = window.set_size(Size::Logical(LogicalSize::new(WIDGET_WIDTH, WIDGET_HEIGHT)));

        let target_pos = resolve_widget_position(window, saved_pos);
        let _ = window.set_position(Position::Physical(target_pos));

        if let Ok(mut guard) = self.inner.lock() {
            guard.widget_pos = Some((target_pos.x, target_pos.y));
            guard.suppress_tracking = false;
        }
    }

    fn apply_player_mode(
        &self,
        window: &WebviewWindow,
        player_pinned: bool,
        force_layout: bool,
    ) {
        let (target_w, target_h, already_player) = {
            let Ok(mut guard) = self.inner.lock() else {
                return;
            };
            let was_player = guard.mode == ShellMode::Player;
            if was_player && !force_layout {
                (guard.player_size.0, guard.player_size.1, true)
            } else {
                if guard.mode == ShellMode::Widget {
                    if let Ok(pos) = window.outer_position() {
                        if pos.x > -10000 && pos.y > -10000 {
                            guard.widget_pos = Some((pos.x, pos.y));
                            save_persisted_widget_pos(pos.x, pos.y);
                        }
                    }
                }
                guard.suppress_tracking = true;
                guard.mode = ShellMode::Player;
                (guard.player_size.0, guard.player_size.1, false)
            }
        };

        // Already in Player mode: never resize, recenter, unminimize, or steal focus
        if already_player {
            let _ = window.set_always_on_top(player_pinned);
            return;
        }

        let _ = window.set_always_on_top(player_pinned);
        let _ = window.set_shadow(true);
        let _ = window.set_resizable(true);
        let _ = window.set_min_size(Some(Size::Logical(LogicalSize::new(
            PLAYER_MIN_WIDTH,
            PLAYER_MIN_HEIGHT,
        ))));

        #[cfg(target_os = "windows")]
        configure_windows_dwm_surface(window, false);

        // Fit gracefully inside the current monitor's work area and center it
        let (fit_w, fit_h, center_pos) = compute_player_rect(window, target_w, target_h);
        let _ = window.set_size(Size::Logical(LogicalSize::new(fit_w, fit_h)));
        if let Some(pos) = center_pos {
            let _ = window.set_position(Position::Physical(pos));
        } else {
            let _ = window.center();
        }
        let _ = window.set_focus();

        if let Ok(mut guard) = self.inner.lock() {
            guard.suppress_tracking = false;
        }
    }

    fn apply_pip_mode(&self, window: &WebviewWindow) {
        {
            let Ok(mut guard) = self.inner.lock() else {
                return;
            };
            if guard.mode == ShellMode::Player
                && !window.is_maximized().unwrap_or(false)
                && !window.is_fullscreen().unwrap_or(false)
                && !window.is_minimized().unwrap_or(false)
            {
                if let Ok(outer) = window.inner_size() {
                    let scale = window.scale_factor().unwrap_or(1.0).max(0.5);
                    let lw = (outer.width as f64) / scale;
                    let lh = (outer.height as f64) / scale;
                    if lw >= PLAYER_MIN_WIDTH && lh >= PLAYER_MIN_HEIGHT {
                        guard.player_size = (lw, lh);
                    }
                }
            }
            guard.suppress_tracking = true;
            guard.mode = ShellMode::Pip;
        }

        if window.is_fullscreen().unwrap_or(false) {
            let _ = window.set_fullscreen(false);
        }
        if window.is_maximized().unwrap_or(false) {
            let _ = window.unmaximize();
        }

        let _ = window.set_always_on_top(true);
        let _ = window.set_shadow(true);
        let _ = window.set_resizable(true);
        let _ = window.set_min_size(Some(Size::Logical(LogicalSize::new(
            PIP_MIN_WIDTH,
            PIP_MIN_HEIGHT,
        ))));

        #[cfg(target_os = "windows")]
        configure_windows_dwm_surface(window, false);

        let _ = window.set_size(Size::Logical(LogicalSize::new(
            DEFAULT_PIP_WIDTH,
            DEFAULT_PIP_HEIGHT,
        )));

        if let Some(pos) = compute_pip_bottom_right(window, DEFAULT_PIP_WIDTH, DEFAULT_PIP_HEIGHT) {
            let _ = window.set_position(Position::Physical(pos));
        }

        crate::mpv_host::MpvHost::sync_now();

        if let Ok(mut guard) = self.inner.lock() {
            guard.suppress_tracking = false;
        }
    }

    fn apply_audio_mini_mode(&self, window: &WebviewWindow) {
        let saved_mini_pos = {
            let Ok(mut guard) = self.inner.lock() else {
                return;
            };
            if guard.mode == ShellMode::Player
                && !window.is_maximized().unwrap_or(false)
                && !window.is_fullscreen().unwrap_or(false)
                && !window.is_minimized().unwrap_or(false)
            {
                if let Ok(outer) = window.inner_size() {
                    let scale = window.scale_factor().unwrap_or(1.0).max(0.5);
                    let lw = (outer.width as f64) / scale;
                    let lh = (outer.height as f64) / scale;
                    if lw >= PLAYER_MIN_WIDTH && lh >= PLAYER_MIN_HEIGHT {
                        guard.player_size = (lw, lh);
                    }
                }
            }
            guard.suppress_tracking = true;
            guard.mode = ShellMode::AudioMini;
            guard.audio_mini_pos
        };

        if window.is_fullscreen().unwrap_or(false) {
            let _ = window.set_fullscreen(false);
        }
        if window.is_maximized().unwrap_or(false) {
            let _ = window.unmaximize();
        }

        crate::mpv_host::MpvHost::set_visible(false);

        let _ = window.set_min_size(None::<Size>);
        let _ = window.set_resizable(false);
        // Pure transparent frameless floating hand-drawn sketchbook card (no rectangular OS box)
        let _ = window.set_shadow(false);
        let _ = window.set_always_on_top(true);

        #[cfg(target_os = "windows")]
        configure_windows_dwm_surface(window, true);

        let _ = window.set_size(Size::Logical(LogicalSize::new(
            AUDIO_MINI_WIDTH,
            AUDIO_MINI_HEIGHT,
        )));

        if let Some((mx, my)) = saved_mini_pos {
            let _ = window.set_position(Position::Physical(PhysicalPosition::new(mx, my)));
        } else if let Some(pos) =
            compute_pip_bottom_right(window, AUDIO_MINI_WIDTH, AUDIO_MINI_HEIGHT)
        {
            let _ = window.set_position(Position::Physical(pos));
        }

        if let Ok(mut guard) = self.inner.lock() {
            guard.suppress_tracking = false;
        }
    }
}

fn compute_pip_bottom_right(
    window: &WebviewWindow,
    w_logical: f64,
    h_logical: f64,
) -> Option<PhysicalPosition<i32>> {
    let mon = window
        .current_monitor()
        .ok()
        .flatten()
        .or_else(|| window.primary_monitor().ok().flatten())?;
    let scale = mon.scale_factor().max(0.5);
    let area = mon.work_area();
    let w_px = (w_logical * scale).round() as i32;
    let h_px = (h_logical * scale).round() as i32;
    let margin_px = (PIP_MARGIN_LOGICAL * scale).round() as i32;
    let x = (area.position.x + area.size.width as i32 - w_px - margin_px).max(area.position.x);
    let y = (area.position.y + area.size.height as i32 - h_px - margin_px).max(area.position.y);
    Some(PhysicalPosition::new(x, y))
}

fn resolve_widget_position(
    window: &WebviewWindow,
    saved: Option<(i32, i32)>,
) -> PhysicalPosition<i32> {
    let monitors = window.available_monitors().unwrap_or_default();

    // Reuse saved widget coordinates if still visible on any active monitor
    if let Some((sx, sy)) = saved {
        for monitor in &monitors {
            let scale = monitor.scale_factor();
            let w_px = (WIDGET_WIDTH * scale).round() as i32;
            let h_px = (WIDGET_HEIGHT * scale).round() as i32;
            let area = monitor.work_area();
            let left = area.position.x;
            let top = area.position.y;
            let right = left + area.size.width as i32;
            let bottom = top + area.size.height as i32;

            // Consider valid if center of widget lies inside this monitor's work area
            let cx = sx + w_px / 2;
            let cy = sy + h_px / 2;
            if cx >= left && cx <= right && cy >= top && cy <= bottom {
                let clamped_x = sx.clamp(left, (right - w_px).max(left));
                let clamped_y = sy.clamp(top, (bottom - h_px).max(top));
                return PhysicalPosition::new(clamped_x, clamped_y);
            }
        }
    }

    // Default: gracefully docked on the right side of the primary monitor (above taskbar)
    let primary = window
        .primary_monitor()
        .ok()
        .flatten()
        .or_else(|| window.current_monitor().ok().flatten())
        .or_else(|| monitors.into_iter().next());

    if let Some(monitor) = primary {
        let scale = monitor.scale_factor();
        let w_px = (WIDGET_WIDTH * scale).round() as i32;
        let h_px = (WIDGET_HEIGHT * scale).round() as i32;
        let margin_px = (WIDGET_RIGHT_MARGIN_LOGICAL * scale).round() as i32;
        let area = monitor.work_area();
        let x = (area.position.x + area.size.width as i32 - w_px - margin_px).max(area.position.x);
        let y = area.position.y + (((area.size.height as i32 - h_px) as f64) * 0.36).round() as i32;
        return PhysicalPosition::new(x, y.max(area.position.y));
    }

    PhysicalPosition::new(1200, 260)
}

fn compute_player_rect(
    window: &WebviewWindow,
    desired_w: f64,
    desired_h: f64,
) -> (f64, f64, Option<PhysicalPosition<i32>>) {
    let monitor = window
        .current_monitor()
        .ok()
        .flatten()
        .or_else(|| window.primary_monitor().ok().flatten());

    let Some(mon) = monitor else {
        return (desired_w, desired_h, None);
    };

    let scale = mon.scale_factor().max(0.5);
    let area = mon.work_area();
    let work_w_logical = (area.size.width as f64) / scale;
    let work_h_logical = (area.size.height as f64) / scale;

    let fit_w = desired_w
        .min((work_w_logical * 0.92).max(PLAYER_MIN_WIDTH))
        .max(PLAYER_MIN_WIDTH);
    let fit_h = desired_h
        .min((work_h_logical * 0.90).max(PLAYER_MIN_HEIGHT))
        .max(PLAYER_MIN_HEIGHT);

    let phys_w = (fit_w * scale).round() as i32;
    let phys_h = (fit_h * scale).round() as i32;
    let cx = area.position.x + (area.size.width as i32 - phys_w) / 2;
    let cy = area.position.y + (area.size.height as i32 - phys_h) / 2;

    (
        fit_w,
        fit_h,
        Some(PhysicalPosition::new(
            cx.max(area.position.x),
            cy.max(area.position.y),
        )),
    )
}

#[cfg(target_os = "windows")]
fn configure_windows_dwm_surface(window: &WebviewWindow, is_widget: bool) {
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
    const DWMWA_BORDER_COLOR: u32 = 34;
    const DWMWA_SYSTEMBACKDROP_TYPE: u32 = 38;

    const DWMWCP_DONOTROUND: u32 = 1;
    const DWMWCP_ROUND: u32 = 2;
    const DWMWA_COLOR_NONE: u32 = 0xFFFF_FFFE;
    const DWMWA_COLOR_DEFAULT: u32 = 0xFFFF_FFFF;
    const DWMSBT_NONE: u32 = 1;

    let Ok(hwnd) = window.hwnd() else {
        return;
    };
    let raw_hwnd = hwnd.0 as isize;

    let corner = if is_widget {
        DWMWCP_DONOTROUND
    } else {
        DWMWCP_ROUND
    };
    let border = if is_widget {
        DWMWA_COLOR_NONE
    } else {
        DWMWA_COLOR_DEFAULT
    };
    let backdrop = DWMSBT_NONE;

    unsafe {
        let _ = DwmSetWindowAttribute(
            raw_hwnd,
            DWMWA_SYSTEMBACKDROP_TYPE,
            &backdrop,
            std::mem::size_of::<u32>() as u32,
        );
        let _ = DwmSetWindowAttribute(
            raw_hwnd,
            DWMWA_WINDOW_CORNER_PREFERENCE,
            &corner,
            std::mem::size_of::<u32>() as u32,
        );
        let _ = DwmSetWindowAttribute(
            raw_hwnd,
            DWMWA_BORDER_COLOR,
            &border,
            std::mem::size_of::<u32>() as u32,
        );
    }
}

fn widget_pos_file() -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    {
        std::env::var_os("LOCALAPPDATA")
            .map(PathBuf::from)
            .map(|dir| dir.join("Oublier").join("widget-pos.json"))
    }
    #[cfg(not(target_os = "windows"))]
    {
        std::env::var_os("HOME")
            .map(PathBuf::from)
            .map(|dir| dir.join(".local").join("share").join("oublier").join("widget-pos.json"))
    }
}

fn load_persisted_widget_pos() -> Option<(i32, i32)> {
    let path = widget_pos_file()?;
    let raw = std::fs::read_to_string(path).ok()?;
    let parsed: PersistedWidgetPos = serde_json::from_str(&raw).ok()?;
    Some((parsed.x, parsed.y))
}

fn save_persisted_widget_pos(x: i32, y: i32) {
    let Some(path) = widget_pos_file() else {
        return;
    };
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string(&PersistedWidgetPos { x, y }) {
        let _ = std::fs::write(path, json);
    }
}
