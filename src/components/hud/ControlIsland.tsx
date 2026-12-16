import { useCallback, useRef, useState, type PointerEvent } from "react";
import { motion } from "motion/react";
import { LiquidGlass } from "@/design-system/LiquidGlass";
import {
  SketchForward10Icon,
  SketchFullscreenIcon,
  SketchPauseIcon,
  SketchPlaylistIcon,
  SketchPlayMiniIcon,
  SketchRepeatIcon,
  SketchRewind10Icon,
  SketchShuffleIcon,
  SketchSkipBackIcon,
  SketchSkipForwardIcon,
  SketchVolumeIcon,
} from "@/components/sketch/SketchIcons";
import { formatTime, type PlayMode, type SketchTheme, type StageMode } from "@/core/types";

interface ControlIslandProps {
  visible: boolean;
  stage: StageMode;
  theme: SketchTheme;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  buffered: number;
  volume: number;
  muted: boolean;
  playbackRate: number;
  playMode: PlayMode;
  playlistCount: number;
  playlistOpen: boolean;
  isFullscreen: boolean;
  onTogglePlay: () => void;
  onSeekTo: (time: number) => void;
  onSeekBy: (delta: number) => void;
  onPrevious: () => void;
  onNext: () => void;
  onVolumeChange: (volume: number) => void;
  onToggleMute: () => void;
  onCycleRate: () => void;
  onCyclePlayMode: () => void;
  onTogglePlaylist: () => void;
  onToggleFullscreen: () => void;
  onHoverChange: (hovered: boolean) => void;
}

export function ControlIsland({
  visible,
  stage,
  theme,
  isPlaying,
  currentTime,
  duration,
  buffered,
  volume,
  muted,
  playbackRate,
  playMode,
  playlistCount,
  playlistOpen,
  isFullscreen,
  onTogglePlay,
  onSeekTo,
  onSeekBy,
  onPrevious,
  onNext,
  onVolumeChange,
  onToggleMute,
  onCycleRate,
  onCyclePlayMode,
  onTogglePlaylist,
  onToggleFullscreen,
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
  const volumeLevel =
    effectiveVolume === 0 ? "mute" : effectiveVolume < 0.5 ? "low" : "high";

  const playModeTitle =
    playMode === "loop-one"
      ? "单曲循环"
      : playMode === "shuffle"
        ? "随机播放"
        : "顺序连播";

  const hasMultiple = playlistCount > 1;
  const isColorful = theme === "colorful";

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

          {/* Row 2: Hand-Drawn Transport Controls */}
          <div className="transport-row">
            {/* Left Cluster: Volume & Speed */}
            <div className="transport-cluster transport-cluster-left">
              <div className="volume-capsule">
                <button
                  type="button"
                  className="lg-icon-btn"
                  onClick={onToggleMute}
                  title={muted ? "取消静音" : "静音"}
                  aria-label="静音切换"
                >
                  <SketchVolumeIcon size={18} level={volumeLevel} />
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

            {/* Center Cluster: Hand-Drawn Prev, -10s, Signature Play Triangle Orb, +10s, Next */}
            <div className="transport-cluster transport-cluster-center">
              {hasMultiple && (
                <button
                  type="button"
                  className="lg-icon-btn"
                  onClick={onPrevious}
                  title="上一项"
                  aria-label="上一项"
                >
                  <SketchSkipBackIcon size={18} />
                </button>
              )}

              <button
                type="button"
                className="lg-icon-btn skip-btn"
                onClick={() => onSeekBy(-10)}
                title="后退 10 秒"
                aria-label="后退 10 秒"
              >
                <SketchRewind10Icon size={18} />
              </button>

              <motion.button
                type="button"
                className="play-orb-btn"
                onClick={onTogglePlay}
                whileHover={{ scale: 1.08, rotate: -2 }}
                whileTap={{ scale: 0.91, rotate: 1 }}
                transition={{ type: "spring", stiffness: 500, damping: 24 }}
                title={isPlaying ? "暂停" : "播放"}
                aria-label={isPlaying ? "暂停" : "播放"}
              >
                {isPlaying ? (
                  <SketchPauseIcon size={23} colorful={isColorful} />
                ) : (
                  <SketchPlayMiniIcon
                    size={25}
                    colorful={isColorful}
                    className="play-orb-sketch-tri"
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
                <SketchForward10Icon size={18} />
              </button>

              {hasMultiple && (
                <button
                  type="button"
                  className="lg-icon-btn"
                  onClick={onNext}
                  title="下一项"
                  aria-label="下一项"
                >
                  <SketchSkipForwardIcon size={18} />
                </button>
              )}
            </div>

            {/* Right Cluster: Play Mode, Playlist Drawer, Fullscreen */}
            <div className="transport-cluster transport-cluster-right">
              <button
                type="button"
                className="lg-icon-btn"
                data-active={playMode !== "sequence" ? "true" : "false"}
                onClick={onCyclePlayMode}
                title={playModeTitle}
                aria-label={playModeTitle}
              >
                {playMode === "shuffle" ? (
                  <SketchShuffleIcon size={17} />
                ) : (
                  <SketchRepeatIcon size={17} one={playMode === "loop-one"} />
                )}
              </button>

              <button
                type="button"
                className="lg-icon-btn playlist-toggle-btn"
                data-active={playlistOpen ? "true" : "false"}
                onClick={onTogglePlaylist}
                title="播放列表"
                aria-label="播放列表"
              >
                <SketchPlaylistIcon size={18} />
                {hasMultiple && !playlistOpen && (
                  <span className="playlist-btn-dot" aria-hidden="true" />
                )}
              </button>

              {stage === "cinema" && (
                <button
                  type="button"
                  className="lg-icon-btn"
                  data-active={isFullscreen ? "true" : "false"}
                  onClick={onToggleFullscreen}
                  title={isFullscreen ? "退出全屏" : "全屏"}
                  aria-label="全屏切换"
                >
                  <SketchFullscreenIcon size={17} exit={isFullscreen} />
                </button>
              )}
            </div>
          </div>
        </LiquidGlass>
      </div>
    </motion.div>
  );
}
