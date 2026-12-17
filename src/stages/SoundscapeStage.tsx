import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { LiquidGlass } from "@/design-system/LiquidGlass";
import {
  SketchCloseIcon,
  SketchDiscIcon,
  SketchFolderIcon,
  SketchPauseIcon,
  SketchPipIcon,
  SketchPlayMiniIcon,
  SketchSkipBackIcon,
  SketchSkipForwardIcon,
} from "@/components/sketch/SketchIcons";
import { isInteractiveDragTarget, startWindowDrag } from "@/bridge/windowBridge";
import type { AudioMetadataPayload, MediaItem, NativeAudioState } from "@/core/types";

interface SoundscapeStageProps {
  media: MediaItem;
  useNativeAudio: boolean;
  isAudioMini: boolean;
  nativeAudioState: NativeAudioState | null;
  streamSrc: string | null;
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  hasMultiple: boolean;
  errorMessage: string | null;
  canInstallCodec: boolean;
  isInstallingCodec: boolean;
  audioMeta: AudioMetadataPayload | null;
  lyricsVisible: boolean;
  bindMediaElement: (el: HTMLMediaElement | null) => void;
  onTogglePlay: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onSeekTo: (time: number, commit?: boolean) => void;
  onToggleAudioMini: () => void;
  onClose: () => void;
  onOpenFile: () => void;
  onInstallCodec: () => void;
}

/**
 * Deterministic calm hue pair derived from the track title when no embedded
 * album artwork is present.
 */
function deriveAmbientHues(seed: string): [number, number] {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const h1 = 195 + (hash % 130);
  const h2 = (h1 + 42) % 360;
  return [h1, h2];
}

function rgbToHue(r: number, g: number, b: number): { hue: number; sat: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  if (delta < 0.04) return { hue: 220, sat: 0 };
  let h = 0;
  if (max === rn) h = ((gn - bn) / delta) % 6;
  else if (max === gn) h = (bn - rn) / delta + 2;
  else h = (rn - gn) / delta + 4;
  h = Math.round(h * 60);
  if (h < 0) h += 360;
  const l = (max + min) / 2;
  const sat = delta / (1 - Math.abs(2 * l - 1) + 0.0001);
  return { hue: h, sat };
}

function extractHuesFromImage(img: HTMLImageElement): [number, number] | null {
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 16;
    canvas.height = 16;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, 16, 16);
    const { data } = ctx.getImageData(0, 0, 16, 16);
    const buckets = new Float32Array(36);
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a < 128) continue;
      const { hue, sat } = rgbToHue(data[i], data[i + 1], data[i + 2]);
      if (sat < 0.14) continue;
      const bucket = Math.floor(hue / 10) % 36;
      buckets[bucket] += sat;
    }
    let best1 = -1;
    let best1Val = 0;
    for (let i = 0; i < 36; i++) {
      if (buckets[i] > best1Val) {
        best1Val = buckets[i];
        best1 = i;
      }
    }
    if (best1 < 0) return null;
    let best2 = (best1 + 4) % 36;
    let best2Val = 0;
    for (let i = 0; i < 36; i++) {
      const dist = Math.min(Math.abs(i - best1), 36 - Math.abs(i - best1));
      if (dist >= 3 && buckets[i] > best2Val) {
        best2Val = buckets[i];
        best2 = i;
      }
    }
    return [best1 * 10 + 5, best2 * 10 + 5];
  } catch {
    return null;
  }
}

export function SoundscapeStage({
  media,
  useNativeAudio,
  isAudioMini,
  nativeAudioState,
  streamSrc,
  currentTime,
  duration,
  isPlaying,
  hasMultiple,
  errorMessage,
  canInstallCodec,
  isInstallingCodec,
  audioMeta,
  lyricsVisible,
  bindMediaElement,
  onTogglePlay,
  onPrevious,
  onNext,
  onSeekTo,
  onToggleAudioMini,
  onClose,
  onOpenFile,
  onInstallCodec,
}: SoundscapeStageProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const connectedElRef = useRef<HTMLAudioElement | null>(null);
  const nativeEnergyRef = useRef(0);
  const lyricsViewportRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const manualScrollUntilRef = useRef(0);

  const [energy, setEnergy] = useState(0);
  const [coverHues, setCoverHues] = useState<[number, number] | null>(null);
  const [coverFailed, setCoverFailed] = useState(false);

  nativeEnergyRef.current = nativeAudioState?.energy ?? 0;

  const fallbackHues = useMemo(() => deriveAmbientHues(media.title), [media.title]);
  const [hueA, hueB] = coverHues ?? fallbackHues;

  const coverUrl = !coverFailed ? audioMeta?.coverUrl ?? null : null;
  const lyrics = audioMeta?.lyrics ?? [];
  const lyricsSynced = Boolean(audioMeta?.lyricsSynced);
  const showLyricsPanel = !isAudioMini && lyricsVisible && lyrics.length > 0 && !errorMessage;

  useEffect(() => {
    setCoverHues(null);
    setCoverFailed(false);
    manualScrollUntilRef.current = 0;
  }, [media.id, audioMeta?.coverUrl]);

  const activeLyricIndex = useMemo(() => {
    if (!lyricsSynced || lyrics.length === 0) return -1;
    const probeTime = currentTime + 0.12;
    let active = -1;
    for (let i = 0; i < lyrics.length; i++) {
      const t = lyrics[i].time;
      if (t !== null && t <= probeTime) {
        active = i;
      } else if (t !== null && t > probeTime) {
        break;
      }
    }
    return active;
  }, [currentTime, lyrics, lyricsSynced]);

  const activeLyricLine =
    activeLyricIndex >= 0 && activeLyricIndex < lyrics.length
      ? lyrics[activeLyricIndex]
      : null;

  // Gently center active synced lyric line unless user is actively browsing lyrics manually
  useEffect(() => {
    if (!showLyricsPanel || activeLyricIndex < 0) return;
    if (Date.now() < manualScrollUntilRef.current) return;
    const viewport = lyricsViewportRef.current;
    const targetEl = lineRefs.current[activeLyricIndex];
    if (!viewport || !targetEl) return;

    const targetTop =
      targetEl.offsetTop - viewport.clientHeight * 0.42 + targetEl.offsetHeight * 0.5;
    viewport.scrollTo({
      top: Math.max(0, targetTop),
      behavior: "smooth",
    });
  }, [activeLyricIndex, showLyricsPanel]);

  const handleRef = useCallback(
    (el: HTMLAudioElement | null) => {
      audioRef.current = el;
      bindMediaElement(el);
    },
    [bindMediaElement]
  );

  // Lazily wire Web Audio analyser only in HTML5 fallback mode
  useEffect(() => {
    if (useNativeAudio) return;
    const el = audioRef.current;
    if (!el || !isPlaying) return;

    try {
      if (!audioCtxRef.current) {
        const Ctx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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
  }, [isPlaying, media.id, useNativeAudio]);

  // Smooth 60fps acoustic aura animation driven by real Rust DSP RMS (or Web Audio analyser)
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
      if (useNativeAudio) {
        const raw = nativeEnergyRef.current;
        if (raw > 0.004) {
          target = Math.min(1, raw);
        }
      } else {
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
      }
      smoothed += (target - smoothed) * 0.14;
      setEnergy(smoothed);
      raf = window.requestAnimationFrame(tick);
    };

    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [isPlaying, useNativeAudio]);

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

  const handleManualLyricsBrowse = () => {
    manualScrollUntilRef.current = Date.now() + 3600;
  };

  const handleMiniMouseDown = (e: MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0 || isInteractiveDragTarget(e.target)) return;
    void startWindowDrag();
  };

  const hifiBadge = useMemo(() => {
    if (!useNativeAudio || !nativeAudioState?.active) return null;
    const parts: string[] = [];
    if (nativeAudioState.codec) parts.push(nativeAudioState.codec);
    if (nativeAudioState.sampleRate > 0) {
      const khz = (nativeAudioState.sampleRate / 1000).toFixed(1).replace(/\.0$/, "");
      parts.push(`${khz} kHz`);
    }
    if (nativeAudioState.bitsPerSample > 0) {
      parts.push(`${nativeAudioState.bitsPerSample}-bit`);
    }
    if (nativeAudioState.bitPerfect) {
      parts.push("Bit-Perfect");
    } else if (nativeAudioState.exclusiveActive) {
      parts.push("WASAPI 独占");
    }
    return parts.length > 0 ? parts.join(" · ") : null;
  }, [nativeAudioState, useNativeAudio]);

  const progressPct =
    duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  // Deskside Floating Mini Lyrics & Cover Capsule (`ShellMode::AudioMini`)
  if (isAudioMini) {
    return (
      <section
        className="stage audio-mini-capsule"
        onMouseDown={handleMiniMouseDown}
        onDoubleClick={onToggleAudioMini}
      >
        {!useNativeAudio && (
          <audio
            key={media.id}
            ref={handleRef}
            src={streamSrc ?? undefined}
            crossOrigin="anonymous"
            preload="auto"
          />
        )}

        <div className="audio-mini-progress" style={{ width: `${progressPct}%` }} />

        <button
          type="button"
          className="audio-mini-art"
          onClick={onTogglePlay}
          title={isPlaying ? "暂停" : "播放"}
          aria-label={isPlaying ? "暂停" : "播放"}
        >
          {coverUrl ? (
            <img
              src={coverUrl}
              alt={media.title}
              className="audio-mini-art-img"
              data-playing={isPlaying ? "true" : "false"}
              onError={() => setCoverFailed(true)}
            />
          ) : (
            <div className="audio-mini-art-disc" data-playing={isPlaying ? "true" : "false"}>
              <SketchDiscIcon size={22} />
            </div>
          )}
        </button>

        <div className="audio-mini-copy">
          <div className="audio-mini-primary" title={activeLyricLine?.text ?? media.title}>
            {activeLyricLine?.text ?? media.title}
          </div>
          <div className="audio-mini-secondary">
            {activeLyricLine?.subText
              ? activeLyricLine.subText
              : audioMeta?.artist
                ? `${media.title} · ${audioMeta.artist}`
                : hifiBadge ?? media.title}
          </div>
        </div>

        <div className="audio-mini-controls" data-no-drag="true">
          {hasMultiple && (
            <button
              type="button"
              className="audio-mini-btn"
              onClick={onPrevious}
              title="上一首"
              aria-label="上一首"
            >
              <SketchSkipBackIcon size={14} />
            </button>
          )}
          <button
            type="button"
            className="audio-mini-btn audio-mini-play-btn"
            onClick={onTogglePlay}
            title={isPlaying ? "暂停" : "播放"}
            aria-label={isPlaying ? "暂停" : "播放"}
          >
            {isPlaying ? (
              <SketchPauseIcon size={15} />
            ) : (
              <SketchPlayMiniIcon size={16} />
            )}
          </button>
          {hasMultiple && (
            <button
              type="button"
              className="audio-mini-btn"
              onClick={onNext}
              title="下一首"
              aria-label="下一首"
            >
              <SketchSkipForwardIcon size={14} />
            </button>
          )}
          <button
            type="button"
            className="audio-mini-btn"
            onClick={onToggleAudioMini}
            title="展开完整播放页 (P)"
            aria-label="展开完整播放页"
          >
            <SketchPipIcon size={13.5} active />
          </button>
          <button
            type="button"
            className="audio-mini-btn"
            onClick={onClose}
            title="收回桌面浮窗"
            aria-label="收回桌面浮窗"
          >
            <SketchCloseIcon size={13.5} />
          </button>
        </div>
      </section>
    );
  }

  return (
    <motion.section
      className="stage soundscape-stage"
      data-with-lyrics={showLyricsPanel ? "true" : "false"}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      style={{
        ["--hue-a" as string]: hueA,
        ["--hue-b" as string]: hueB,
      }}
    >
      {!useNativeAudio && (
        <audio
          key={media.id}
          ref={handleRef}
          src={streamSrc ?? undefined}
          crossOrigin="anonymous"
          preload="auto"
        />
      )}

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

      <div className="soundscape-layout" data-with-lyrics={showLyricsPanel ? "true" : "false"}>
        {/* Left (or Centered) Sculpted Liquid Glass Sonic Centerpiece */}
        <motion.div
          layout
          transition={{ type: "spring", stiffness: 280, damping: 32 }}
          className="soundscape-center"
        >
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
              {coverUrl ? (
                <div
                  className="sonic-cover-frame"
                  style={{
                    transform: isPlaying ? `scale(${1 + energy * 0.028})` : "scale(0.975)",
                  }}
                >
                  <img
                    src={coverUrl}
                    alt={media.title}
                    crossOrigin="anonymous"
                    className="sonic-cover-img"
                    onLoad={(e) => {
                      const hues = extractHuesFromImage(e.currentTarget);
                      if (hues) setCoverHues(hues);
                    }}
                    onError={() => setCoverFailed(true)}
                  />
                  <div className="sonic-cover-gloss" aria-hidden="true" />
                </div>
              ) : (
                <div className="sonic-disc" data-spinning={isPlaying ? "true" : "false"}>
                  <div className="sonic-disc-grooves" />
                  <div className="sonic-disc-sheen" />
                  <div className="sonic-disc-core">
                    <SketchDiscIcon size={30} />
                  </div>
                </div>
              )}
            </LiquidGlass>
          </motion.button>

          <div className="sonic-meta">
            <h2 className="sonic-title" title={media.title}>
              {media.title}
            </h2>
            {audioMeta?.artist && (
              <p className="sonic-artist" title={audioMeta.artist}>
                {audioMeta.artist}
              </p>
            )}
            {hifiBadge && (
              <span className="sonic-hifi-badge tabular-nums">{hifiBadge}</span>
            )}
          </div>

          {errorMessage && (
            <div className="sonic-error-wrap">
              <p className="sanctuary-error">{errorMessage}</p>
              <div className="stage-error-actions">
                {canInstallCodec && (
                  <button
                    type="button"
                    className="primary-glass-btn"
                    onClick={onInstallCodec}
                    disabled={isInstallingCodec}
                  >
                    <span>
                      {isInstallingCodec ? "正在安装解码组件…" : "一键安装万能解码组件"}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  className="primary-glass-btn"
                  onClick={onOpenFile}
                  disabled={isInstallingCodec}
                >
                  <SketchFolderIcon size={16} />
                  <span>选择其他音频</span>
                </button>
              </div>
            </div>
          )}
        </motion.div>

        {/* Right: Apple Music-Inspired Frameless Synchronized Lyrics */}
        <AnimatePresence>
          {showLyricsPanel && (
            <motion.div
              key="lyrics-panel"
              className="lyrics-panel"
              initial={{ opacity: 0, x: 22 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 16 }}
              transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
            >
              <div
                ref={lyricsViewportRef}
                className="lyrics-scroll-viewport"
                onWheel={handleManualLyricsBrowse}
                onPointerDown={handleManualLyricsBrowse}
              >
                <div className="lyrics-spacer-top" />
                {lyrics.map((line, index) => {
                  const isActive = lyricsSynced && index === activeLyricIndex;
                  const isPast =
                    lyricsSynced && activeLyricIndex >= 0 && index < activeLyricIndex;
                  const clickable = line.time !== null;
                  return (
                    <button
                      key={`${index}-${line.time ?? "plain"}-${line.text.slice(0, 12)}`}
                      ref={(el) => {
                        lineRefs.current[index] = el;
                      }}
                      type="button"
                      className="lyric-line-btn"
                      data-active={isActive ? "true" : "false"}
                      data-past={isPast ? "true" : "false"}
                      data-clickable={clickable ? "true" : "false"}
                      disabled={!clickable}
                      onClick={() => {
                        if (line.time !== null) {
                          manualScrollUntilRef.current = 0;
                          onSeekTo(line.time, true);
                        }
                      }}
                    >
                      <span className="lyric-line-primary">{line.text}</span>
                      {line.subText && (
                        <span className="lyric-line-sub">{line.subText}</span>
                      )}
                    </button>
                  );
                })}
                <div className="lyrics-spacer-bottom" />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.section>
  );
}
