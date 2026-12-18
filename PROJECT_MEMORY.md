# Oublier 项目记忆（Project Memory）
> 最后更新：2026-12-18 | 当前版本：`v0.2.0` | 分支：`main`（已提交并推送 `v0.2.0` Tag 触发 Release）

## 1. 项目定位与技术栈
- **定位**：Windows 本地桌面极简视频 / 音频播放器（纯黑白手绘手账风）
- **仓库**：`https://github.com/Ziyouzhen1009/Oublier`
- **技术栈**：Tauri 2（Rust 后端 + Windows WebView2）+ React 19 + TypeScript 5.8 + Vite 6 + `motion` + 离线内置字体 `@fontsource/zcool-kuaile`（站酷快乐体）

## 2. 用户审美与不可违背的约束（最高优先级）
- **手绘手账美学（不可违背）**：彻底取消液态玻璃与多余花哨装饰，全界面统一使用站酷快乐体（`var(--font-sketch)`）：
  - **主界面 / 首页与音乐播放页（彩晕柔焦 + 纯黑白旋转手绘圆盘）**：
    - **首页**：原封面彩色柔焦模糊氛围背景 + 居中旋转的纯黑白钢笔手绘圆形唱片（带唱片纹与轴心孔，`SketchCoverCanvas`）+ 唱片正下方 3 枚无外框手绘圆形控制键（上一首 / 播放暂停 / 下一首），首页隐藏底部横条；切往其他页时，中央手绘唱片通过 Framer Motion `LayoutGroup` + `layoutId="oublier-vinyl-disc"` 物理弹簧飞入左下角横条。
    - **媒体书架与设置页**：纯白画布（`#ffffff`）+ 墨黑线条（`#1c1e24`）+ 左侧可折叠 `54px` 浅灰侧栏（`#f2f3f5`，底部「设置」入口）；设置页**无顶部分栏**，精简保留 **音频输出**、**播放交互** 与 **开源与许可** 三块。
    - **音乐播放页（`SoundscapeStage`）**：完整延续首页视觉——彩色柔焦模糊封面背景 + 左侧旋转纯黑白钢笔手绘圆形唱片与歌名/歌手 + 右侧无框悬浮墨黑手绘歌词（带手绘波浪下划线）；无操作 2.6 秒后自动隐藏顶部栏与底部控制岛，仅留唱片与歌词沉浸展示；支持 `F` 键、底栏全屏按钮与双击空白背景全屏，大屏/全屏下唱片与歌词等比铺满全屏，唤醒后的 HUD 同步采用素白手绘纸风格。
  - **视频播放与桌面小窗（哑光炭黑手账风）**：视频播放页（`CinemaStage` / PiP）与浮动音乐小窗（`AudioMini`）延续哑光深炭纸底（`#15171c` / `#0e1015`）+ 素白双线手绘框 + 45° 斜线排线投影（`SketchPanel`）。
- **启动与关闭交互闭环（最高优先级）**：
  - **启动即见主界面**：点开软件图标第一步直接进入融合后的**素白手绘主界面**（默认 `首页`，左侧一键切换 `本地视频` / `本地音乐` / `最近播放` / `本地文件夹` / 底部 `设置`）。
  - **关闭主界面 → 折叠为桌面悬浮精灵**：空闲时点击主界面右上 `×` 收折为桌面透明悬浮三角精灵（`176×212`）；轻点悬浮精灵重新展开主界面，拖入文件秒播，悬停仅现单枚退出 `×` 彻底退出软件。
  - **播放态关闭 → 灵动精灵小窗继续播放；小窗关闭 → 直接退出软件**：播放大窗点右上 `×` 无缝收缩为手绘小窗继续播放；**在小窗（音乐小窗或视频 PiP）点击 `×` 则直接退出 Oublier**（不再绕回三角浮窗）；点击大窗左上 `←` 返回主界面（听歌时后台无缝续播）。
  - **小窗与浮窗视觉联动**：音乐小窗（`408×128` 透明无框）化身为**旋转手绘黑胶 + 趴在唱片边缘随节拍呼吸的迷你 Oublier 三角精灵 + 飘浮小音符 + 底部手绘底影 + 支持长歌词自适应平滑左右滚动（Marquee）且悬停展开操控条的实时歌词丝带**；轻点黑胶播放/暂停、双击展开大窗。
- **无感静默在线歌词**：绝不向用户展示搜词框、加载提示或来源标签；歌曲缺失本地/内嵌歌词时后台静默自动联网匹配（网易云 + LRCLIB）并平滑填补到无框悬浮手绘歌词区。

## 3. 本地环境与开发/启动习惯
- **工具链**：Node.js（`C:\Program Files\nodejs\npm.cmd`）、Rust（`C:\Users\Oublier\.cargo\bin\cargo.exe`）、Visual Studio Community 2026。
- **启动习惯**：用户习惯在 VS 中直接点击绿色 **`▶ Oublier`** 按钮（`.vs/launch.vs.json` 直接运行 `src-tauri\target\release\oublier.exe`）。
- **本地构建命令**（`src-tauri/Cargo.toml` 已启用 `default = ["custom-protocol"]`）：
  1. `npm.cmd run build`（PowerShell 必须用 `npm.cmd` 避开 `npm.ps1` 策略）
  2. `cargo build --release --manifest-path src-tauri\Cargo.toml --offline`
- **发版机制**：推送 `v*` 标签触发 `.github/workflows/release.yml`（`windows-latest` + `softprops/action-gh-release@v2`），自动编译并发布 NSIS 安装包、MSI 安装包与单文件便携版。

## 4. 核心目录与关键文件地图
- `src/App.tsx`：四态舞台调度（`library` 融合主界面 / `sanctuary` 桌面悬浮精灵 / `cinema` / `soundscape`）、全局拖放与滚轮调音
- `src/design-system/SketchPanel.tsx` / `sketch-panel.css`：纯黑白哑光深炭手绘底板系统（用于深色播放态 HUD、抽屉与音乐小窗歌词丝带）
- `src/styles/sketch-stages.css`：极简无框手绘音频舞台、灵动黑胶精灵小窗、手绘 PiP 以及素白手绘主界面/媒体书架（含艺人/专辑视图）全部样式
- `src/stages/LibraryStage.tsx`：融合素白手绘主界面与本地媒体书架（`54px` 可折叠 `≡` 侧栏、`首页` 经典大三角、`本地视频`、`本地音乐` 含 `全部歌曲 / 艺人 / 专辑` 三级筛选与艺人/专辑详情下钻、`最近播放`、`本地文件夹` 与底部后台播放条）
- `src/stages/SanctuaryStage.tsx`：关窗后收折的桌面纯透明手绘三角精灵（轻点展开主界面、拖入秒播、按住挪位、悬停单枚退出 `×`）
- `src/stages/CinemaStage.tsx`：双模全画幅视频舞台（`libmpv` D3D11VA 硬解 / WebView2 兜底 + 手绘 PiP 悬停控制条）
- `src/stages/SoundscapeStage.tsx`：延续首页彩晕柔焦背景 + 旋转手绘圆形唱片 + 右侧无框悬浮墨黑手绘歌词（大屏铺满全屏、无操作隐藏 HUD、双击空白全屏）与灵动黑胶精灵小窗（`AudioMini`）
- `src/components/settings/SettingsView.tsx`：无顶部分栏的单页极简纯白手绘设置页，仅保留 **音频输出**（WASAPI 输出设备与独占模式）、**播放交互**（视频断点续播、自动静默歌词）与 **开源与许可**（MIT 与真实第三方组件声明）
- `src/components/sketch/SketchCoverCanvas.tsx`：纯前端 `fetch(mode:'cors') -> Blob -> Canvas` 实时黑白钢笔素描生成器（Color-Dodge 铅笔底 + 3×3 Sobel 钢笔轮廓 + 45° 斜线排线阴影 + 内存 LRU 缓存），规避 WebView2 非 CORS 图片缓存冲突
- `src/components/sketch/SketchIcons.tsx`：全站黑白手绘 SVG 图标、双色调（`dark`/`light`）黑胶/打板器、迷你精灵伴侣、飘浮音符、艺人/专辑图标与首页大三角
- `src/components/hud/TopBar.tsx` / `ControlIsland.tsx` / `PlaylistDrawer.tsx` / `ToastPill.tsx` / `VideoSettingsDrawer.tsx` / `AudioSettingsDrawer.tsx`：全套统一手绘浮卡 HUD（已彻底移除 `LiquidGlass`）
- `src/core/usePlayerController.ts`：三引擎播放状态机、后台静默在线寻词、启动主界面与关窗收精灵/小窗分流
- `src-tauri/src/library.rs`：本地媒体书架扫描器 + 纯 Rust `symphonia` 音频标签（标题/艺人/专辑/曲目号/时长）提取与持久化缓存（`%LOCALAPPDATA%\Oublier\library-meta-cache.json`）
- `src-tauri/src/lyrics_online.rs`：零依赖 Windows 原生 WinHTTP FFI 双源在线歌词引擎（网易云 + LRCLIB 并行检索与 `%LOCALAPPDATA%\Oublier\lyrics-cache` 离线缓存）
- `src-tauri/src/window_shell.rs`：单窗口四态引擎（启动 `Player` 主界面 ↔ 透明无框 `Widget` `176×212` ↔ `Pip` `480×270` ↔ 透明无框 `AudioMini` `408×128`，支持小窗收精灵原地位置衔接）
- `src-tauri/src/media_server.rs` / `mpv_*.rs` / `audio_*.rs` / `lib.rs`：本地流媒体与封面/缩略图缓存、`libmpv` 硬解、Rust `symphonia+wasapi` Hi-Fi 音频与命令注册

## 5. 当前进度快照
- **已完成**：
  - 全面去除液态玻璃，统一手绘手账视觉（哑光深炭视频页/小窗 + 素白主界面/媒体书架/设置页 + 彩晕柔焦手绘圆盘首页与音乐播放页）
  - 首页升级为「彩色柔焦封面背景 + 居中旋转手绘圆形唱片 + 3 枚无外框手绘圆钮」，并实现首页 ↔ 其他页圆形唱片物理飞入左下角横条动效；修复缓存竞态闪黑与媒体书架滚动条/窗口缩放热区冲突
  - 本地音乐新增行业标准的 `全部歌曲 / 艺人 / 专辑` 分类与详情下钻（`symphonia` 真实标签与本地缓存）；设置页精简为无顶部分栏的纯白单页（音频输出 / 播放交互 / 开源与许可）
  - 音乐播放页延续首页彩晕背景与旋转手绘圆盘 + 右侧无框悬浮墨黑手绘歌词，匹配素白手绘 HUD，支持无操作 2.6 秒自动隐藏全部控件、大屏/全屏自适应铺满（`F` 键 / 全屏按钮 / 双击空白背景）
  - 彻底静默化在线歌词检索，音乐小窗支持长歌词自适应左右滚动（Marquee）且关闭小窗直接退出软件
  - 修复 Windows WASAPI 独占模式事件驱动未等待硬件事件导致音频极速快进的 Bug；修复最小化后台切歌误弹窗口抢焦点的 Bug
  - 版本号统一升级至 `0.2.0` 并更新 `.github/workflows/release.yml` 发版说明
- **进行中 / 未完成**：无阻塞项，GitHub Actions 自动构建发布 `v0.2.0` Windows 安装包与便携版
- **Git / Release 状态**：全部改动已提交并推送 `main` 与 `v0.2.0` 标签，触发自动 Release 构建

## 6. 避坑指南（已解决的典型问题）
- **PowerShell `npm` 拦截**：始终使用 `npm.cmd` 避免 `npm.ps1` 执行策略报错。
- **编译 `os error 5` 文件占用**：用户未关闭运行中的 `oublier.exe` 时 `cargo build --release` 会报权限拒绝，提醒用户关闭旧窗口后再编译。
- **无框窗口缩放边缘 vs 滚动条冲突**：`.window-resize-layer` 位于 `z-index: 95`，右侧 `.resize-edge-e` 必须严格控制在 `4px` 以内，且主滚动区（如 `.lib-scroll-area`）需保留 `margin-right: 7px` 安全间隙，才能保证滚动条拖拽顺滑不抢光标。
- **Windows 11 纯透明无框浮窗关键点**：`widget` 与 `audiomini` 模式下均需同时设置 `set_shadow(false)`、`DWMWA_SYSTEMBACKDROP_TYPE = DWMSBT_NONE (1)`、`DWMWA_WINDOW_CORNER_PREFERENCE = DWMWCP_DONOTROUND (1)`、`DWMWA_BORDER_COLOR = DWMWA_COLOR_NONE (0xFFFFFFFE)`，且 `.oublier-shell` 背景为 `transparent`。
- **启动模式与 `widget_pos` 保护**：`WindowShellState::new()` 初始 `mode` 必须设为 `ShellMode::Player`，避免启动调用 `initialize_as_player` 时误将初始窗口坐标覆写进持久化 `widget_pos`。
- **WebView2 图片 CORS 缓存冲突**：同一本地 `/cover/` 或 `/thumb/` URL 被普通 `<img>` 缓存后再用 `<img crossOrigin="anonymous">` 加载到 Canvas 会触发 Chromium 跨域缓存拦截；解法：`media_server.rs` 响应头增加 `Vary: Origin`，且 `SketchCoverCanvas.tsx` 使用 `fetch(src, { mode: "cors", cache: "no-store" }) -> Blob -> ObjectURL` 加载绘制。
- **React 父子 `useEffect` 竞态导致圆盘闪黑**：勿在父组件单独维护 `sketchStatus` 并在 `useEffect` 重置，改为由 `SketchCoverCanvas` 同步读取内存 `SKETCH_DATA_CACHE` 并自带 `fallback` 与 stale-while-revalidate。
- **最小化切歌误弹窗口**：`usePlayerController.ts` 中启动级 `useEffect`（调用 `showAndFocusWindow()` 并订阅原生拖放/窗口尺寸）严禁依赖会随 `media` 变化的 `openLocalPaths`，必须通过 `openLocalPathsRef` 保持 `[]` 仅挂载执行一次；同时 `window_shell.rs::apply_player_mode` 在已处于 `ShellMode::Player`（非首次初始化）时禁止重设位置/抢焦点。
- **WASAPI 独占事件驱动模式 `GetCurrentPadding()` 恒为 0**：Windows `EventsExclusive` 双缓冲模式下 `get_available_space_in_frames()` 始终返回完整 `buffer_frames` 而不归零，不能依赖 `avail == 0` 才调用 `wait_for_event`（否则 CPU 狂转导致声音百倍快进）；必须启动前先预填一帧静音，并在每次循环先阻塞等待硬件事件后再写入整块 `buffer_frames`。
- **Windows 便携版 `portable.exe` 误触发管理员提权**：`tauri_build::build()` 默认内嵌的 Manifest 缺少 `<trustInfo>`（`asInvoker`）与 Win10/11 兼容声明，容易被 Windows 误判为旧版安装程序而强求 UAC；必须在 `src-tauri/build.rs` 中通过 `WindowsAttributes::new().app_manifest(...)` + `tauri_build::try_build(...)` 显式注入 `requestedExecutionLevel level="asInvoker"` 与 Windows 10/11 `<supportedOS>`，并在 `tauri.conf.json` 锁定 `nsis.installMode: "currentUser"`。
- **Tokio 异步中勿跨 `await` 持标准 `RwLock` 锁**：`media_server.rs` 查内存缓存需先 `cloned()` 释放锁再异步写入 socket。

## 7. 下一步待办（按优先级）
- [ ] 下周发布 `v0.2.1` 热修 Release（`main` 已合入 `asInvoker` Windows Manifest 与中文免管理员 NSIS 配置，升版本号打 Tag 即可出包）
- [ ] 按需扩展新功能（可选申请 SignPath Foundation 免费开源代码签名、自动打包 `libmpv-2.dll`、系统媒体键 SMTC 集成）
