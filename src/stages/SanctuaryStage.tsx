import { motion } from "motion/react";
import { Film, Music2 } from "lucide-react";
import { LiquidGlass } from "@/design-system/LiquidGlass";

interface SanctuaryStageProps {
  isDraggingFile: boolean;
  errorMessage: string | null;
  onOpenFile: () => void;
}

export function SanctuaryStage({
  isDraggingFile,
  errorMessage,
  onOpenFile,
}: SanctuaryStageProps) {
  return (
    <motion.section
      className="stage sanctuary-stage"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 0.985 }}
      transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
    >
      {/* Subtle slow-breathing ambient liquid aurora */}
      <div className="ambient-field" aria-hidden="true">
        <div className="ambient-orb ambient-orb-a" />
        <div className="ambient-orb ambient-orb-b" />
        <div className="ambient-orb ambient-orb-c" />
        <div className="ambient-grain" />
      </div>

      <div className="sanctuary-content">
        <motion.button
          type="button"
          className="drop-well-trigger"
          onClick={onOpenFile}
          aria-label="拖入或选择视频或音频文件"
          initial={{ opacity: 0, y: 12, scale: 0.97 }}
          animate={{
            opacity: 1,
            y: 0,
            scale: isDraggingFile ? 1.04 : 1,
          }}
          whileHover={{ scale: 1.015 }}
          whileTap={{ scale: 0.985 }}
          transition={{ type: "spring", stiffness: 320, damping: 28 }}
        >
          <LiquidGlass
            refract="deep"
            radius={34}
            className={`drop-well ${isDraggingFile ? "drop-well-active" : ""}`}
            contentClassName="drop-well-inner"
          >
            <motion.div
              className="drop-emblem"
              animate={{ scale: isDraggingFile ? 1.12 : 1 }}
              transition={{ type: "spring", stiffness: 360, damping: 24 }}
            >
              <div className="drop-emblem-ring" />
              <div className="drop-emblem-core">
                <Film size={16} strokeWidth={1.55} />
                <span className="drop-emblem-sep" />
                <Music2 size={16} strokeWidth={1.55} />
              </div>
            </motion.div>

            <span className="drop-headline">拖入视频或音频文件</span>

            {errorMessage && (
              <span className="sanctuary-error" role="alert">
                {errorMessage}
              </span>
            )}
          </LiquidGlass>
        </motion.button>
      </div>
    </motion.section>
  );
}
