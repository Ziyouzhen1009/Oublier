import { AnimatePresence, motion } from "motion/react";
import { LiquidGlass } from "@/design-system/LiquidGlass";
import {
  SketchCameraIcon,
  SketchForward10Icon,
  SketchFrameStepIcon,
  SketchLyricsIcon,
  SketchPinIcon,
  SketchPipIcon,
  SketchPlaylistIcon,
  SketchRepeatIcon,
  SketchRewind10Icon,
  SketchShuffleIcon,
  SketchSlidersIcon,
  SketchSpeedIcon,
  SketchSubtitleIcon,
  SketchVolumeIcon,
} from "@/components/sketch/SketchIcons";
import type { HudToast } from "@/core/types";

interface ToastPillProps {
  toast: HudToast | null;
}

export function ToastPill({ toast }: ToastPillProps) {
  const renderIcon = (icon?: HudToast["icon"]) => {
    switch (icon) {
      case "volume":
      case "audio-track":
        return <SketchVolumeIcon size={15} level="high" />;
      case "mute":
        return <SketchVolumeIcon size={15} level="mute" />;
      case "seek-back":
        return <SketchRewind10Icon size={15} />;
      case "seek-forward":
        return <SketchForward10Icon size={15} />;
      case "speed":
        return <SketchSpeedIcon size={15} />;
      case "pin":
        return <SketchPinIcon size={15} />;
      case "loop":
      case "ab-loop":
        return <SketchRepeatIcon size={15} />;
      case "loop-one":
        return <SketchRepeatIcon size={15} one />;
      case "shuffle":
        return <SketchShuffleIcon size={15} />;
      case "playlist":
        return <SketchPlaylistIcon size={15} />;
      case "subtitle":
        return <SketchSubtitleIcon size={15} />;
      case "lyrics":
        return <SketchLyricsIcon size={15} />;
      case "settings":
      case "eq":
      case "output":
        return <SketchSlidersIcon size={15} />;
      case "timer":
        return <SketchRepeatIcon size={15} />;
      case "screenshot":
        return <SketchCameraIcon size={15} />;
      case "pip":
        return <SketchPipIcon size={15} active />;
      case "frame":
        return <SketchFrameStepIcon size={15} forward />;
      default:
        return null;
    }
  };

  return (
    <div className="toast-anchor" aria-live="polite">
      <AnimatePresence mode="wait">
        {toast && (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: -10, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.94 }}
            transition={{ type: "spring", stiffness: 460, damping: 32 }}
          >
            <LiquidGlass
              variant="subtle"
              refract="soft"
              radius={9999}
              interactive={false}
              className="toast-pill"
              contentClassName="toast-pill-inner tabular-nums"
            >
              {renderIcon(toast.icon)}
              <span>{toast.label}</span>
            </LiquidGlass>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
