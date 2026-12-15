import { AnimatePresence, motion } from "motion/react";
import {
  ChevronLeft,
  FolderOpen,
  Maximize2,
  Minimize2,
  Minus,
  Pin,
  X,
} from "lucide-react";
import { LiquidGlass } from "@/design-system/LiquidGlass";
import type { MediaItem, StageMode } from "@/core/types";

interface TopBarProps {
  visible: boolean;
  stage: StageMode;
  media: MediaItem | null;
  isMaximized: boolean;
  isPinned: boolean;
  onBack: () => void;
  onOpenFile: () => void;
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
  isMaximized,
  isPinned,
  onBack,
  onOpenFile,
  onTogglePin,
  onMinimize,
  onToggleMaximize,
  onClose,
  onHoverChange,
}: TopBarProps) {
  return (
    <motion.header
      className="topbar"
      initial={false}
      animate={{
        opacity: visible ? 1 : 0,
        y: visible ? 0 : -14,
      }}
      transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
      style={{ pointerEvents: visible ? "auto" : "none" }}
      onMouseEnter={() => onHoverChange(true)}
      onMouseLeave={() => onHoverChange(false)}
      onDoubleClick={(e) => {
        if ((e.target as HTMLElement).closest("button")) return;
        onToggleMaximize();
      }}
      data-tauri-drag-region
    >
      {/* Left: Quiet Oublier wordmark or minimal media pill */}
      <div className="topbar-left" data-tauri-drag-region>
        <AnimatePresence mode="wait">
          {stage === "sanctuary" || !media ? (
            <motion.div
              key="brand"
              className="brand-pill"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              data-tauri-drag-region
            >
              <span className="brand-dot" />
              <span className="brand-name">Oublier</span>
            </motion.div>
          ) : (
            <motion.div
              key={media.id}
              initial={{ opacity: 0, scale: 0.96, y: -6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: -6 }}
              transition={{ type: "spring", stiffness: 420, damping: 32 }}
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
                  <ChevronLeft size={16} strokeWidth={1.8} />
                </button>
                <span className="media-title-text" title={media.title}>
                  {media.title}
                </span>
                <button
                  type="button"
                  className="lg-icon-btn topbar-small-btn"
                  onClick={onOpenFile}
                  title="打开文件"
                  aria-label="打开文件"
                >
                  <FolderOpen size={14} strokeWidth={1.7} />
                </button>
              </LiquidGlass>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Middle invisible drag handle */}
      <div className="topbar-drag-spacer" data-tauri-drag-region />

      {/* Right: Sculpted Liquid Glass Window Controls */}
      <LiquidGlass
        variant="subtle"
        refract="soft"
        radius={9999}
        className="window-controls-capsule"
        contentClassName="window-controls-inner"
      >
        <button
          type="button"
          className="lg-icon-btn topbar-ctrl-btn"
          data-active={isPinned ? "true" : "false"}
          onClick={onTogglePin}
          title={isPinned ? "取消置顶" : "窗口置顶"}
          aria-label="置顶窗口"
        >
          <Pin size={13} strokeWidth={1.8} />
        </button>
        <span className="topbar-divider" />
        <button
          type="button"
          className="lg-icon-btn topbar-ctrl-btn"
          onClick={onMinimize}
          title="最小化"
          aria-label="最小化"
        >
          <Minus size={14} strokeWidth={1.8} />
        </button>
        <button
          type="button"
          className="lg-icon-btn topbar-ctrl-btn"
          onClick={onToggleMaximize}
          title={isMaximized ? "还原" : "最大化"}
          aria-label="最大化"
        >
          {isMaximized ? (
            <Minimize2 size={12.5} strokeWidth={1.8} />
          ) : (
            <Maximize2 size={12.5} strokeWidth={1.8} />
          )}
        </button>
        <button
          type="button"
          className="lg-icon-btn topbar-ctrl-btn"
          data-danger="true"
          onClick={onClose}
          title="关闭"
          aria-label="关闭窗口"
        >
          <X size={14} strokeWidth={1.8} />
        </button>
      </LiquidGlass>
    </motion.header>
  );
}
