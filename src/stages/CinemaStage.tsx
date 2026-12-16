import { useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { LiquidGlass } from "@/design-system/LiquidGlass";
import {
  SketchFolderIcon,
  SketchPauseIcon,
  SketchPlayMiniIcon,
} from "@/components/sketch/SketchIcons";
import type { MediaItem, SketchTheme } from "@/core/types";

interface CinemaStageProps {
  media: MediaItem;
  theme: SketchTheme;
  isLoading: boolean;
  errorMessage: string | null;
  hudVisible: boolean;
  centerPulse: { id: number; kind: "play" | "pause" } | null;
  bindMediaElement: (el: HTMLMediaElement | null) => void;
  onTogglePlay: (withPulse: boolean) => void;
  onToggleFullscreen: () => void;
  onOpenFile: () => void;
}

export function CinemaStage({
  media,
  theme,
  isLoading,
  errorMessage,
  hudVisible,
  centerPulse,
  bindMediaElement,
  onTogglePlay,
  onToggleFullscreen,
  onOpenFile,
}: CinemaStageProps) {
  const clickTimerRef = useRef<number | null>(null);

  const handleVideoClick = () => {
    if (clickTimerRef.current) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
      return;
    }
    clickTimerRef.current = window.setTimeout(() => {
      clickTimerRef.current = null;
      onTogglePlay(true);
    }, 200);
  };

  const handleVideoDoubleClick = () => {
    if (clickTimerRef.current) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
    }
    onToggleFullscreen();
  };

  return (
    <motion.section
      className="stage cinema-stage"
      data-cursor-hidden={!hudVisible ? "true" : "false"}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
    >
      <video
        key={media.id}
        ref={bindMediaElement}
        src={media.streamUrl}
        className="cinema-video"
        crossOrigin="anonymous"
        playsInline
        preload="auto"
        onClick={handleVideoClick}
        onDoubleClick={handleVideoDoubleClick}
      />

      {/* Fleeting Hand-Drawn Play Triangle / Pause confirmation pulse */}
      <AnimatePresence>
        {centerPulse && (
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
                <SketchPlayMiniIcon
                  size={34}
                  colorful={theme === "colorful"}
                  className="play-orb-sketch-tri"
                />
              ) : (
                <SketchPauseIcon size={30} colorful={theme === "colorful"} />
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
              <button
                type="button"
                className="primary-glass-btn"
                onClick={onOpenFile}
              >
                <SketchFolderIcon size={16} />
                <span>选择其他文件</span>
              </button>
            </LiquidGlass>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  );
}
