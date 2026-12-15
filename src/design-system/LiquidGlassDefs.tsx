import { useMemo } from "react";

/**
 * Generates a procedural convex rounded-bevel optical displacement normal map.
 * Center remains flat (R=128, G=128) for razor-sharp UI readability while the
 * outer glass rim bends underlying video/ambient light like sculpted liquid glass.
 */
function buildDisplacementMapDataUrl(width: number, height: number, bevelRatio: number): string {
  if (typeof document === "undefined") return "";
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  const img = ctx.createImageData(width, height);
  const data = img.data;

  const rx = width * 0.5;
  const ry = height * 0.5;
  const cornerR = Math.min(rx, ry) * 0.85;
  const halfInnerX = rx - cornerR;
  const halfInnerY = ry - cornerR;
  const bevelThickness = Math.min(width, height) * bevelRatio;

  for (let y = 0; y < height; y++) {
    const py = y + 0.5 - ry;
    const dy = Math.max(Math.abs(py) - halfInnerY, 0);

    for (let x = 0; x < width; x++) {
      const px = x + 0.5 - rx;
      const dx = Math.max(Math.abs(px) - halfInnerX, 0);

      // Signed distance to rounded pill boundary (negative inside)
      const outsideDist = Math.hypot(dx, dy);
      const insideDist = Math.min(Math.max(Math.abs(px) - halfInnerX, Math.abs(py) - halfInnerY), 0);
      const sdf = outsideDist + insideDist - cornerR;

      let nx = 0;
      let ny = 0;

      // Only refract within the sculpted curved outer bezel
      const distFromEdge = -sdf;
      if (distFromEdge >= 0 && distFromEdge < bevelThickness) {
        const t = 1 - distFromEdge / bevelThickness; // 0 at inner flat, 1 at outer rim
        // Smooth convex lens slope (Snell-inspired optical curve)
        const strength = Math.sin(t * Math.PI * 0.5) * Math.pow(t, 1.35);

        // Compute outward unit normal of rounded rectangle
        if (dx > 0 || dy > 0) {
          const len = Math.max(outsideDist, 1e-5);
          nx = (Math.sign(px) * dx) / len;
          ny = (Math.sign(py) * dy) / len;
        } else {
          const distX = rx - Math.abs(px);
          const distY = ry - Math.abs(py);
          if (distX < distY) {
            nx = Math.sign(px);
          } else {
            ny = Math.sign(py);
          }
        }

        nx *= strength;
        ny *= strength;
      }

      const idx = (y * width + x) * 4;
      data[idx] = Math.max(0, Math.min(255, Math.round(128 + nx * 127)));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round(128 + ny * 127)));
      data[idx + 2] = 128;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL("image/png");
}

export function LiquidGlassDefs() {
  const { deepMap, softMap } = useMemo(() => {
    return {
      deepMap: buildDisplacementMapDataUrl(256, 128, 0.22),
      softMap: buildDisplacementMapDataUrl(192, 96, 0.2),
    };
  }, []);

  if (!deepMap || !softMap) return null;

  return (
    <svg
      aria-hidden="true"
      width="0"
      height="0"
      style={{ position: "fixed", inset: 0, pointerEvents: "none", opacity: 0 }}
    >
      <defs>
        <filter
          id="oublier-glass-refract-deep"
          x="-4%"
          y="-4%"
          width="108%"
          height="108%"
          colorInterpolationFilters="sRGB"
        >
          <feImage
            href={deepMap}
            preserveAspectRatio="none"
            result="refractMap"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="refractMap"
            scale="16"
            xChannelSelector="R"
            yChannelSelector="G"
            result="displaced"
          />
          <feGaussianBlur in="displaced" stdDeviation="0.45" result="softened" />
        </filter>

        <filter
          id="oublier-glass-refract-soft"
          x="-4%"
          y="-4%"
          width="108%"
          height="108%"
          colorInterpolationFilters="sRGB"
        >
          <feImage
            href={softMap}
            preserveAspectRatio="none"
            result="refractMap"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="refractMap"
            scale="9"
            xChannelSelector="R"
            yChannelSelector="G"
            result="displaced"
          />
        </filter>
      </defs>
    </svg>
  );
}
