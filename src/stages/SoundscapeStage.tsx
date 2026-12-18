import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type PointerEvent,
} from "react";
import { AnimatePresence, motion } from "motion/react";
import { SketchPanel } from "@/design-system/SketchPanel";
import { SketchCoverCanvas } from "@/components/sketch/SketchCoverCanvas";
import {
  SketchCloseIcon,
  SketchFloatingShadow,
  SketchFolderIcon,
  SketchPauseIcon,
  SketchPipIcon,
  SketchPlayMiniIcon,
  SketchSkipBackIcon,
  SketchSkipForwardIcon,
  SketchSpriteCompanion,
  SketchTinyNoteIcon,
  SketchVinylArtwork,
  SketchWaveUnderline,
} from "@/components/sketch/SketchIcons";
import { isInteractiveDragTarget, startWindowDrag } from "@/bridge/windowBridge";
import {
  formatTime,
  type AudioMetadataPayload,
  type MediaItem,
  type NativeAudioState,
} from "@/core/types";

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
  onToggleFullscreen: () => void;
  onStopAndCollapse: () => void;
  onOpenFile: () => void;
  onInstallCodec: () => void;
}

function MiniMarqueeText({
  text,
  className = "",
  lineDurationSec = null,
}: {
  text: string;
  className?: string;
  lineDurationSec?: number | null;
}) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const measureRef = useRef<HTMLSpanElement | null>(null);
  const [overflowPx, setOverflowPx] = useState(0);

  const measure = useCallback(() => {
    const vp = viewportRef.current;
    const sp = measureRef.current;
    if (!vp || !sp) return;
    const diff = sp.scrollWidth - vp.clientWidth;
    setOverflowPx(diff > 3 ? Math.ceil(diff + 10) : 0);
  }, []);

  useLayoutEffect(() => {
    measure();
    const vp = viewportRef.current;
    if (!vp || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(vp);
    return () => ro.disconnect();
  }, [measure, text]);

  // Compute comfortable left-right marquee cycle; adapt to synced lyric duration if shorter
  const cycleSec = useMemo(() => {
    if (overflowPx <= 0) return 0;
    const naturalPan = Math.max(2.0, overflowPx / 38);
    let panSec = Math.min(10, naturalPan);
    if (lineDurationSec && lineDurationSec > 1.6) {
      const targetCycle = Math.max(2.6, lineDurationSec - 0.15);
      // Forward pan occupies ~60% of the cycle (14% -> 74%)
      panSec = Math.min(panSec, targetCycle * 0.6);
    }
    return Math.max(3.2, panSec / 0.6);
  }, [lineDurationSec, overflowPx]);

  const trackStyle = useMemo<CSSProperties | undefined>(() => {
    if (overflowPx <= 0) return undefined;
    return {
      ["--marquee-shift" as string]: `${overflowPx}px`,
      ["--marquee-dur" as string]: `${cycleSec.toFixed(2)}s`,
    };
  }, [cycleSec, overflowPx]);

  return (
    <div
      ref={viewportRef}
      className={`mini-marquee-viewport ${className}`}
      data-overflow={overflowPx > 0 ? "true" : "false"}
      title={text}
    >
      <span
        key={text}
        ref={measureRef}
        className="mini-marquee-track"
        data-scrolling={overflowPx > 0 ? "true" : "false"}
        style={trackStyle}
      >
        {text}
      </span>
    </div>
  );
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
  onToggleFullscreen,
  onStopAndCollapse,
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
  const miniBarRef = useRef<HTMLDivElement | null>(null);
  const miniClickTimerRef = useRef<number | null>(null);

  const [energy, setEnergy] = useState(0);
  const [coverFailed, setCoverFailed] = useState(false);
  const [miniHovered, setMiniHovered] = useState(false);

  nativeEnergyRef.current = nativeAudioState?.energy ?? 0;

  const coverUrl = !coverFailed ? audioMeta?.coverUrl ?? null : null;
  const lyrics = audioMeta?.lyrics ?? [];
  const lyricsSynced = Boolean(audioMeta?.lyricsSynced);
  const showLyricsPanel =
    !isAudioMini && lyricsVisible && lyrics.length > 0 && !errorMessage;

  useEffect(() => {
    setCoverFailed(false);
    manualScrollUntilRef.current = 0;
  }, [media.id]);

  useEffect(() => {
    return () => {
      if (miniClickTimerRef.current) {
        window.clearTimeout(miniClickTimerRef.current);
      }
    };
  }, []);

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

  const activeLineDurationSec = useMemo(() => {
    if (activeLyricIndex < 0) return null;
    const curT = lyrics[activeLyricIndex]?.time;
    if (curT === null || curT === undefined) return null;
    for (let i = activeLyricIndex + 1; i < lyrics.length; i++) {
      const nextT = lyrics[i]?.time;
      if (nextT !== null && nextT !== undefined && nextT > curT) {
        return nextT - curT;
      }
    }
    return null;
  }, [activeLyricIndex, lyrics]);

  // Gently center the active synced lyric line unless the user is scrolling manually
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

  // Smooth 60fps acoustic energy driven by real Rust DSP RMS (or Web Audio analyser)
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

  const handleStageDoubleClick = (e: MouseEvent<HTMLElement>) => {
    const target = e.target as HTMLElement | null;
    if (
      target?.closest(
        "button, input, a, .sonic-disc-hit, .lyrics-scroll-viewport, .sonic-error-wrap"
      )
    ) {
      return;
    }
    onToggleFullscreen();
  };

  const handleMiniMouseDown = (e: MouseEvent<HTMLElement>) => {
    if (e.button !== 0 || isInteractiveDragTarget(e.target)) return;
    void startWindowDrag();
  };

  const handleMiniVinylClick = (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (miniClickTimerRef.current) {
      window.clearTimeout(miniClickTimerRef.current);
      miniClickTimerRef.current = null;
      onToggleAudioMini();
      return;
    }
    miniClickTimerRef.current = window.setTimeout(() => {
      miniClickTimerRef.current = null;
      onTogglePlay();
    }, 200);
  };

  const handleMiniBarPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (duration <= 0) return;
    e.stopPropagation();
    const rect = miniBarRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    onSeekTo(ratio * duration, true);
  };

  const progressPct =
    duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  const subtitleText = [audioMeta?.artist, audioMeta?.album]
    .filter(Boolean)
    .join(" · ");

  // =========================================================================
  // Living Floating Sprite + Spinning Vinyl Mini Player (`AudioMini`)
  // =========================================================================
  if (isAudioMini) {
    const miniPrimaryLine = activeLyricLine?.text ?? media.title;
    const miniSecondaryLine = activeLyricLine?.subText
      ? activeLyricLine.subText
      : audioMeta?.artist
        ? `${media.title} · ${audioMeta.artist}`
        : media.title;

    return (
      <section
        className="stage audio-mini-float-stage"
        data-hovered={miniHovered ? "true" : "false"}
        data-playing={isPlaying ? "true" : "false"}
        onMouseDown={handleMiniMouseDown}
        onDoubleClick={onToggleAudioMini}
        onMouseEnter={() => setMiniHovered(true)}
        onMouseLeave={() => setMiniHovered(false)}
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

        <div className="audio-mini-living-cluster">
          {/* Left: Floating Spinning Vinyl + Perched Breathing Oublier Triangle Sprite */}
          <div className="audio-mini-sprite-column">
            <motion.button
              type="button"
              className="audio-mini-vinyl-orb"
              data-no-drag="true"
              onClick={handleMiniVinylClick}
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.94 }}
              transition={{ type: "spring", stiffness: 420, damping: 24 }}
              title="轻点播放/暂停 · 双击展开大窗 · 拖入文件切歌"
              aria-label={isPlaying ? "暂停播放，双击展开" : "继续播放，双击展开"}
            >
              {/* Spinning hand-drawn vinyl disc */}
              <span
                className="audio-mini-vinyl-rotor"
                data-spinning={isPlaying ? "true" : "false"}
              >
                <SketchVinylArtwork size={82} />
                {coverUrl && (
                  <span className="audio-mini-label-art">
                    <img
                      src={coverUrl}
                      alt={media.title}
                      className="audio-mini-label-img"
                      onError={() => setCoverFailed(true)}
                    />
                    <span className="audio-mini-label-spindle" aria-hidden="true" />
                  </span>
                )}
              </span>

              {/* Signature perched miniature Oublier floating triangle sprite reacting to beat */}
              <motion.span
                className="audio-mini-perched-sprite"
                animate={{
                  y: isPlaying ? -(2 + energy * 4.5) : 0,
                  rotate: miniHovered ? -10 : isPlaying ? -5 - energy * 5 : 2,
                  scale: miniHovered ? 1.1 : 1 + energy * 0.08,
                }}
                transition={{ type: "spring", stiffness: 320, damping: 20 }}
                aria-hidden="true"
              >
                <SketchSpriteCompanion size={32} energized={miniHovered || isPlaying} />
              </motion.span>

              {/* Playful drifting monochrome hand-drawn music notes while playing */}
              {isPlaying && (
                <span className="audio-mini-notes-emitter" aria-hidden="true">
                  <span className="audio-mini-drift-note audio-mini-drift-note-1">
                    <SketchTinyNoteIcon size={13} />
                  </span>
                  <span className="audio-mini-drift-note audio-mini-drift-note-2">
                    <SketchTinyNoteIcon size={11} />
                  </span>
                </span>
              )}
            </motion.button>

            {/* Echo of the floating sprite's hand-drawn hatched shadow puddle */}
            <div className="audio-mini-ground-shadow" aria-hidden="true">
              <SketchFloatingShadow />
            </div>
          </div>

          {/* Right: Sleek Matte-Charcoal Hand-Drawn Lyric Ribbon (clean at rest, controls on hover) */}
          <SketchPanel
            shape="card"
            elevation="raised"
            className="audio-mini-ribbon-card"
            contentClassName="audio-mini-ribbon-inner"
          >
            {/* Top Lyric / Title Line with Smooth Horizontal Marquee */}
            <div className="audio-mini-lyric-head">
              <AnimatePresence mode="wait">
                <motion.div
                  key={miniPrimaryLine}
                  className="audio-mini-primary-wrap"
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.2 }}
                >
                  <MiniMarqueeText
                    text={miniPrimaryLine}
                    className="audio-mini-primary"
                    lineDurationSec={activeLineDurationSec}
                  />
                </motion.div>
              </AnimatePresence>

              {/* Quiet top-right utility buttons (revealed cleanly on hover) */}
              <div className="audio-mini-quick-corner" data-no-drag="true">
                <button
                  type="button"
                  className="audio-mini-btn audio-mini-util-btn"
                  onClick={onToggleAudioMini}
                  title="展开完整播放页 (P)"
                  aria-label="展开完整播放页"
                >
                  <SketchPipIcon size={12.5} active />
                </button>
                <button
                  type="button"
                  className="audio-mini-btn audio-mini-util-btn"
                  onClick={onStopAndCollapse}
                  title="关闭 Oublier"
                  aria-label="关闭 Oublier"
                >
                  <SketchCloseIcon size={12.5} />
                </button>
              </div>
            </div>

            {/* Adaptive Lower Zone: Quiet subtitle (with marquee!) at rest -> transport controls on hover */}
            <div className="audio-mini-lower-zone">
              <div className="audio-mini-rest-meta">
                <MiniMarqueeText
                  text={miniSecondaryLine}
                  className="audio-mini-rest-marquee"
                  lineDurationSec={activeLineDurationSec}
                />
              </div>

              <div className="audio-mini-hover-bar" data-no-drag="true">
                <div className="audio-mini-controls">
                  {hasMultiple && (
                    <button
                      type="button"
                      className="audio-mini-btn"
                      onClick={onPrevious}
                      title="上一首"
                      aria-label="上一首"
                    >
                      <SketchSkipBackIcon size={13} />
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
                      <SketchPauseIcon size={14} />
                    ) : (
                      <SketchPlayMiniIcon size={15} className="play-orb-sketch-tri" />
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
                      <SketchSkipForwardIcon size={13} />
                    </button>
                  )}
                </div>

                <span className="audio-mini-time tabular-nums">
                  {formatTime(currentTime)} / {formatTime(duration)}
                </span>
              </div>
            </div>

            {/* Interactive Thin Chalk Progress Thread */}
            <div
              ref={miniBarRef}
              className="audio-mini-scrub-hit"
              data-no-drag="true"
              onPointerDown={handleMiniBarPointerDown}
              title={`${formatTime(currentTime)} / ${formatTime(duration)}`}
            >
              <div className="audio-mini-scrub-rail">
                <div
                  className="audio-mini-scrub-fill"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          </SketchPanel>
        </div>
      </section>
    );
  }

  // =========================================================================
  // Unified Colorful-Blur Backdrop + Spinning Hand-Drawn Circular Disc Stage
  // (Extends Home aesthetic with frameless right-side hand-drawn lyrics)
  // =========================================================================
  return (
    <motion.section
      className="stage soundscape-stage"
      data-with-lyrics={showLyricsPanel ? "true" : "false"}
      onDoubleClick={handleStageDoubleClick}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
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

      {/* Soft Colorful Blurred Album Cover Ambient Backdrop (matching Home) */}
      {coverUrl && (
        <div
          className="home-color-blur-backdrop soundscape-color-backdrop"
          aria-hidden="true"
        >
          <img
            src={coverUrl}
            alt=""
            className="home-color-blur-img"
            draggable={false}
            onError={() => setCoverFailed(true)}
          />
          <div className="home-color-blur-wash soundscape-color-wash" />
        </div>
      )}

      <div className="soundscape-layout" data-with-lyrics={showLyricsPanel ? "true" : "false"}>
        {/* Left (or Serenely Centered when no lyrics): Spinning Hand-Drawn Circular Disc */}
        <motion.div
          layout
          transition={{ type: "spring", stiffness: 280, damping: 32 }}
          className="soundscape-center"
        >
          <motion.button
            type="button"
            className="sonic-disc-hit"
            onClick={onTogglePlay}
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.97 }}
            transition={{ type: "spring", stiffness: 360, damping: 28 }}
            title={isPlaying ? "点击暂停 · 双击空白处全屏" : "点击播放 · 双击空白处全屏"}
            aria-label={isPlaying ? "暂停音频" : "播放音频"}
          >
            {/* Subtle reactive acoustic charcoal ring behind circular disc */}
            <span
              className="sonic-disc-halo"
              style={{
                transform: `scale(${1 + energy * 0.085})`,
                opacity: 0.14 + energy * 0.28,
              }}
              aria-hidden="true"
            />

            <span className="sonic-disc-orbit">
              <span
                className="home-disc-rotor"
                data-spinning={isPlaying ? "true" : "false"}
              >
                <SketchCoverCanvas
                  src={coverUrl}
                  alt={media.title}
                  size={560}
                  className="home-disc-sketch-img"
                  fallback={
                    <span className="home-disc-fallback sonic-disc-fallback" aria-hidden="true">
                      <SketchVinylArtwork size={280} tone="light" />
                    </span>
                  }
                />
                <span className="home-disc-grooves" aria-hidden="true" />
                <span className="home-disc-spindle sonic-disc-spindle" aria-hidden="true" />
              </span>
            </span>
          </motion.button>

          <div className="sonic-meta">
            <h2 className="sonic-title" title={media.title}>
              {media.title}
            </h2>
            {subtitleText && (
              <p className="sonic-artist" title={subtitleText}>
                {subtitleText}
              </p>
            )}
          </div>

          {errorMessage && (
            <div className="sonic-error-wrap">
              <p className="sonic-error-note">{errorMessage}</p>
              <div className="stage-error-actions">
                {canInstallCodec && (
                  <button
                    type="button"
                    className="sketch-action-btn sketch-action-btn-primary"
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
                  className="sketch-action-btn"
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

        {/* Right: Pure Frameless Hand-Drawn Lyrics (silently filled when available) */}
        <AnimatePresence>
          {showLyricsPanel && (
            <motion.div
              key="lyrics-frameless"
              className="lyrics-frameless-panel"
              initial={{ opacity: 0, x: 18 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 12 }}
              transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
            >
              <div
                ref={lyricsViewportRef}
                className="lyrics-scroll-viewport lyrics-frameless-viewport"
                onWheel={handleManualLyricsBrowse}
                onPointerDown={handleManualLyricsBrowse}
              >
                <div className="lyrics-spacer" aria-hidden="true" />
                {lyrics.map((line, index) => {
                  const isActive = lyricsSynced && index === activeLyricIndex;
                  const isPast =
                    lyricsSynced && activeLyricIndex >= 0 && index < activeLyricIndex;
                  const clickable = line.time !== null;
                  return (
                    <button
                      key={`${index}-${line.time ?? "u"}`}
                      ref={(el) => {
                        lineRefs.current[index] = el;
                      }}
                      type="button"
                      className="lyric-line-btn"
                      data-active={isActive ? "true" : "false"}
                      data-past={isPast ? "true" : "false"}
                      data-clickable={clickable ? "true" : "false"}
                      onClick={() => {
                        if (line.time !== null) {
                          manualScrollUntilRef.current = 0;
                          onSeekTo(line.time, true);
                        }
                      }}
                    >
                      <span className="lyric-line-main">{line.text}</span>
                      {isActive && (
                        <SketchWaveUnderline className="lyric-active-squiggle" />
                      )}
                      {line.subText && (
                        <span className="lyric-line-sub">{line.subText}</span>
                      )}
                    </button>
                  );
                })}
                <div className="lyrics-spacer" aria-hidden="true" />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.section>
  );
}
