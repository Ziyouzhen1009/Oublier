# Oublier 项目记忆（Project Memory）
> 最后更新：2026-12-17 | 当前版本：`v0.1.0`（待发 `v0.2.0`） | 分支：`main`（与 `origin/main` 已同步）

## 1. 项目定位与技术栈
- **定位**：Windows 本地桌面极简视频 / 音频播放器（手绘手账风 + 液态玻璃浮层）
- **仓库**：`https://github.com/Ziyouzhen1009/Oublier`
- **技术栈**：Tauri 2（Rust 后端 + Windows WebView2）+ React 19 + TypeScript 5.8 + Vite 6 + `motion` + 离线内置字体 `@fontsource/zcool-kuaile`（站酷快乐体）

## 2. 用户审美与不可违背的约束（最高优先级）
- **纯黑白极简手绘美学（不可违背）**：已取消三套配色切换，全应用统一为**纯净黑白单色**（炭黑手绘墨线 `#1c1e24` + 素白纸底 `#ffffff` + 深色观影画布 + 烟熏光学液态玻璃），拒绝多余彩色装饰与文字堆砌。
- **桌面悬浮精灵形态（最新核心架构）**：取消传统桌面端大白主页启动方式，启动即在桌面右侧以 **100% 透明无框置顶浮窗（`176×212`）** 悬浮呈现「黑白手绘双轮廓排线三角 + 手绘斜线投影」（三角内部衬素白纸底防深浅壁纸干扰，周围完全透明无任何方框或系统 1px 灰边）；平时零文字零按钮，悬停时仅在投影下方轻盈浮现 1 枚黑白迷你退出圆键 `×`。
- **浮窗 ↔ 播放窗闭环**：轻点三角选文件、按住拖动自由换位并持久化记忆位置、拖入视频/音频直接展开为圆角阴影播放窗口；播放态点击右上角 `×` 停止播放并优雅收回桌面悬浮三角；点击浮窗悬停迷你 `×` 才是退出软件。
- **视频页强可读性**：视频态悬浮液态玻璃（`ControlIsland` / 字幕菜单 / 播放列表 / 顶部胶囊）统一采用「烟熏光学液态玻璃」（`brightness(0.56-0.64)` + 深烟熏底色 + 边缘微暗托底），确保纯白 PPT / 课件画面下所有文字与按钮清晰锐利。
- **全站手绘统一**：悬浮三角、底影、窗口控制键及播放页控制按钮统一使用定制黑白手绘 SVG（`SketchIcons.tsx`）；应用图标固定为「素白手账」方案。

## 3. 本地环境与开发/启动习惯
- **工具链**：Node.js（`C:\Program Files\nodejs\npm.cmd`）、Rust（`C:\Users\Oublier\.cargo\bin\cargo.exe`）、Visual Studio Community 2026。
- **启动习惯**：用户习惯在 VS 中直接点击绿色 **`▶ Oublier`** 按钮（`.vs/launch.vs.json` 直接运行 `src-tauri\target\release\oublier.exe`）。
- **本地构建命令**（`src-tauri/Cargo.toml` 已启用 `default = ["custom-protocol"]`）：
  1. `npm.cmd run build`（PowerShell 必须用 `npm.cmd` 避开 `npm.ps1` 策略）
  2. `cargo build --release --manifest-path src-tauri\Cargo.toml --offline`
- **发版机制**：推送 `v*` 标签触发 `.github/workflows/release.yml`（`windows-latest` + `softprops/action-gh-release@v2`），自动编译并发布 NSIS 安装包（`*-setup.exe`）、MSI 安装包（`*.msi`）与单文件便携版（`*-portable.exe`）。

## 4. 核心目录与关键文件地图
- `src/App.tsx`：三态舞台调度、全局拖放、滚轮调音与窗口关闭分流
- `src/stages/SanctuaryStage.tsx`：桌面右侧纯透明悬浮手绘精灵（黑白悬浮呼吸三角 + 逆向呼吸手绘斜线投影 + 轻点选片/按住拖拽分流 + 悬停黑白迷你退出圆键）
- `src-tauri/src/mpv_ffi.rs`：零额外依赖的 Windows `libmpv-2.dll` 动态加载器与 `zhongfly/mpv-winbuild` 一键自动下载安装器（`%LOCALAPPDATA%\Oublier\bin\libmpv-2.dll`）
- `src-tauri/src/mpv_host.rs`：Win32 同步底层视频宿主窗口（`OublierMpvHost` + `SetWindowSubclass` 监听主窗 `WM_WINDOWPOSCHANGED`/`WM_SIZE`/`WM_ACTIVATE`，零延迟跟随缩放/拖动/置顶/圆角）
- `src-tauri/src/mpv_engine.rs`：原生 `libmpv` 视频解码内核（`vo=gpu-next` + `d3d11` + `hwdec=auto-safe`、事件线程推送 `oublier://mpv-state`、原生 `libass`/PGS 字幕、多音轨、画面比例/旋转/镜像/调色、A-B 循环、逐帧步进与 PNG 截图）
- `src-tauri/src/audio_dsp.rs`：纯 Rust 立体声实时 DSP 管线（10 段 RBJ Biquad 图形均衡器、前级增益、声道平衡、单声道、防削波软限幅、Bit-Perfect 透明直通判定、32f/32i/24i/16i PCM 打包器与实时 RMS 能量提取）
- `src-tauri/src/audio_engine.rs`：Rust 原生 Hi-Fi 音频引擎（`symphonia` 原生解码 FLAC/ALAC/WAV/AIFF/MP3/AAC/Vorbis/MKA + FFmpeg PCM 兜底 APE/WMA/Opus/AC3/DTS/WV + `wasapi` 共享/Bit-Perfect 独占双模式、设备实时热切换、切歌 Crossfade、变速重采样与热插拔自动恢复）
- `src-tauri/src/window_shell.rs`：单窗口四态无缝切换引擎（`Widget` 透明悬浮三角 ↔ `Player` 圆角播放窗 ↔ `Pip` 迷你视频画中画 `480×270` ↔ `AudioMini` 桌边迷你歌词胶囊 `372×92`）
- `src/components/hud/VideoSettingsDrawer.tsx`：借鉴 IINA Quick Settings 的黑白烟熏视频快捷设置抽屉（画面 / 音频 / 字幕 / 工具四页，含断点续播、A-B 循环、逐帧、截图、画中画、硬件解码与交互习惯）
- `src/components/hud/AudioSettingsDrawer.tsx`：黑白烟熏 Hi-Fi 音频设置抽屉（10 段垂直推子 EQ + 6 套预设 + 前级/平衡/单声道/软限幅 / Windows WASAPI 输出设备列表与独占模式开关 / Crossfade 淡入淡出、睡眠定时与迷你歌词胶囊）
- `src/stages/CinemaStage.tsx`：双模全画幅视频舞台（启用 `libmpv` 时纯透明画布直接透出底层 D3D11VA 硬解视频并支持迷你 PiP 悬停控制；无 DLL 时无缝回退 WebView2 + FFmpeg 流）
- `src/stages/SoundscapeStage.tsx`：Hi-Fi 音频舞台（由 Rust DSP 实时 RMS 驱动律动光晕唱片、专辑封面取色、Apple Music 式同步滚动歌词、Hi-Fi 采样率/Bit-Perfect 徽章，以及 `AudioMini` 桌边迷你歌词悬浮胶囊形态）
- `src/components/sketch/SketchIcons.tsx`：全站黑白手绘 SVG 图标库与悬浮双轮廓排线播放三角
- `src/components/hud/TopBar.tsx` / `ControlIsland.tsx` / `PlaylistDrawer.tsx`：顶部浮条、底部 60fps 悬浮控制岛（含进度条悬停缩略图预览与 A-B 循环区间标注）、右侧液态玻璃播放列表抽屉
- `src/core/usePlayerController.ts`：统一三引擎播放状态机（原生 `libmpv` 视频 + Rust `symphonia/wasapi` Hi-Fi 音频 + WebView2/FFmpeg 兜底）、断点续播、EQ/输出配置持久化、睡眠定时与专业快捷键
- `src-tauri/src/lib.rs`：Tauri 命令注册（全套 `mpv_*` 与 `audio_*` 接口）、原生拖放与退出清理
- `src-tauri/src/media.rs`：扩展媒体分类（支持 MKV/AVI/MOV/FLV/TS/M2TS/WMV/RMVB/MPEG/VOB/3GP/MXF 及 WMA/APE/AIFF/AC3/DTS 等）、同目录自然排序扫描（如 `E2` 在 `E10` 前）、多文件/文件夹聚合
- `src-tauri/src/media_server.rs`：Rust 异步 `127.0.0.1` 本地流媒体服务（原生 Byte-Range `/media/...` + FFmpeg 实时 fMP4 `/transcode/...` + 封面 `/cover/...` + 视频进度条缩略图 `/thumb/...`）
- `src-tauri/src/transcoder.rs`：FFmpeg 探测（含内封字幕元数据）与 4 级智能解码策略引擎（`Direct` / `RemuxCopy` / `RemuxAudio` / `Transcode` / `AudioTranscode` + 图形字幕烧录）及内置一键下载安装器
- `src-tauri/src/subtitles.rs`：同目录外挂字幕自动发现、UTF-8/UTF-16/GB18030(GBK) 多编码解码、SRT/VTT/ASS 解析（自动过滤 ASS 矢量绘图代码）与内封字幕流提取
- `src-tauri/src/audio_meta.rs`：音频元数据、内嵌/目录专辑封面提取（`/cover/...`）与外挂 `.lrc`/内嵌歌词同步解析（支持双语合并、多时间戳、`[offset:]`、多编码）
- `src/components/hud/WindowResizeHandles.tsx`：无边框窗口 8 方向边缘/四角原生缩放热区
- `.github/workflows/release.yml`：Windows 自动构建与 GitHub Release 发布流

## 5. 当前进度快照
- **已完成**：
  - 全站黑白手绘 SVG 图标 + 离线站酷快乐体 + 「素白手账」应用图标
  - 桌面右侧悬浮手绘精灵改版（启动即纯透明无框悬浮黑白三角 + 手绘斜线投影 + 自由拖拽记位置 + 拖入/点选展开播放 + 关闭收回浮窗 + 悬停黑白退出圆键）
  - 无边框窗口 8 方向顺滑缩放/拖动、最大化/全屏冲突修复、视频页烟熏液态玻璃强可读性（纯白 PPT 画面清晰锐利）
  - 同目录自动扫描自然排序 + 拖入多文件/文件夹 + 60fps 悬浮控制岛 + 右侧播放列表抽屉（顺序/单曲循环/随机）
  - 全格式智能解码兜底引擎（FFmpeg 4 级策略）与完整内封/外挂字幕 + `.lrc`/内嵌歌词同步 + 真实专辑封面提取
  - **视频方案 B（原生 `libmpv` 硬件硬解内核 + IINA 式视频设置系统）**：零依赖动态加载 `libmpv-2.dll`（已部署至 `%LOCALAPPDATA%\Oublier\bin\libmpv-2.dll`）+ Win32 `OublierMpvHost` 同步底层窗口，实现 D3D11VA/HDR 零转码硬解、原生 `libass`/PGS 字幕、多音轨、画面比例/旋转/镜像/调色、150% 音量增益、音画/字幕延迟微调、A-B 片段循环、逐帧步进、高清截图、断点续播、悬停进度条缩略图预览与迷你画中画（PiP）
  - **音频方案 B（Rust 原生 Hi-Fi 后端 `symphonia` + `wasapi` + 音频设置与迷你歌词胶囊）**：原生无损解码（FLAC/ALAC/WAV/AIFF/MP3/AAC/Vorbis + FFmpeg PCM 全格式兜底）、10 段 RBJ Biquad 图形均衡器 + 6 套预设、前级增益/平衡/单声道/防削波软限幅、Windows WASAPI 输出设备热切 + Bit-Perfect 独占直通 DAC（暂停/退出自动释放设备）、切歌 Crossfade 淡入淡出、睡眠定时（含 5 秒轻柔淡出）以及 `372×92` 桌边迷你悬浮歌词/封面胶囊
  - GitHub Actions Windows 自动发版流水线（`.github/workflows/release.yml`）与首版 `v0.1.0` Release 发布
- **进行中 / 未完成**：待明日继续实测 Rust 原生 Hi-Fi 音频后端、10 段 EQ、WASAPI 独占/设备切换与迷你歌词胶囊，按需微调后发版 `v0.2.0`
- **Git / Release 状态**：今日全套改动已提交并推送至 `origin/main`（工作区干净）；最新 Release 为 `v0.1.0`

## 6. 避坑指南（已解决的典型问题）
- **PowerShell `npm` 拦截**：始终使用 `npm.cmd`（或绝对路径 `C:\Program Files\nodejs\npm.cmd`）避免 `npm.ps1` 执行策略报错。
- **编译 `os error 5` 文件占用**：用户未关闭运行中的 `oublier.exe` 时 `cargo build --release` 会报权限拒绝，提醒用户关闭旧窗口后再编译。
- **沙箱网络限制**：`git push` 等联网操作需在沙箱外执行；普通本地编译、测试和 `git status/add/commit` 在沙箱内即可完成。
- **窗口控制冲突**：已修复右上角最大化/还原/最小化按钮在全屏态及拖拽区被拦截的问题，新增顶部交互按钮需加 `onMouseDown={(e) => e.stopPropagation()}`。
- **Windows 11 纯透明无框悬浮精灵关键点**：`widget` 模式下必须同时设置 `set_shadow(false)`、`DWMWA_SYSTEMBACKDROP_TYPE = DWMSBT_NONE (1)`、`DWMWA_WINDOW_CORNER_PREFERENCE = DWMWCP_DONOTROUND (1)`、`DWMWA_BORDER_COLOR = DWMWA_COLOR_NONE (0xFFFFFFFE)`，且**不能**在 `set_shadow(false)` 后再调 `DwmExtendFrameIntoClientArea(-1)`，否则 Win11 会画出 1px 灰框或矩形阴影；`player` 模式下再恢复 `set_shadow(true)` 与 `DWMWCP_ROUND`；无边框缩放由 `WindowResizeHandles` + `core:window:allow-start-resize-dragging` 实现。
- **Windows 11 Tauri 2 + `libmpv` 透明 HUD 叠加关键点**：`tao` 对透明窗口启用了 `DwmEnableBlurBehindWindow`，若把 `libmpv` 塞进同父级 `WS_CHILD` 容易与 WebView2 DirectComposition 发生遮挡冲突；采用独立的 `WS_POPUP | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_TRANSPARENT` 底层宿主窗口，并通过 `SetWindowSubclass` 在主窗 `WM_WINDOWPOSCHANGED` 同期执行 `SetWindowPos(video_hwnd, main_hwnd, ...)` 紧锁在透明 WebView2 正后方，同时将 `.oublier-shell[data-theme="cinema"][data-mpv="true"]` 与 `.cinema-stage[data-mpv="true"]` 设为 `background: transparent`，可 100% 稳定实现 DWM 原生透明叠加与零延迟跟随；动态 `LoadLibraryW` 加载 `libmpv-2.dll` 无需 `clang`/bindgen，保持离线极速编译；下载 GitHub 资源时 Windows 优先用 PowerShell `Invoke-WebRequest` 自动走系统代理，配合系统内置 `tar.exe` 解压 `.7z`。

## 7. 下一步待办（按优先级）
- [ ] 用户实测 Rust 原生 Hi-Fi 音频解码、10 段均衡器 EQ、WASAPI 独占/设备切换、Crossfade 淡入淡出、睡眠定时与桌边迷你歌词胶囊
- [ ] 更新 `.github/workflows/release.yml`（按需自动打包 `libmpv-2.dll`），整理提交所有改动并发布 `v0.2.0` Release
