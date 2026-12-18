import {
  forwardRef,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import "./sketch-panel.css";

export interface SketchPanelProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  shape?: "card" | "pill" | "drawer" | "orb" | "popover";
  elevation?: "normal" | "raised" | "subtle";
  contentClassName?: string;
}

/**
 * Pure monochrome matte-charcoal sketchbook surface with a crisp white
 * double-line hand-drawn contour and diagonal pen-hatched offset shadow.
 * Zero transparency blur, zero glass glare — legible on both pure-black
 * cinema frames and pure-white slides.
 */
export const SketchPanel = forwardRef<HTMLDivElement, SketchPanelProps>(
  function SketchPanel(
    {
      children,
      className = "",
      contentClassName = "",
      shape = "card",
      elevation = "normal",
      ...rest
    },
    ref
  ) {
    return (
      <div
        ref={ref}
        className={`sk-surface ${className}`.trim()}
        data-shape={shape}
        data-elevation={elevation}
        {...rest}
      >
        <div className="sk-surface-paper" aria-hidden="true" />
        <div className={`sk-surface-content ${contentClassName}`.trim()}>
          {children}
        </div>
      </div>
    );
  }
);
