import type { MouseEvent } from "react";
import { startWindowResize, type WindowResizeDirection } from "@/bridge/windowBridge";

interface WindowResizeHandlesProps {
  disabled: boolean;
}

const RESIZE_ZONES: { direction: WindowResizeDirection; className: string }[] = [
  { direction: "North", className: "resize-edge resize-edge-n" },
  { direction: "South", className: "resize-edge resize-edge-s" },
  { direction: "West", className: "resize-edge resize-edge-w" },
  { direction: "East", className: "resize-edge resize-edge-e" },
  { direction: "NorthWest", className: "resize-corner resize-corner-nw" },
  { direction: "NorthEast", className: "resize-corner resize-corner-ne" },
  { direction: "SouthWest", className: "resize-corner resize-corner-sw" },
  { direction: "SouthEast", className: "resize-corner resize-corner-se" },
];

export function WindowResizeHandles({ disabled }: WindowResizeHandlesProps) {
  if (disabled) return null;

  const handleMouseDown = (direction: WindowResizeDirection) => (e: MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    void startWindowResize(direction);
  };

  return (
    <div className="window-resize-layer" aria-hidden="true">
      {RESIZE_ZONES.map((zone) => (
        <div
          key={zone.direction}
          className={`window-resize-handle ${zone.className}`}
          data-no-drag="true"
          onMouseDown={handleMouseDown(zone.direction)}
        />
      ))}
    </div>
  );
}
