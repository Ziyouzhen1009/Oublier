import {
  useMemo,
  useRef,
  type CSSProperties,
  type MouseEvent,
  type PointerEvent,
} from "react";
import { AnimatePresence, motion } from "motion/react";
import { SketchPanel } from "@/design-system/SketchPanel";
import {
  SketchCloseIcon,
  SketchFolderIcon,
  SketchForward10Icon,
  SketchPauseIcon,
  SketchPipIcon,
  SketchPlayMiniIcon,
  SketchRewind10Icon,
  SketchSpinnerIcon,
  SketchVolumeIcon,
} from "@/components/sketch/SketchIcons";
import { isInteractiveDragTarget, startWindowDrag } from "@/bridge/windowBridge";
import {
  formatTime,
  type MediaItem,
  type SubtitleCue,
  type VideoSettingsState,
} from "@/core/types";

interface CinemaStageProps {
  media: MediaItem;
  useMpv: boolean;
  isPip: boolean;
  isPlaying: boolean;
  streamSrc: string | null;
  currentTime: number;
  duration: number;
  muted: boolean;
  volume: number;
  seekStep: number;
  subtitleCues: SubtitleCue[];
  videoSettings: VideoSettingsState;
  isLoading: boolean;
  errorMessage: string | null;
  canInstallCodec: boolean;
  isInstallingCodec: boolean;
  hudVisible: boolean;
  centerPulse: { id: number; kind: "play" | "pause" } | null;
  bindMediaElement: (el: HTMLMediaElement | null) => void;
  onTogglePlay: (withPulse: boolean) => void;
  onSeekTo: (time: number, commit?: boolean) => void;
  onSeekBy: (delta: number) => void;
  onToggleMute: () => void;
  onToggleFullscreen: () => void;
  onTogglePip: () => void;
  onStopAndCollapse: () => void;
  onOpenFile: () => void;
  onInstallCodec: () => void;
}

export function CinemaStage({
  media,
  useMpv,
  isPip,
  isPlaying,
  streamSrc,
  currentTime,
  duration,
  muted,
  volume,
  seekStep,
  subtitleCues,
  videoSettings,
  isLoading,
  errorMessage,
  canInstallCodec,
  isInstallingCodec,
  hudVisible,
  centerPulse,
  bindMediaElement,
  onTogglePlay,
  onSeekTo,
  onSeekBy,
  onToggleMute,
  onToggleFullscreen,
  onTogglePip,
  onStopAndCollapse,
  onOpenFile,
  onInstallCodec,
}: CinemaStageProps) {
  const clickTimerRef = useRef<number | null>(null);
  const pipBarRef = useRef<HTMLDivElement | null>(null);

  const activeSubtitles = useMemo(() => {
    if (useMpv || subtitleCues.length === 0) return [];
    const active: string[] = [];
    for (let i = 0; i < subtitleCues.length; i++) {
      const cue = subtitleCues[i];
      if (cue.start > currentTime) break;
      if (currentTime <= cue.end) {
        active.push(cue.text);
      }
    }
    return active;
  }, [useMpv, currentTime, subtitleCues]);

  // Fallback CSS video geometry & color EQ when running without libmpv
  const fallbackVideoStyle = useMemo<CSSProperties>(() => {
    if (useMpv) return {};
    const transforms: string[] = [];
    if (videoSettings.rotate !== 0) {
      transforms.push(`rotate(${videoSettings.rotate}deg)`);
    }
    if (videoSettings.flipH) transforms.push("scaleX(-1)");
    if (videoSettings.flipV) transforms.push("scaleY(-1)");

    const b = 1 + videoSettings.eq.brightness / 100;
    const c = 1 + videoSettings.eq.contrast / 100;
    const s = Math.max(0, 1 + videoSettings.eq.saturation / 100);

    return {
      objectFit: videoSettings.aspect === "fill" ? "cover" : "contain",
      transform: transforms.length > 0 ? transforms.join(" ") : undefined,
      filter:
        videoSettings.eq.brightness !== 0 ||
        videoSettings.eq.contrast !== 0 ||
        videoSettings.eq.saturation !== 0
          ? `brightness(${b.toFixed(2)}) contrast(${c.toFixed(2)}) saturate(${s.toFixed(2)})`
          : undefined,
    };
  }, [useMpv, videoSettings]);

  const handleVideoClick = () => {
    if (clickTimerRef.current) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
      return;
    }
    clickTimerRef.current = window.setTimeout(() => {
      clickTimerRef.current = null;
      onTogglePlay(!isPip);
    }, 190);
  };

  const handleVideoDoubleClick = () => {
    if (clickTimerRef.current) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
    }
    if (isPip) {
      onTogglePip();
    } else {
      onToggleFullscreen();
    }
  };

  const handlePipDragMouseDown = (e: MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0 || isInteractiveDragTarget(e.target)) return;
    void startWindowDrag();
  };

  const handlePipBarPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (duration <= 0) return;
    e.stopPropagation();
    const rect = pipBarRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    onSeekTo(ratio * duration, true);
  };

  const pipProgressPct =
    duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;
  const volLevel = muted || volume === 0 ? "mute" : volume < 0.5 ? "low" : "high";

  return (
    <motion.section
      className="stage cinema-stage"
      data-mpv={useMpv ? "true" : "false"}
      data-pip={isPip ? "true" : "false"}
      data-cursor-hidden={!hudVisible && !isPip ? "true" : "false"}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
    >
      {useMpv ? (
        <div
          className="cinema-mpv-canvas"
          onClick={handleVideoClick}
          onDoubleClick={handleVideoDoubleClick}
        />
      ) : (
        <video
          key={media.id}
          ref={bindMediaElement}
          src={streamSrc ?? undefined}
          className="cinema-video"
          style={fallbackVideoStyle}
          crossOrigin="anonymous"
          playsInline
          preload="auto"
          onClick={handleVideoClick}
          onDoubleClick={handleVideoDoubleClick}
        />
      )}

      {/* Hand-drawn PiP mini frame & hover controls */}
      {isPip && (
        <>
          <div className="pip-sketch-frame" aria-hidden="true" />
          <div
            className="pip-overlay-layer"
            onMouseDown={handlePipDragMouseDown}
            onDoubleClick={onTogglePip}
          >
            {/* Top row: compact hand-drawn title stamp + Mute / Expand / Stop */}
            <div className="pip-top-bar">
              <div className="pip-title-chip" title={media.title}>
                <SketchPlayMiniIcon size={13} className="pip-sprite-emblem" />
                <span className="pip-title-text">{media.title}</span>
              </div>

              <div className="pip-top-actions" data-no-drag="true">
                <button
                  type="button"
                  className="pip-action-btn"
                  onClick={onToggleMute}
                  title={muted ? "取消静音" : "静音"}
                  aria-label="静音切换"
                >
                  <SketchVolumeIcon size={13.5} level={volLevel} />
                </button>
                <button
                  type="button"
                  className="pip-action-btn"
                  onClick={onTogglePip}
                  title="展开大窗 (P)"
                  aria-label="展开大窗"
                >
                  <SketchPipIcon size={13.5} active />
                </button>
                <button
                  type="button"
                  className="pip-action-btn"
                  onClick={onStopAndCollapse}
                  title="关闭 Oublier"
                  aria-label="关闭 Oublier"
                >
                  <SketchCloseIcon size={13.5} />
                </button>
              </div>
            </div>

            {/* Center transport stamps: -step, Play/Pause, +step */}
            <div className="pip-center-row" data-no-drag="true">
              <button
                type="button"
                className="pip-action-btn pip-skip-btn"
                onClick={() => onSeekBy(-seekStep)}
                title={`后退 ${seekStep} 秒`}
                aria-label={`后退 ${seekStep} 秒`}
              >
                <SketchRewind10Icon size={15} />
              </button>
              <button
                type="button"
                className="pip-center-play"
                onClick={() => onTogglePlay(false)}
                title={isPlaying ? "暂停" : "播放"}
                aria-label={isPlaying ? "暂停" : "播放"}
              >
                {isPlaying ? (
                  <SketchPauseIcon size={20} />
                ) : (
                  <SketchPlayMiniIcon size={22} className="play-orb-sketch-tri" />
                )}
              </button>
              <button
                type="button"
                className="pip-action-btn pip-skip-btn"
                onClick={() => onSeekBy(seekStep)}
                title={`前进 ${seekStep} 秒`}
                aria-label={`前进 ${seekStep} 秒`}
              >
                <SketchForward10Icon size={15} />
              </button>
            </div>

            {/* Bottom compact interactive hand-drawn scrub bar */}
            <div className="pip-bottom-bar" data-no-drag="true">
              <div
                ref={pipBarRef}
                className="pip-scrub-hit"
                onPointerDown={handlePipBarPointerDown}
                title="点击跳转进度"
              >
                <div className="pip-scrub-rail">
                  <div
                    className="pip-scrub-fill"
                    style={{ width: `${pipProgressPct}%` }}
                  />
                </div>
              </div>
              <span className="pip-time-tag tabular-nums">
                {formatTime(currentTime)} / {formatTime(duration)}
              </span>
            </div>
          </div>
        </>
      )}

      {/* Fallback DOM subtitle layer (libmpv renders native libass / PGS directly on video) */}
      {activeSubtitles.length > 0 && !errorMessage && !isPip && (
        <div
          className="cinema-subtitle-layer"
          data-hud-visible={hudVisible ? "true" : "false"}
          aria-live="off"
        >
          {activeSubtitles.map((text, idx) => (
            <div key={`${idx}-${text.slice(0, 24)}`} className="cinema-subtitle-line">
              {text}
            </div>
          ))}
        </div>
      )}

      {/* Fleeting Hand-Drawn Play Triangle / Pause confirmation stamp */}
      <AnimatePresence>
        {centerPulse && !isPip && (
          <motion.div
            key={centerPulse.id}
            className="center-pulse-anchor"
            initial={{ opacity: 0, scale: 0.72, rotate: -6 }}
            animate={{ opacity: [0, 0.98, 0], scale: [0.78, 1.04, 1.14], rotate: [-4, 1.5, 3] }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.56, ease: [0.22, 1, 0.36, 1] }}
          >
            <SketchPanel
              shape="orb"
              elevation="subtle"
              className="center-pulse-orb"
              contentClassName="center-pulse-orb-inner"
            >
              {centerPulse.kind === "play" ? (
                <SketchPlayMiniIcon size={34} className="play-orb-sketch-tri" />
              ) : (
                <SketchPauseIcon size={30} />
              )}
            </SketchPanel>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Hand-drawn chalk loop loading indicator */}
      <AnimatePresence>
        {isLoading && !errorMessage && (
          <motion.div
            className="stage-center-overlay"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.92 }}
          >
            <SketchPanel
              shape="orb"
              elevation="subtle"
              className="cinema-spinner-orb"
              contentClassName="cinema-spinner-orb-inner"
            >
              <SketchSpinnerIcon size={34} className="sketch-spinner-svg" />
            </SketchPanel>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Graceful hand-drawn codec error card */}
      <AnimatePresence>
        {errorMessage && (
          <motion.div
            className="stage-center-overlay"
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
          >
            <SketchPanel
              shape="card"
              elevation="raised"
              className="stage-error-card"
              contentClassName="stage-error-card-inner"
            >
              <p className="stage-error-title">无法直接解码此媒体</p>
              <p className="stage-error-desc">{errorMessage}</p>
              <div className="stage-error-actions">
                {canInstallCodec && (
                  <button
                    type="button"
                    className="sketch-action-btn sketch-action-btn-primary"
                    onClick={onInstallCodec}
                    disabled={isInstallingCodec}
                  >
                    <span>{isInstallingCodec ? "正在安装解码组件…" : "一键安装万能解码组件"}</span>
                  </button>
                )}
                <button
                  type="button"
                  className="sketch-action-btn"
                  onClick={onOpenFile}
                  disabled={isInstallingCodec}
                >
                  <SketchFolderIcon size={16} />
                  <span>选择其他文件</span>
                </button>
              </div>
            </SketchPanel>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  );
}
