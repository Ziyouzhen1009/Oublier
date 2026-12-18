import { useEffect, useState } from "react";
import {
  SketchCheckIcon,
  SketchHomeTriangleIcon,
  SketchResetIcon,
  SketchShieldIcon,
  SketchSlidersIcon,
  SketchVolumeIcon,
} from "@/components/sketch/SketchIcons";
import type {
  AudioOutputConfig,
  AudioOutputDevice,
  PlaybackPreferences,
} from "@/core/types";

interface SettingsViewProps {
  audioOutput: AudioOutputConfig;
  audioDevices: AudioOutputDevice[];
  prefs: PlaybackPreferences;
  onRefreshAudioDevices: () => void;
  onSelectAudioOutputDevice: (deviceId: string | null) => void;
  onToggleWasapiExclusive: () => void;
  onUpdatePrefs: (patch: Partial<PlaybackPreferences>) => void;
}

const OPEN_SOURCE_COMPONENTS: {
  name: string;
  license: string;
  role: string;
}[] = [
  { name: "Tauri 2", license: "Apache-2.0 / MIT", role: "桌面窗口与 Rust 运行时框架" },
  { name: "React 19 & Vite 6", license: "MIT", role: "界面渲染与前端构建引擎" },
  { name: "Motion", license: "MIT", role: "物理弹簧与共享元素动效" },
  { name: "Symphonia", license: "MPL-2.0", role: "纯 Rust 高解析音频解码库" },
  { name: "wasapi-rs", license: "MIT", role: "Windows WASAPI 音频输出接口" },
  { name: "libmpv / mpv", license: "LGPL-2.1+ / GPL-2.0+", role: "硬件加速视频解码内核" },
  { name: "FFmpeg", license: "LGPL-2.1+ / GPL-2.0+", role: "多媒体容器探针与封面抽帧" },
  { name: "站酷快乐体 (ZCOOL KuaiLe)", license: "SIL OFL-1.1", role: "内置开源免费手绘字体" },
];

export function SettingsView({
  audioOutput,
  audioDevices,
  prefs,
  onRefreshAudioDevices,
  onSelectAudioOutputDevice,
  onToggleWasapiExclusive,
  onUpdatePrefs,
}: SettingsViewProps) {
  const [refreshSpin, setRefreshSpin] = useState(false);

  useEffect(() => {
    onRefreshAudioDevices();
  }, [onRefreshAudioDevices]);

  const handleRefreshDevices = () => {
    setRefreshSpin(true);
    onRefreshAudioDevices();
    window.setTimeout(() => setRefreshSpin(false), 550);
  };

  return (
    <div className="lib-content settings-stage">
      {/* Clean Single-Page Scrollable Settings (no top tabs, zero clutter) */}
      <div className="lib-scroll-area settings-scroll">
        <div className="settings-container">
          {/* 1. Audio Output */}
          <section className="settings-card">
            <div className="settings-card-hdr">
              <div className="settings-card-title-row">
                <SketchVolumeIcon size={16.5} level="high" />
                <h2 className="settings-card-title">音频输出</h2>
              </div>
              <button
                type="button"
                className="settings-mini-btn"
                onClick={handleRefreshDevices}
                title="重新检测音频输出设备"
              >
                <SketchResetIcon size={13.5} className={refreshSpin ? "sketch-spinner-svg" : ""} />
                <span>刷新</span>
              </button>
            </div>

            <div className="settings-device-list" role="radiogroup" aria-label="音频输出设备">
              <button
                type="button"
                role="radio"
                aria-checked={audioOutput.deviceId === null}
                className="settings-device-item"
                data-active={audioOutput.deviceId === null ? "true" : "false"}
                onClick={() => onSelectAudioOutputDevice(null)}
              >
                <span className="settings-device-check">
                  {audioOutput.deviceId === null && <SketchCheckIcon size={13} />}
                </span>
                <span className="settings-device-name">跟随系统默认输出</span>
              </button>

              {audioDevices.map((dev) => {
                const selected = audioOutput.deviceId === dev.id;
                return (
                  <button
                    key={dev.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    className="settings-device-item"
                    data-active={selected ? "true" : "false"}
                    onClick={() => onSelectAudioOutputDevice(dev.id)}
                    title={dev.name}
                  >
                    <span className="settings-device-check">
                      {selected && <SketchCheckIcon size={13} />}
                    </span>
                    <span className="settings-device-name">{dev.name}</span>
                    {dev.isDefault && <span className="settings-device-tag">默认</span>}
                  </button>
                );
              })}
            </div>

            <div className="settings-divider" />

            <div className="settings-row">
              <div className="settings-row-copy">
                <span className="settings-row-title">WASAPI 独占模式</span>
                <span className="settings-row-desc">
                  绕过系统混音器以原始采样率直通声卡（无损发烧模式，播放时其他软件将暂时静音）
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={audioOutput.exclusiveMode}
                className="settings-switch"
                data-active={audioOutput.exclusiveMode ? "true" : "false"}
                onClick={onToggleWasapiExclusive}
              >
                <i />
              </button>
            </div>
          </section>

          {/* 2. Essential Playback Interaction */}
          <section className="settings-card">
            <div className="settings-card-hdr">
              <div className="settings-card-title-row">
                <SketchSlidersIcon size={16} />
                <h2 className="settings-card-title">播放交互</h2>
              </div>
            </div>

            <div className="settings-row">
              <div className="settings-row-copy">
                <span className="settings-row-title">视频断点续播</span>
                <span className="settings-row-desc">自动记忆长视频上次观看位置</span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={prefs.resumePlayback}
                className="settings-switch"
                data-active={prefs.resumePlayback ? "true" : "false"}
                onClick={() => onUpdatePrefs({ resumePlayback: !prefs.resumePlayback })}
              >
                <i />
              </button>
            </div>

            <div className="settings-divider" />

            <div className="settings-row">
              <div className="settings-row-copy">
                <span className="settings-row-title">自动静默补全歌词</span>
                <span className="settings-row-desc">
                  歌曲缺少本地歌词时自动联网获取同步歌词并缓存在本机
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={prefs.autoOnlineLyrics}
                className="settings-switch"
                data-active={prefs.autoOnlineLyrics ? "true" : "false"}
                onClick={() => onUpdatePrefs({ autoOnlineLyrics: !prefs.autoOnlineLyrics })}
              >
                <i />
              </button>
            </div>
          </section>

          {/* 3. Open Source & Licenses */}
          <section className="settings-card">
            <div className="settings-card-hdr">
              <div className="settings-card-title-row">
                <SketchShieldIcon size={16} />
                <h2 className="settings-card-title">开源与许可</h2>
              </div>
              <span className="settings-card-badge">MIT License · v0.2.0</span>
            </div>

            <div className="settings-license-banner">
              <span className="settings-about-mark">
                <SketchHomeTriangleIcon size={18} />
              </span>
              <div className="settings-license-banner-copy">
                <div className="settings-about-name">Oublier</div>
                <div className="settings-row-desc">
                  纯本地开源手绘视听播放器 · 无广告、无追踪、零数据上传
                </div>
              </div>
            </div>

            <div className="settings-license-list">
              {OPEN_SOURCE_COMPONENTS.map((comp) => (
                <div key={comp.name} className="settings-license-row">
                  <div className="settings-license-main">
                    <span className="settings-license-name">{comp.name}</span>
                    <span className="settings-license-role">{comp.role}</span>
                  </div>
                  <span className="settings-license-tag">{comp.license}</span>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
