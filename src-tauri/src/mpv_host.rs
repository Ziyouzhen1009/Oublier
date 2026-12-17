//! Native Win32 video host window (`OublierMpvHost`) synchronized strictly behind
//! Tauri's transparent WebView2 window (`main_hwnd`) via `SetWindowSubclass`.
//!
//! Why a behind-window popup instead of a `WS_CHILD` sibling?
//! On Windows 11, Tauri's `transparent: true` WebView2 uses `DwmEnableBlurBehindWindow`
//! + Chromium DirectComposition. Placing `libmpv`'s D3D11 swapchain in a non-activating,
//! tool-window popup locked directly behind `main_hwnd` (`SetWindowPos(..., main_hwnd, ...)`)
//! guarantees 100% reliable DWM alpha compositing of our transparent HUD over native
//! 4K/HDR D3D11VA video with zero focus-stealing, zero taskbar icons, and zero-lag tracking.

#![allow(dead_code)]

use std::sync::atomic::{AtomicBool, AtomicIsize, Ordering};

#[cfg(target_os = "windows")]
use std::ffi::c_void;

#[cfg(target_os = "windows")]
mod win32 {
    use super::c_void;

    #[repr(C)]
    pub struct Point {
        pub x: i32,
        pub y: i32,
    }

    #[repr(C)]
    pub struct Rect {
        pub left: i32,
        pub top: i32,
        pub right: i32,
        pub bottom: i32,
    }

    #[repr(C)]
    pub struct WndClassExW {
        pub cb_size: u32,
        pub style: u32,
        pub lpfn_wnd_proc: Option<unsafe extern "system" fn(isize, u32, usize, isize) -> isize>,
        pub cb_cls_extra: i32,
        pub cb_wnd_extra: i32,
        pub h_instance: isize,
        pub h_icon: isize,
        pub h_cursor: isize,
        pub hbr_background: isize,
        pub lpsz_menu_name: *const u16,
        pub lpsz_class_name: *const u16,
        pub h_icon_sm: isize,
    }

    #[repr(C)]
    pub struct MonitorInfo {
        pub cb_size: u32,
        pub rc_monitor: Rect,
        pub rc_work: Rect,
        pub dw_flags: u32,
    }

    pub const CS_VREDRAW: u32 = 0x0001;
    pub const CS_HREDRAW: u32 = 0x0002;
    pub const CS_OWNDC: u32 = 0x0020;

    pub const WS_POPUP: u32 = 0x8000_0000;
    pub const WS_CLIPSIBLINGS: u32 = 0x0400_0000;
    pub const WS_CLIPCHILDREN: u32 = 0x0200_0000;

    pub const WS_EX_TOPMOST: u32 = 0x0000_0008;
    pub const WS_EX_TRANSPARENT: u32 = 0x0000_0020;
    pub const WS_EX_TOOLWINDOW: u32 = 0x0000_0080;
    pub const WS_EX_NOACTIVATE: u32 = 0x0800_0000;

    pub const GWL_EXSTYLE: i32 = -20;

    pub const HWND_NOTOPMOST: isize = -2;

    pub const SWP_NOSIZE: u32 = 0x0001;
    pub const SWP_NOMOVE: u32 = 0x0002;
    pub const SWP_NOACTIVATE: u32 = 0x0010;
    pub const SWP_SHOWWINDOW: u32 = 0x0040;
    pub const SWP_NOOWNERZORDER: u32 = 0x0200;

    pub const SW_HIDE: i32 = 0;

    pub const WM_DESTROY: u32 = 0x0002;
    pub const WM_SIZE: u32 = 0x0005;
    pub const WM_ACTIVATE: u32 = 0x0006;
    pub const WM_SHOWWINDOW: u32 = 0x0018;
    pub const WM_WINDOWPOSCHANGED: u32 = 0x0047;
    pub const WM_NCHITTEST: u32 = 0x0084;

    pub const HTTRANSPARENT: isize = -1;

    pub const MONITOR_DEFAULTTONEAREST: u32 = 2;

    pub const DWMWA_TRANSITIONS_FORCEDISABLED: u32 = 3;
    pub const DWMWA_WINDOW_CORNER_PREFERENCE: u32 = 33;
    pub const DWMWA_BORDER_COLOR: u32 = 34;

    pub const DWMWCP_DONOTROUND: u32 = 1;
    pub const DWMWCP_ROUND: u32 = 2;
    pub const DWMWA_COLOR_NONE: u32 = 0xFFFF_FFFE;

    pub type SubclassProc =
        unsafe extern "system" fn(isize, u32, usize, isize, usize, usize) -> isize;

    #[link(name = "kernel32")]
    extern "system" {
        pub fn GetModuleHandleW(lp_module_name: *const u16) -> isize;
    }

    #[link(name = "gdi32")]
    extern "system" {
        pub fn CreateSolidBrush(color: u32) -> isize;
    }

    #[link(name = "user32")]
    extern "system" {
        pub fn RegisterClassExW(lpwcx: *const WndClassExW) -> u16;
        pub fn CreateWindowExW(
            dw_ex_style: u32,
            lp_class_name: *const u16,
            lp_window_name: *const u16,
            dw_style: u32,
            x: i32,
            y: i32,
            n_width: i32,
            n_height: i32,
            h_wnd_parent: isize,
            h_menu: isize,
            h_instance: isize,
            lp_param: *mut c_void,
        ) -> isize;
        pub fn DefWindowProcW(hwnd: isize, msg: u32, wparam: usize, lparam: isize) -> isize;
        pub fn DestroyWindow(hwnd: isize) -> i32;
        pub fn ShowWindow(hwnd: isize, n_cmd_show: i32) -> i32;
        pub fn SetWindowPos(
            hwnd: isize,
            hwnd_insert_after: isize,
            x: i32,
            y: i32,
            cx: i32,
            cy: i32,
            u_flags: u32,
        ) -> i32;
        pub fn GetClientRect(hwnd: isize, lp_rect: *mut Rect) -> i32;
        pub fn ClientToScreen(hwnd: isize, lp_point: *mut Point) -> i32;
        pub fn IsWindowVisible(hwnd: isize) -> i32;
        pub fn IsIconic(hwnd: isize) -> i32;
        pub fn IsZoomed(hwnd: isize) -> i32;
        pub fn GetWindowLongPtrW(hwnd: isize, n_index: i32) -> isize;
        pub fn MonitorFromWindow(hwnd: isize, dw_flags: u32) -> isize;
        pub fn GetMonitorInfoW(h_monitor: isize, lpmi: *mut MonitorInfo) -> i32;
    }

    #[link(name = "comctl32")]
    extern "system" {
        pub fn SetWindowSubclass(
            hwnd: isize,
            pfn_subclass: SubclassProc,
            u_id_subclass: usize,
            dw_ref_data: usize,
        ) -> i32;
        pub fn DefSubclassProc(hwnd: isize, msg: u32, wparam: usize, lparam: isize) -> isize;
        pub fn RemoveWindowSubclass(
            hwnd: isize,
            pfn_subclass: SubclassProc,
            u_id_subclass: usize,
        ) -> i32;
    }

    #[link(name = "dwmapi")]
    extern "system" {
        pub fn DwmSetWindowAttribute(
            hwnd: isize,
            dw_attribute: u32,
            pv_attribute: *const u32,
            cb_attribute: u32,
        ) -> i32;
    }
}

/// Global lightweight sync state shared between the Tauri main window subclass and `MpvHost`.
static MAIN_HWND: AtomicIsize = AtomicIsize::new(0);
static VIDEO_HWND: AtomicIsize = AtomicIsize::new(0);
static VIDEO_VISIBLE: AtomicBool = AtomicBool::new(false);
static CORNERS_ROUNDED: AtomicBool = AtomicBool::new(true);
static SYNC_IN_PROGRESS: AtomicBool = AtomicBool::new(false);

const SUBCLASS_ID: usize = 0x4F55_424C; // "OUBL"

pub struct MpvHost;

impl MpvHost {
    /// Ensure the native Win32 video host window exists and is subclass-synced to `main_hwnd`.
    /// MUST be called on the main Win32 UI thread (e.g. inside `window.run_on_main_thread`).
    #[cfg(target_os = "windows")]
    pub fn ensure_created(main_hwnd: isize) -> Result<isize, String> {
        let existing = VIDEO_HWND.load(Ordering::Acquire);
        if existing != 0 {
            MAIN_HWND.store(main_hwnd, Ordering::Release);
            return Ok(existing);
        }

        unsafe {
            let h_instance = win32::GetModuleHandleW(std::ptr::null());
            let class_name: Vec<u16> = "OublierMpvHostClass\0".encode_utf16().collect();
            let title: Vec<u16> = "OublierVideoSurface\0".encode_utf16().collect();

            // Solid obsidian (#050608 -> BGR 0x00080605) background brush prevents any white flash
            let bg_brush = win32::CreateSolidBrush(0x0008_0605);

            let wc = win32::WndClassExW {
                cb_size: std::mem::size_of::<win32::WndClassExW>() as u32,
                style: win32::CS_HREDRAW | win32::CS_VREDRAW | win32::CS_OWNDC,
                lpfn_wnd_proc: Some(video_host_wnd_proc),
                cb_cls_extra: 0,
                cb_wnd_extra: 0,
                h_instance,
                h_icon: 0,
                h_cursor: 0,
                hbr_background: bg_brush,
                lpsz_menu_name: std::ptr::null(),
                lpsz_class_name: class_name.as_ptr(),
                h_icon_sm: 0,
            };
            let _ = win32::RegisterClassExW(&wc);

            let ex_style =
                win32::WS_EX_TOOLWINDOW | win32::WS_EX_NOACTIVATE | win32::WS_EX_TRANSPARENT;
            let style = win32::WS_POPUP | win32::WS_CLIPSIBLINGS | win32::WS_CLIPCHILDREN;

            let video_hwnd = win32::CreateWindowExW(
                ex_style,
                class_name.as_ptr(),
                title.as_ptr(),
                style,
                0,
                0,
                16,
                16,
                0,
                0,
                h_instance,
                std::ptr::null_mut(),
            );

            if video_hwnd == 0 {
                return Err("创建 Win32 视频宿主窗口失败".to_string());
            }

            // Configure DWM attributes: no border, no show/hide transition lag, rounded corners match player
            let no_transitions: u32 = 1;
            let corner_round: u32 = win32::DWMWCP_ROUND;
            let border_none: u32 = win32::DWMWA_COLOR_NONE;
            let _ = win32::DwmSetWindowAttribute(
                video_hwnd,
                win32::DWMWA_TRANSITIONS_FORCEDISABLED,
                &no_transitions,
                std::mem::size_of::<u32>() as u32,
            );
            let _ = win32::DwmSetWindowAttribute(
                video_hwnd,
                win32::DWMWA_WINDOW_CORNER_PREFERENCE,
                &corner_round,
                std::mem::size_of::<u32>() as u32,
            );
            let _ = win32::DwmSetWindowAttribute(
                video_hwnd,
                win32::DWMWA_BORDER_COLOR,
                &border_none,
                std::mem::size_of::<u32>() as u32,
            );
            CORNERS_ROUNDED.store(true, Ordering::Release);

            MAIN_HWND.store(main_hwnd, Ordering::Release);
            VIDEO_HWND.store(video_hwnd, Ordering::Release);

            let _ = win32::SetWindowSubclass(main_hwnd, main_window_subclass_proc, SUBCLASS_ID, 0);

            Ok(video_hwnd)
        }
    }

    #[cfg(not(target_os = "windows"))]
    pub fn ensure_created(_main_hwnd: isize) -> Result<isize, String> {
        Err("当前仅支持 Windows 原生视频宿主".to_string())
    }

    pub fn video_hwnd() -> isize {
        VIDEO_HWND.load(Ordering::Acquire)
    }

    /// Show or hide the native video host surface immediately behind the main window.
    #[cfg(target_os = "windows")]
    pub fn set_visible(visible: bool) {
        VIDEO_VISIBLE.store(visible, Ordering::Release);
        Self::sync_now();
    }

    #[cfg(not(target_os = "windows"))]
    pub fn set_visible(_visible: bool) {}

    /// Synchronize video host window bounds, Z-order, topmost band, and corner rounding to `main_hwnd`.
    #[cfg(target_os = "windows")]
    pub fn sync_now() {
        let main_hwnd = MAIN_HWND.load(Ordering::Acquire);
        let video_hwnd = VIDEO_HWND.load(Ordering::Acquire);
        if main_hwnd == 0 || video_hwnd == 0 {
            return;
        }
        if SYNC_IN_PROGRESS.swap(true, Ordering::AcqRel) {
            return;
        }

        unsafe {
            let want_visible = VIDEO_VISIBLE.load(Ordering::Acquire);
            let main_visible = win32::IsWindowVisible(main_hwnd) != 0;
            let main_iconic = win32::IsIconic(main_hwnd) != 0;

            if !want_visible || !main_visible || main_iconic {
                if win32::IsWindowVisible(video_hwnd) != 0 {
                    let _ = win32::ShowWindow(video_hwnd, win32::SW_HIDE);
                }
                SYNC_IN_PROGRESS.store(false, Ordering::Release);
                return;
            }

            let mut client = win32::Rect {
                left: 0,
                top: 0,
                right: 0,
                bottom: 0,
            };
            if win32::GetClientRect(main_hwnd, &mut client) == 0 {
                SYNC_IN_PROGRESS.store(false, Ordering::Release);
                return;
            }

            let w = client.right - client.left;
            let h = client.bottom - client.top;
            if w <= 2 || h <= 2 {
                if win32::IsWindowVisible(video_hwnd) != 0 {
                    let _ = win32::ShowWindow(video_hwnd, win32::SW_HIDE);
                }
                SYNC_IN_PROGRESS.store(false, Ordering::Release);
                return;
            }

            let mut top_left = win32::Point {
                x: client.left,
                y: client.top,
            };
            let _ = win32::ClientToScreen(main_hwnd, &mut top_left);

            // Detect maximized or fullscreen so corners match main window identically
            let is_zoomed = win32::IsZoomed(main_hwnd) != 0;
            let is_fullscreen = is_covering_monitor(main_hwnd, top_left.x, top_left.y, w, h);
            let should_round = !is_zoomed && !is_fullscreen;
            if CORNERS_ROUNDED.swap(should_round, Ordering::AcqRel) != should_round {
                let pref = if should_round {
                    win32::DWMWCP_ROUND
                } else {
                    win32::DWMWCP_DONOTROUND
                };
                let _ = win32::DwmSetWindowAttribute(
                    video_hwnd,
                    win32::DWMWA_WINDOW_CORNER_PREFERENCE,
                    &pref,
                    std::mem::size_of::<u32>() as u32,
                );
            }

            // If main window dropped out of TOPMOST band, ensure video host drops out first
            let main_ex = win32::GetWindowLongPtrW(main_hwnd, win32::GWL_EXSTYLE) as u32;
            let video_ex = win32::GetWindowLongPtrW(video_hwnd, win32::GWL_EXSTYLE) as u32;
            let main_topmost = (main_ex & win32::WS_EX_TOPMOST) != 0;
            let video_topmost = (video_ex & win32::WS_EX_TOPMOST) != 0;
            if !main_topmost && video_topmost {
                let _ = win32::SetWindowPos(
                    video_hwnd,
                    win32::HWND_NOTOPMOST,
                    0,
                    0,
                    0,
                    0,
                    win32::SWP_NOMOVE | win32::SWP_NOSIZE | win32::SWP_NOACTIVATE,
                );
            }

            // Lock video_hwnd immediately BEHIND main_hwnd at exact screen coordinates
            let _ = win32::SetWindowPos(
                video_hwnd,
                main_hwnd,
                top_left.x,
                top_left.y,
                w,
                h,
                win32::SWP_NOACTIVATE | win32::SWP_SHOWWINDOW | win32::SWP_NOOWNERZORDER,
            );
        }

        SYNC_IN_PROGRESS.store(false, Ordering::Release);
    }

    #[cfg(not(target_os = "windows"))]
    pub fn sync_now() {}

    /// Cleanly hide and tear down the native video host window.
    #[cfg(target_os = "windows")]
    pub fn destroy() {
        VIDEO_VISIBLE.store(false, Ordering::Release);
        let main_hwnd = MAIN_HWND.swap(0, Ordering::AcqRel);
        let video_hwnd = VIDEO_HWND.swap(0, Ordering::AcqRel);
        unsafe {
            if main_hwnd != 0 {
                let _ = win32::RemoveWindowSubclass(
                    main_hwnd,
                    main_window_subclass_proc,
                    SUBCLASS_ID,
                );
            }
            if video_hwnd != 0 {
                let _ = win32::DestroyWindow(video_hwnd);
            }
        }
    }

    #[cfg(not(target_os = "windows"))]
    pub fn destroy() {}
}

#[cfg(target_os = "windows")]
unsafe fn is_covering_monitor(hwnd: isize, x: i32, y: i32, w: i32, h: i32) -> bool {
    let mon = win32::MonitorFromWindow(hwnd, win32::MONITOR_DEFAULTTONEAREST);
    if mon == 0 {
        return false;
    }
    let mut info = win32::MonitorInfo {
        cb_size: std::mem::size_of::<win32::MonitorInfo>() as u32,
        rc_monitor: win32::Rect {
            left: 0,
            top: 0,
            right: 0,
            bottom: 0,
        },
        rc_work: win32::Rect {
            left: 0,
            top: 0,
            right: 0,
            bottom: 0,
        },
        dw_flags: 0,
    };
    if win32::GetMonitorInfoW(mon, &mut info) == 0 {
        return false;
    }
    let mon_w = info.rc_monitor.right - info.rc_monitor.left;
    let mon_h = info.rc_monitor.bottom - info.rc_monitor.top;
    x <= info.rc_monitor.left + 1
        && y <= info.rc_monitor.top + 1
        && w >= mon_w - 2
        && h >= mon_h - 2
}

#[cfg(target_os = "windows")]
unsafe extern "system" fn video_host_wnd_proc(
    hwnd: isize,
    msg: u32,
    wparam: usize,
    lparam: isize,
) -> isize {
    if msg == win32::WM_NCHITTEST {
        return win32::HTTRANSPARENT;
    }
    win32::DefWindowProcW(hwnd, msg, wparam, lparam)
}

#[cfg(target_os = "windows")]
unsafe extern "system" fn main_window_subclass_proc(
    hwnd: isize,
    msg: u32,
    wparam: usize,
    lparam: isize,
    _uid: usize,
    _ref_data: usize,
) -> isize {
    if msg == win32::WM_DESTROY {
        let video_hwnd = VIDEO_HWND.swap(0, Ordering::AcqRel);
        MAIN_HWND.store(0, Ordering::Release);
        VIDEO_VISIBLE.store(false, Ordering::Release);
        if video_hwnd != 0 {
            let _ = win32::DestroyWindow(video_hwnd);
        }
        let _ = win32::RemoveWindowSubclass(hwnd, main_window_subclass_proc, SUBCLASS_ID);
        return win32::DefSubclassProc(hwnd, msg, wparam, lparam);
    }

    let result = win32::DefSubclassProc(hwnd, msg, wparam, lparam);

    match msg {
        win32::WM_WINDOWPOSCHANGED
        | win32::WM_SIZE
        | win32::WM_SHOWWINDOW
        | win32::WM_ACTIVATE => {
            MpvHost::sync_now();
        }
        _ => {}
    }

    result
}
