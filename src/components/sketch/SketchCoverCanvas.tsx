import { useEffect, useState, type ReactNode } from "react";

interface SketchCoverCanvasProps {
  src: string | null | undefined;
  alt: string;
  size?: number;
  className?: string;
  fallback?: ReactNode;
}

// Keep rendered pen-and-ink sketches in memory so Home <-> Dock shared-element morph is 0ms instant!
const SKETCH_DATA_CACHE = new Map<string, string>();
const MAX_CACHE_ENTRIES = 16;

function boxBlurHorizontal(
  src: Float32Array,
  dst: Float32Array,
  w: number,
  h: number,
  radius: number
) {
  const diam = radius * 2 + 1;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let sum = src[row] * (radius + 1);
    for (let x = 1; x <= radius; x++) {
      sum += src[row + Math.min(w - 1, x)];
    }
    for (let x = 0; x < w; x++) {
      dst[row + x] = sum / diam;
      const outIdx = Math.max(0, x - radius);
      const inIdx = Math.min(w - 1, x + radius + 1);
      sum += src[row + inIdx] - src[row + outIdx];
    }
  }
}

function boxBlurVertical(
  src: Float32Array,
  dst: Float32Array,
  w: number,
  h: number,
  radius: number
) {
  const diam = radius * 2 + 1;
  for (let x = 0; x < w; x++) {
    let sum = src[x] * (radius + 1);
    for (let y = 1; y <= radius; y++) {
      sum += src[Math.min(h - 1, y) * w + x];
    }
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = sum / diam;
      const outRow = Math.max(0, y - radius) * w;
      const inRow = Math.min(h - 1, y + radius + 1) * w;
      sum += src[inRow + x] - src[outRow + x];
    }
  }
}

/**
 * Renders an album cover or video frame into a crisp square pure-monochrome
 * pen-and-ink sketchbook illustration (Color-Dodge pencil + 3x3 Sobel contours + 45° pen hatching)
 * tailored for Oublier's circular spinning vinyl disc.
 */
function renderPenAndInkSquareSketch(
  img: HTMLImageElement,
  size: number
): string | null {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (iw <= 0 || ih <= 0) return null;

  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, size, size);

  // Center-crop square fit so the spinning circular disc fills edge-to-edge cleanly
  const scale = Math.max(size / iw, size / ih);
  const drawW = iw * scale;
  const drawH = ih * scale;
  const offsetX = (size - drawW) * 0.5;
  const offsetY = (size - drawH) * 0.5;
  ctx.drawImage(img, offsetX, offsetY, drawW, drawH);

  const imgData = ctx.getImageData(0, 0, size, size);
  const pixels = imgData.data;
  const total = size * size;

  // 1. Grayscale luminance + percentile auto-contrast normalization
  const rawLum = new Float32Array(total);
  const hist = new Uint32Array(256);
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    const l = pixels[p] * 0.299 + pixels[p + 1] * 0.587 + pixels[p + 2] * 0.114;
    rawLum[i] = l;
    hist[Math.min(255, Math.max(0, l | 0))]++;
  }

  let acc = 0;
  let lowCut = 0;
  let highCut = 255;
  const lowTarget = total * 0.03;
  const highTarget = total * 0.97;
  for (let b = 0; b < 256; b++) {
    acc += hist[b];
    if (acc >= lowTarget) {
      lowCut = b;
      break;
    }
  }
  acc = 0;
  for (let b = 0; b < 256; b++) {
    acc += hist[b];
    if (acc >= highTarget) {
      highCut = b;
      break;
    }
  }
  const span = Math.max(32, highCut - lowCut);

  const lum = new Float32Array(total);
  const inv = new Float32Array(total);
  for (let i = 0; i < total; i++) {
    const norm = Math.min(255, Math.max(0, ((rawLum[i] - lowCut) / span) * 255));
    lum[i] = norm;
    inv[i] = 255 - norm;
  }

  // 2. Two-pass separable blur on inverted luminance for Color-Dodge graphite base
  const blurR1 = Math.max(6, Math.round(size / 84));
  const blurR2 = Math.max(4, Math.round(size / 120));
  const tmp = new Float32Array(total);
  const blurredInv = new Float32Array(total);
  boxBlurHorizontal(inv, tmp, size, size, blurR1);
  boxBlurVertical(tmp, blurredInv, size, size, blurR1);
  boxBlurHorizontal(blurredInv, tmp, size, size, blurR2);
  boxBlurVertical(tmp, blurredInv, size, size, blurR2);

  // 3. Composite Color-Dodge Pencil Base + Sobel Fountain-Pen Outlines + 45° Pen Hatching
  const inkR = 28;
  const inkG = 30;
  const inkB = 36;
  const hatchPitch = 6.2;

  for (let y = 0; y < size; y++) {
    const yUp = Math.max(0, y - 1) * size;
    const yMid = y * size;
    const yDn = Math.min(size - 1, y + 1) * size;

    for (let x = 0; x < size; x++) {
      const idx = yMid + x;
      const l = lum[idx];
      const bi = blurredInv[idx];

      const denom = Math.max(1, 255 - bi);
      let pencil = Math.min(255, (l * 255) / denom);
      if (pencil > 236) {
        pencil = 255;
      } else {
        pencil = Math.pow(pencil / 236, 1.36) * 248;
      }

      const xL = Math.max(0, x - 1);
      const xR = Math.min(size - 1, x + 1);
      const gx =
        -lum[yUp + xL] +
        lum[yUp + xR] -
        2 * lum[yMid + xL] +
        2 * lum[yMid + xR] -
        lum[yDn + xL] +
        lum[yDn + xR];
      const gy =
        -lum[yUp + xL] -
        2 * lum[yUp + x] -
        lum[yUp + xR] +
        lum[yDn + xL] +
        2 * lum[yDn + x] +
        lum[yDn + xR];
      const grad = Math.sqrt(gx * gx + gy * gy) * 0.25;
      const edgeInk = grad > 16 ? Math.min(1, (grad - 16) / 68) : 0;

      let tone = pencil * (1 - edgeInk * 0.74);

      if (l < 134) {
        const wobble = Math.sin(x * 0.052 + y * 0.024) * 1.35;
        const d1 = (((x + y + wobble) % hatchPitch) + hatchPitch) % hatchPitch;
        const shadowStrength = (134 - l) / 134;
        if (d1 < 1.55 + shadowStrength * 0.68) {
          tone = Math.min(tone, 255 - (104 + shadowStrength * 114));
        }
        if (l < 56) {
          const crossPitch = hatchPitch + 1.4;
          const d2 = (((x - y - wobble) % crossPitch) + crossPitch) % crossPitch;
          if (d2 < 1.42) {
            tone = Math.min(tone, 62);
          }
        }
      }

      const t = Math.min(1, Math.max(0, tone / 255));
      const p = idx * 4;
      pixels[p] = Math.round(inkR + (255 - inkR) * t);
      pixels[p + 1] = Math.round(inkG + (255 - inkG) * t);
      pixels[p + 2] = Math.round(inkB + (255 - inkB) * t);
      pixels[p + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  try {
    return canvas.toDataURL("image/png");
  } catch {
    return null;
  }
}

export function SketchCoverCanvas({
  src,
  alt,
  size = 560,
  className = "",
  fallback = null,
}: SketchCoverCanvasProps) {
  const cacheKey = src ? `${src}::sq${size}` : null;
  const cachedImmediate = cacheKey ? SKETCH_DATA_CACHE.get(cacheKey) ?? null : null;

  const [asyncResult, setAsyncResult] = useState<{
    key: string;
    url: string | null;
    failed: boolean;
  } | null>(null);

  useEffect(() => {
    if (!src || !cacheKey) return;
    if (SKETCH_DATA_CACHE.has(cacheKey)) return;

    let cancelled = false;
    let blobUrl: string | null = null;
    const controller = new AbortController();

    const run = async () => {
      try {
        const res = await fetch(src, {
          mode: "cors",
          cache: "no-store",
          signal: controller.signal,
        });
        if (!res.ok) {
          if (!cancelled) setAsyncResult({ key: cacheKey, url: null, failed: true });
          return;
        }
        const blob = await res.blob();
        if (cancelled) return;
        blobUrl = URL.createObjectURL(blob);

        const img = new Image();
        img.decoding = "async";
        img.onload = () => {
          if (blobUrl) {
            URL.revokeObjectURL(blobUrl);
            blobUrl = null;
          }
          if (cancelled) return;
          const rendered = renderPenAndInkSquareSketch(img, size);
          if (cancelled) return;
          if (rendered) {
            if (SKETCH_DATA_CACHE.size >= MAX_CACHE_ENTRIES) {
              const oldest = SKETCH_DATA_CACHE.keys().next().value;
              if (oldest) SKETCH_DATA_CACHE.delete(oldest);
            }
            SKETCH_DATA_CACHE.set(cacheKey, rendered);
            setAsyncResult({ key: cacheKey, url: rendered, failed: false });
          } else {
            setAsyncResult({ key: cacheKey, url: null, failed: true });
          }
        };
        img.onerror = () => {
          if (blobUrl) {
            URL.revokeObjectURL(blobUrl);
            blobUrl = null;
          }
          if (!cancelled) setAsyncResult({ key: cacheKey, url: null, failed: true });
        };
        img.src = blobUrl;
      } catch {
        if (!cancelled) setAsyncResult({ key: cacheKey, url: null, failed: true });
      }
    };

    void run();

    return () => {
      cancelled = true;
      controller.abort();
      if (blobUrl) {
        URL.revokeObjectURL(blobUrl);
        blobUrl = null;
      }
    };
  }, [cacheKey, size, src]);

  // Synchronous cache hit on frame 0 -> zero flash, zero parent/child race condition!
  const matchedAsync = cacheKey && asyncResult?.key === cacheKey ? asyncResult : null;
  const activeUrl = cachedImmediate ?? matchedAsync?.url ?? null;
  // Keep previous rendered sketch briefly while a new track sketches (~15ms) to eliminate black blinks
  const displayUrl =
    activeUrl ?? (!src || matchedAsync?.failed ? null : asyncResult?.url ?? null);

  if (!displayUrl) {
    return <>{fallback}</>;
  }

  return (
    <img
      src={displayUrl}
      alt={alt}
      className={`sketch-cover-img ${className}`}
      draggable={false}
    />
  );
}
