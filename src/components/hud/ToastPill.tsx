import { AnimatePresence, motion } from "motion/react";
import {
  Gauge,
  Pin,
  Repeat,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
} from "lucide-react";
import { LiquidGlass } from "@/design-system/LiquidGlass";
import type { HudToast } from "@/core/types";

interface ToastPillProps {
  toast: HudToast | null;
}

export function ToastPill({ toast }: ToastPillProps) {
  const renderIcon = (icon?: HudToast["icon"]) => {
    switch (icon) {
      case "volume":
        return <Volume2 size={14} strokeWidth={1.8} />;
      case "mute":
        return <VolumeX size={14} strokeWidth={1.8} />;
      case "seek-back":
        return <RotateCcw size={14} strokeWidth={1.8} />;
      case "seek-forward":
        return <RotateCw size={14} strokeWidth={1.8} />;
      case "speed":
        return <Gauge size={14} strokeWidth={1.8} />;
      case "pin":
        return <Pin size={13.5} strokeWidth={1.8} />;
      case "loop":
        return <Repeat size={13.5} strokeWidth={1.8} />;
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
