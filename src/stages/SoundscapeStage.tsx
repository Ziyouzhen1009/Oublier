import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { LiquidGlass } from "@/design-system/LiquidGlass";
import { SketchDiscIcon, SketchFolderIcon } from "@/components/sketch/SketchIcons";
import type { MediaItem } from "@/core/types";

interface SoundscapeStageProps {
  media: MediaItem;
  isPlaying: boolean;
  errorMessage: string | null;
  bindMediaElement: (el: HTMLMediaElement | null) => void;
  onTogglePlay: () => void;
  onOpenFile: () => void;
}

/**
 * Deterministic calm hue pair derived from the track title so each local audio
 * track gets its own understated ambient light signature (until Phase 2 extracts
 * real embedded album art colors).
 */
function deriveAmbientHues(seed: string): [number, number] {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const h1 = 195 + (hash % 130); // cool sapphire -> soft indigo -> misty rose
  const h2 = (h1 + 42) % 360;
  return [h1, h2];
}

export function SoundscapeStage({
  media,
  isPlaying,
  errorMessage,
  bindMediaElement,
  onTogglePlay,
  onOpenFile,
}: SoundscapeStageProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const connectedElRef = useRef<HTMLAudioElement | null>(null);
  const [energy, setEnergy] = useState(0);

  const [hueA, hueB] = deriveAmbientHues(media.title);

  const handleRef = useCallback(
    (el: HTMLAudioElement | null) => {
      audioRef.current = el;
      bindMediaElement(el);
    },
    [bindMediaElement]
  );

  // Lazily wire Web Audio analyser when playing so the glass halo breathes with sound
  useEffect(() => {
    const el = audioRef.current;
    if (!el || !isPlaying) return;

    try {
      if (!audioCtxRef.current) {
        const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (Ctx) {
          audioCtxRef.current = new Ctx();
        }
      }
      const ctx = audioCtxRef.current;
      if (ctx && ctx.state === "suspended") {
        void ctx.resume();
      }
      if (ctx && connectedElRef.current !== el) {
        const source = ctx.createMediaElementSource(el);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        analyser.smoothingTimeConstant = 0.86;
        source.connect(analyser);
        analyser.connect(ctx.destination);
        analyserRef.current = analyser;
        connectedElRef.current = el;
      }
    } catch {
      // Fallback smoothly to subtle breathing animation without breaking audio
    }
  }, [isPlaying, media.id]);

  useEffect(() => {
    if (!isPlaying) {
      setEnergy(0);
      return;
    }

    let raf = 0;
    const freqData = new Uint8Array(64);
    let smoothed = 0;

    const tick = (now: number) => {
      let target = 0.14 + Math.sin(now * 0.0022) * 0.06;
      const analyser = analyserRef.current;
      if (analyser) {
        analyser.getByteFrequencyData(freqData);
        let sum = 0;
        const bins = 24;
        for (let i = 0; i < bins; i++) sum += freqData[i];
        const normalized = sum / (bins * 255);
        if (normalized > 0.004) {
          target = Math.min(1, normalized * 1.45);
        }
      }
      smoothed += (target - smoothed) * 0.12;
      setEnergy(smoothed);
      raf = window.requestAnimationFrame(tick);
    };

    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [isPlaying]);

  useEffect(() => {
    return () => {
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
        analyserRef.current = null;
        connectedElRef.current = null;
      }
    };
  }, [media.id]);

  return (
    <motion.section
      className="stage soundscape-stage"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      style={{
        ["--hue-a" as string]: hueA,
        ["--hue-b" as string]: hueB,
      }}
    >
      <audio
        key={media.id}
        ref={handleRef}
        src={media.streamUrl}
        crossOrigin="anonymous"
        preload="auto"
      />

      {/* Ambient sonic light field responding softly to live audio */}
      <div className="soundscape-backdrop" aria-hidden="true">
        <div
          className="sonic-aura sonic-aura-primary"
          style={{
            transform: `translate(-50%, -50%) scale(${1 + energy * 0.24})`,
            opacity: 0.44 + energy * 0.34,
          }}
        />
        <div
          className="sonic-aura sonic-aura-secondary"
          style={{
            transform: `translate(-50%, -50%) scale(${1.05 + energy * 0.18})`,
            opacity: 0.32 + energy * 0.26,
          }}
        />
        <div className="ambient-grain" />
      </div>

      {/* Sculpted Liquid Glass Sonic Centerpiece */}
      <div className="soundscape-center">
        <motion.button
          type="button"
          className="sonic-vessel-hit"
          onClick={onTogglePlay}
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.97 }}
          transition={{ type: "spring", stiffness: 360, damping: 28 }}
          aria-label={isPlaying ? "暂停音频" : "播放音频"}
        >
          {/* Reactive acoustic resonance halo */}
          <div
            className="sonic-resonance-ring"
            style={{
              transform: `scale(${1 + energy * 0.16})`,
              opacity: 0.22 + energy * 0.52,
            }}
          />

          <LiquidGlass
            refract="deep"
            radius={42}
            className="sonic-vessel"
            contentClassName="sonic-vessel-inner"
          >
            <div
              className="sonic-disc"
              data-spinning={isPlaying ? "true" : "false"}
            >
              <div className="sonic-disc-grooves" />
              <div className="sonic-disc-sheen" />
              <div className="sonic-disc-core">
                <SketchDiscIcon size={30} />
              </div>
            </div>
          </LiquidGlass>
        </motion.button>

        <div className="sonic-meta">
          <h2 className="sonic-title" title={media.title}>
            {media.title}
          </h2>
        </div>

        {errorMessage && (
          <div className="sonic-error-wrap">
            <p className="sanctuary-error">{errorMessage}</p>
            <button type="button" className="primary-glass-btn" onClick={onOpenFile}>
              <SketchFolderIcon size={16} />
              <span>选择其他音频</span>
            </button>
          </div>
        )}
      </div>
    </motion.section>
  );
}
