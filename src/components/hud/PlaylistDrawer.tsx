import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { LiquidGlass } from "@/design-system/LiquidGlass";
import {
  SketchCloseIcon,
  SketchFilmIcon,
  SketchFolderIcon,
  SketchNoteIcon,
} from "@/components/sketch/SketchIcons";
import type { MediaItem } from "@/core/types";

interface PlaylistDrawerProps {
  open: boolean;
  items: MediaItem[];
  activeIndex: number;
  sourceLabel: string;
  isPlaying: boolean;
  onSelect: (index: number) => void;
  onOpenFiles: () => void;
  onClose: () => void;
  onHoverChange: (hovered: boolean) => void;
}

export function PlaylistDrawer({
  open,
  items,
  activeIndex,
  sourceLabel,
  isPlaying,
  onSelect,
  onOpenFiles,
  onClose,
  onHoverChange,
}: PlaylistDrawerProps) {
  const activeRowRef = useRef<HTMLButtonElement | null>(null);

  const hasMixedKinds =
    items.some((i) => i.kind === "video") && items.some((i) => i.kind === "audio");

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      activeRowRef.current?.scrollIntoView({
        block: "nearest",
        behavior: "smooth",
      });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [open, activeIndex]);

  return (
    <AnimatePresence>
      {open && items.length > 0 && (
        <motion.aside
          className="playlist-drawer-dock"
          initial={{ opacity: 0, x: 26, scale: 0.97 }}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          exit={{ opacity: 0, x: 22, scale: 0.97 }}
          transition={{ type: "spring", stiffness: 390, damping: 32, mass: 0.85 }}
          onMouseEnter={() => onHoverChange(true)}
          onMouseLeave={() => onHoverChange(false)}
          onWheel={(e) => e.stopPropagation()}
        >
          <LiquidGlass
            refract="deep"
            radius={26}
            className="playlist-drawer"
            contentClassName="playlist-drawer-inner"
          >
            <div className="playlist-header">
              <div className="playlist-header-title-wrap">
                <span className="playlist-source-label" title={sourceLabel}>
                  {sourceLabel}
                </span>
                <span className="playlist-count-pill tabular-nums">
                  {activeIndex + 1} / {items.length}
                </span>
              </div>

              <div className="playlist-header-actions">
                <button
                  type="button"
                  className="lg-icon-btn playlist-hdr-btn"
                  onClick={onOpenFiles}
                  title="打开其他文件"
                  aria-label="打开其他文件"
                >
                  <SketchFolderIcon size={15} />
                </button>
                <button
                  type="button"
                  className="lg-icon-btn playlist-hdr-btn"
                  onClick={onClose}
                  title="收起列表"
                  aria-label="收起列表"
                >
                  <SketchCloseIcon size={15} />
                </button>
              </div>
            </div>

            <div className="playlist-scroll" role="listbox" aria-label="播放列表">
              {items.map((item, idx) => {
                const isActive = idx === activeIndex;
                return (
                  <button
                    key={item.id}
                    ref={isActive ? activeRowRef : null}
                    type="button"
                    role="option"
                    aria-selected={isActive}
                    className="playlist-item"
                    data-active={isActive ? "true" : "false"}
                    onClick={() => onSelect(idx)}
                  >
                    <span className="playlist-item-slot tabular-nums">
                      {isActive ? (
                        <span
                          className="eq-bars"
                          data-playing={isPlaying ? "true" : "false"}
                          aria-hidden="true"
                        >
                          <i />
                          <i />
                          <i />
                        </span>
                      ) : (
                        String(idx + 1).padStart(2, "0")
                      )}
                    </span>

                    <span className="playlist-item-title" title={item.title}>
                      {item.title}
                    </span>

                    {hasMixedKinds && (
                      <span className="playlist-item-kind" aria-hidden="true">
                        {item.kind === "video" ? (
                          <SketchFilmIcon size={13} />
                        ) : (
                          <SketchNoteIcon size={13} />
                        )}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </LiquidGlass>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
