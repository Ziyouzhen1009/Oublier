import { useRef, useState, type MouseEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { SketchMenuIcon, SketchPlayTriangle } from "@/components/sketch/SketchIcons";
import type { MediaPickerFilter } from "@/bridge/mediaBridge";
import type { SketchTheme } from "@/core/types";

interface SanctuaryStageProps {
  theme: SketchTheme;
  onThemeChange: (theme: SketchTheme) => void;
  isDraggingFile: boolean;
  errorMessage: string | null;
  onOpenFile: (filter?: MediaPickerFilter) => void;
}

const PROXIMITY_RADIUS_PX = 195;

const THEME_DOTS: { id: SketchTheme; ariaLabel: string }[] = [
  { id: "default", ariaLabel: "默认色" },
  { id: "pink", ariaLabel: "浅粉色" },
  { id: "colorful", ariaLabel: "彩色" },
];

function ThemeDotSwatch({ id }: { id: SketchTheme }) {
  if (id === "default") {
    return (
      <svg width="24" height="24" viewBox="0 0 26 26" fill="none" aria-hidden="true">
        <circle cx="13" cy="13" r="9.4" fill="#ffffff" stroke="#3b3d54" strokeWidth="1.9" />
        <path
          d="M8 16.4 L15.6 8.6 M10.8 19.2 L18.4 11.4"
          stroke="#3b3d54"
          strokeWidth="1.5"
          strokeLinecap="round"
          opacity="0.68"
        />
      </svg>
    );
  }
  if (id === "pink") {
    return (
      <svg width="24" height="24" viewBox="0 0 26 26" fill="none" aria-hidden="true">
        <circle cx="13" cy="13" r="9.4" fill="#ffc4d9" stroke="#e0759c" strokeWidth="1.9" />
      </svg>
    );
  }
  return (
    <svg width="24" height="24" viewBox="0 0 26 26" fill="none" aria-hidden="true">
      <defs>
        <clipPath id="dot-colorful-clip">
          <circle cx="13" cy="13" r="8.8" />
        </clipPath>
      </defs>
      <g clipPath="url(#dot-colorful-clip)">
        <rect x="4" y="4" width="9" height="9" fill="#ef5b5b" />
        <rect x="13" y="4" width="9" height="9" fill="#f7c948" />
        <rect x="4" y="13" width="9" height="9" fill="#4a8fe7" />
        <rect x="13" y="13" width="9" height="9" fill="#43b57d" />
      </g>
      <circle cx="13" cy="13" r="9.4" stroke="#363850" strokeWidth="1.8" />
    </svg>
  );
}

export function SanctuaryStage({
  theme,
  onThemeChange,
  isDraggingFile,
  errorMessage,
  onOpenFile,
}: SanctuaryStageProps) {
  const [sidebarExpanded, setSidebarExpanded] = useState(false);
  const [isNearTriangle, setIsNearTriangle] = useState(false);
  const [isHoveringTriangle, setIsHoveringTriangle] = useState(false);
  const triangleBtnRef = useRef<HTMLButtonElement | null>(null);

  const handleCanvasMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    const btn = triangleBtnRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const dist = Math.hypot(e.clientX - cx, e.clientY - cy);
    setIsNearTriangle(dist <= PROXIMITY_RADIUS_PX);
  };

  const handleCanvasMouseLeave = () => {
    setIsNearTriangle(false);
    setIsHoveringTriangle(false);
  };

  const showPrompt = isNearTriangle || isHoveringTriangle || isDraggingFile;

  return (
    <motion.section
      className="stage sketch-sanctuary"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
    >
      {/* Left Collapsible Apple-Music-style Frosted Translucent Sidebar */}
      <motion.aside
        className="sketch-sidebar"
        data-expanded={sidebarExpanded ? "true" : "false"}
        initial={false}
        animate={{ width: sidebarExpanded ? 216 : 54 }}
        transition={{ type: "spring", stiffness: 360, damping: 32, mass: 0.85 }}
      >
        <div className="sketch-sidebar-top" data-tauri-drag-region>
          <motion.button
            type="button"
            className="sketch-menu-btn"
            onClick={() => setSidebarExpanded((prev) => !prev)}
            onMouseDown={(e) => e.stopPropagation()}
            whileHover={{ scale: 1.08 }}
            whileTap={{ scale: 0.92 }}
            transition={{ type: "spring", stiffness: 460, damping: 24 }}
            title={sidebarExpanded ? "收起侧边栏" : "展开侧边栏"}
            aria-label={sidebarExpanded ? "收起侧边栏" : "展开侧边栏"}
            aria-expanded={sidebarExpanded}
          >
            <SketchMenuIcon
              size={22}
              expanded={sidebarExpanded}
              colorful={theme === "colorful"}
            />
          </motion.button>
        </div>

        {/* Expanded sidebar: clean open space above for upcoming features + 3 compact color dots at bottom */}
        <AnimatePresence>
          {sidebarExpanded && (
            <motion.div
              className="sketch-sidebar-body"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
            >
              <div className="sidebar-future-space" />

              <div className="sidebar-theme-dots" role="radiogroup" aria-label="符号配色">
                {THEME_DOTS.map((dot) => {
                  const selected = theme === dot.id;
                  return (
                    <motion.button
                      key={dot.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-label={dot.ariaLabel}
                      className="theme-dot-btn"
                      data-active={selected ? "true" : "false"}
                      onClick={() => onThemeChange(dot.id)}
                      whileHover={{ scale: 1.14 }}
                      whileTap={{ scale: 0.9 }}
                      transition={{ type: "spring", stiffness: 460, damping: 24 }}
                    >
                      <ThemeDotSwatch id={dot.id} />
                    </motion.button>
                  );
                })}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.aside>

      {/* Right Solid Pure White Paper Canvas (unchanged across themes!) */}
      <div
        className="sketch-canvas"
        onMouseMove={handleCanvasMouseMove}
        onMouseLeave={handleCanvasMouseLeave}
      >
        <div className="sketch-center-wrap">
          <motion.button
            ref={triangleBtnRef}
            type="button"
            className="sketch-play-trigger"
            onClick={() => onOpenFile("all")}
            onMouseEnter={() => setIsHoveringTriangle(true)}
            onMouseLeave={() => setIsHoveringTriangle(false)}
            animate={{
              scale: isDraggingFile
                ? 1.1
                : isHoveringTriangle
                  ? 1.06
                  : isNearTriangle
                    ? 1.02
                    : 1,
              rotate: isDraggingFile
                ? -2.2
                : isHoveringTriangle
                  ? -1.6
                  : isNearTriangle
                    ? -0.6
                    : 0,
            }}
            whileTap={{ scale: 0.94, rotate: 0.8 }}
            transition={{ type: "spring", stiffness: 400, damping: 22 }}
            aria-label="选择或拖入视频或音频"
          >
            <SketchPlayTriangle
              theme={theme}
              isNear={isNearTriangle}
              isHovering={isHoveringTriangle}
              isDragging={isDraggingFile}
            />
          </motion.button>

          {/* Bold, Cute Hand-Drawn Proximity Prompt */}
          <div className="sketch-prompt-slot" aria-live="polite">
            <AnimatePresence mode="wait">
              {showPrompt && (
                <motion.div
                  key={isDraggingFile ? "drop" : "prompt"}
                  className="sketch-prompt-bubble"
                  initial={{ opacity: 0, y: 12, scale: 0.9, rotate: -1.4 }}
                  animate={{ opacity: 1, y: 0, scale: 1, rotate: -0.6 }}
                  exit={{ opacity: 0, y: 8, scale: 0.94 }}
                  transition={{ type: "spring", stiffness: 420, damping: 24 }}
                >
                  <span className="sketch-prompt-text">
                    {isDraggingFile ? "松手就开始播放啦！" : "选择或拖入视频 / 音频"}
                  </span>
                  {theme === "colorful" ? (
                    <svg
                      className="sketch-prompt-underline"
                      viewBox="0 0 240 14"
                      fill="none"
                      aria-hidden="true"
                    >
                      <path d="M6 9.5 C26 6.2 46 5.5 64 7.8" stroke="rgba(239, 91, 91, 0.72)" strokeWidth="5" strokeLinecap="round" />
                      <path d="M64 7.8 C84 4.8 104 4.8 124 7.4" stroke="rgba(247, 201, 72, 0.82)" strokeWidth="5" strokeLinecap="round" />
                      <path d="M124 7.4 C146 5.2 166 5.6 184 8.2" stroke="rgba(67, 181, 125, 0.72)" strokeWidth="5" strokeLinecap="round" />
                      <path d="M184 8.2 C202 6.8 218 7.1 234 9.2" stroke="rgba(74, 143, 231, 0.74)" strokeWidth="5" strokeLinecap="round" />
                    </svg>
                  ) : theme === "pink" ? (
                    <svg
                      className="sketch-prompt-underline"
                      viewBox="0 0 240 14"
                      fill="none"
                      aria-hidden="true"
                    >
                      <path d="M6 9.5 C58 4.2 128 3.6 234 8.2" stroke="rgba(242, 146, 180, 0.68)" strokeWidth="5.5" strokeLinecap="round" />
                      <path d="M14 11.2 C72 8.2 152 6.8 226 10.6" stroke="rgba(255, 202, 220, 0.72)" strokeWidth="3" strokeLinecap="round" />
                    </svg>
                  ) : (
                    <svg
                      className="sketch-prompt-underline"
                      viewBox="0 0 240 14"
                      fill="none"
                      aria-hidden="true"
                    >
                      <path d="M6 9.5 C58 4.2 128 3.6 234 8.2" stroke="rgba(130, 166, 232, 0.58)" strokeWidth="5.5" strokeLinecap="round" />
                      <path d="M14 11.2 C72 8.2 152 6.8 226 10.6" stroke="rgba(255, 198, 134, 0.55)" strokeWidth="3" strokeLinecap="round" />
                    </svg>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {errorMessage && (
            <p className="sketch-error-note" role="alert">
              {errorMessage}
            </p>
          )}
        </div>
      </div>
    </motion.section>
  );
}
