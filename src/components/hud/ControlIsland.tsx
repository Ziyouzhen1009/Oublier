import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import { LiquidGlass } from "@/design-system/LiquidGlass";
import {
  SketchCheckIcon,
  SketchFolderIcon,
  SketchForward10Icon,
  SketchFullscreenIcon,
  SketchLyricsIcon,
  SketchPauseIcon,
  SketchPipIcon,
  SketchPlaylistIcon,
  SketchPlayMiniIcon,
  SketchRepeatIcon,
  SketchRewind10Icon,
  SketchShuffleIcon,
  SketchSkipBackIcon,
  SketchSkipForwardIcon,
  SketchSlidersIcon,
  SketchSubtitleIcon,
  SketchVolumeIcon,
} from "@/components/sketch/SketchIcons";
import {
  formatTime,
  type MpvTrack,
  type PlayMode,
  type StageMode,
  type SubtitleTrack,
} from "@/core/types";

interface ControlIslandProps {
  visible: boolean;
  stage: StageMode;
  useMpv: boolean;
  useNativeAudio: boolean;
  thumbBaseUrl: string | null;
  seekStep: number;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  buffered: number;
  abLoopA: number | null;
  abLoopB: number | null;
  volume: number;
  muted: boolean;
  playbackRate: number;
  playMode: PlayMode;
  playlistCount: number;
  playlistOpen: boolean;
  videoSettingsOpen: boolean;
  audioSettingsOpen: boolean;
  audioEqActive: boolean;
  isPip: boolean;
  isAudioMini: boolean;
  mpvSubtitleTracks: MpvTrack[];
  activeMpvSubtitleId: number | null;
  subtitleTracks: SubtitleTrack[];
  activeSubtitleId: string | null;
  subtitleLoading: boolean;
  subtitleMenuOpen: boolean;
  hasLyrics: boolean;
  lyricsVisible: boolean;
  isFullscreen: boolean;
  onTogglePlay: () => void;
  onSeekTo: (time: number, commit?: boolean) => void;
  onSeekBy: (delta: number) => void;
  onPrevious: () => void;
  onNext: () => void;
  onVolumeChange: (volume: number) => void;
  onToggleMute: () => void;
  onCycleRate: () => void;
  onCyclePlayMode: () => void;
  onTogglePlaylist: () => void;
  onToggleVideoSettings: () => void;
  onToggleAudioSettings: () => void;
  onTogglePip: () => void;
  onToggleAudioMini: () => void;
  onToggleSubtitleMenu: () => void;
  onSelectSubtitle: (trackId: string | number | null) => void;
  onPickExternalSubtitle: () => void;
  onToggleLyrics: () => void;
  onToggleFullscreen: () => void;
  onHoverChange: (hovered: boolean) => void;
}

export function ControlIsland({
  visible,
  stage,
  useMpv,
  useNativeAudio,
  thumbBaseUrl,
  seekStep,
  isPlaying,
  currentTime,
  duration,
  buffered,
  abLoopA,
  abLoopB,
  volume,
  muted,
  playbackRate,
  playMode,
  playlistCount,
  playlistOpen,
  videoSettingsOpen,
  audioSettingsOpen,
  audioEqActive,
  isPip,
  isAudioMini,
  mpvSubtitleTracks,
  activeMpvSubtitleId,
  subtitleTracks,
  activeSubtitleId,
  subtitleLoading,
  subtitleMenuOpen,
  hasLyrics,
  lyricsVisible,
  isFullscreen,
  onTogglePlay,
  onSeekTo,
  onSeekBy,
  onPrevious,
  onNext,
  onVolumeChange,
  onToggleMute,
  onCycleRate,
  onCyclePlayMode,
  onTogglePlaylist,
  onToggleVideoSettings,
  onToggleAudioSettings,
  onTogglePip,
  onToggleAudioMini,
  onToggleSubtitleMenu,
  onSelectSubtitle,
  onPickExternalSubtitle,
  onToggleLyrics,
  onToggleFullscreen,
  onHoverChange,
}: ControlIslandProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [hoverInfo, setHoverInfo] = useState<{ ratio: number; x: number } | null>(null);
  const [scrubRatio, setScrubRatio] = useState<number | null>(null);
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);
  const [thumbReady, setThumbReady] = useState(false);
  const thumbTimerRef = useRef<number | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  const safeDuration = duration > 0 ? duration : 0;
  const progressRatio =
    scrubRatio !== null
      ? scrubRatio
      : safeDuration > 0
        ? Math.min(1, Math.max(0, currentTime / safeDuration))
        : 0;
  const bufferedRatio =
    safeDuration > 0 ? Math.min(1, Math.max(0, buffered / safeDuration)) : 0;

  // Debounced hover thumbnail fetch quantized to 2-second buckets for instant cache hits
  const hoverQuantizedSec = useMemo(() => {
    if (!hoverInfo || safeDuration <= 0 || stage !== "cinema" || !thumbBaseUrl) return null;
    const raw = hoverInfo.ratio * safeDuration;
    return Math.max(0, Math.round(raw / 2) * 2);
  }, [hoverInfo, safeDuration, stage, thumbBaseUrl]);

  useEffect(() => {
    if (thumbTimerRef.current) {
      window.clearTimeout(thumbTimerRef.current);
      thumbTimerRef.current = null;
    }
    if (hoverQuantizedSec === null || !thumbBaseUrl) {
      setThumbUrl(null);
      setThumbReady(false);
      return;
    }
    thumbTimerRef.current = window.setTimeout(() => {
      const nextUrl = `${thumbBaseUrl}?t=${hoverQuantizedSec}`;
      setThumbUrl((prev) => {
        if (prev !== nextUrl) {
          setThumbReady(false);
        }
        return nextUrl;
      });
    }, 95);
    return () => {
      if (thumbTimerRef.current) {
        window.clearTimeout(thumbTimerRef.current);
      }
    };
  }, [hoverQuantizedSec, thumbBaseUrl]);

  const computePointerMetrics = useCallback((clientX: number) => {
    const track = trackRef.current;
    const wrapper = wrapperRef.current;
    if (!track) return { ratio: 0, x: 0 };
    const rect = track.getBoundingClientRect();
    if (rect.width <= 0) return { ratio: 0, x: 0 };
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const wrapperLeft = wrapper ? wrapper.getBoundingClientRect().left : rect.left;
    const x = rect.left - wrapperLeft + ratio * rect.width;
    return { ratio, x };
  }, []);

  const handleTrackPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (safeDuration <= 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const initial = computePointerMetrics(e.clientX);
    setIsScrubbing(true);
    setScrubRatio(initial.ratio);
    setHoverInfo(initial);
    onSeekTo(initial.ratio * safeDuration, false);
  };

  const handleTrackPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (safeDuration <= 0) return;
    const next = computePointerMetrics(e.clientX);
    setHoverInfo(next);
    if (isScrubbing) {
      setScrubRatio(next.ratio);
      onSeekTo(next.ratio * safeDuration, false);
    }
  };

  const finishScrub = (e: PointerEvent<HTMLDivElement>) => {
    if (!isScrubbing) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const finalMetrics = computePointerMetrics(e.clientX);
    onSeekTo(finalMetrics.ratio * safeDuration, true);
    setIsScrubbing(false);
    setScrubRatio(null);
  };

  const handleTrackPointerLeave = () => {
    if (!isScrubbing) {
      setHoverInfo(null);
    }
  };

  const maxVol = (useMpv && stage === "cinema") || (useNativeAudio && stage === "soundscape") ? 1.5 : 1;
  const effectiveVolume = muted ? 0 : Math.min(maxVol, volume);
  const volumeLevel =
    effectiveVolume === 0 ? "mute" : effectiveVolume < 0.5 ? "low" : "high";

  const playModeTitle =
    playMode === "loop-one"
      ? "单曲循环"
      : playMode === "shuffle"
        ? "随机播放"
        : "顺序连播";

  const hasMultiple = playlistCount > 1;
  const displayedCurrentTime =
    scrubRatio !== null ? scrubRatio * safeDuration : currentTime;

  const unifiedSubs = useMemo(() => {
    if (useMpv) {
      return mpvSubtitleTracks.map((t) => ({ id: t.id as string | number, label: t.label }));
    }
    return subtitleTracks.map((t) => ({ id: t.id as string | number, label: t.label }));
  }, [useMpv, mpvSubtitleTracks, subtitleTracks]);

  const activeSubKey: string | number | null = useMpv
    ? activeMpvSubtitleId
    : activeSubtitleId;

  // A-B loop indicator geometry
  const abARatio =
    abLoopA !== null && safeDuration > 0
      ? Math.min(1, Math.max(0, abLoopA / safeDuration))
      : null;
  const abBRatio =
    abLoopB !== null && safeDuration > 0
      ? Math.min(1, Math.max(0, abLoopB / safeDuration))
      : null;

  return (
    <motion.div
      className="control-island-dock"
      initial={{ opacity: 0, y: 24, scale: 0.96 }}
      animate={{
        opacity: visible ? 1 : 0,
        y: visible ? 0 : 20,
        scale: visible ? 1 : 0.97,
      }}
      exit={{ opacity: 0, y: 24, scale: 0.96 }}
      transition={{ type: "spring", stiffness: 360, damping: 32, mass: 0.85 }}
      style={{ pointerEvents: visible ? "auto" : "none" }}
      onMouseEnter={() => onHoverChange(true)}
      onMouseLeave={() => onHoverChange(false)}
    >
      <div ref={wrapperRef} className="control-island-wrapper">
        {hoverInfo !== null && safeDuration > 0 && (
          <div
            className="timeline-hover-bubble tabular-nums"
            data-has-thumb={thumbUrl && thumbReady ? "true" : "false"}
            style={{ left: `${hoverInfo.x}px` }}
          >
            {thumbUrl && (
              <div
                className="timeline-thumb-frame"
                style={{ display: thumbReady ? "block" : "none" }}
              >
                <img
                  src={thumbUrl}
                  alt=""
                  className="timeline-thumb-img"
                  onLoad={() => setThumbReady(true)}
                  onError={() => setThumbReady(false)}
                />
              </div>
            )}
            <span className="timeline-hover-time">
              {formatTime(hoverInfo.ratio * safeDuration)}
            </span>
          </div>
        )}

        {/* Floating Liquid Glass Subtitle Track Popover */}
        <AnimatePresence>
          {stage === "cinema" && subtitleMenuOpen && (
            <motion.div
              className="subtitle-popover-anchor"
              initial={{ opacity: 0, y: 10, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              transition={{ type: "spring", stiffness: 420, damping: 30 }}
            >
              <LiquidGlass
                refract="soft"
                radius={20}
                className="subtitle-popover"
                contentClassName="subtitle-popover-inner"
              >
                <div className="subtitle-popover-list" role="menu" aria-label="字幕轨道">
                  <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={activeSubKey === null}
                    className="subtitle-track-item"
                    data-active={activeSubKey === null ? "true" : "false"}
                    onClick={() => onSelectSubtitle(null)}
                  >
                    <span className="subtitle-track-check">
                      {activeSubKey === null && <SketchCheckIcon size={13} />}
                    </span>
                    <span className="subtitle-track-label">关闭字幕</span>
                  </button>

                  {unifiedSubs.map((track) => {
                    const selected = activeSubKey === track.id;
                    return (
                      <button
                        key={String(track.id)}
                        type="button"
                        role="menuitemradio"
                        aria-checked={selected}
                        className="subtitle-track-item"
                        data-active={selected ? "true" : "false"}
                        onClick={() => onSelectSubtitle(track.id)}
                        title={track.label}
                      >
                        <span className="subtitle-track-check">
                          {selected && <SketchCheckIcon size={13} />}
                        </span>
                        <span className="subtitle-track-label">{track.label}</span>
                      </button>
                    );
                  })}

                  {unifiedSubs.length === 0 && (
                    <div className="subtitle-empty-hint">未检测到内封或同名字幕</div>
                  )}
                </div>

                <div className="subtitle-popover-footer">
                  <button
                    type="button"
                    className="subtitle-load-btn"
                    onClick={onPickExternalSubtitle}
                  >
                    <SketchFolderIcon size={14} />
                    <span>加载外挂字幕…</span>
                  </button>
                </div>
              </LiquidGlass>
            </motion.div>
          )}
        </AnimatePresence>

        <LiquidGlass
          refract="deep"
          radius={28}
          className="control-island"
          contentClassName="control-island-inner"
        >
          {/* Row 1: Sculpted Liquid Timeline + A-B Loop Highlight */}
          <div className="timeline-row">
            <span className="time-readout tabular-nums">
              {formatTime(displayedCurrentTime)}
            </span>

            <div
              ref={trackRef}
              className="liquid-timeline-hit"
              data-scrubbing={isScrubbing ? "true" : "false"}
              onPointerDown={handleTrackPointerDown}
              onPointerMove={handleTrackPointerMove}
              onPointerUp={finishScrub}
              onPointerCancel={finishScrub}
              onPointerLeave={handleTrackPointerLeave}
              role="slider"
              aria-label="播放进度"
              aria-valuemin={0}
              aria-valuemax={Math.round(safeDuration)}
              aria-valuenow={Math.round(displayedCurrentTime)}
              tabIndex={0}
            >
              <div className="liquid-timeline-rail">
                <div
                  className="liquid-timeline-buffered"
                  style={{ width: `${bufferedRatio * 100}%` }}
                />
                {abARatio !== null && abBRatio !== null && abBRatio > abARatio && (
                  <div
                    className="liquid-timeline-ab-span"
                    style={{
                      left: `${abARatio * 100}%`,
                      width: `${(abBRatio - abARatio) * 100}%`,
                    }}
                  />
                )}
                <div
                  className="liquid-timeline-fill"
                  style={{ width: `${progressRatio * 100}%` }}
                />
                {abARatio !== null && (
                  <div
                    className="liquid-timeline-ab-pin"
                    style={{ left: `${abARatio * 100}%` }}
                    title={`A 点 ${formatTime(abLoopA!)}`}
                  />
                )}
                {abBRatio !== null && (
                  <div
                    className="liquid-timeline-ab-pin"
                    style={{ left: `${abBRatio * 100}%` }}
                    title={`B 点 ${formatTime(abLoopB!)}`}
                  />
                )}
                <div
                  className="liquid-timeline-thumb"
                  style={{ left: `${progressRatio * 100}%` }}
                />
              </div>
            </div>

            <span className="time-readout time-readout-end tabular-nums">
              {formatTime(safeDuration)}
            </span>
          </div>

          {/* Row 2: Hand-Drawn Transport Controls */}
          <div className="transport-row">
            {/* Left Cluster: Volume & Speed */}
            <div className="transport-cluster transport-cluster-left">
              <div className="volume-capsule">
                <button
                  type="button"
                  className="lg-icon-btn"
                  onClick={onToggleMute}
                  title={muted ? "取消静音" : `静音 (${Math.round(effectiveVolume * 100)}%)`}
                  aria-label="静音切换"
                >
                  <SketchVolumeIcon size={18} level={volumeLevel} />
                </button>
                <div className="volume-slider-wrap">
                  <input
                    type="range"
                    className="liquid-volume-range"
                    min={0}
                    max={maxVol}
                    step={0.01}
                    value={effectiveVolume}
                    onChange={(e) => onVolumeChange(Number(e.target.value))}
                    aria-label="音量调节"
                    style={{
                      ["--vol-pct" as string]: `${Math.round((effectiveVolume / maxVol) * 100)}%`,
                    }}
                  />
                </div>
              </div>

              <button
                type="button"
                className="rate-pill tabular-nums"
                onClick={onCycleRate}
                title="切换播放倍速"
                data-active={playbackRate !== 1 ? "true" : "false"}
              >
                {playbackRate}×
              </button>
            </div>

            {/* Center Cluster: Hand-Drawn Prev, -step, Signature Play Triangle Orb, +step, Next */}
            <div className="transport-cluster transport-cluster-center">
              {hasMultiple && (
                <button
                  type="button"
                  className="lg-icon-btn"
                  onClick={onPrevious}
                  title="上一项"
                  aria-label="上一项"
                >
                  <SketchSkipBackIcon size={18} />
                </button>
              )}

              <button
                type="button"
                className="lg-icon-btn skip-btn"
                onClick={() => onSeekBy(-seekStep)}
                title={`后退 ${seekStep} 秒`}
                aria-label={`后退 ${seekStep} 秒`}
              >
                <SketchRewind10Icon size={18} />
              </button>

              <motion.button
                type="button"
                className="play-orb-btn"
                onClick={onTogglePlay}
                whileHover={{ scale: 1.08, rotate: -2 }}
                whileTap={{ scale: 0.91, rotate: 1 }}
                transition={{ type: "spring", stiffness: 500, damping: 24 }}
                title={isPlaying ? "暂停" : "播放"}
                aria-label={isPlaying ? "暂停" : "播放"}
              >
                {isPlaying ? (
                  <SketchPauseIcon size={23} />
                ) : (
                  <SketchPlayMiniIcon size={25} className="play-orb-sketch-tri" />
                )}
              </motion.button>

              <button
                type="button"
                className="lg-icon-btn skip-btn"
                onClick={() => onSeekBy(seekStep)}
                title={`前进 ${seekStep} 秒`}
                aria-label={`前进 ${seekStep} 秒`}
              >
                <SketchForward10Icon size={18} />
              </button>

              {hasMultiple && (
                <button
                  type="button"
                  className="lg-icon-btn"
                  onClick={onNext}
                  title="下一项"
                  aria-label="下一项"
                >
                  <SketchSkipForwardIcon size={18} />
                </button>
              )}
            </div>

            {/* Right Cluster: Play Mode, Subtitles/Lyrics, Settings, Playlist, PiP, Fullscreen */}
            <div className="transport-cluster transport-cluster-right">
              <button
                type="button"
                className="lg-icon-btn"
                data-active={playMode !== "sequence" ? "true" : "false"}
                onClick={onCyclePlayMode}
                title={playModeTitle}
                aria-label={playModeTitle}
              >
                {playMode === "shuffle" ? (
                  <SketchShuffleIcon size={17} />
                ) : (
                  <SketchRepeatIcon size={17} one={playMode === "loop-one"} />
                )}
              </button>

              {stage === "cinema" && (
                <button
                  type="button"
                  className="lg-icon-btn playlist-toggle-btn"
                  data-active={subtitleMenuOpen || activeSubKey !== null ? "true" : "false"}
                  onClick={onToggleSubtitleMenu}
                  title={subtitleLoading ? "字幕加载中…" : "字幕 (C)"}
                  aria-label="字幕设置"
                  aria-expanded={subtitleMenuOpen}
                >
                  <SketchSubtitleIcon size={18} />
                  {activeSubKey !== null && (
                    <span className="playlist-btn-dot" aria-hidden="true" />
                  )}
                </button>
              )}

              {stage === "cinema" && (
                <button
                  type="button"
                  className="lg-icon-btn playlist-toggle-btn"
                  data-active={videoSettingsOpen || abLoopA !== null ? "true" : "false"}
                  onClick={onToggleVideoSettings}
                  title="视频播放设置 (V)"
                  aria-label="视频播放设置"
                  aria-expanded={videoSettingsOpen}
                >
                  <SketchSlidersIcon size={17.5} />
                  {abLoopA !== null && !videoSettingsOpen && (
                    <span className="playlist-btn-dot" aria-hidden="true" />
                  )}
                </button>
              )}

              {stage === "soundscape" && (
                <>
                  <button
                    type="button"
                    className="lg-icon-btn playlist-toggle-btn"
                    data-active={hasLyrics && lyricsVisible ? "true" : "false"}
                    onClick={onToggleLyrics}
                    title={hasLyrics ? (lyricsVisible ? "隐藏歌词 (C)" : "显示歌词 (C)") : "加载 .lrc 歌词"}
                    aria-label={hasLyrics ? "切换歌词显示" : "加载歌词"}
                  >
                    <SketchLyricsIcon size={17.5} />
                    {hasLyrics && lyricsVisible && (
                      <span className="playlist-btn-dot" aria-hidden="true" />
                    )}
                  </button>

                  <button
                    type="button"
                    className="lg-icon-btn playlist-toggle-btn"
                    data-active={audioSettingsOpen || audioEqActive ? "true" : "false"}
                    onClick={onToggleAudioSettings}
                    title="音频设置与均衡器 (V)"
                    aria-label="音频设置与均衡器"
                    aria-expanded={audioSettingsOpen}
                  >
                    <SketchSlidersIcon size={17.5} />
                    {audioEqActive && !audioSettingsOpen && (
                      <span className="playlist-btn-dot" aria-hidden="true" />
                    )}
                  </button>
                </>
              )}

              <button
                type="button"
                className="lg-icon-btn playlist-toggle-btn"
                data-active={playlistOpen ? "true" : "false"}
                onClick={onTogglePlaylist}
                title="播放列表 (L)"
                aria-label="播放列表"
              >
                <SketchPlaylistIcon size={18} />
                {hasMultiple && !playlistOpen && (
                  <span className="playlist-btn-dot" aria-hidden="true" />
                )}
              </button>

              {stage === "soundscape" && (
                <button
                  type="button"
                  className="lg-icon-btn"
                  data-active={isAudioMini ? "true" : "false"}
                  onClick={onToggleAudioMini}
                  title="桌边迷你歌词胶囊 (P)"
                  aria-label="桌边迷你歌词胶囊"
                >
                  <SketchPipIcon size={17} active={isAudioMini} />
                </button>
              )}

              {stage === "cinema" && (
                <button
                  type="button"
                  className="lg-icon-btn"
                  data-active={isPip ? "true" : "false"}
                  onClick={onTogglePip}
                  title="画中画小窗 (P)"
                  aria-label="画中画小窗"
                >
                  <SketchPipIcon size={17} active={isPip} />
                </button>
              )}

              {stage === "cinema" && (
                <button
                  type="button"
                  className="lg-icon-btn"
                  data-active={isFullscreen ? "true" : "false"}
                  onClick={onToggleFullscreen}
                  title={isFullscreen ? "退出全屏 (F)" : "全屏 (F)"}
                  aria-label="全屏切换"
                >
                  <SketchFullscreenIcon size={17} exit={isFullscreen} />
                </button>
              )}
            </div>
          </div>
        </LiquidGlass>
      </div>
    </motion.div>
  );
}
