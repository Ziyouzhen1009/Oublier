import type { MouseEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { isInteractiveDragTarget, startWindowDrag } from "@/bridge/windowBridge";
import { LiquidGlass } from "@/design-system/LiquidGlass";
import {
  SketchBackIcon,
  SketchCloseIcon,
  SketchFolderIcon,
  SketchMaximizeIcon,
  SketchMinusIcon,
  SketchPinIcon,
  SketchRestoreIcon,
} from "@/components/sketch/SketchIcons";
import type { MediaItem, StageMode } from "@/core/types";

interface TopBarProps {
  visible: boolean;
  stage: StageMode;
  media: MediaItem | null;
  playlistIndex: number;
  playlistCount: number;
  isMaximized: boolean;
  isFullscreen: boolean;
  isPinned: boolean;
  onBack: () => void;
  onOpenFile: () => void;
  onTogglePlaylist: () => void;
  onTogglePin: () => void;
  onMinimize: () => void;
  onToggleMaximize: () => void;
  onClose: () => void;
  onHoverChange: (hovered: boolean) => void;
}

export function TopBar({
  visible,
  stage,
  media,
  playlistIndex,
  playlistCount,
  isMaximized,
  isFullscreen,
  isPinned,
  onBack,
  onOpenFile,
  onTogglePlaylist,
  onTogglePin,
  onMinimize,
  onToggleMaximize,
  onClose,
  onHoverChange,
}: TopBarProps) {
  const isExpanded = isMaximized || isFullscreen;
  const isSketchSanctuary = stage === "sanctuary" || !media;

  const handleTopBarMouseDown = (e: MouseEvent<HTMLElement>) => {
    if (e.button !== 0 || isInteractiveDragTarget(e.target)) return;
    e.preventDefault();
    if (e.detail === 2) {
      onToggleMaximize();
    } else {
      void startWindowDrag();
    }
  };

  return (
    <motion.header
      className={`topbar ${isSketchSanctuary ? "topbar-sketch" : ""}`}
      initial={false}
      animate={{
        opacity: visible ? 1 : 0,
        y: visible ? 0 : -14,
      }}
      transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
      style={{ pointerEvents: visible ? "auto" : "none" }}
      onMouseDown={handleTopBarMouseDown}
      onMouseEnter={() => onHoverChange(true)}
      onMouseLeave={() => onHoverChange(false)}
    >
      {/* Left: Empty drag space on Sanctuary; hand-drawn media pill when playing */}
      <div className="topbar-left">
        <AnimatePresence mode="wait">
          {!isSketchSanctuary && media ? (
            <motion.div
              key={media.id}
              data-no-drag="true"
              initial={{ opacity: 0, scale: 0.96, y: -6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: -6 }}
              transition={{ type: "spring", stiffness: 420, damping: 32 }}
              onMouseDown={(e) => e.stopPropagation()}
            >
              <LiquidGlass
                variant="subtle"
                refract="soft"
                radius={9999}
                className="media-title-pill"
                contentClassName="media-title-pill-inner"
              >
                <button
                  type="button"
                  className="lg-icon-btn topbar-small-btn"
                  onClick={onBack}
                  title="返回"
                  aria-label="返回"
                >
                  <SketchBackIcon size={16} />
                </button>
                <span className="media-title-text" title={media.title}>
                  {media.title}
                </span>
                {playlistCount > 1 && (
                  <button
                    type="button"
                    className="topbar-index-pill tabular-nums"
                    onClick={onTogglePlaylist}
                    title="播放列表"
                  >
                    {playlistIndex + 1}/{playlistCount}
                  </button>
                )}
                <button
                  type="button"
                  className="lg-icon-btn topbar-small-btn"
                  onClick={onOpenFile}
                  title="打开文件"
                  aria-label="打开文件"
                >
                  <SketchFolderIcon size={15} />
                </button>
              </LiquidGlass>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>

      {/* Dedicated drag spacer strictly isolated from interactive controls */}
      <div className="topbar-drag-spacer" />

      {/* Right: Hand-drawn controls on Sanctuary & inside Liquid Glass capsule during playback */}
      {isSketchSanctuary ? (
        <div
          className="sketch-window-controls"
          data-no-drag="true"
          onMouseDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="sketch-ctrl-btn sketch-ctrl-pin"
            data-active={isPinned ? "true" : "false"}
            onClick={onTogglePin}
            title={isPinned ? "取消置顶" : "窗口置顶"}
            aria-label="置顶窗口"
          >
            <SketchPinIcon size={18} />
          </button>
          <button
            type="button"
            className="sketch-ctrl-btn sketch-ctrl-min"
            onClick={onMinimize}
            title="最小化"
            aria-label="最小化"
          >
            <SketchMinusIcon size={18} />
          </button>
          <button
            type="button"
            className="sketch-ctrl-btn sketch-ctrl-max"
            onClick={onToggleMaximize}
            title={isExpanded ? "还原窗口" : "最大化窗口"}
            aria-label={isExpanded ? "还原窗口" : "最大化窗口"}
          >
            {isExpanded ? (
              <SketchRestoreIcon size={18} />
            ) : (
              <SketchMaximizeIcon size={18} />
            )}
          </button>
          <button
            type="button"
            className="sketch-ctrl-btn sketch-ctrl-close"
            data-danger="true"
            onClick={onClose}
            title="关闭"
            aria-label="关闭窗口"
          >
            <SketchCloseIcon size={18} />
          </button>
        </div>
      ) : (
        <LiquidGlass
          variant="subtle"
          refract="soft"
          radius={9999}
          className="window-controls-capsule"
          contentClassName="window-controls-inner"
          onMouseDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="lg-icon-btn topbar-ctrl-btn"
            data-active={isPinned ? "true" : "false"}
            onClick={onTogglePin}
            title={isPinned ? "取消置顶" : "窗口置顶"}
            aria-label="置顶窗口"
          >
            <SketchPinIcon size={15.5} />
          </button>
          <span className="topbar-divider" />
          <button
            type="button"
            className="lg-icon-btn topbar-ctrl-btn"
            onClick={onMinimize}
            title="最小化"
            aria-label="最小化"
          >
            <SketchMinusIcon size={15.5} />
          </button>
          <button
            type="button"
            className="lg-icon-btn topbar-ctrl-btn"
            onClick={onToggleMaximize}
            title={isExpanded ? "还原窗口" : "最大化窗口"}
            aria-label={isExpanded ? "还原窗口" : "最大化窗口"}
          >
            {isExpanded ? (
              <SketchRestoreIcon size={15.5} />
            ) : (
              <SketchMaximizeIcon size={15.5} />
            )}
          </button>
          <button
            type="button"
            className="lg-icon-btn topbar-ctrl-btn"
            data-danger="true"
            onClick={onClose}
            title="收起为桌面浮窗"
            aria-label="收起为桌面浮窗"
          >
            <SketchCloseIcon size={15.5} />
          </button>
        </LiquidGlass>
      )}
    </motion.header>
  );
}
