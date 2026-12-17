#![allow(dead_code)]

use std::ffi::{c_char, c_double, c_int, c_void, CStr, CString};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::OnceLock;

#[cfg(target_os = "windows")]
use std::os::windows::ffi::OsStrExt;
#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Opaque handle to an mpv client context.
#[repr(C)]
pub struct MpvHandle {
    _private: [u8; 0],
}

pub const MPV_FORMAT_NONE: c_int = 0;
pub const MPV_FORMAT_STRING: c_int = 1;
pub const MPV_FORMAT_OSD_STRING: c_int = 2;
pub const MPV_FORMAT_FLAG: c_int = 3;
pub const MPV_FORMAT_INT64: c_int = 4;
pub const MPV_FORMAT_DOUBLE: c_int = 5;

pub const MPV_EVENT_NONE: c_int = 0;
pub const MPV_EVENT_SHUTDOWN: c_int = 1;
pub const MPV_EVENT_LOG_MESSAGE: c_int = 2;
pub const MPV_EVENT_START_FILE: c_int = 6;
pub const MPV_EVENT_END_FILE: c_int = 7;
pub const MPV_EVENT_FILE_LOADED: c_int = 8;
pub const MPV_EVENT_VIDEO_RECONFIG: c_int = 17;
pub const MPV_EVENT_SEEK: c_int = 20;
pub const MPV_EVENT_PLAYBACK_RESTART: c_int = 21;
pub const MPV_EVENT_PROPERTY_CHANGE: c_int = 22;

pub const MPV_END_FILE_REASON_EOF: c_int = 0;
pub const MPV_END_FILE_REASON_STOP: c_int = 2;
pub const MPV_END_FILE_REASON_QUIT: c_int = 3;
pub const MPV_END_FILE_REASON_ERROR: c_int = 4;

#[repr(C)]
pub struct MpvEvent {
    pub event_id: c_int,
    pub error: c_int,
    pub reply_userdata: u64,
    pub data: *mut c_void,
}

#[repr(C)]
pub struct MpvEventProperty {
    pub name: *const c_char,
    pub format: c_int,
    pub data: *mut c_void,
}

#[repr(C)]
pub struct MpvEventEndFile {
    pub reason: c_int,
    pub error: c_int,
    pub playlist_entry_id: i64,
    pub playlist_insert_id: i64,
    pub playlist_insert_num_entries: c_int,
}

type FnMpvClientApiVersion = unsafe extern "C" fn() -> u64;
type FnMpvErrorString = unsafe extern "C" fn(error: c_int) -> *const c_char;
type FnMpvFree = unsafe extern "C" fn(data: *mut c_void);
type FnMpvCreate = unsafe extern "C" fn() -> *mut MpvHandle;
type FnMpvInitialize = unsafe extern "C" fn(ctx: *mut MpvHandle) -> c_int;
type FnMpvTerminateDestroy = unsafe extern "C" fn(ctx: *mut MpvHandle);
type FnMpvSetOption =
    unsafe extern "C" fn(ctx: *mut MpvHandle, name: *const c_char, format: c_int, data: *mut c_void) -> c_int;
type FnMpvSetOptionString =
    unsafe extern "C" fn(ctx: *mut MpvHandle, name: *const c_char, data: *const c_char) -> c_int;
type FnMpvCommand = unsafe extern "C" fn(ctx: *mut MpvHandle, args: *const *const c_char) -> c_int;
type FnMpvCommandString =
    unsafe extern "C" fn(ctx: *mut MpvHandle, args: *const c_char) -> c_int;
type FnMpvSetProperty =
    unsafe extern "C" fn(ctx: *mut MpvHandle, name: *const c_char, format: c_int, data: *mut c_void) -> c_int;
type FnMpvSetPropertyString =
    unsafe extern "C" fn(ctx: *mut MpvHandle, name: *const c_char, data: *const c_char) -> c_int;
type FnMpvGetProperty =
    unsafe extern "C" fn(ctx: *mut MpvHandle, name: *const c_char, format: c_int, data: *mut c_void) -> c_int;
type FnMpvGetPropertyString =
    unsafe extern "C" fn(ctx: *mut MpvHandle, name: *const c_char) -> *mut c_char;
type FnMpvObserveProperty = unsafe extern "C" fn(
    ctx: *mut MpvHandle,
    reply_userdata: u64,
    name: *const c_char,
    format: c_int,
) -> c_int;
type FnMpvWaitEvent = unsafe extern "C" fn(ctx: *mut MpvHandle, timeout: c_double) -> *mut MpvEvent;
type FnMpvWakeup = unsafe extern "C" fn(ctx: *mut MpvHandle);

/// Dynamically loaded function table for `libmpv-2.dll`.
/// Kept alive for the lifetime of the process once loaded.
pub struct LibMpv {
    pub dll_path: PathBuf,
    pub client_api_version: FnMpvClientApiVersion,
    pub error_string: FnMpvErrorString,
    pub free: FnMpvFree,
    pub create: FnMpvCreate,
    pub initialize: FnMpvInitialize,
    pub terminate_destroy: FnMpvTerminateDestroy,
    pub set_option: FnMpvSetOption,
    pub set_option_string: FnMpvSetOptionString,
    pub command: FnMpvCommand,
    pub command_string: FnMpvCommandString,
    pub set_property: FnMpvSetProperty,
    pub set_property_string: FnMpvSetPropertyString,
    pub get_property: FnMpvGetProperty,
    pub get_property_string: FnMpvGetPropertyString,
    pub observe_property: FnMpvObserveProperty,
    pub wait_event: FnMpvWaitEvent,
    pub wakeup: FnMpvWakeup,
}

unsafe impl Send for LibMpv {}
unsafe impl Sync for LibMpv {}

static LIBMPV_INSTANCE: OnceLock<LibMpv> = OnceLock::new();

pub fn managed_libmpv_dir() -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        if let Some(local) = std::env::var_os("LOCALAPPDATA") {
            return PathBuf::from(local).join("Oublier").join("bin");
        }
    }
    std::env::temp_dir().join("oublier-bin")
}

pub fn managed_libmpv_path() -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        managed_libmpv_dir().join("libmpv-2.dll")
    }
    #[cfg(not(target_os = "windows"))]
    {
        managed_libmpv_dir().join("libmpv.so.2")
    }
}

/// Locate `libmpv-2.dll` across bundled executable dir, managed AppData bin, dev lib dir, or PATH.
pub fn find_libmpv_binary() -> Option<PathBuf> {
    let candidates = candidate_libmpv_paths();
    for path in candidates {
        if path.is_file() {
            return Some(path);
        }
    }
    None
}

fn candidate_libmpv_paths() -> Vec<PathBuf> {
    let mut out = Vec::new();
    #[cfg(target_os = "windows")]
    let names = ["libmpv-2.dll", "mpv-2.dll", "mpv-1.dll"];
    #[cfg(not(target_os = "windows"))]
    let names = ["libmpv.so.2", "libmpv.so"];

    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            for name in names {
                out.push(dir.join(name));
                out.push(dir.join("lib").join(name));
            }
        }
    }

    let managed = managed_libmpv_dir();
    for name in names {
        out.push(managed.join(name));
    }

    // Workspace dev convenience
    if let Ok(cwd) = std::env::current_dir() {
        for name in names {
            out.push(cwd.join("src-tauri").join("lib").join(name));
            out.push(cwd.join("lib").join(name));
        }
    }

    if let Some(path_var) = std::env::var_os("PATH") {
        for dir in std::env::split_paths(&path_var) {
            for name in names {
                out.push(dir.join(name));
            }
        }
    }

    out
}

#[cfg(target_os = "windows")]
#[link(name = "kernel32")]
extern "system" {
    fn LoadLibraryW(lp_lib_file_name: *const u16) -> *mut c_void;
    fn GetProcAddress(h_module: *mut c_void, lp_proc_name: *const c_char) -> *mut c_void;
    fn GetLastError() -> u32;
}

#[cfg(target_os = "windows")]
unsafe fn load_symbol<T>(module: *mut c_void, name: &str) -> Result<T, String> {
    let cname = CString::new(name).map_err(|_| format!("invalid symbol name {name}"))?;
    let ptr = GetProcAddress(module, cname.as_ptr());
    if ptr.is_null() {
        return Err(format!("libmpv 缺少导出符号 `{name}`"));
    }
    Ok(std::mem::transmute_copy::<*mut c_void, T>(&ptr))
}

#[cfg(target_os = "windows")]
fn load_libmpv_from_path(path: &Path) -> Result<LibMpv, String> {
    let mut wide: Vec<u16> = path.as_os_str().encode_wide().collect();
    wide.push(0);

    let module = unsafe { LoadLibraryW(wide.as_ptr()) };
    if module.is_null() {
        let err = unsafe { GetLastError() };
        return Err(format!(
            "无法加载 {}（Win32 错误码 {err}）",
            path.display()
        ));
    }

    unsafe {
        Ok(LibMpv {
            dll_path: path.to_path_buf(),
            client_api_version: load_symbol(module, "mpv_client_api_version")?,
            error_string: load_symbol(module, "mpv_error_string")?,
            free: load_symbol(module, "mpv_free")?,
            create: load_symbol(module, "mpv_create")?,
            initialize: load_symbol(module, "mpv_initialize")?,
            terminate_destroy: load_symbol(module, "mpv_terminate_destroy")?,
            set_option: load_symbol(module, "mpv_set_option")?,
            set_option_string: load_symbol(module, "mpv_set_option_string")?,
            command: load_symbol(module, "mpv_command")?,
            command_string: load_symbol(module, "mpv_command_string")?,
            set_property: load_symbol(module, "mpv_set_property")?,
            set_property_string: load_symbol(module, "mpv_set_property_string")?,
            get_property: load_symbol(module, "mpv_get_property")?,
            get_property_string: load_symbol(module, "mpv_get_property_string")?,
            observe_property: load_symbol(module, "mpv_observe_property")?,
            wait_event: load_symbol(module, "mpv_wait_event")?,
            wakeup: load_symbol(module, "mpv_wakeup")?,
        })
    }
}

#[cfg(not(target_os = "windows"))]
fn load_libmpv_from_path(_path: &Path) -> Result<LibMpv, String> {
    Err("当前仅在 Windows 平台启用原生 libmpv 加载器".to_string())
}

/// Load (or retrieve cached) `LibMpv` dynamic table.
pub fn get_or_load_libmpv() -> Result<&'static LibMpv, String> {
    if let Some(lib) = LIBMPV_INSTANCE.get() {
        return Ok(lib);
    }
    let path = find_libmpv_binary()
        .ok_or_else(|| "未检测到 libmpv-2.dll，可一键下载原生硬解内核".to_string())?;
    let loaded = load_libmpv_from_path(&path)?;
    let _ = LIBMPV_INSTANCE.set(loaded);
    LIBMPV_INSTANCE
        .get()
        .ok_or_else(|| "初始化 libmpv 全局实例失败".to_string())
}

impl LibMpv {
    pub fn err_str(&self, code: c_int) -> String {
        unsafe {
            let ptr = (self.error_string)(code);
            if ptr.is_null() {
                format!("mpv error {code}")
            } else {
                CStr::from_ptr(ptr).to_string_lossy().into_owned()
            }
        }
    }

    pub fn set_opt_str(&self, ctx: *mut MpvHandle, name: &str, val: &str) -> Result<(), String> {
        let cname = CString::new(name).map_err(|e| e.to_string())?;
        let cval = CString::new(val).map_err(|e| e.to_string())?;
        let rc = unsafe { (self.set_option_string)(ctx, cname.as_ptr(), cval.as_ptr()) };
        if rc < 0 {
            Err(format!("mpv option `{name}={val}`: {}", self.err_str(rc)))
        } else {
            Ok(())
        }
    }

    pub fn set_opt_i64(&self, ctx: *mut MpvHandle, name: &str, mut val: i64) -> Result<(), String> {
        let cname = CString::new(name).map_err(|e| e.to_string())?;
        let rc = unsafe {
            (self.set_option)(
                ctx,
                cname.as_ptr(),
                MPV_FORMAT_INT64,
                (&mut val as *mut i64).cast::<c_void>(),
            )
        };
        if rc < 0 {
            Err(format!("mpv option `{name}={val}`: {}", self.err_str(rc)))
        } else {
            Ok(())
        }
    }

    pub fn set_prop_str(&self, ctx: *mut MpvHandle, name: &str, val: &str) -> Result<(), String> {
        let cname = CString::new(name).map_err(|e| e.to_string())?;
        let cval = CString::new(val).map_err(|e| e.to_string())?;
        let rc = unsafe { (self.set_property_string)(ctx, cname.as_ptr(), cval.as_ptr()) };
        if rc < 0 {
            Err(format!("mpv set `{name}`: {}", self.err_str(rc)))
        } else {
            Ok(())
        }
    }

    pub fn set_prop_f64(&self, ctx: *mut MpvHandle, name: &str, mut val: f64) -> Result<(), String> {
        let cname = CString::new(name).map_err(|e| e.to_string())?;
        let rc = unsafe {
            (self.set_property)(
                ctx,
                cname.as_ptr(),
                MPV_FORMAT_DOUBLE,
                (&mut val as *mut f64).cast::<c_void>(),
            )
        };
        if rc < 0 {
            Err(format!("mpv set `{name}`: {}", self.err_str(rc)))
        } else {
            Ok(())
        }
    }

    pub fn set_prop_i64(&self, ctx: *mut MpvHandle, name: &str, mut val: i64) -> Result<(), String> {
        let cname = CString::new(name).map_err(|e| e.to_string())?;
        let rc = unsafe {
            (self.set_property)(
                ctx,
                cname.as_ptr(),
                MPV_FORMAT_INT64,
                (&mut val as *mut i64).cast::<c_void>(),
            )
        };
        if rc < 0 {
            Err(format!("mpv set `{name}`: {}", self.err_str(rc)))
        } else {
            Ok(())
        }
    }

    pub fn set_prop_flag(&self, ctx: *mut MpvHandle, name: &str, val: bool) -> Result<(), String> {
        let cname = CString::new(name).map_err(|e| e.to_string())?;
        let mut flag: c_int = if val { 1 } else { 0 };
        let rc = unsafe {
            (self.set_property)(
                ctx,
                cname.as_ptr(),
                MPV_FORMAT_FLAG,
                (&mut flag as *mut c_int).cast::<c_void>(),
            )
        };
        if rc < 0 {
            Err(format!("mpv set `{name}`: {}", self.err_str(rc)))
        } else {
            Ok(())
        }
    }

    pub fn get_prop_str(&self, ctx: *mut MpvHandle, name: &str) -> Option<String> {
        let cname = CString::new(name).ok()?;
        let ptr = unsafe { (self.get_property_string)(ctx, cname.as_ptr()) };
        if ptr.is_null() {
            return None;
        }
        let s = unsafe { CStr::from_ptr(ptr).to_string_lossy().into_owned() };
        unsafe { (self.free)(ptr.cast::<c_void>()) };
        Some(s)
    }

    pub fn get_prop_f64(&self, ctx: *mut MpvHandle, name: &str) -> Option<f64> {
        let cname = CString::new(name).ok()?;
        let mut val: f64 = 0.0;
        let rc = unsafe {
            (self.get_property)(
                ctx,
                cname.as_ptr(),
                MPV_FORMAT_DOUBLE,
                (&mut val as *mut f64).cast::<c_void>(),
            )
        };
        if rc >= 0 {
            Some(val)
        } else {
            None
        }
    }

    pub fn get_prop_i64(&self, ctx: *mut MpvHandle, name: &str) -> Option<i64> {
        let cname = CString::new(name).ok()?;
        let mut val: i64 = 0;
        let rc = unsafe {
            (self.get_property)(
                ctx,
                cname.as_ptr(),
                MPV_FORMAT_INT64,
                (&mut val as *mut i64).cast::<c_void>(),
            )
        };
        if rc >= 0 {
            Some(val)
        } else {
            None
        }
    }

    pub fn get_prop_flag(&self, ctx: *mut MpvHandle, name: &str) -> Option<bool> {
        let cname = CString::new(name).ok()?;
        let mut flag: c_int = 0;
        let rc = unsafe {
            (self.get_property)(
                ctx,
                cname.as_ptr(),
                MPV_FORMAT_FLAG,
                (&mut flag as *mut c_int).cast::<c_void>(),
            )
        };
        if rc >= 0 {
            Some(flag != 0)
        } else {
            None
        }
    }

    pub fn observe(&self, ctx: *mut MpvHandle, userdata: u64, name: &str, format: c_int) {
        if let Ok(cname) = CString::new(name) {
            unsafe {
                let _ = (self.observe_property)(ctx, userdata, cname.as_ptr(), format);
            }
        }
    }

    pub fn run_command(&self, ctx: *mut MpvHandle, args: &[&str]) -> Result<(), String> {
        let c_strings: Vec<CString> = args
            .iter()
            .map(|a| CString::new(*a).map_err(|e| e.to_string()))
            .collect::<Result<_, _>>()?;
        let mut ptrs: Vec<*const c_char> = c_strings.iter().map(|s| s.as_ptr()).collect();
        ptrs.push(std::ptr::null());
        let rc = unsafe { (self.command)(ctx, ptrs.as_ptr()) };
        if rc < 0 {
            Err(format!("mpv cmd `{}`: {}", args.join(" "), self.err_str(rc)))
        } else {
            Ok(())
        }
    }
}

/// Download and install official x86_64 `libmpv-2.dll` from `zhongfly/mpv-winbuild`
/// into `%LOCALAPPDATA%\Oublier\bin\libmpv-2.dll` using Windows system proxy + native `tar.exe`.
#[cfg(target_os = "windows")]
pub fn install_managed_libmpv() -> Result<PathBuf, String> {
    if let Some(existing) = find_libmpv_binary() {
        return Ok(existing);
    }

    let bin_dir = managed_libmpv_dir();
    std::fs::create_dir_all(&bin_dir)
        .map_err(|e| format!("无法创建组件目录 {}: {e}", bin_dir.display()))?;

    let stage_dir = bin_dir.join("_mpv_stage");
    let _ = std::fs::remove_dir_all(&stage_dir);
    std::fs::create_dir_all(&stage_dir)
        .map_err(|e| format!("无法创建临时解压目录: {e}"))?;

    let archive_path = stage_dir.join("mpv-dev.7z");
    let dest_dll = managed_libmpv_path();

    let ps_script = format!(
        r#"$ErrorActionPreference = 'Stop'
$headers = @{{ 'User-Agent' = 'Oublier' }}
$rel = Invoke-RestMethod -UseBasicParsing -Headers $headers -Uri 'https://api.github.com/repos/zhongfly/mpv-winbuild/releases/latest'
$asset = $rel.assets | Where-Object {{ $_.name -match '^mpv-dev-x86_64-[0-9]+-git-.*\.7z$' }} | Select-Object -First 1
if (-not $asset) {{
  $asset = $rel.assets | Where-Object {{ $_.name -like 'mpv-dev-*x86_64*.7z' }} | Select-Object -First 1
}}
if (-not $asset) {{ throw '未在 zhongfly/mpv-winbuild 发布页找到 x86_64 libmpv 构建包' }}
Invoke-WebRequest -UseBasicParsing -Headers $headers -Uri $asset.browser_download_url -OutFile '{archive}'
"#,
        archive = archive_path.to_string_lossy().replace('\'', "''")
    );

    let mut dl = Command::new("powershell.exe");
    dl.args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", &ps_script]);
    dl.creation_flags(CREATE_NO_WINDOW);
    let dl_out = dl
        .output()
        .map_err(|e| format!("无法启动下载任务: {e}"))?;
    if !dl_out.status.success() {
        let stderr = String::from_utf8_lossy(&dl_out.stderr);
        let _ = std::fs::remove_dir_all(&stage_dir);
        return Err(format!("下载 libmpv 内核失败：{}", stderr.trim()));
    }

    let mut tar = Command::new("tar.exe");
    tar.args([
        "-xf",
        &archive_path.to_string_lossy(),
        "-C",
        &stage_dir.to_string_lossy(),
    ]);
    tar.creation_flags(CREATE_NO_WINDOW);
    let tar_out = tar
        .output()
        .map_err(|e| format!("无法解压 libmpv 压缩包: {e}"))?;
    if !tar_out.status.success() {
        let stderr = String::from_utf8_lossy(&tar_out.stderr);
        let _ = std::fs::remove_dir_all(&stage_dir);
        return Err(format!("解压 libmpv 失败：{}", stderr.trim()));
    }

    let extracted_dll = find_file_recursive(&stage_dir, "libmpv-2.dll")
        .ok_or_else(|| "解压包中未找到 libmpv-2.dll".to_string())?;
    std::fs::copy(&extracted_dll, &dest_dll)
        .map_err(|e| format!("写入 libmpv-2.dll 失败: {e}"))?;
    let _ = std::fs::remove_dir_all(&stage_dir);

    Ok(dest_dll)
}

#[cfg(not(target_os = "windows"))]
pub fn install_managed_libmpv() -> Result<PathBuf, String> {
    Err("自动安装 libmpv 仅支持 Windows 平台".to_string())
}

fn find_file_recursive(dir: &Path, filename: &str) -> Option<PathBuf> {
    let entries = std::fs::read_dir(dir).ok()?;
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_file() {
            if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
                if name.eq_ignore_ascii_case(filename) {
                    return Some(path);
                }
            }
        } else if path.is_dir() {
            if let Some(found) = find_file_recursive(&path, filename) {
                return Some(found);
            }
        }
    }
    None
}
