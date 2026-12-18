import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { SketchPanel } from "@/design-system/SketchPanel";
import {
  SketchCameraIcon,
  SketchCheckIcon,
  SketchCloseIcon,
  SketchFlipIcon,
  SketchFolderIcon,
  SketchFrameStepIcon,
  SketchPipIcon,
  SketchResetIcon,
  SketchRotateIcon,
} from "@/components/sketch/SketchIcons";
import {
  formatTime,
  type HwdecMode,
  type MpvTrack,
  type OnEndBehavior,
  type PlaybackPreferences,
  type SubtitleTrack,
  type VideoAspectMode,
  type VideoEqPayload,
  type VideoSettingsState,
  type WheelAction,
} from "@/core/types";

type SettingsTab = "video" | "audio" | "subtitle" | "tools";

interface VideoSettingsDrawerProps {
  open: boolean;
  useMpv: boolean;
  mpvAvailable: boolean;
  isInstallingMpv: boolean;
  videoSettings: VideoSettingsState;
  prefs: PlaybackPreferences;
  volume: number;
  abLoopA: number | null;
  abLoopB: number | null;
  currentTime: number;
  videoMeta: {
    width: number;
    height: number;
    fps: number;
    videoCodec: string | null;
    audioCodec: string | null;
    hwdecCurrent: string | null;
  };
  mpvAudioTracks: MpvTrack[];
  activeAudioId: number | null;
  mpvSubtitleTracks: MpvTrack[];
  activeMpvSubtitleId: number | null;
  fallbackSubtitleTracks: SubtitleTrack[];
  activeFallbackSubtitleId: string | null;
  isPip: boolean;
  onClose: () => void;
  onHoverChange: (hovered: boolean) => void;
  onAspectChange: (mode: VideoAspectMode) => void;
  onRotateBy: (delta: number) => void;
  onToggleFlipH: () => void;
  onToggleFlipV: () => void;
  onEqChange: (patch: Partial<VideoEqPayload>) => void;
  onResetVideo: () => void;
  onHwdecChange: (mode: HwdecMode) => void;
  onToggleDeinterlace: () => void;
  onSelectAudioTrack: (id: number) => void;
  onVolumeChange: (v: number) => void;
  onAudioDelayChange: (sec: number) => void;
  onSelectSubtitleTrack: (id: string | number | null) => void;
  onPickExternalSubtitle: () => void;
  onSubDelayChange: (sec: number) => void;
  onSubScaleChange: (scale: number) => void;
  onSubPosChange: (pos: number) => void;
  onSetAbPoint: (which: "a" | "b") => void;
  onClearAbLoop: () => void;
  onFrameStep: (forward: boolean) => void;
  onTakeScreenshot: (withSubtitles: boolean) => void;
  onTogglePip: () => void;
  onUpdatePrefs: (patch: Partial<PlaybackPreferences>) => void;
  onInstallMpv: () => void;
}

const ASPECT_OPTIONS: { value: VideoAspectMode; label: string }[] = [
  { value: "auto", label: "原始" },
  { value: "16:9", label: "16:9" },
  { value: "4:3", label: "4:3" },
  { value: "21:9", label: "21:9" },
  { value: "fill", label: "铺满" },
];

const HWDEC_OPTIONS: { value: HwdecMode; label: string }[] = [
  { value: "auto-safe", label: "自动硬解" },
  { value: "d3d11va", label: "D3D11VA" },
  { value: "no", label: "软解" },
];

const SEEK_STEPS: readonly (5 | 10 | 30)[] = [5, 10, 30];

export function VideoSettingsDrawer({
  open,
  useMpv,
  mpvAvailable,
  isInstallingMpv,
  videoSettings,
  prefs,
  volume,
  abLoopA,
  abLoopB,
  videoMeta,
  mpvAudioTracks,
  activeAudioId,
  mpvSubtitleTracks,
  activeMpvSubtitleId,
  fallbackSubtitleTracks,
  activeFallbackSubtitleId,
  isPip,
  onClose,
  onHoverChange,
  onAspectChange,
  onRotateBy,
  onToggleFlipH,
  onToggleFlipV,
  onEqChange,
  onResetVideo,
  onHwdecChange,
  onToggleDeinterlace,
  onSelectAudioTrack,
  onVolumeChange,
  onAudioDelayChange,
  onSelectSubtitleTrack,
  onPickExternalSubtitle,
  onSubDelayChange,
  onSubScaleChange,
  onSubPosChange,
  onSetAbPoint,
  onClearAbLoop,
  onFrameStep,
  onTakeScreenshot,
  onTogglePip,
  onUpdatePrefs,
  onInstallMpv,
}: VideoSettingsDrawerProps) {
  const [tab, setTab] = useState<SettingsTab>("video");

  const metaChips: string[] = [];
  if (videoMeta.videoCodec) metaChips.push(videoMeta.videoCodec.toUpperCase());
  if (videoMeta.width > 0 && videoMeta.height > 0) {
    metaChips.push(`${videoMeta.width}×${videoMeta.height}`);
  }
  if (videoMeta.fps > 1) {
    metaChips.push(`${Math.round(videoMeta.fps)}fps`);
  }
  if (useMpv) {
    metaChips.push(videoMeta.hwdecCurrent ? videoMeta.hwdecCurrent.toUpperCase() : "SW");
  }

  const eqDirty =
    videoSettings.eq.brightness !== 0 ||
    videoSettings.eq.contrast !== 0 ||
    videoSettings.eq.saturation !== 0 ||
    videoSettings.eq.gamma !== 0 ||
    videoSettings.aspect !== "auto" ||
    videoSettings.rotate !== 0 ||
    videoSettings.flipH ||
    videoSettings.flipV;

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          className="video-settings-dock"
          initial={{ opacity: 0, x: 26, scale: 0.97 }}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          exit={{ opacity: 0, x: 22, scale: 0.97 }}
          transition={{ type: "spring", stiffness: 390, damping: 32, mass: 0.85 }}
          onMouseEnter={() => onHoverChange(true)}
          onMouseLeave={() => onHoverChange(false)}
          onWheel={(e) => e.stopPropagation()}
        >
          <SketchPanel
            shape="drawer"
            className="video-settings-drawer"
            contentClassName="video-settings-inner"
          >
            {/* Header + 4 crisp monochrome tabs */}
            <div className="vset-header">
              <div className="vset-tabs" role="tablist" aria-label="视频设置分类">
                {(
                  [
                    ["video", "画面"],
                    ["audio", "音频"],
                    ["subtitle", "字幕"],
                    ["tools", "工具"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={tab === key}
                    className="vset-tab-btn"
                    data-active={tab === key ? "true" : "false"}
                    onClick={() => setTab(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                className="lg-icon-btn playlist-hdr-btn"
                onClick={onClose}
                title="收起设置"
                aria-label="收起设置"
              >
                <SketchCloseIcon size={15} />
              </button>
            </div>

            <div className="vset-scroll">
              {tab === "video" && (
                <div className="vset-panel">
                  {/* Engine & live decode badge */}
                  <div className="vset-engine-bar">
                    <span className="vset-engine-tag">
                      {useMpv ? "libmpv 原生硬解" : "WebView2 兼容模式"}
                    </span>
                    {metaChips.length > 0 && (
                      <span className="vset-meta-line tabular-nums">
                        {metaChips.join(" · ")}
                      </span>
                    )}
                    {!mpvAvailable && (
                      <button
                        type="button"
                        className="vset-inline-action"
                        onClick={onInstallMpv}
                        disabled={isInstallingMpv}
                      >
                        {isInstallingMpv ? "安装中…" : "安装 libmpv 内核"}
                      </button>
                    )}
                  </div>

                  {/* Aspect Ratio */}
                  <div className="vset-group">
                    <div className="vset-label-row">
                      <span className="vset-label">画面比例</span>
                      {eqDirty && (
                        <button
                          type="button"
                          className="vset-reset-btn"
                          onClick={onResetVideo}
                          title="还原全部画面设置"
                        >
                          <SketchResetIcon size={12} />
                          <span>还原</span>
                        </button>
                      )}
                    </div>
                    <div className="vset-seg-row">
                      {ASPECT_OPTIONS.map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          className="vset-seg-btn"
                          data-active={videoSettings.aspect === opt.value ? "true" : "false"}
                          onClick={() => onAspectChange(opt.value)}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Rotate & Mirror */}
                  <div className="vset-group">
                    <div className="vset-label-row">
                      <span className="vset-label">旋转与镜像</span>
                      {videoSettings.rotate !== 0 && (
                        <span className="vset-val tabular-nums">{videoSettings.rotate}°</span>
                      )}
                    </div>
                    <div className="vset-action-grid vset-grid-4">
                      <button
                        type="button"
                        className="vset-chip-btn"
                        onClick={() => onRotateBy(-90)}
                        title="逆时针旋转 90°"
                      >
                        <SketchRotateIcon size={14} ccw />
                        <span>左转</span>
                      </button>
                      <button
                        type="button"
                        className="vset-chip-btn"
                        onClick={() => onRotateBy(90)}
                        title="顺时针旋转 90° (R)"
                      >
                        <SketchRotateIcon size={14} />
                        <span>右转</span>
                      </button>
                      <button
                        type="button"
                        className="vset-chip-btn"
                        data-active={videoSettings.flipH ? "true" : "false"}
                        onClick={onToggleFlipH}
                        title="水平镜像翻转"
                      >
                        <SketchFlipIcon size={14} />
                        <span>水平</span>
                      </button>
                      <button
                        type="button"
                        className="vset-chip-btn"
                        data-active={videoSettings.flipV ? "true" : "false"}
                        onClick={onToggleFlipV}
                        title="垂直镜像翻转"
                      >
                        <SketchFlipIcon size={14} vertical />
                        <span>垂直</span>
                      </button>
                    </div>
                  </div>

                  {/* Color EQ Sliders */}
                  <div className="vset-group">
                    <div className="vset-label-row">
                      <span className="vset-label">画面调节</span>
                    </div>
                    {(
                      [
                        ["brightness", "亮度", videoSettings.eq.brightness],
                        ["contrast", "对比度", videoSettings.eq.contrast],
                        ["saturation", "饱和度", videoSettings.eq.saturation],
                        ["gamma", "伽马", videoSettings.eq.gamma],
                      ] as const
                    ).map(([field, label, value]) => (
                      <div key={field} className="vset-slider-row">
                        <span className="vset-slider-name">{label}</span>
                        <input
                          type="range"
                          className="vset-range"
                          min={-50}
                          max={50}
                          step={1}
                          value={value}
                          style={{ ["--range-pct" as string]: `${Math.round(((value + 50) / 100) * 100)}%` }}
                          onChange={(e) => onEqChange({ [field]: Number(e.target.value) })}
                        />
                        <span className="vset-slider-val tabular-nums">
                          {value > 0 ? `+${value}` : value}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* Hardware Decode & Deinterlace (libmpv) */}
                  {useMpv && (
                    <div className="vset-group">
                      <div className="vset-label-row">
                        <span className="vset-label">硬件解码</span>
                      </div>
                      <div className="vset-seg-row">
                        {HWDEC_OPTIONS.map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            className="vset-seg-btn"
                            data-active={videoSettings.hwdec === opt.value ? "true" : "false"}
                            onClick={() => onHwdecChange(opt.value)}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        className="vset-toggle-row"
                        data-active={videoSettings.deinterlace ? "true" : "false"}
                        onClick={onToggleDeinterlace}
                      >
                        <span>反交错扫描（老片隔行修复）</span>
                        <span className="vset-switch-pill" aria-hidden="true">
                          <i />
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {tab === "audio" && (
                <div className="vset-panel">
                  {/* Volume boost up to 150% */}
                  <div className="vset-group">
                    <div className="vset-label-row">
                      <span className="vset-label">音量增益</span>
                      <span className="vset-val tabular-nums">{Math.round(volume * 100)}%</span>
                    </div>
                    <div className="vset-slider-row">
                      <input
                        type="range"
                        className="vset-range"
                        min={0}
                        max={useMpv ? 1.5 : 1}
                        step={0.05}
                        value={Math.min(useMpv ? 1.5 : 1, volume)}
                        style={{
                          ["--range-pct" as string]: `${Math.round(
                            (Math.min(useMpv ? 1.5 : 1, volume) / (useMpv ? 1.5 : 1)) * 100
                          )}%`,
                        }}
                        onChange={(e) => onVolumeChange(Number(e.target.value))}
                      />
                    </div>
                  </div>

                  {/* Audio Delay */}
                  {useMpv && (
                    <div className="vset-group">
                      <div className="vset-label-row">
                        <span className="vset-label">音画同步偏移</span>
                        <span className="vset-val tabular-nums">
                          {videoSettings.audioDelay >= 0
                            ? `+${videoSettings.audioDelay.toFixed(2)}s`
                            : `${videoSettings.audioDelay.toFixed(2)}s`}
                        </span>
                      </div>
                      <div className="vset-stepper-row">
                        <button
                          type="button"
                          className="vset-chip-btn"
                          onClick={() => onAudioDelayChange(Number((videoSettings.audioDelay - 0.05).toFixed(2)))}
                        >
                          -0.05s
                        </button>
                        <button
                          type="button"
                          className="vset-chip-btn"
                          onClick={() => onAudioDelayChange(0)}
                        >
                          归零
                        </button>
                        <button
                          type="button"
                          className="vset-chip-btn"
                          onClick={() => onAudioDelayChange(Number((videoSettings.audioDelay + 0.05).toFixed(2)))}
                        >
                          +0.05s
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Multi-Audio Tracks */}
                  <div className="vset-group">
                    <div className="vset-label-row">
                      <span className="vset-label">音轨选择</span>
                      {videoMeta.audioCodec && (
                        <span className="vset-val tabular-nums">
                          {videoMeta.audioCodec.toUpperCase()}
                        </span>
                      )}
                    </div>
                    <div className="vset-track-list">
                      {useMpv ? (
                        mpvAudioTracks.length > 0 ? (
                          mpvAudioTracks.map((track) => {
                            const selected = activeAudioId === track.id;
                            return (
                              <button
                                key={track.id}
                                type="button"
                                className="vset-track-item"
                                data-active={selected ? "true" : "false"}
                                onClick={() => onSelectAudioTrack(track.id)}
                                title={track.label}
                              >
                                <span className="vset-track-check">
                                  {selected && <SketchCheckIcon size={13} />}
                                </span>
                                <span className="vset-track-name">{track.label}</span>
                              </button>
                            );
                          })
                        ) : (
                          <div className="vset-empty">当前视频无可选音轨</div>
                        )
                      ) : (
                        <div className="vset-empty">需启用 libmpv 内核支持多音轨切换</div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {tab === "subtitle" && (
                <div className="vset-panel">
                  {/* Subtitle Track List */}
                  <div className="vset-group">
                    <div className="vset-label-row">
                      <span className="vset-label">字幕轨道</span>
                      <button
                        type="button"
                        className="vset-reset-btn"
                        onClick={onPickExternalSubtitle}
                      >
                        <SketchFolderIcon size={12} />
                        <span>外挂字幕</span>
                      </button>
                    </div>
                    <div className="vset-track-list">
                      <button
                        type="button"
                        className="vset-track-item"
                        data-active={
                          (useMpv ? activeMpvSubtitleId === null : activeFallbackSubtitleId === null)
                            ? "true"
                            : "false"
                        }
                        onClick={() => onSelectSubtitleTrack(null)}
                      >
                        <span className="vset-track-check">
                          {(useMpv ? activeMpvSubtitleId === null : activeFallbackSubtitleId === null) && (
                            <SketchCheckIcon size={13} />
                          )}
                        </span>
                        <span className="vset-track-name">关闭字幕</span>
                      </button>

                      {useMpv
                        ? mpvSubtitleTracks.map((track) => {
                            const selected = activeMpvSubtitleId === track.id;
                            return (
                              <button
                                key={track.id}
                                type="button"
                                className="vset-track-item"
                                data-active={selected ? "true" : "false"}
                                onClick={() => onSelectSubtitleTrack(track.id)}
                                title={track.label}
                              >
                                <span className="vset-track-check">
                                  {selected && <SketchCheckIcon size={13} />}
                                </span>
                                <span className="vset-track-name">{track.label}</span>
                              </button>
                            );
                          })
                        : fallbackSubtitleTracks.map((track) => {
                            const selected = activeFallbackSubtitleId === track.id;
                            return (
                              <button
                                key={track.id}
                                type="button"
                                className="vset-track-item"
                                data-active={selected ? "true" : "false"}
                                onClick={() => onSelectSubtitleTrack(track.id)}
                                title={track.label}
                              >
                                <span className="vset-track-check">
                                  {selected && <SketchCheckIcon size={13} />}
                                </span>
                                <span className="vset-track-name">{track.label}</span>
                              </button>
                            );
                          })}
                    </div>
                  </div>

                  {/* Subtitle Delay & Layout (libmpv native libass / PGS) */}
                  {useMpv && (
                    <>
                      <div className="vset-group">
                        <div className="vset-label-row">
                          <span className="vset-label">字幕时间微调</span>
                          <span className="vset-val tabular-nums">
                            {videoSettings.subDelay >= 0
                              ? `+${videoSettings.subDelay.toFixed(1)}s`
                              : `${videoSettings.subDelay.toFixed(1)}s`}
                          </span>
                        </div>
                        <div className="vset-stepper-row">
                          <button
                            type="button"
                            className="vset-chip-btn"
                            onClick={() => onSubDelayChange(Number((videoSettings.subDelay - 0.1).toFixed(1)))}
                          >
                            -0.1s
                          </button>
                          <button
                            type="button"
                            className="vset-chip-btn"
                            onClick={() => onSubDelayChange(0)}
                          >
                            归零
                          </button>
                          <button
                            type="button"
                            className="vset-chip-btn"
                            onClick={() => onSubDelayChange(Number((videoSettings.subDelay + 0.1).toFixed(1)))}
                          >
                            +0.1s
                          </button>
                        </div>
                      </div>

                      <div className="vset-group">
                        <div className="vset-slider-row">
                          <span className="vset-slider-name">字号缩放</span>
                          <input
                            type="range"
                            className="vset-range"
                            min={0.5}
                            max={2.0}
                            step={0.05}
                            value={videoSettings.subScale}
                            style={{
                              ["--range-pct" as string]: `${Math.round(((videoSettings.subScale - 0.5) / 1.5) * 100)}%`,
                            }}
                            onChange={(e) => onSubScaleChange(Number(e.target.value))}
                          />
                          <span className="vset-slider-val tabular-nums">
                            {Math.round(videoSettings.subScale * 100)}%
                          </span>
                        </div>
                        <div className="vset-slider-row">
                          <span className="vset-slider-name">垂直位置</span>
                          <input
                            type="range"
                            className="vset-range"
                            min={15}
                            max={100}
                            step={1}
                            value={videoSettings.subPos}
                            style={{
                              ["--range-pct" as string]: `${Math.round(((videoSettings.subPos - 15) / 85) * 100)}%`,
                            }}
                            onChange={(e) => onSubPosChange(Number(e.target.value))}
                          />
                          <span className="vset-slider-val tabular-nums">
                            {videoSettings.subPos}%
                          </span>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}

              {tab === "tools" && (
                <div className="vset-panel">
                  {/* A-B Segment Loop */}
                  <div className="vset-group">
                    <div className="vset-label-row">
                      <span className="vset-label">A-B 片段循环</span>
                      {(abLoopA !== null || abLoopB !== null) && (
                        <span className="vset-val tabular-nums">
                          {abLoopA !== null ? formatTime(abLoopA) : "--:--"} →{" "}
                          {abLoopB !== null ? formatTime(abLoopB) : "--:--"}
                        </span>
                      )}
                    </div>
                    <div className="vset-stepper-row">
                      <button
                        type="button"
                        className="vset-chip-btn"
                        data-active={abLoopA !== null ? "true" : "false"}
                        onClick={() => onSetAbPoint("a")}
                        title="设当前位置为 A 点 (A)"
                      >
                        设 A 点
                      </button>
                      <button
                        type="button"
                        className="vset-chip-btn"
                        data-active={abLoopB !== null ? "true" : "false"}
                        onClick={() => onSetAbPoint("b")}
                        title="设当前位置为 B 点 (B)"
                      >
                        设 B 点
                      </button>
                      <button
                        type="button"
                        className="vset-chip-btn"
                        onClick={onClearAbLoop}
                        disabled={abLoopA === null && abLoopB === null}
                      >
                        清除
                      </button>
                    </div>
                  </div>

                  {/* Frame Step & Screenshot & PiP */}
                  <div className="vset-group">
                    <div className="vset-label-row">
                      <span className="vset-label">精看与截图</span>
                    </div>
                    <div className="vset-action-grid vset-grid-2">
                      <button
                        type="button"
                        className="vset-chip-btn"
                        onClick={() => onFrameStep(false)}
                        title="上一帧 (,)"
                      >
                        <SketchFrameStepIcon size={14} forward={false} />
                        <span>上一帧</span>
                      </button>
                      <button
                        type="button"
                        className="vset-chip-btn"
                        onClick={() => onFrameStep(true)}
                        title="下一帧 (.)"
                      >
                        <SketchFrameStepIcon size={14} forward />
                        <span>下一帧</span>
                      </button>
                      <button
                        type="button"
                        className="vset-chip-btn"
                        onClick={() => onTakeScreenshot(true)}
                        title="保存含字幕截图到 图片/Oublier (S)"
                      >
                        <SketchCameraIcon size={14} />
                        <span>含字幕截图</span>
                      </button>
                      <button
                        type="button"
                        className="vset-chip-btn"
                        onClick={() => onTakeScreenshot(false)}
                        title="保存纯画面截图到 图片/Oublier"
                      >
                        <SketchCameraIcon size={14} />
                        <span>纯画面截图</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      className="vset-toggle-row"
                      data-active={isPip ? "true" : "false"}
                      onClick={onTogglePip}
                    >
                      <span className="vset-inline-icon-label">
                        <SketchPipIcon size={15} active={isPip} />
                        <span>迷你画中画小窗（P）</span>
                      </span>
                      <span className="vset-switch-pill" aria-hidden="true">
                        <i />
                      </span>
                    </button>
                  </div>

                  {/* Playback Habits */}
                  <div className="vset-group">
                    <div className="vset-label-row">
                      <span className="vset-label">播放习惯</span>
                    </div>

                    <button
                      type="button"
                      className="vset-toggle-row"
                      data-active={prefs.resumePlayback ? "true" : "false"}
                      onClick={() =>
                        onUpdatePrefs({ resumePlayback: !prefs.resumePlayback })
                      }
                    >
                      <span>记住上次播放进度（断点续播）</span>
                      <span className="vset-switch-pill" aria-hidden="true">
                        <i />
                      </span>
                    </button>

                    <button
                      type="button"
                      className="vset-toggle-row"
                      data-active={prefs.rememberSpeed ? "true" : "false"}
                      onClick={() =>
                        onUpdatePrefs({ rememberSpeed: !prefs.rememberSpeed })
                      }
                    >
                      <span>跨视频记住倍速</span>
                      <span className="vset-switch-pill" aria-hidden="true">
                        <i />
                      </span>
                    </button>

                    <div className="vset-sub-row">
                      <span className="vset-sub-label">快进步长</span>
                      <div className="vset-seg-row vset-seg-compact">
                        {SEEK_STEPS.map((step) => (
                          <button
                            key={step}
                            type="button"
                            className="vset-seg-btn"
                            data-active={prefs.seekStep === step ? "true" : "false"}
                            onClick={() => onUpdatePrefs({ seekStep: step })}
                          >
                            {step}s
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="vset-sub-row">
                      <span className="vset-sub-label">滚轮行为</span>
                      <div className="vset-seg-row vset-seg-compact">
                        {(
                          [
                            ["volume", "调音量"],
                            ["seek", "调进度"],
                          ] as [WheelAction, string][]
                        ).map(([val, lbl]) => (
                          <button
                            key={val}
                            type="button"
                            className="vset-seg-btn"
                            data-active={prefs.wheelAction === val ? "true" : "false"}
                            onClick={() => onUpdatePrefs({ wheelAction: val })}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="vset-sub-row">
                      <span className="vset-sub-label">播完动作</span>
                      <div className="vset-seg-row vset-seg-compact">
                        {(
                          [
                            ["next", "连播"],
                            ["loop", "重播"],
                            ["widget", "收回浮窗"],
                          ] as [OnEndBehavior, string][]
                        ).map(([val, lbl]) => (
                          <button
                            key={val}
                            type="button"
                            className="vset-seg-btn"
                            data-active={prefs.onEndBehavior === val ? "true" : "false"}
                            onClick={() => onUpdatePrefs({ onEndBehavior: val })}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </SketchPanel>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
