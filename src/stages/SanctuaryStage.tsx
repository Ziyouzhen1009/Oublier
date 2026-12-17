import { useEffect, useRef, useState, type MouseEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  SketchCloseIcon,
  SketchFloatingShadow,
  SketchFloatingTriangle,
} from "@/components/sketch/SketchIcons";
import type { MediaPickerFilter } from "@/bridge/mediaBridge";
import { startWindowDrag } from "@/bridge/windowBridge";

interface SanctuaryStageProps {
  isDraggingFile: boolean;
  errorMessage: string | null;
  onOpenFile: (filter?: MediaPickerFilter) => void;
  onClose: () => void;
}

const DRAG_THRESHOLD_PX = 5;

export function SanctuaryStage({
  isDraggingFile,
  errorMessage,
  onOpenFile,
  onClose,
}: SanctuaryStageProps) {
  const [isHovered, setIsHovered] = useState(false);
  const [isPressing, setIsPressing] = useState(false);
  const cleanupDragListenersRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      cleanupDragListenersRef.current?.();
      cleanupDragListenersRef.current = null;
    };
  }, []);

  // Tap (< 5px movement) opens the media picker; press & drag (>= 5px) moves the floating sprite
  const handleSpriteMouseDown = (e: MouseEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    cleanupDragListenersRef.current?.();
    setIsPressing(true);

    const startX = e.screenX;
    const startY = e.screenY;
    let dragged = false;

    const cleanup = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      window.removeEventListener("blur", onCancel);
      cleanupDragListenersRef.current = null;
      setIsPressing(false);
    };

    const onMove = (ev: globalThis.MouseEvent) => {
      if (dragged) return;
      const dist = Math.hypot(ev.screenX - startX, ev.screenY - startY);
      if (dist >= DRAG_THRESHOLD_PX) {
        dragged = true;
        cleanup();
        void startWindowDrag();
      }
    };

    const onUp = () => {
      const wasDragged = dragged;
      cleanup();
      if (!wasDragged) {
        onOpenFile("all");
      }
    };

    const onCancel = () => {
      cleanup();
    };

    cleanupDragListenersRef.current = cleanup;
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    window.addEventListener("blur", onCancel);
  };

  const handleShadowDragMouseDown = (e: MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    void startWindowDrag();
  };

  const showMiniControls = isHovered && !isDraggingFile;

  return (
    <motion.section
      className="stage floating-widget-stage"
      initial={{ opacity: 0, scale: 0.86 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9 }}
      transition={{ type: "spring", stiffness: 360, damping: 28 }}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* Levitating Hand-Drawn Monochrome Play Triangle */}
      <motion.div
        className="floating-triangle-bob"
        animate={
          isDraggingFile
            ? { y: -9, rotate: -3.2, scale: 1.12 }
            : isPressing
              ? { y: -2, rotate: 0.6, scale: 0.94 }
              : isHovered
                ? { y: -7, rotate: -2.2, scale: 1.06 }
                : {
                    y: [0, -5, 0],
                    rotate: [-0.8, 0.7, -0.8],
                    scale: 1,
                  }
        }
        transition={
          isHovered || isDraggingFile || isPressing
            ? { type: "spring", stiffness: 420, damping: 22 }
            : {
                duration: 3.6,
                repeat: Infinity,
                ease: "easeInOut",
              }
        }
      >
        <button
          type="button"
          className="floating-triangle-hit"
          onMouseDown={handleSpriteMouseDown}
          aria-label="轻点选择视频或音频，按住拖动位置，或直接拖入文件"
          title="轻点选片 · 拖入秒播 · 按住移动"
        >
          <SketchFloatingTriangle isHovering={isHovered} isDragging={isDraggingFile} />
        </button>
      </motion.div>

      {/* Hand-Drawn Ground Horizon & Hatched Shadow (breathes inversely with levitation) */}
      <motion.div
        className="floating-shadow-wrap"
        onMouseDown={handleShadowDragMouseDown}
        animate={
          isDraggingFile
            ? { scaleX: 0.84, opacity: 0.72 }
            : isHovered
              ? { scaleX: 0.88, opacity: 0.76 }
              : {
                  scaleX: [1, 0.88, 1],
                  opacity: [0.92, 0.68, 0.92],
                }
        }
        transition={
          isHovered || isDraggingFile
            ? { type: "spring", stiffness: 340, damping: 24 }
            : {
                duration: 3.6,
                repeat: Infinity,
                ease: "easeInOut",
              }
        }
      >
        <SketchFloatingShadow />
      </motion.div>

      {/* Pure Monochrome Hover-Only Exit Orb / Drop Cue beneath the shadow */}
      <div className="floating-widget-footer">
        <AnimatePresence mode="wait">
          {isDraggingFile ? (
            <motion.div
              key="drop-cue"
              className="floating-drop-pill"
              initial={{ opacity: 0, y: 6, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 4, scale: 0.92 }}
              transition={{ type: "spring", stiffness: 440, damping: 26 }}
            >
              松手播放
            </motion.div>
          ) : showMiniControls ? (
            <motion.button
              key="mini-close"
              type="button"
              className="floating-exit-orb"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={onClose}
              initial={{ opacity: 0, y: 6, scale: 0.88 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 5, scale: 0.88 }}
              whileHover={{ scale: 1.12 }}
              whileTap={{ scale: 0.9 }}
              transition={{ type: "spring", stiffness: 460, damping: 26 }}
              title="退出 Oublier"
              aria-label="退出 Oublier"
            >
              <SketchCloseIcon size={13} />
            </motion.button>
          ) : errorMessage ? (
            <motion.div
              key="err-cue"
              className="floating-error-pill"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              title={errorMessage}
            >
              不支持该格式
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </motion.section>
  );
}
