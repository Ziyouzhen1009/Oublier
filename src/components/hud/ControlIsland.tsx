import { useCallback, useRef, useState, type PointerEvent } from "react";
import { motion } from "motion/react";
import {
  FolderOpen,
  Maximize,
  Minimize,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  RotateCw,
  Volume1,
  Volume2,
  VolumeX,
} from "lucide-react";
import { LiquidGlass } from "@/design-system/LiquidGlass";
import { formatTime, type StageMode } from "@/core/types";

interface ControlIslandProps {
  visible: boolean;
  stage: StageMode;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  buffered: number;
  volume: number;
  muted: boolean;
  playbackRate: number;
  loop: boolean;
  isFullscreen: boolean;
  onTogglePlay: () => void;
  onSeekTo: (time: number) => void;
  onSeekBy: (delta: number) => void;
  onVolumeChange: (volume: number) => void;
  onToggleMute: () => void;
  onCycleRate: () => void;
  onToggleLoop: () => void;
  onToggleFullscreen: () => void;
  onOpenFile: () => void;
  onHoverChange: (hovered: boolean) => void;
}

export function ControlIsland({
  visible,
  stage,
  isPlaying,
  currentTime,
  duration,
  buffered,
  volume,
  muted,
  playbackRate,
  loop,
  isFullscreen,
  onTogglePlay,
  onSeekTo,
  onSeekBy,
  onVolumeChange,
  onToggleMute,
  onCycleRate,
  onToggleLoop,
  onToggleFullscreen,
  onOpenFile,
  onHoverChange,
}: ControlIslandProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [hoverInfo, setHoverInfo] = useState<{ ratio: number; x: number } | null>(null);
  const [scrubRatio, setScrubRatio] = useState<number | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  const safeDuration = duration > 0 ? duration : 0;
  const progressRatio =
    scrubRatio !== null
      ? scrubRatio
      : safeDuration > 0
        ? Math.min(1, Math.max(0, currentTime / safeDuration))
        : 0;
  const bufferedRatio =
    safeDuration > 0 ? Math.min(1, Math.max(0, buffered / safeDuration)) : 0;

  const computePointerMetrics = useCallback((clientX: number) => {
    const track = trackRef.current;
    const wrapper = wrapperRef.current;
    if (!track) return { ratio: 0, x: 0 };
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0) return { ratio: 0, x: 0 };
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const wrapperLeft = wrapper ? wrapper.getBoundingClientRect().left : rect.left;
    const x = rect.left - wrapperLeft + ratio * rect.width;
    return { ratio, x };
  }, []);

  const handleTrackPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (safeDuration <= 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const initial = computePointerMetrics(e.clientX);
    setIsScrubbing(true);
    setScrubRatio(initial.ratio);
    setHoverInfo(initial);
    onSeekTo(initial.ratio * safeDuration);
  };

  const handleTrackPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (safeDuration <= 0) return;
    const next = computePointerMetrics(e.clientX);
    setHoverInfo(next);
    if (isScrubbing) {
      setScrubRatio(next.ratio);
      onSeekTo(next.ratio * safeDuration);
    }
  };

  const finishScrub = (e: PointerEvent<HTMLDivElement>) => {
    if (!isScrubbing) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const finalMetrics = computePointerMetrics(e.clientX);
    onSeekTo(finalMetrics.ratio * safeDuration);
    setIsScrubbing(false);
    setScrubRatio(null);
  };

  const handleTrackPointerLeave = () => {
    if (!isScrubbing) {
      setHoverInfo(null);
    }
  };

  const effectiveVolume = muted ? 0 : volume;
  const VolumeIcon =
    effectiveVolume === 0 ? VolumeX : effectiveVolume < 0.5 ? Volume1 : Volume2;

  const displayedCurrentTime =
    scrubRatio !== null ? scrubRatio * safeDuration : currentTime;

  return (
    <motion.div
      className="control-island-dock"
      initial={{ opacity: 0, y: 24, scale: 0.96 }}
      animate={{
        opacity: visible ? 1 : 0,
        y: visible ? 0 : 20,
        scale: visible ? 1 : 0.97,
      }}
      exit={{ opacity: 0, y: 24, scale: 0.96 }}
      transition={{ type: "spring", stiffness: 360, damping: 32, mass: 0.85 }}
      style={{ pointerEvents: visible ? "auto" : "none" }}
      onMouseEnter={() => onHoverChange(true)}
      onMouseLeave={() => onHoverChange(false)}
    >
      <div ref={wrapperRef} className="control-island-wrapper">
        {hoverInfo !== null && safeDuration > 0 && (
          <div
            className="timeline-hover-bubble tabular-nums"
            style={{ left: `${hoverInfo.x}px` }}
          >
            {formatTime(hoverInfo.ratio * safeDuration)}
          </div>
        )}

        <LiquidGlass
          refract="deep"
          radius={28}
          className="control-island"
          contentClassName="control-island-inner"
        >
          {/* Row 1: Sculpted Liquid Timeline */}
          <div className="timeline-row">
            <span className="time-readout tabular-nums">
              {formatTime(displayedCurrentTime)}
            </span>

            <div
              ref={trackRef}
              className="liquid-timeline-hit"
              data-scrubbing={isScrubbing ? "true" : "false"}
              onPointerDown={handleTrackPointerDown}
              onPointerMove={handleTrackPointerMove}
              onPointerUp={finishScrub}
              onPointerCancel={finishScrub}
              onPointerLeave={handleTrackPointerLeave}
              role="slider"
              aria-label="播放进度"
              aria-valuemin={0}
              aria-valuemax={Math.round(safeDuration)}
              aria-valuenow={Math.round(displayedCurrentTime)}
              tabIndex={0}
            >
              <div className="liquid-timeline-rail">
              <div
                className="liquid-timeline-buffered"
                style={{ width: `${bufferedRatio * 100}%` }}
              />
              <div
                className="liquid-timeline-fill"
                style={{ width: `${progressRatio * 100}%` }}
              />
              <div
                className="liquid-timeline-thumb"
                style={{ left: `${progressRatio * 100}%` }}
              />
            </div>
          </div>

          <span className="time-readout time-readout-end tabular-nums">
            {formatTime(safeDuration)}
          </span>
        </div>

        {/* Row 2: Sculpted Transport Controls */}
        <div className="transport-row">
          {/* Left Cluster: Volume & Speed */}
          <div className="transport-cluster transport-cluster-left">
            <div className="volume-capsule">
              <button
                type="button"
                className="lg-icon-btn"
                onClick={onToggleMute}
                title={muted ? "取消静音 (M)" : "静音 (M)"}
                aria-label="静音切换"
              >
                <VolumeIcon size={17} strokeWidth={1.7} />
              </button>
              <div className="volume-slider-wrap">
                <input
                  type="range"
                  className="liquid-volume-range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={effectiveVolume}
                  onChange={(e) => onVolumeChange(Number(e.target.value))}
                  aria-label="音量调节"
                  style={{
                    ["--vol-pct" as string]: `${Math.round(effectiveVolume * 100)}%`,
                  }}
                />
              </div>
            </div>

            <button
              type="button"
              className="rate-pill tabular-nums"
              onClick={onCycleRate}
              title="切换播放倍速"
              data-active={playbackRate !== 1 ? "true" : "false"}
            >
              {playbackRate}×
            </button>
          </div>

          {/* Center Cluster: Primary Play Orb */}
          <div className="transport-cluster transport-cluster-center">
            <button
              type="button"
              className="lg-icon-btn skip-btn"
              onClick={() => onSeekBy(-10)}
              title="后退 10 秒"
              aria-label="后退 10 秒"
            >
              <RotateCcw size={17} strokeWidth={1.7} />
            </button>

            <motion.button
              type="button"
              className="play-orb-btn"
              onClick={onTogglePlay}
              whileHover={{ scale: 1.06 }}
              whileTap={{ scale: 0.92 }}
              transition={{ type: "spring", stiffness: 520, damping: 28 }}
              title={isPlaying ? "暂停 (Space)" : "播放 (Space)"}
              aria-label={isPlaying ? "暂停" : "播放"}
            >
              {isPlaying ? (
                <Pause size={19} strokeWidth={2.1} fill="currentColor" />
              ) : (
                <Play
                  size={19}
                  strokeWidth={2.1}
                  fill="currentColor"
                  style={{ marginLeft: 2 }}
                />
              )}
            </motion.button>

            <button
              type="button"
              className="lg-icon-btn skip-btn"
              onClick={() => onSeekBy(10)}
              title="前进 10 秒"
              aria-label="前进 10 秒"
            >
              <RotateCw size={17} strokeWidth={1.7} />
            </button>
          </div>

          {/* Right Cluster: Loop, Open, Fullscreen */}
          <div className="transport-cluster transport-cluster-right">
            <button
              type="button"
              className="lg-icon-btn"
              data-active={loop ? "true" : "false"}
              onClick={onToggleLoop}
              title={loop ? "关闭循环播放" : "开启循环播放"}
              aria-label="循环播放"
            >
              <Repeat size={15.5} strokeWidth={1.7} />
            </button>

            <button
              type="button"
              className="lg-icon-btn"
              onClick={onOpenFile}
              title="打开本地媒体 (Ctrl+O)"
              aria-label="打开本地媒体"
            >
              <FolderOpen size={16} strokeWidth={1.7} />
            </button>

            {stage === "cinema" && (
              <button
                type="button"
                className="lg-icon-btn"
                data-active={isFullscreen ? "true" : "false"}
                onClick={onToggleFullscreen}
                title={isFullscreen ? "退出全屏 (F)" : "全屏沉浸 (F)"}
                aria-label="全屏切换"
              >
                {isFullscreen ? (
                  <Minimize size={16} strokeWidth={1.7} />
                ) : (
                  <Maximize size={16} strokeWidth={1.7} />
                )}
              </button>
            )}
          </div>
          </div>
        </LiquidGlass>
      </div>
    </motion.div>
  );
}
