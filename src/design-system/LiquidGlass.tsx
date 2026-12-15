import {
  forwardRef,
  type CSSProperties,
  type HTMLAttributes,
  type MouseEvent,
  type ReactNode,
} from "react";
import "./liquid-glass.css";

export interface LiquidGlassProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  variant?: "default" | "subtle" | "luminous";
  refract?: "none" | "soft" | "deep";
  radius?: number | string;
  interactive?: boolean;
  contentClassName?: string;
}

export const LiquidGlass = forwardRef<HTMLDivElement, LiquidGlassProps>(
  function LiquidGlass(
    {
      children,
      className = "",
      contentClassName = "",
      variant = "default",
      refract = "soft",
      radius = 24,
      interactive = true,
      style,
      onMouseMove,
      ...rest
    },
    ref
  ) {
    const handleMouseMove = (event: MouseEvent<HTMLDivElement>) => {
      if (interactive) {
        const rect = event.currentTarget.getBoundingClientRect();
        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;
        event.currentTarget.style.setProperty("--gx", `${x}px`);
        event.currentTarget.style.setProperty("--gy", `${y}px`);
      }
      onMouseMove?.(event);
    };

    const mergedStyle: CSSProperties = {
      ...style,
      ["--lg-radius" as string]: typeof radius === "number" ? `${radius}px` : radius,
    };

    return (
      <div
        ref={ref}
        className={`lg-surface ${className}`.trim()}
        data-variant={variant}
        data-refract={refract}
        data-interactive={interactive ? "true" : "false"}
        style={mergedStyle}
        onMouseMove={handleMouseMove}
        {...rest}
      >
        <div className={`lg-surface-content ${contentClassName}`.trim()}>
          {children}
        </div>
      </div>
    );
  }
);
