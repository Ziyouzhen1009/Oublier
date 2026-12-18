import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { SketchPanel } from "@/design-system/SketchPanel";
import {
  SketchCheckIcon,
  SketchCloseIcon,
  SketchPipIcon,
  SketchResetIcon,
} from "@/components/sketch/SketchIcons";
import {
  AUDIO_EQ_PRESETS,
  EQ_BAND_LABELS,
  formatTime,
  type AudioDspConfig,
  type AudioEqPresetKey,
  type AudioOutputConfig,
  type AudioOutputDevice,
  type NativeAudioState,
  type SleepTimerMode,
} from "@/core/types";

type AudioTab = "eq" | "output" | "listening";

interface AudioSettingsDrawerProps {
  open: boolean;
  useNativeAudio: boolean;
  audioState: NativeAudioState | null;
  dsp: AudioDspConfig;
  outputConfig: AudioOutputConfig;
  devices: AudioOutputDevice[];
  sleepMode: SleepTimerMode;
  sleepRemainingSec: number | null;
  isAudioMini: boolean;
  onClose: () => void;
  onHoverChange: (hovered: boolean) => void;
  onUpdateDsp: (patch: Partial<AudioDspConfig>) => void;
  onSetEqBand: (index: number, gainDb: number) => void;
  onApplyPreset: (preset: Exclude<AudioEqPresetKey, "custom">) => void;
  onResetDsp: () => void;
  onRefreshDevices: () => void;
  onSelectDevice: (deviceId: string | null) => void;
  onToggleExclusive: () => void;
  onSetCrossfade: (sec: number) => void;
  onSetSleepTimer: (mode: SleepTimerMode) => void;
  onToggleAudioMini: () => void;
}

const PRESET_KEYS: readonly Exclude<AudioEqPresetKey, "custom">[] = [
  "flat",
  "vocal",
  "bass",
  "classical",
  "electronic",
  "night",
];

const CROSSFADE_OPTIONS = [0, 2, 4, 6] as const;

const SLEEP_OPTIONS: { mode: SleepTimerMode; label: string }[] = [
  { mode: "off", label: "关闭" },
  { mode: "15m", label: "15分" },
  { mode: "30m", label: "30分" },
  { mode: "60m", label: "60分" },
  { mode: "track-end", label: "播完本首" },
];

export function AudioSettingsDrawer({
  open,
  useNativeAudio,
  audioState,
  dsp,
  outputConfig,
  devices,
  sleepMode,
  sleepRemainingSec,
  isAudioMini,
  onClose,
  onHoverChange,
  onUpdateDsp,
  onSetEqBand,
  onApplyPreset,
  onResetDsp,
  onRefreshDevices,
  onSelectDevice,
  onToggleExclusive,
  onSetCrossfade,
  onSetSleepTimer,
  onToggleAudioMini,
}: AudioSettingsDrawerProps) {
  const [tab, setTab] = useState<AudioTab>("eq");

  const activePreset = useMemo<AudioEqPresetKey>(() => {
    for (const key of PRESET_KEYS) {
      const target = AUDIO_EQ_PRESETS[key].bands;
      if (target.every((v, i) => Math.abs((dsp.bandsDb[i] ?? 0) - v) < 0.05)) {
        return key;
      }
    }
    return "custom";
  }, [dsp.bandsDb]);

  const dspDirty =
    dsp.eqEnabled ||
    Math.abs(dsp.preampDb) > 0.05 ||
    Math.abs(dsp.balance) > 0.01 ||
    dsp.mono;

  const sourceLine = useMemo(() => {
    if (!audioState || !audioState.active) return null;
    const parts: string[] = [];
    if (audioState.codec) parts.push(audioState.codec);
    if (audioState.sampleRate > 0) {
      parts.push(`${(audioState.sampleRate / 1000).toFixed(1).replace(/\.0$/, "")} kHz`);
    }
    if (audioState.bitsPerSample > 0) {
      parts.push(`${audioState.bitsPerSample}-bit`);
    }
    return parts.join(" · ");
  }, [audioState]);

  const outputLine = useMemo(() => {
    if (!audioState || !audioState.active) return null;
    const mode = audioState.exclusiveActive ? "WASAPI 独占" : "WASAPI 共享";
    const sr =
      audioState.outputSampleRate > 0
        ? `${(audioState.outputSampleRate / 1000).toFixed(1).replace(/\.0$/, "")} kHz`
        : "";
    const bits = audioState.outputBits > 0 ? `${audioState.outputBits}-bit` : "";
    return [mode, sr, bits].filter(Boolean).join(" · ");
  }, [audioState]);

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          className="video-settings-dock audio-settings-dock"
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
            className="video-settings-drawer audio-settings-drawer"
            contentClassName="video-settings-inner"
          >
            {/* Header + 3 monochrome tabs */}
            <div className="vset-header">
              <div className="vset-tabs vset-tabs-3" role="tablist" aria-label="音频设置分类">
                {(
                  [
                    ["eq", "均衡器"],
                    ["output", "输出"],
                    ["listening", "聆听"],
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
              {tab === "eq" && (
                <div className="vset-panel">
                  {/* Engine & Bit-Perfect status bar */}
                  <div className="vset-engine-bar">
                    <div className="vset-label-row">
                      <span className="vset-engine-tag">
                        {useNativeAudio ? "Rust Hi-Fi 引擎" : "兼容模式"}
                      </span>
                      {audioState?.bitPerfect && (
                        <span className="hifi-bitperfect-badge">Bit-Perfect</span>
                      )}
                    </div>
                    {sourceLine && (
                      <span className="vset-meta-line tabular-nums">{sourceLine}</span>
                    )}
                  </div>

                  {/* EQ Master Toggle + Reset */}
                  <div className="vset-group">
                    <div className="vset-label-row">
                      <span className="vset-label">10 段图形均衡器</span>
                      {dspDirty && (
                        <button
                          type="button"
                          className="vset-reset-btn"
                          onClick={onResetDsp}
                          title="还原全部音效"
                        >
                          <SketchResetIcon size={12} />
                          <span>还原</span>
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      className="vset-toggle-row"
                      data-active={dsp.eqEnabled ? "true" : "false"}
                      onClick={() => onUpdateDsp({ eqEnabled: !dsp.eqEnabled })}
                    >
                      <span>启用均衡器（关闭可保真直通）</span>
                      <span className="vset-switch-pill" aria-hidden="true">
                        <i />
                      </span>
                    </button>

                    {/* 6 Monochrome Preset Pills */}
                    <div className="aset-preset-grid">
                      {PRESET_KEYS.map((key) => (
                        <button
                          key={key}
                          type="button"
                          className="vset-chip-btn"
                          data-active={dsp.eqEnabled && activePreset === key ? "true" : "false"}
                          onClick={() => onApplyPreset(key)}
                        >
                          {AUDIO_EQ_PRESETS[key].label}
                        </button>
                      ))}
                    </div>

                    {/* 10-Band Vertical Graphic EQ Sliders */}
                    <div
                      className="aset-eq-rack"
                      data-enabled={dsp.eqEnabled ? "true" : "false"}
                    >
                      {EQ_BAND_LABELS.map((freq, idx) => {
                        const val = dsp.bandsDb[idx] ?? 0;
                        return (
                          <div key={freq} className="aset-eq-col">
                            <span className="aset-eq-db tabular-nums">
                              {val > 0 ? `+${Math.round(val)}` : Math.round(val)}
                            </span>
                            <div className="aset-eq-slider-slot">
                              <input
                                type="range"
                                className="aset-eq-vertical-range"
                                min={-12}
                                max={12}
                                step={0.5}
                                value={val}
                                style={{ ["--range-pct" as string]: `${Math.round(((val + 12) / 24) * 100)}%` }}
                                aria-label={`${freq} Hz 频段`}
                                onChange={(e) => onSetEqBand(idx, Number(e.target.value))}
                              />
                            </div>
                            <span className="aset-eq-freq">{freq}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Preamp, Balance & Limiter */}
                  <div className="vset-group">
                    <div className="vset-slider-row">
                      <span className="vset-slider-name">前级增益</span>
                      <input
                        type="range"
                        className="vset-range"
                        min={-12}
                        max={12}
                        step={0.5}
                        value={dsp.preampDb}
                        style={{ ["--range-pct" as string]: `${Math.round(((dsp.preampDb + 12) / 24) * 100)}%` }}
                        onChange={(e) => onUpdateDsp({ preampDb: Number(e.target.value) })}
                      />
                      <span className="vset-slider-val tabular-nums">
                        {dsp.preampDb > 0
                          ? `+${dsp.preampDb.toFixed(1)}`
                          : dsp.preampDb.toFixed(1)}
                      </span>
                    </div>

                    <div className="vset-slider-row">
                      <span className="vset-slider-name">声道平衡</span>
                      <input
                        type="range"
                        className="vset-range"
                        min={-1}
                        max={1}
                        step={0.05}
                        value={dsp.balance}
                        style={{ ["--range-pct" as string]: `${Math.round(((dsp.balance + 1) / 2) * 100)}%` }}
                        onChange={(e) => onUpdateDsp({ balance: Number(e.target.value) })}
                      />
                      <span className="vset-slider-val tabular-nums">
                        {Math.abs(dsp.balance) < 0.03
                          ? "中"
                          : dsp.balance < 0
                            ? `L${Math.round(-dsp.balance * 100)}`
                            : `R${Math.round(dsp.balance * 100)}`}
                      </span>
                    </div>

                    <button
                      type="button"
                      className="vset-toggle-row"
                      data-active={dsp.mono ? "true" : "false"}
                      onClick={() => onUpdateDsp({ mono: !dsp.mono })}
                    >
                      <span>单声道合并（单耳听歌适用）</span>
                      <span className="vset-switch-pill" aria-hidden="true">
                        <i />
                      </span>
                    </button>

                    <button
                      type="button"
                      className="vset-toggle-row"
                      data-active={dsp.limiter ? "true" : "false"}
                      onClick={() => onUpdateDsp({ limiter: !dsp.limiter })}
                    >
                      <span>防爆音软限幅保护</span>
                      <span className="vset-switch-pill" aria-hidden="true">
                        <i />
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {tab === "output" && (
                <div className="vset-panel">
                  {/* Live Signal Chain Info */}
                  <div className="vset-engine-bar">
                    <span className="vset-engine-tag">
                      {audioState?.outputDeviceName ?? "Windows 默认音频输出"}
                    </span>
                    {sourceLine && (
                      <span className="vset-meta-line tabular-nums">源 · {sourceLine}</span>
                    )}
                    {outputLine && (
                      <span className="vset-meta-line tabular-nums">出 · {outputLine}</span>
                    )}
                    {audioState?.exclusiveFallbackReason && (
                      <span className="aset-fallback-note">
                        {audioState.exclusiveFallbackReason}
                      </span>
                    )}
                  </div>

                  {/* WASAPI Exclusive Toggle */}
                  <div className="vset-group">
                    <div className="vset-label-row">
                      <span className="vset-label">WASAPI 输出模式</span>
                    </div>
                    <button
                      type="button"
                      className="vset-toggle-row"
                      data-active={outputConfig.exclusiveMode ? "true" : "false"}
                      onClick={onToggleExclusive}
                    >
                      <span>WASAPI 独占直通 DAC</span>
                      <span className="vset-switch-pill" aria-hidden="true">
                        <i />
                      </span>
                    </button>
                    <p className="aset-hint-text">
                      开启后绕过 Windows 系统混音器按原采样率直出；暂停或退出时自动释放设备。
                    </p>
                  </div>

                  {/* Windows Output Device List */}
                  <div className="vset-group">
                    <div className="vset-label-row">
                      <span className="vset-label">输出设备</span>
                      <button
                        type="button"
                        className="vset-reset-btn"
                        onClick={onRefreshDevices}
                      >
                        <SketchResetIcon size={12} />
                        <span>刷新</span>
                      </button>
                    </div>

                    <div className="vset-track-list">
                      <button
                        type="button"
                        className="vset-track-item"
                        data-active={outputConfig.deviceId === null ? "true" : "false"}
                        onClick={() => onSelectDevice(null)}
                      >
                        <span className="vset-track-check">
                          {outputConfig.deviceId === null && <SketchCheckIcon size={13} />}
                        </span>
                        <span className="vset-track-name">跟随系统默认设备</span>
                      </button>

                      {devices.map((dev) => {
                        const selected = outputConfig.deviceId === dev.id;
                        return (
                          <button
                            key={dev.id}
                            type="button"
                            className="vset-track-item"
                            data-active={selected ? "true" : "false"}
                            onClick={() => onSelectDevice(dev.id)}
                            title={dev.name}
                          >
                            <span className="vset-track-check">
                              {selected && <SketchCheckIcon size={13} />}
                            </span>
                            <span className="vset-track-name">
                              {dev.name}
                              {dev.isDefault ? "（默认）" : ""}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {tab === "listening" && (
                <div className="vset-panel">
                  {/* Crossfade */}
                  <div className="vset-group">
                    <div className="vset-label-row">
                      <span className="vset-label">切歌淡入淡出（Crossfade）</span>
                      <span className="vset-val tabular-nums">
                        {outputConfig.crossfadeSec > 0
                          ? `${outputConfig.crossfadeSec}s`
                          : "关闭"}
                      </span>
                    </div>
                    <div className="vset-seg-row">
                      {CROSSFADE_OPTIONS.map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          className="vset-seg-btn"
                          data-active={outputConfig.crossfadeSec === sec ? "true" : "false"}
                          onClick={() => onSetCrossfade(sec)}
                        >
                          {sec === 0 ? "关闭" : `${sec}s`}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Sleep Timer */}
                  <div className="vset-group">
                    <div className="vset-label-row">
                      <span className="vset-label">睡眠定时</span>
                      {sleepMode !== "off" && (
                        <span className="vset-val tabular-nums">
                          {sleepMode === "track-end"
                            ? "播完本首暂停"
                            : sleepRemainingSec !== null
                              ? formatTime(sleepRemainingSec)
                              : ""}
                        </span>
                      )}
                    </div>
                    <div className="vset-seg-row">
                      {SLEEP_OPTIONS.map((opt) => (
                        <button
                          key={opt.mode}
                          type="button"
                          className="vset-seg-btn"
                          data-active={sleepMode === opt.mode ? "true" : "false"}
                          onClick={() => onSetSleepTimer(opt.mode)}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Desktop Floating Mini Lyrics Capsule */}
                  <div className="vset-group">
                    <div className="vset-label-row">
                      <span className="vset-label">桌面悬浮形态</span>
                    </div>
                    <button
                      type="button"
                      className="vset-toggle-row"
                      data-active={isAudioMini ? "true" : "false"}
                      onClick={onToggleAudioMini}
                    >
                      <span className="vset-inline-icon-label">
                        <SketchPipIcon size={15} active={isAudioMini} />
                        <span>桌边迷你歌词胶囊（P）</span>
                      </span>
                      <span className="vset-switch-pill" aria-hidden="true">
                        <i />
                      </span>
                    </button>
                    <p className="aset-hint-text">
                      收拢为桌边置顶迷你胶囊，常驻显示专辑封面与实时同步歌词，悬停即可切歌。
                    </p>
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
