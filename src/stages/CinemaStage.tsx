import { useMemo, useRef, type CSSProperties, type MouseEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { LiquidGlass } from "@/design-system/LiquidGlass";
import {
  SketchCloseIcon,
  SketchFolderIcon,
  SketchPauseIcon,
  SketchPipIcon,
  SketchPlayMiniIcon,
} from "@/components/sketch/SketchIcons";
import { isInteractiveDragTarget, startWindowDrag } from "@/bridge/windowBridge";
import type { MediaItem, SubtitleCue, VideoSettingsState } from "@/core/types";

interface CinemaStageProps {
  media: MediaItem;
  useMpv: boolean;
  isPip: boolean;
  isPlaying: boolean;
  streamSrc: string | null;
  currentTime: number;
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
  onToggleFullscreen: () => void;
  onTogglePip: () => void;
  onClose: () => void;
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
  onToggleFullscreen,
  onTogglePip,
  onClose,
  onOpenFile,
  onInstallCodec,
}: CinemaStageProps) {
  const clickTimerRef = useRef<number | null>(null);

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

      {/* Minimal hover-only PiP overlay */}
      {isPip && (
        <div className="pip-overlay-layer" onMouseDown={handlePipDragMouseDown}>
          <div className="pip-top-actions">
            <button
              type="button"
              className="pip-action-btn"
              onClick={onTogglePip}
              title="还原大窗 (P)"
              aria-label="还原大窗"
            >
              <SketchPipIcon size={14} active />
            </button>
            <button
              type="button"
              className="pip-action-btn"
              onClick={onClose}
              title="收回桌面浮窗"
              aria-label="收回桌面浮窗"
            >
              <SketchCloseIcon size={14} />
            </button>
          </div>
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
        </div>
      )}

      {/* Subtle fading edge scrims when HUD is shown to anchor controls over pure-white slides */}
      {!isPip && (
        <>
          <div
            className="cinema-hud-scrim cinema-hud-scrim-top"
            data-visible={hudVisible ? "true" : "false"}
            aria-hidden="true"
          />
          <div
            className="cinema-hud-scrim cinema-hud-scrim-bottom"
            data-visible={hudVisible ? "true" : "false"}
            aria-hidden="true"
          />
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

      {/* Fleeting Hand-Drawn Play Triangle / Pause confirmation pulse */}
      <AnimatePresence>
        {centerPulse && !isPip && (
          <motion.div
            key={centerPulse.id}
            className="center-pulse-anchor"
            initial={{ opacity: 0, scale: 0.72 }}
            animate={{ opacity: [0, 0.96, 0], scale: [0.76, 1.05, 1.18] }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.56, ease: [0.22, 1, 0.36, 1] }}
          >
            <LiquidGlass
              refract="soft"
              variant="luminous"
              radius={9999}
              interactive={false}
              className="center-pulse-orb"
              contentClassName="center-pulse-orb-inner"
            >
              {centerPulse.kind === "play" ? (
                <SketchPlayMiniIcon size={34} className="play-orb-sketch-tri" />
              ) : (
                <SketchPauseIcon size={30} />
              )}
            </LiquidGlass>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Minimal loading spinner */}
      <AnimatePresence>
        {isLoading && !errorMessage && (
          <motion.div
            className="stage-center-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <div className="liquid-spinner" />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Graceful codec error overlay */}
      <AnimatePresence>
        {errorMessage && (
          <motion.div
            className="stage-center-overlay"
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
          >
            <LiquidGlass
              refract="soft"
              radius={26}
              className="stage-error-card"
              contentClassName="stage-error-card-inner"
            >
              <p className="stage-error-title">无法直接解码此媒体</p>
              <p className="stage-error-desc">{errorMessage}</p>
              <div className="stage-error-actions">
                {canInstallCodec && (
                  <button
                    type="button"
                    className="primary-glass-btn"
                    onClick={onInstallCodec}
                    disabled={isInstallingCodec}
                  >
                    <span>{isInstallingCodec ? "正在安装解码组件…" : "一键安装万能解码组件"}</span>
                  </button>
                )}
                <button
                  type="button"
                  className="primary-glass-btn"
                  onClick={onOpenFile}
                  disabled={isInstallingCodec}
                >
                  <SketchFolderIcon size={16} />
                  <span>选择其他文件</span>
                </button>
              </div>
            </LiquidGlass>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  );
}
