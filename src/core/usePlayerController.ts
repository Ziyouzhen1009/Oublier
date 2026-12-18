import { useCallback, useEffect, useRef, useState } from "react";
import {
  createPlaylistFromBrowserFiles,
  getAudioMetadata,
  getBitmapSubtitleStreamBase,
  inspectExternalSubtitle,
  installCodecEngine,
  isLyricsFilePath,
  isSubtitleFilePath,
  isTauriRuntime,
  libraryOpenPlaylist,
  loadExternalLyrics,
  loadSubtitleCues,
  lyricsApplyOnline,
  lyricsAutoFetch,
  lyricsSearchOnline,
  openLocalMediaPaths,
  openLyricsFileDialog,
  openMediaFileDialog,
  openSubtitleFileDialog,
  prepareMediaPlayback,
  stopActiveTranscode,
  subscribeNativeDragDrop,
  type MediaPickerFilter,
} from "@/bridge/mediaBridge";
import {
  audioListDevices,
  audioLoadFile,
  audioSeek,
  audioSetMute,
  audioSetOutputConfig,
  audioSetPaused,
  audioSetSpeed,
  audioSetVolume,
  audioStop,
  audioUpdateDsp,
  subscribeNativeAudioEvents,
} from "@/bridge/audioBridge";
import {
  mpvAddSubtitleFile,
  mpvFrameStep,
  mpvGetStatus,
  mpvInstallEngine,
  mpvLoadFile,
  mpvSeek,
  mpvSetAbLoop,
  mpvSetAspectMode,
  mpvSetAudioDelay,
  mpvSetAudioTrack,
  mpvSetDeinterlace,
  mpvSetFlip,
  mpvSetHwdec,
  mpvSetMute,
  mpvSetPaused,
  mpvSetRotate,
  mpvSetSpeed,
  mpvSetSubtitleDelay,
  mpvSetSubtitlePos,
  mpvSetSubtitleScale,
  mpvSetSubtitleTrack,
  mpvSetSurfaceVisible,
  mpvSetVideoEq,
  mpvSetVolume,
  mpvStop,
  mpvTakeScreenshot,
  openRawSubtitleFileDialog,
  subscribeMpvEvents,
} from "@/bridge/mpvBridge";
import {
  closeWindow,
  minimizeWindow,
  readWindowSizeState,
  setWindowAlwaysOnTop,
  setWindowFullscreen,
  setWindowShellMode,
  showAndFocusWindow,
  subscribeWindowSizeState,
  toggleMaximizeWindow,
} from "@/bridge/windowBridge";
import {
  AUDIO_EQ_PRESETS,
  DEFAULT_AUDIO_DSP,
  DEFAULT_AUDIO_OUTPUT,
  DEFAULT_PLAYBACK_PREFS,
  DEFAULT_VIDEO_EQ,
  formatTime,
  PLAY_MODES,
  PLAYBACK_RATES,
  type AudioDspConfig,
  type AudioEqPresetKey,
  type AudioMetadataPayload,
  type AudioOutputConfig,
  type AudioOutputDevice,
  type HudToast,
  type HwdecMode,
  type MediaItem,
  type MpvTrack,
  type NativeAudioState,
  type OnlineLyricCandidate,
  type PlaybackPlan,
  type PlaybackPreferences,
  type PlayMode,
  type PlaylistPayload,
  type RecentMediaItem,
  type SleepTimerMode,
  type StageMode,
  type SubtitleCue,
  type SubtitleTrack,
  type VideoAspectMode,
  type VideoEqPayload,
  type VideoSettingsState,
} from "./types";

const HUD_IDLE_TIMEOUT_MS = 2600;
const PREFS_STORAGE_KEY = "oublier-playback-prefs-v1";
const RESUME_STORAGE_KEY = "oublier-video-resume-v1";
const AUDIO_DSP_STORAGE_KEY = "oublier-audio-dsp-v1";
const AUDIO_OUT_STORAGE_KEY = "oublier-audio-output-v1";
const RECENT_STORAGE_KEY = "oublier-recent-media-v1";

function loadRecentMedia(): RecentMediaItem[] {
  try {
    const raw = window.localStorage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RecentMediaItem[]) : [];
  } catch {
    return [];
  }
}

function saveRecentMedia(list: RecentMediaItem[]) {
  try {
    window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
}

interface ResumeEntry {
  time: number;
  duration: number;
  updatedAt: number;
}

function loadPrefs(): PlaybackPreferences {
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_PLAYBACK_PREFS;
    const parsed = JSON.parse(raw) as Partial<PlaybackPreferences>;
    return { ...DEFAULT_PLAYBACK_PREFS, ...parsed };
  } catch {
    return DEFAULT_PLAYBACK_PREFS;
  }
}

function savePrefs(prefs: PlaybackPreferences) {
  try {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

function loadAudioDsp(): AudioDspConfig {
  try {
    const raw = window.localStorage.getItem(AUDIO_DSP_STORAGE_KEY);
    if (!raw) return DEFAULT_AUDIO_DSP;
    const parsed = JSON.parse(raw) as Partial<AudioDspConfig>;
    const bands =
      Array.isArray(parsed.bandsDb) && parsed.bandsDb.length === 10
        ? parsed.bandsDb.map((n) => (Number.isFinite(n) ? Number(n) : 0))
        : [...DEFAULT_AUDIO_DSP.bandsDb];
    return { ...DEFAULT_AUDIO_DSP, ...parsed, bandsDb: bands };
  } catch {
    return DEFAULT_AUDIO_DSP;
  }
}

function saveAudioDsp(cfg: AudioDspConfig) {
  try {
    window.localStorage.setItem(AUDIO_DSP_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore
  }
}

function loadAudioOutput(): AudioOutputConfig {
  try {
    const raw = window.localStorage.getItem(AUDIO_OUT_STORAGE_KEY);
    if (!raw) return DEFAULT_AUDIO_OUTPUT;
    const parsed = JSON.parse(raw) as Partial<AudioOutputConfig>;
    return { ...DEFAULT_AUDIO_OUTPUT, ...parsed };
  } catch {
    return DEFAULT_AUDIO_OUTPUT;
  }
}

function saveAudioOutput(cfg: AudioOutputConfig) {
  try {
    window.localStorage.setItem(AUDIO_OUT_STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // Ignore
  }
}

function readResumeTime(path: string): number | null {
  try {
    const raw = window.localStorage.getItem(RESUME_STORAGE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, ResumeEntry>;
    const entry = map[path];
    if (!entry || !Number.isFinite(entry.time) || !Number.isFinite(entry.duration)) return null;
    if (entry.time < 5 || (entry.duration > 20 && entry.time > entry.duration - 10)) {
      return null;
    }
    return entry.time;
  } catch {
    return null;
  }
}

function writeResumeTime(path: string, time: number, duration: number) {
  if (!path || !Number.isFinite(time) || !Number.isFinite(duration) || duration < 15) return;
  try {
    const raw = window.localStorage.getItem(RESUME_STORAGE_KEY);
    const map: Record<string, ResumeEntry> = raw ? JSON.parse(raw) : {};
    if (time < 5 || time >= duration - 8) {
      delete map[path];
    } else {
      map[path] = { time, duration, updatedAt: Date.now() };
      const keys = Object.keys(map);
      if (keys.length > 200) {
        keys
          .sort((a, b) => (map[a]?.updatedAt ?? 0) - (map[b]?.updatedAt ?? 0))
          .slice(0, keys.length - 200)
          .forEach((k) => delete map[k]);
      }
    }
    window.localStorage.setItem(RESUME_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

function clearResumeTime(path: string) {
  if (!path) return;
  try {
    const raw = window.localStorage.getItem(RESUME_STORAGE_KEY);
    if (!raw) return;
    const map: Record<string, ResumeEntry> = JSON.parse(raw);
    if (path in map) {
      delete map[path];
      window.localStorage.setItem(RESUME_STORAGE_KEY, JSON.stringify(map));
    }
  } catch {
    // Ignore
  }
}

function createInitialVideoSettings(prefs: PlaybackPreferences): VideoSettingsState {
  return {
    aspect: "auto",
    rotate: 0,
    flipH: false,
    flipV: false,
    eq: { ...DEFAULT_VIDEO_EQ },
    hwdec: prefs.hwdec,
    deinterlace: false,
    audioDelay: 0,
    subDelay: 0,
    subScale: prefs.subScale,
    subPos: prefs.subPos,
  };
}

export function usePlayerController() {
  const initialPrefs = useRef<PlaybackPreferences>(loadPrefs());
  const initialAudioDsp = useRef<AudioDspConfig>(loadAudioDsp());
  const initialAudioOutput = useRef<AudioOutputConfig>(loadAudioOutput());

  const mediaElRef = useRef<HTMLMediaElement | null>(null);
  const idleTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const hudHoveredRef = useRef(false);
  const blobUrlsRef = useRef<string[]>([]);
  const isStreamedRef = useRef(false);
  const streamBaseUrlRef = useRef<string | null>(null);
  const fallbackBaseUrlRef = useRef<string | null>(null);
  const fallbackUsedRef = useRef(false);
  const streamOffsetRef = useRef(0);
  const durationHintRef = useRef<number | null>(null);
  const ffmpegAvailableRef = useRef(true);
  const hasVideoTrackRef = useRef(true);
  const seekSeqRef = useRef(0);
  const playModeRef = useRef<PlayMode>("sequence");
  const basePlanRef = useRef<PlaybackPlan | null>(null);
  const bitmapBurnActiveRef = useRef(false);
  const subtitleReqSeqRef = useRef(0);
  const pendingDroppedSubtitleRef = useRef<string | null>(null);
  const pendingDroppedLyricsRef = useRef<string | null>(null);
  const isPinnedRef = useRef(false);
  const isPipRef = useRef(false);
  const isAudioMiniRef = useRef(false);

  // Dual native backends: libmpv (video) + Rust symphonia/WASAPI (audio)
  const mpvStatusPromiseRef = useRef<Promise<boolean> | null>(null);
  const mpvAvailableRef = useRef(false);
  const useMpvRef = useRef(false);
  const useNativeAudioRef = useRef(false);
  const crossfadeNextLoadRef = useRef(false);
  const activeMediaRef = useRef<MediaItem | null>(null);
  const currentTimeRef = useRef(0);
  const durationRef = useRef(0);
  const volumeRef = useRef(0.85);
  const mutedRef = useRef(false);
  const playbackRateRef = useRef(
    initialPrefs.current.rememberSpeed ? initialPrefs.current.savedSpeed : 1
  );
  const isPlayingRef = useRef(false);
  const lastResumeWriteRef = useRef(0);
  const prefsRef = useRef<PlaybackPreferences>(initialPrefs.current);
  const sleepModeRef = useRef<SleepTimerMode>("off");
  const sleepDeadlineRef = useRef<number | null>(null);

  const [prefs, setPrefs] = useState<PlaybackPreferences>(initialPrefs.current);
  const [mpvAvailable, setMpvAvailable] = useState(false);
  const [isInstallingMpv, setIsInstallingMpv] = useState(false);

  // Rust Native Hi-Fi Audio State
  const [audioDsp, setAudioDsp] = useState<AudioDspConfig>(initialAudioDsp.current);
  const [audioOutput, setAudioOutput] = useState<AudioOutputConfig>(initialAudioOutput.current);
  const [audioDevices, setAudioDevices] = useState<AudioOutputDevice[]>([]);
  const [nativeAudioState, setNativeAudioState] = useState<NativeAudioState | null>(null);
  const [audioSettingsOpen, setAudioSettingsOpen] = useState(false);
  const [sleepMode, setSleepMode] = useState<SleepTimerMode>("off");
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);
  const [isAudioMini, setIsAudioMini] = useState(false);

  const [playlist, setPlaylist] = useState<MediaItem[]>([]);
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [playlistLabel, setPlaylistLabel] = useState<string>("");
  const [playlistOpen, setPlaylistOpen] = useState(false);
  const [videoSettingsOpen, setVideoSettingsOpen] = useState(false);

  const [mediaElement, setMediaElement] = useState<HTMLMediaElement | null>(null);
  const [resolvedSrc, setResolvedSrc] = useState<string | null>(null);
  const [canInstallCodec, setCanInstallCodec] = useState(false);
  const [isInstallingCodec, setIsInstallingCodec] = useState(false);
  const [planReloadNonce, setPlanReloadNonce] = useState(0);

  // Subtitle & Audio track state (both libmpv native & fallback)
  const [mpvAudioTracks, setMpvAudioTracks] = useState<MpvTrack[]>([]);
  const [activeAudioId, setActiveAudioId] = useState<number | null>(null);
  const [mpvSubtitleTracks, setMpvSubtitleTracks] = useState<MpvTrack[]>([]);
  const [activeMpvSubtitleId, setActiveMpvSubtitleId] = useState<number | null>(null);
  const [subtitleTracks, setSubtitleTracks] = useState<SubtitleTrack[]>([]);
  const [activeSubtitleId, setActiveSubtitleId] = useState<string | null>(null);
  const [subtitleCues, setSubtitleCues] = useState<SubtitleCue[]>([]);
  const [subtitleLoading, setSubtitleLoading] = useState(false);
  const [subtitleMenuOpen, setSubtitleMenuOpen] = useState(false);

  // Video live decode metadata & settings
  const [videoSettings, setVideoSettings] = useState<VideoSettingsState>(() =>
    createInitialVideoSettings(initialPrefs.current)
  );
  const [videoMeta, setVideoMeta] = useState<{
    width: number;
    height: number;
    fps: number;
    videoCodec: string | null;
    audioCodec: string | null;
    hwdecCurrent: string | null;
  }>({
    width: 0,
    height: 0,
    fps: 0,
    videoCodec: null,
    audioCodec: null,
    hwdecCurrent: null,
  });
  const [abLoopA, setAbLoopA] = useState<number | null>(null);
  const [abLoopB, setAbLoopB] = useState<number | null>(null);

  const [audioMeta, setAudioMeta] = useState<AudioMetadataPayload | null>(null);
  const [lyricsVisible, setLyricsVisible] = useState(true);
  // Start directly on the unified Pure-White Hand-Drawn Home & Media Library main window
  const [libraryOpen, setLibraryOpen] = useState(true);
  const [recentItems, setRecentItems] = useState<RecentMediaItem[]>(() => loadRecentMedia());
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolumeState] = useState(0.85);
  const [muted, setMuted] = useState(false);
  const [playbackRate, setPlaybackRateState] = useState(
    initialPrefs.current.rememberSpeed ? initialPrefs.current.savedSpeed : 1
  );
  const [playMode, setPlayMode] = useState<PlayMode>("sequence");

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const [isPip, setIsPip] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [hudVisible, setHudVisible] = useState(true);
  const [toast, setToast] = useState<HudToast | null>(null);
  const [centerPulse, setCenterPulse] = useState<{ id: number; kind: "play" | "pause" } | null>(
    null
  );

  const media: MediaItem | null =
    activeIndex >= 0 && activeIndex < playlist.length ? playlist[activeIndex] : null;

  const stage: StageMode = libraryOpen
    ? "library"
    : !media
      ? "sanctuary"
      : media.kind === "video"
        ? "cinema"
        : "soundscape";

  const useMpv = Boolean(
    media &&
      media.kind === "video" &&
      isTauriRuntime() &&
      !media.streamUrl.startsWith("blob:") &&
      mpvAvailable
  );

  const useNativeAudio = Boolean(
    media &&
      media.kind === "audio" &&
      isTauriRuntime() &&
      !media.streamUrl.startsWith("blob:")
  );

  const thumbBaseUrl =
    media && media.kind === "video" && media.streamUrl.includes("/media/")
      ? media.streamUrl.replace("/media/", "/thumb/")
      : null;

  // Keep latest values mirrored in refs for event listeners
  activeMediaRef.current = media;
  useMpvRef.current = useMpv;
  useNativeAudioRef.current = useNativeAudio;
  currentTimeRef.current = currentTime;
  durationRef.current = duration;
  volumeRef.current = volume;
  mutedRef.current = muted;
  playbackRateRef.current = playbackRate;
  isPlayingRef.current = isPlaying;
  prefsRef.current = prefs;
  isPipRef.current = isPip;
  isAudioMiniRef.current = isAudioMini;
  sleepModeRef.current = sleepMode;

  // Probe libmpv + sync saved Rust Hi-Fi audio DSP/output config & enumerate WASAPI devices
  useEffect(() => {
    const promise = mpvGetStatus().then((st) => {
      mpvAvailableRef.current = st.available;
      setMpvAvailable(st.available);
      return st.available;
    });
    mpvStatusPromiseRef.current = promise;

    if (isTauriRuntime()) {
      void audioUpdateDsp(initialAudioDsp.current);
      void audioSetOutputConfig(initialAudioOutput.current);
      void audioListDevices().then(setAudioDevices);
    }
  }, []);

  const showToast = useCallback((label: string, icon?: HudToast["icon"]) => {
    setToast({ id: Date.now(), label, icon });
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 1550);
  }, []);

  const clearIdleTimer = useCallback(() => {
    if (idleTimerRef.current) {
      window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
  }, []);

  const scheduleHudHide = useCallback(() => {
    clearIdleTimer();
    const isImmersive =
      (stage === "cinema" && !isPip) || (stage === "soundscape" && !isAudioMini);
    if (
      !isImmersive ||
      (stage === "cinema" && !isPlaying) ||
      hudHoveredRef.current ||
      playlistOpen ||
      subtitleMenuOpen ||
      videoSettingsOpen ||
      audioSettingsOpen
    ) {
      return;
    }
    idleTimerRef.current = window.setTimeout(() => {
      if (
        !hudHoveredRef.current &&
        !playlistOpen &&
        !subtitleMenuOpen &&
        !videoSettingsOpen &&
        !audioSettingsOpen
      ) {
        setHudVisible(false);
      }
    }, HUD_IDLE_TIMEOUT_MS);
  }, [
    audioSettingsOpen,
    clearIdleTimer,
    isAudioMini,
    isPip,
    isPlaying,
    playlistOpen,
    stage,
    subtitleMenuOpen,
    videoSettingsOpen,
  ]);

  const wakeHud = useCallback(() => {
    const isImmersive =
      (stage === "cinema" && !isPip) || (stage === "soundscape" && !isAudioMini);
    if (!isImmersive) return;
    setHudVisible(true);
    scheduleHudHide();
  }, [isAudioMini, isPip, scheduleHudHide, stage]);

  const setHudHovered = useCallback(
    (hovered: boolean) => {
      hudHoveredRef.current = hovered;
      if (hovered) {
        clearIdleTimer();
        setHudVisible(true);
      } else {
        scheduleHudHide();
      }
    },
    [clearIdleTimer, scheduleHudHide]
  );

  useEffect(() => {
    hudHoveredRef.current = false;
  }, [stage, isPip, isAudioMini]);

  useEffect(() => {
    const isImmersive =
      (stage === "cinema" && !isPip) || (stage === "soundscape" && !isAudioMini);
    if (
      !isImmersive ||
      (stage === "cinema" && !isPlaying) ||
      playlistOpen ||
      subtitleMenuOpen ||
      videoSettingsOpen ||
      audioSettingsOpen
    ) {
      clearIdleTimer();
      setHudVisible(true);
    } else {
      scheduleHudHide();
    }
  }, [
    stage,
    isPip,
    isAudioMini,
    isPlaying,
    playlistOpen,
    subtitleMenuOpen,
    videoSettingsOpen,
    audioSettingsOpen,
    clearIdleTimer,
    scheduleHudHide,
  ]);

  const revokeOldBlobs = useCallback((keepUrls: Set<string>) => {
    const remaining: string[] = [];
    for (const url of blobUrlsRef.current) {
      if (keepUrls.has(url)) {
        remaining.push(url);
      } else {
        URL.revokeObjectURL(url);
      }
    }
    blobUrlsRef.current = remaining;
  }, []);

  const persistCurrentResumeIfNeeded = useCallback(() => {
    const cur = activeMediaRef.current;
    if (!cur || cur.kind !== "video" || !prefsRef.current.resumePlayback) return;
    writeResumeTime(cur.path, currentTimeRef.current, durationRef.current);
  }, []);

  const prepareMediaSwitch = useCallback(
    (nextKind?: MediaItem["kind"], allowCrossfade = false) => {
      persistCurrentResumeIfNeeded();
      void stopActiveTranscode();
      crossfadeNextLoadRef.current = allowCrossfade && nextKind === "audio";

      if (nextKind !== "video") {
        void mpvStop();
        if (isPipRef.current) {
          isPipRef.current = false;
          setIsPip(false);
          void setWindowShellMode("player", isPinnedRef.current);
        }
      }
      if (nextKind !== "audio") {
        void audioStop();
        setAudioSettingsOpen(false);
        setNativeAudioState(null);
        if (isAudioMiniRef.current) {
          isAudioMiniRef.current = false;
          setIsAudioMini(false);
          void setWindowShellMode("player", isPinnedRef.current);
        }
      }

      isStreamedRef.current = false;
      streamBaseUrlRef.current = null;
      fallbackBaseUrlRef.current = null;
      fallbackUsedRef.current = false;
      basePlanRef.current = null;
      bitmapBurnActiveRef.current = false;
      subtitleReqSeqRef.current += 1;
      streamOffsetRef.current = 0;
      durationHintRef.current = null;
      hasVideoTrackRef.current = true;
      setResolvedSrc(null);
      setSubtitleTracks([]);
      setActiveSubtitleId(null);
      setSubtitleCues([]);
      setSubtitleLoading(false);
      setSubtitleMenuOpen(false);
      setMpvAudioTracks([]);
      setActiveAudioId(null);
      setMpvSubtitleTracks([]);
      setActiveMpvSubtitleId(null);
      setAbLoopA(null);
      setAbLoopB(null);
      setVideoMeta({
        width: 0,
        height: 0,
        fps: 0,
        videoCodec: null,
        audioCodec: null,
        hwdecCurrent: null,
      });
      setVideoSettings(createInitialVideoSettings(prefsRef.current));
      if (!prefsRef.current.rememberSpeed) {
        setPlaybackRateState(1);
      }
      setAudioMeta(null);
      setCanInstallCodec(false);
      setErrorMessage(null);
      setCurrentTime(0);
      setDuration(0);
      setBuffered(0);
      setIsLoading(true);
      setIsPlaying(false);
      setHudVisible(true);
    },
    [persistCurrentResumeIfNeeded]
  );

  const applyPlaylistPayload = useCallback(
    (payload: PlaylistPayload) => {
      const nextBlobUrls = payload.items
        .map((item) => item.streamUrl)
        .filter((url) => url.startsWith("blob:"));
      revokeOldBlobs(new Set(nextBlobUrls));
      blobUrlsRef.current = nextBlobUrls;

      const nextActive = payload.items[payload.activeIndex];
      setLibraryOpen(false);
      prepareMediaSwitch(nextActive?.kind, false);

      const keepPip = isPipRef.current && nextActive?.kind === "video";
      const keepMini = isAudioMiniRef.current && nextActive?.kind === "audio";
      if (!keepPip && !keepMini) {
        isPipRef.current = false;
        isAudioMiniRef.current = false;
        setIsPip(false);
        setIsAudioMini(false);
        void setWindowShellMode("player", isPinnedRef.current);
      }
      setPlaylist(payload.items);
      setActiveIndex(payload.activeIndex);
      setPlaylistLabel(payload.sourceLabel);
    },
    [prepareMediaSwitch, revokeOldBlobs]
  );

  // Record active local media into persisted Recent History
  useEffect(() => {
    if (!media || !media.path || media.streamUrl.startsWith("blob:")) return;
    const parentName =
      media.path
        .replace(/[\\/][^\\/]+$/, "")
        .split(/[\\/]/)
        .filter(Boolean)
        .pop() ?? "本地文件";
    const entry: RecentMediaItem = {
      path: media.path,
      title: media.title,
      kind: media.kind,
      extension: media.extension,
      fileSize: media.fileSize,
      playedAt: Date.now(),
      parentName,
    };
    setRecentItems((prev) => {
      const key = media.path.toLowerCase();
      const filtered = prev.filter((item) => item.path.toLowerCase() !== key);
      const next = [entry, ...filtered].slice(0, 60);
      saveRecentMedia(next);
      return next;
    });
  }, [media]);

  const clearRecentItems = useCallback(() => {
    setRecentItems([]);
    saveRecentMedia([]);
    showToast("已清空最近播放记录");
  }, [showToast]);

  const openLibrary = useCallback(async () => {
    setPlaylistOpen(false);
    setVideoSettingsOpen(false);
    setAudioSettingsOpen(false);
    setSubtitleMenuOpen(false);

    if (useMpvRef.current) {
      void mpvSetPaused(true);
      void mpvSetSurfaceVisible(false);
    }
    if (isPipRef.current) {
      isPipRef.current = false;
      setIsPip(false);
    }
    if (isAudioMiniRef.current) {
      isAudioMiniRef.current = false;
      setIsAudioMini(false);
    }

    setLibraryOpen(true);
    await setWindowShellMode("player", isPinnedRef.current);
  }, []);

  const closeLibrary = useCallback(async () => {
    setLibraryOpen(false);
    if (activeMediaRef.current) {
      if (useMpvRef.current) {
        void mpvSetSurfaceVisible(true);
      }
      return;
    }
    await setWindowShellMode("widget", false);
  }, []);

  const playFromLibrary = useCallback(
    async (paths: string[], activePath: string, sourceLabel: string) => {
      try {
        const payload = await libraryOpenPlaylist({
          paths,
          activePath,
          sourceLabel,
        });
        applyPlaylistPayload(payload);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        showToast(msg);
      }
    },
    [applyPlaylistPayload, showToast]
  );

  const restartCurrentFromStart = useCallback(() => {
    if (useMpvRef.current) {
      setCurrentTime(0);
      void mpvSeek(0, true);
      void mpvSetPaused(false);
      return;
    }
    if (useNativeAudioRef.current) {
      setCurrentTime(0);
      void audioSeek(0);
      void audioSetPaused(false);
      return;
    }
    if (isStreamedRef.current && streamBaseUrlRef.current) {
      streamOffsetRef.current = 0;
      setCurrentTime(0);
      setBuffered(0);
      setIsLoading(true);
      setResolvedSrc(`${streamBaseUrlRef.current}&t=0&seq=${++seekSeqRef.current}`);
      return;
    }
    const el = mediaElRef.current;
    if (el) {
      el.currentTime = 0;
      setCurrentTime(0);
      void el.play().catch(() => {});
    }
  }, []);

  const selectPlaylistIndex = useCallback(
    (index: number) => {
      if (index < 0 || index >= playlist.length) return;
      if (index === activeIndex) {
        restartCurrentFromStart();
        return;
      }
      prepareMediaSwitch(playlist[index]?.kind, true);
      setActiveIndex(index);
    },
    [activeIndex, playlist, prepareMediaSwitch, restartCurrentFromStart]
  );

  const pickRandomOtherIndex = useCallback((len: number, current: number) => {
    if (len <= 1) return current;
    let next = current;
    while (next === current) {
      next = Math.floor(Math.random() * len);
    }
    return next;
  }, []);

  const playNext = useCallback(
    (manual = true) => {
      if (playlist.length === 0) return;
      if (playlist.length === 1) {
        if (manual) {
          restartCurrentFromStart();
        }
        return;
      }

      if (playMode === "shuffle") {
        const nextIdx = pickRandomOtherIndex(playlist.length, activeIndex);
        prepareMediaSwitch(playlist[nextIdx]?.kind, true);
        setActiveIndex(nextIdx);
        return;
      }

      const nextIdx = activeIndex + 1;
      if (nextIdx < playlist.length) {
        prepareMediaSwitch(playlist[nextIdx]?.kind, true);
        setActiveIndex(nextIdx);
      } else if (manual) {
        prepareMediaSwitch(playlist[0]?.kind, true);
        setActiveIndex(0);
      } else {
        setIsPlaying(false);
        setHudVisible(true);
      }
    },
    [
      activeIndex,
      pickRandomOtherIndex,
      playMode,
      playlist,
      prepareMediaSwitch,
      restartCurrentFromStart,
    ]
  );

  const playPrevious = useCallback(() => {
    if (playlist.length === 0) return;
    if (playlist.length === 1) {
      restartCurrentFromStart();
      return;
    }

    if (playMode === "shuffle") {
      const prevIdx = pickRandomOtherIndex(playlist.length, activeIndex);
      prepareMediaSwitch(playlist[prevIdx]?.kind, true);
      setActiveIndex(prevIdx);
      return;
    }

    const prevIdx = (activeIndex - 1 + playlist.length) % playlist.length;
    prepareMediaSwitch(playlist[prevIdx]?.kind, true);
    setActiveIndex(prevIdx);
  }, [
    activeIndex,
    pickRandomOtherIndex,
    playMode,
    playlist,
    prepareMediaSwitch,
    restartCurrentFromStart,
  ]);

  const playNextRef = useRef(playNext);
  useEffect(() => {
    playNextRef.current = playNext;
  }, [playNext]);

  const returnToSanctuary = useCallback(async () => {
    persistCurrentResumeIfNeeded();
    void stopActiveTranscode();
    await mpvStop();
    await audioStop();
    const el = mediaElRef.current;
    if (el) {
      el.pause();
    }
    if (isFullscreen) {
      const next = await setWindowFullscreen(false);
      setIsFullscreen(next.fullscreen);
      setIsMaximized(next.maximized);
    }
    revokeOldBlobs(new Set());
    isStreamedRef.current = false;
    streamBaseUrlRef.current = null;
    fallbackBaseUrlRef.current = null;
    fallbackUsedRef.current = false;
    basePlanRef.current = null;
    bitmapBurnActiveRef.current = false;
    subtitleReqSeqRef.current += 1;
    streamOffsetRef.current = 0;
    durationHintRef.current = null;
    isPipRef.current = false;
    isAudioMiniRef.current = false;
    setIsPip(false);
    setIsAudioMini(false);
    setResolvedSrc(null);
    setSubtitleTracks([]);
    setActiveSubtitleId(null);
    setSubtitleCues([]);
    setSubtitleLoading(false);
    setSubtitleMenuOpen(false);
    setVideoSettingsOpen(false);
    setAudioSettingsOpen(false);
    setNativeAudioState(null);
    setSleepMode("off");
    setSleepRemainingSec(null);
    sleepDeadlineRef.current = null;
    setMpvAudioTracks([]);
    setActiveAudioId(null);
    setMpvSubtitleTracks([]);
    setActiveMpvSubtitleId(null);
    setAbLoopA(null);
    setAbLoopB(null);
    setAudioMeta(null);
    setLibraryOpen(false);
    setCanInstallCodec(false);
    setPlaylist([]);
    setActiveIndex(-1);
    setPlaylistLabel("");
    setPlaylistOpen(false);
    setIsPlaying(false);
    setIsLoading(false);
    setCurrentTime(0);
    setDuration(0);
    setBuffered(0);
    setErrorMessage(null);
    setHudVisible(true);
    setIsFullscreen(false);
    setIsMaximized(false);
    await setWindowShellMode("widget", false);
  }, [isFullscreen, persistCurrentResumeIfNeeded, revokeOldBlobs]);

  const returnToSanctuaryRef = useRef(returnToSanctuary);
  useEffect(() => {
    returnToSanctuaryRef.current = returnToSanctuary;
  }, [returnToSanctuary]);

  // Subscribe to libmpv native video events
  useEffect(() => {
    let cleanup: (() => void) | undefined;
    void subscribeMpvEvents({
      onState: (snap) => {
        if (!useMpvRef.current) return;
        setCurrentTime(snap.currentTime);
        if (snap.duration > 0) {
          setDuration(snap.duration);
        }
        setBuffered(snap.buffered);
        setIsPlaying(!snap.paused && !snap.eofReached);
        setIsLoading(snap.loading);
        setAbLoopA(snap.abLoopA);
        setAbLoopB(snap.abLoopB);
        setMpvAudioTracks(snap.audioTracks);
        setActiveAudioId(snap.activeAudioId);
        setMpvSubtitleTracks(snap.subtitleTracks);
        setActiveMpvSubtitleId(snap.subVisible ? snap.activeSubtitleId : null);
        setVideoMeta({
          width: snap.videoWidth,
          height: snap.videoHeight,
          fps: snap.fps,
          videoCodec: snap.videoCodec,
          audioCodec: snap.audioCodec,
          hwdecCurrent: snap.hwdecCurrent,
        });

        const now = Date.now();
        const cur = activeMediaRef.current;
        if (
          cur &&
          cur.kind === "video" &&
          prefsRef.current.resumePlayback &&
          snap.duration > 15 &&
          now - lastResumeWriteRef.current >= 3000
        ) {
          lastResumeWriteRef.current = now;
          writeResumeTime(cur.path, snap.currentTime, snap.duration);
        }
      },
      onEof: () => {
        if (!useMpvRef.current) return;
        const cur = activeMediaRef.current;
        if (cur) clearResumeTime(cur.path);

        if (
          playModeRef.current === "loop-one" ||
          prefsRef.current.onEndBehavior === "loop"
        ) {
          void mpvSeek(0, true);
          void mpvSetPaused(false);
          return;
        }
        if (prefsRef.current.onEndBehavior === "widget") {
          void returnToSanctuaryRef.current();
          return;
        }
        playNextRef.current(false);
      },
      onError: (msg) => {
        if (!useMpvRef.current) return;
        setIsLoading(false);
        setIsPlaying(false);
        setErrorMessage(msg);
      },
    }).then((fn) => {
      cleanup = fn;
    });
    return () => {
      cleanup?.();
    };
  }, []);

  // Subscribe to Rust Native Hi-Fi Audio events
  useEffect(() => {
    let cleanup: (() => void) | undefined;
    void subscribeNativeAudioEvents({
      onState: (snap) => {
        if (!useNativeAudioRef.current) return;
        setNativeAudioState(snap);
        setCurrentTime(snap.currentTime);
        if (snap.duration > 0) {
          setDuration(snap.duration);
          setBuffered(snap.duration);
        }
        setIsPlaying(snap.active && !snap.paused);
        setIsLoading(snap.loading);
      },
      onEof: () => {
        if (!useNativeAudioRef.current) return;
        if (sleepModeRef.current === "track-end") {
          setSleepMode("off");
          setSleepRemainingSec(null);
          sleepDeadlineRef.current = null;
          setIsPlaying(false);
          showToast("睡眠定时 · 播完已暂停", "timer");
          return;
        }
        if (playModeRef.current === "loop-one") {
          void audioSeek(0);
          void audioSetPaused(false);
          return;
        }
        playNextRef.current(false);
      },
      onError: (msg) => {
        if (!useNativeAudioRef.current) return;
        setIsLoading(false);
        setIsPlaying(false);
        setErrorMessage(msg);
      },
    }).then((fn) => {
      cleanup = fn;
    });
    return () => {
      cleanup?.();
    };
  }, [showToast]);

  // Sleep Timer countdown with 5-second gentle fade-out
  useEffect(() => {
    if (sleepMode === "off" || sleepMode === "track-end") {
      setSleepRemainingSec(null);
      return;
    }
    const timer = window.setInterval(() => {
      const deadline = sleepDeadlineRef.current;
      if (!deadline) return;
      const remainMs = deadline - Date.now();
      const remainSec = Math.max(0, Math.ceil(remainMs / 1000));
      setSleepRemainingSec(remainSec);

      if (remainSec > 0 && remainSec <= 5 && useNativeAudioRef.current && isPlayingRef.current) {
        const factor = remainSec / 5;
        void audioSetVolume(volumeRef.current * factor);
      }

      if (remainMs <= 0) {
        sleepDeadlineRef.current = null;
        setSleepMode("off");
        setSleepRemainingSec(null);
        if (useNativeAudioRef.current) {
          void audioSetPaused(true);
          void audioSetVolume(volumeRef.current);
        } else if (mediaElRef.current) {
          mediaElRef.current.pause();
        }
        showToast("睡眠定时已到，已轻柔暂停", "timer");
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [sleepMode, showToast]);

  const openFilePicker = useCallback(
    async (filter: MediaPickerFilter = "all") => {
      try {
        const payload = await openMediaFileDialog(filter);
        if (payload) {
          applyPlaylistPayload(payload);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setErrorMessage(msg);
        showToast(msg);
      }
    },
    [applyPlaylistPayload, showToast]
  );

  const restoreBaseStreamAtCurrentTime = useCallback(() => {
    const plan = basePlanRef.current;
    const el = mediaElRef.current;
    if (!plan || !bitmapBurnActiveRef.current) return;

    const currentLogical = el
      ? isStreamedRef.current
        ? streamOffsetRef.current + el.currentTime
        : el.currentTime
      : streamOffsetRef.current;

    bitmapBurnActiveRef.current = false;
    isStreamedRef.current = plan.isStreamed;
    streamBaseUrlRef.current = plan.streamBaseUrl;

    if (plan.isStreamed && plan.streamBaseUrl) {
      streamOffsetRef.current = currentLogical;
      setIsLoading(true);
      setResolvedSrc(
        `${plan.streamBaseUrl}&t=${currentLogical.toFixed(2)}&seq=${++seekSeqRef.current}`
      );
    } else {
      streamOffsetRef.current = 0;
      setIsLoading(true);
      setResolvedSrc(plan.streamUrl);
      if (currentLogical > 0.2) {
        window.setTimeout(() => {
          const targetEl = mediaElRef.current;
          if (targetEl && Number.isFinite(targetEl.duration) && targetEl.duration > currentLogical) {
            targetEl.currentTime = currentLogical;
          }
        }, 250);
      }
    }
  }, []);

  const activateSubtitleTrack = useCallback(
    async (
      targetMediaId: string,
      track: SubtitleTrack | null,
      withToast = true
    ) => {
      const reqSeq = ++subtitleReqSeqRef.current;
      setSubtitleMenuOpen(false);

      if (!track) {
        setActiveSubtitleId(null);
        setSubtitleCues([]);
        setSubtitleLoading(false);
        restoreBaseStreamAtCurrentTime();
        if (withToast) {
          showToast("字幕已关闭", "subtitle");
        }
        return;
      }

      if (!track.isText) {
        if (track.streamIndex === null) return;
        setSubtitleCues([]);
        setSubtitleLoading(false);
        setActiveSubtitleId(track.id);
        try {
          const burnBase = await getBitmapSubtitleStreamBase(targetMediaId, track.streamIndex);
          if (subtitleReqSeqRef.current !== reqSeq) return;
          const el = mediaElRef.current;
          const currentLogical = el
            ? isStreamedRef.current
              ? streamOffsetRef.current + el.currentTime
              : el.currentTime
            : streamOffsetRef.current;
          bitmapBurnActiveRef.current = true;
          isStreamedRef.current = true;
          streamBaseUrlRef.current = burnBase;
          streamOffsetRef.current = currentLogical;
          setIsLoading(true);
          setResolvedSrc(`${burnBase}&t=${currentLogical.toFixed(2)}&seq=${++seekSeqRef.current}`);
          if (withToast) {
            showToast(`字幕 · ${track.label}`, "subtitle");
          }
        } catch (err) {
          if (subtitleReqSeqRef.current !== reqSeq) return;
          const msg = err instanceof Error ? err.message : String(err);
          showToast(msg, "subtitle");
        }
        return;
      }

      if (bitmapBurnActiveRef.current) {
        restoreBaseStreamAtCurrentTime();
      }

      setActiveSubtitleId(track.id);
      setSubtitleLoading(true);
      try {
        const cues = await loadSubtitleCues(targetMediaId, track);
        if (subtitleReqSeqRef.current !== reqSeq) return;
        setSubtitleCues(cues);
        setSubtitleLoading(false);
        if (withToast) {
          showToast(`字幕 · ${track.label}`, "subtitle");
        }
      } catch (err) {
        if (subtitleReqSeqRef.current !== reqSeq) return;
        setSubtitleLoading(false);
        setSubtitleCues([]);
        setActiveSubtitleId(null);
        if (withToast) {
          const msg = err instanceof Error ? err.message : String(err);
          showToast(msg, "subtitle");
        }
      }
    },
    [restoreBaseStreamAtCurrentTime, showToast]
  );

  const attachExternalSubtitlePath = useCallback(
    async (subPath: string, withToast = true) => {
      if (!media || media.kind !== "video") {
        showToast("请先打开视频，再加载字幕文件", "subtitle");
        return;
      }
      if (useMpvRef.current) {
        try {
          await mpvAddSubtitleFile(subPath);
          if (withToast) {
            const name = subPath.split(/[\\/]/).pop() ?? "外挂字幕";
            showToast(`字幕 · ${name}`, "subtitle");
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          showToast(msg, "subtitle");
        }
        return;
      }
      try {
        const track = await inspectExternalSubtitle(subPath);
        setSubtitleTracks((prev) => {
          const existing = prev.find((t) => t.filePath === track.filePath);
          if (existing) return prev;
          return [track, ...prev];
        });
        await activateSubtitleTrack(media.id, track, withToast);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        showToast(msg, "subtitle");
      }
    },
    [activateSubtitleTrack, media, showToast]
  );

  const attachExternalLyricsPath = useCallback(
    async (lrcPath: string, withToast = true) => {
      if (!media || media.kind !== "audio") {
        showToast("请先打开音频，再拖入 .lrc 歌词文件", "lyrics");
        return;
      }
      try {
        const loaded = await loadExternalLyrics(lrcPath);
        setAudioMeta((prev) => ({
          artist: prev?.artist ?? null,
          album: prev?.album ?? null,
          coverUrl: prev?.coverUrl ?? null,
          lyrics: loaded.lines,
          lyricsSynced: loaded.synced,
          lyricsSource: "lrc",
        }));
        setLyricsVisible(true);
        if (withToast) {
          showToast(`已加载歌词 · ${loaded.label}`, "lyrics");
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        showToast(msg, "lyrics");
      }
    },
    [media, showToast]
  );

  const openLocalPaths = useCallback(
    async (filePaths: string[]) => {
      const subPaths = filePaths.filter(isSubtitleFilePath);
      const lrcPaths = filePaths.filter(isLyricsFilePath);
      const mediaPaths = filePaths.filter((p) => !isSubtitleFilePath(p) && !isLyricsFilePath(p));

      if (mediaPaths.length === 0 && subPaths.length > 0) {
        await attachExternalSubtitlePath(subPaths[0], true);
        return;
      }

      if (mediaPaths.length === 0 && lrcPaths.length > 0) {
        await attachExternalLyricsPath(lrcPaths[0], true);
        return;
      }

      if (subPaths.length > 0) {
        pendingDroppedSubtitleRef.current = subPaths[0];
      }
      if (lrcPaths.length > 0) {
        pendingDroppedLyricsRef.current = lrcPaths[0];
      }

      try {
        const payload = await openLocalMediaPaths(mediaPaths.length > 0 ? mediaPaths : filePaths);
        applyPlaylistPayload(payload);
      } catch (err) {
        pendingDroppedSubtitleRef.current = null;
        pendingDroppedLyricsRef.current = null;
        const msg = err instanceof Error ? err.message : String(err);
        setErrorMessage(msg);
        showToast(msg);
      }
    },
    [applyPlaylistPayload, attachExternalLyricsPath, attachExternalSubtitlePath, showToast]
  );

  const openBrowserFiles = useCallback(
    (files: FileList | File[]) => {
      const payload = createPlaylistFromBrowserFiles(files);
      if (!payload) {
        const msg = "暂不支持该文件格式，请拖入常见视频或音频文件";
        setErrorMessage(msg);
        showToast(msg);
        return;
      }
      applyPlaylistPayload(payload);
    },
    [applyPlaylistPayload, showToast]
  );

  const bindMediaElement = useCallback((el: HTMLMediaElement | null) => {
    mediaElRef.current = el;
    setMediaElement(el);
  }, []);

  useEffect(() => {
    playModeRef.current = playMode;
  }, [playMode]);

  // Load active media: libmpv (video) | Rust symphonia+WASAPI (audio) | WebView2 fallback
  useEffect(() => {
    if (!media) {
      setResolvedSrc(null);
      return;
    }

    let cancelled = false;
    streamOffsetRef.current = 0;
    fallbackUsedRef.current = false;
    setCanInstallCodec(false);
    setErrorMessage(null);
    setIsLoading(true);

    if (!isTauriRuntime() || media.streamUrl.startsWith("blob:")) {
      isStreamedRef.current = false;
      streamBaseUrlRef.current = null;
      fallbackBaseUrlRef.current = null;
      durationHintRef.current = null;
      ffmpegAvailableRef.current = false;
      hasVideoTrackRef.current = media.kind === "video";
      setResolvedSrc(media.streamUrl);
      return;
    }

    const startPlayback = async () => {
      // Path 1: Rust Native Hi-Fi Audio (symphonia + WASAPI Shared/Exclusive)
      if (media.kind === "audio") {
        useMpvRef.current = false;
        useNativeAudioRef.current = true;
        void mpvStop();
        setResolvedSrc(null);

        const useXf = crossfadeNextLoadRef.current;
        crossfadeNextLoadRef.current = false;

        // Fetch cover art & synced .lrc/embedded lyrics in parallel, auto-searching online if missing
        void getAudioMetadata(media.id)
          .then(async (meta) => {
            if (cancelled) return;
            let nextMeta = meta;
            const pendingLrc = pendingDroppedLyricsRef.current;
            pendingDroppedLyricsRef.current = null;
            if (pendingLrc) {
              try {
                const loaded = await loadExternalLyrics(pendingLrc);
                if (!cancelled) {
                  nextMeta = {
                    ...meta,
                    lyrics: loaded.lines,
                    lyricsSynced: loaded.synced,
                    lyricsSource: "lrc",
                  };
                }
              } catch {
                // Ignore malformed dropped lyrics
              }
            }
            if (cancelled) return;
            setAudioMeta(nextMeta);

            if (nextMeta.lyrics.length === 0 && prefsRef.current.autoOnlineLyrics) {
              // Silently fetch and cache synced lyrics in the background — never expose search chrome
              void lyricsAutoFetch({
                mediaPath: media.path,
                title: media.title,
                artist: nextMeta.artist,
                album: nextMeta.album,
                duration: durationRef.current > 0 ? durationRef.current : null,
              })
                .then((online) => {
                  if (!cancelled && online && online.lines.length > 0) {
                    setAudioMeta((prev) => ({
                      artist: prev?.artist ?? (online.matchedArtist || null),
                      album: prev?.album ?? null,
                      coverUrl: prev?.coverUrl ?? null,
                      lyrics: online.lines,
                      lyricsSynced: online.synced,
                      lyricsSource: online.source,
                    }));
                  }
                })
                .catch(() => {
                  // Silently ignore offline/unmatched tracks
                });
            }
          })
          .catch(() => {
            if (!cancelled) {
              setAudioMeta(null);
            }
          });

        try {
          await audioLoadFile({
            path: media.path,
            volume: volumeRef.current,
            muted: mutedRef.current,
            speed: Math.min(2, Math.max(0.5, playbackRateRef.current)),
            crossfade: useXf,
          });
        } catch (err) {
          if (cancelled) return;
          const msg = err instanceof Error ? err.message : String(err);
          setIsLoading(false);
          setErrorMessage(msg);
        }
        return;
      }

      // Path 2: Native libmpv Video
      useNativeAudioRef.current = false;
      void audioStop();

      let mpvReady = mpvAvailableRef.current;
      if (!mpvReady && mpvStatusPromiseRef.current) {
        mpvReady = await mpvStatusPromiseRef.current;
      }
      if (cancelled) return;

      if (mpvReady) {
        useMpvRef.current = true;
        setResolvedSrc(null);

        const resumeAt = prefsRef.current.resumePlayback
          ? readResumeTime(media.path)
          : null;

        try {
          await mpvLoadFile({
            path: media.path,
            startTime: resumeAt,
            volume: Math.round(volumeRef.current * 100),
            muted: mutedRef.current,
            speed: playbackRateRef.current,
            hwdec: prefsRef.current.hwdec,
          });
          if (cancelled) return;

          void mpvSetAspectMode("auto");
          void mpvSetRotate(0);
          void mpvSetFlip(false, false);
          void mpvSetVideoEq(DEFAULT_VIDEO_EQ);
          void mpvSetAudioDelay(0);
          void mpvSetSubtitleDelay(0);
          void mpvSetSubtitleScale(prefsRef.current.subScale);
          void mpvSetSubtitlePos(prefsRef.current.subPos);

          if (resumeAt && resumeAt > 5) {
            showToast(`已从 ${formatTime(resumeAt)} 续播`, "play");
          }

          const pendingSub = pendingDroppedSubtitleRef.current;
          pendingDroppedSubtitleRef.current = null;
          if (pendingSub) {
            window.setTimeout(() => {
              if (!cancelled) {
                void mpvAddSubtitleFile(pendingSub);
              }
            }, 260);
          }
        } catch (err) {
          if (cancelled) return;
          const msg = err instanceof Error ? err.message : String(err);
          setIsLoading(false);
          setErrorMessage(msg);
        }
        return;
      }

      // Path 3: Fallback WebView2 + FFmpeg video engine (if libmpv-2.dll is missing)
      useMpvRef.current = false;
      void mpvStop();
      setResolvedSrc(null);

      try {
        const plan = await prepareMediaPlayback(media.id);
        if (cancelled) return;
        basePlanRef.current = plan;
        bitmapBurnActiveRef.current = false;
        isStreamedRef.current = plan.isStreamed;
        streamBaseUrlRef.current = plan.streamBaseUrl;
        fallbackBaseUrlRef.current = plan.fallbackBaseUrl;
        durationHintRef.current = plan.durationHint;
        ffmpegAvailableRef.current = plan.ffmpegAvailable;
        hasVideoTrackRef.current = !plan.ffmpegAvailable || plan.videoCodec !== null;

        if (plan.durationHint && plan.durationHint > 0) {
          setDuration(plan.durationHint);
        }
        setResolvedSrc(plan.streamUrl);

        let tracks = plan.subtitleTracks;
        let autoTrack: SubtitleTrack | null = null;
        const pendingSub = pendingDroppedSubtitleRef.current;
        pendingDroppedSubtitleRef.current = null;
        if (pendingSub) {
          try {
            const droppedTrack = await inspectExternalSubtitle(pendingSub);
            if (!cancelled) {
              if (!tracks.some((t) => t.filePath === droppedTrack.filePath)) {
                tracks = [droppedTrack, ...tracks];
              }
              autoTrack = droppedTrack;
            }
          } catch {
            // Ignore malformed dropped subtitle
          }
        }
        if (cancelled) return;
        setSubtitleTracks(tracks);
        if (!autoTrack && plan.defaultSubtitleId) {
          autoTrack = tracks.find((t) => t.id === plan.defaultSubtitleId) ?? null;
        }
        if (autoTrack && autoTrack.isText) {
          void activateSubtitleTrack(media.id, autoTrack, false);
        }
      } catch {
        if (cancelled) return;
        basePlanRef.current = null;
        bitmapBurnActiveRef.current = false;
        isStreamedRef.current = false;
        streamBaseUrlRef.current = null;
        fallbackBaseUrlRef.current = null;
        durationHintRef.current = null;
        ffmpegAvailableRef.current = false;
        hasVideoTrackRef.current = true;
        setSubtitleTracks([]);
        setResolvedSrc(media.streamUrl);
      }
    };

    void startPlayback();

    return () => {
      cancelled = true;
    };
  }, [activateSubtitleTrack, media, mpvAvailable, planReloadNonce, showToast]);

  // Sync HTML5 element properties only when running on HTML5 fallback
  useEffect(() => {
    if (!mediaElement || useMpv || useNativeAudio) return;
    mediaElement.volume = Math.min(1, volume);
    mediaElement.muted = muted;
    mediaElement.playbackRate = playbackRate;
    mediaElement.loop =
      (playMode === "loop-one" || prefs.onEndBehavior === "loop") && !isStreamedRef.current;
  }, [
    mediaElement,
    volume,
    muted,
    playbackRate,
    playMode,
    prefs.onEndBehavior,
    resolvedSrc,
    useMpv,
    useNativeAudio,
  ]);

  // Attach DOM events only for HTML5 fallback mode
  useEffect(() => {
    const el = mediaElement;
    if (!el || !media || useMpv || useNativeAudio) return;

    const getLogicalDuration = () => {
      const hint = durationHintRef.current;
      if (isStreamedRef.current && hint && hint > 0) return hint;
      if (Number.isFinite(el.duration) && el.duration > 0) return el.duration;
      return hint && hint > 0 ? hint : 0;
    };

    const getLogicalTime = () => {
      const raw = isStreamedRef.current ? streamOffsetRef.current + el.currentTime : el.currentTime;
      const total = getLogicalDuration();
      return total > 0 ? Math.min(total, raw) : raw;
    };

    const syncDuration = () => {
      const total = getLogicalDuration();
      if (total > 0) setDuration(total);
    };

    const syncBuffered = () => {
      if (el.buffered.length > 0) {
        const rawEnd = el.buffered.end(el.buffered.length - 1);
        const logicalEnd = isStreamedRef.current ? streamOffsetRef.current + rawEnd : rawEnd;
        const total = getLogicalDuration();
        setBuffered(total > 0 ? Math.min(total, logicalEnd) : logicalEnd);
      }
    };

    const tryAutoFallback = (): boolean => {
      if (fallbackUsedRef.current || !fallbackBaseUrlRef.current) return false;
      fallbackUsedRef.current = true;
      const fallbackBase = fallbackBaseUrlRef.current;
      isStreamedRef.current = true;
      streamBaseUrlRef.current = fallbackBase;
      const resumeAt = streamOffsetRef.current;
      const nextSrc =
        resumeAt > 0.05
          ? `${fallbackBase}&t=${resumeAt.toFixed(2)}&seq=${++seekSeqRef.current}`
          : `${fallbackBase}&seq=${++seekSeqRef.current}`;
      setErrorMessage(null);
      setCanInstallCodec(false);
      setIsLoading(true);
      setResolvedSrc(nextSrc);
      showToast("已自动启用兼容解码");
      return true;
    };

    const checkVideoFramesValid = () => {
      if (
        media.kind === "video" &&
        hasVideoTrackRef.current &&
        el instanceof HTMLVideoElement &&
        el.readyState >= 2 &&
        el.videoWidth === 0 &&
        el.videoHeight === 0
      ) {
        if (!tryAutoFallback() && !ffmpegAvailableRef.current && isTauriRuntime()) {
          el.pause();
          setIsLoading(false);
          setIsPlaying(false);
          setCanInstallCodec(true);
          setErrorMessage(
            "检测到视频画面无法直接解码，点击下方按钮一键安装解码组件即可正常播放"
          );
        }
      }
    };

    const onLoadedMetadata = () => {
      syncDuration();
      syncBuffered();
      setCurrentTime(getLogicalTime());
      setIsLoading(false);
      el.play().catch(() => setIsPlaying(false));
    };
    const onLoadedData = () => {
      syncDuration();
      setIsLoading(false);
      checkVideoFramesValid();
    };
    const onCanPlay = () => {
      syncDuration();
      setIsLoading(false);
    };
    const onWaiting = () => setIsLoading(true);
    const onPlaying = () => {
      syncDuration();
      setIsLoading(false);
      setIsPlaying(true);
      checkVideoFramesValid();
    };
    const onPlay = () => setIsPlaying(true);
    const onPause = () => {
      setIsPlaying(false);
      setCurrentTime(getLogicalTime());
    };
    const onEnded = () => {
      if (
        isStreamedRef.current &&
        (playModeRef.current === "loop-one" || prefsRef.current.onEndBehavior === "loop")
      ) {
        restartCurrentFromStart();
        return;
      }
      if (el.loop) return;
      if (prefsRef.current.onEndBehavior === "widget") {
        void returnToSanctuaryRef.current();
        return;
      }
      const total = getLogicalDuration();
      setCurrentTime(total > 0 ? total : getLogicalTime());
      playNextRef.current(false);
    };
    const onTimeUpdate = () => setCurrentTime(getLogicalTime());
    const onSeeked = () => setCurrentTime(getLogicalTime());
    const onDurationChange = () => syncDuration();
    const onProgress = () => syncBuffered();
    const onError = () => {
      if (!el.getAttribute("src")) return;
      if (tryAutoFallback()) return;
      setIsLoading(false);
      setIsPlaying(false);
      if (!ffmpegAvailableRef.current && isTauriRuntime()) {
        setCanInstallCodec(true);
        setErrorMessage("当前媒体格式需要万能解码组件支持，点击下方按钮即可自动安装并立即播放");
      } else {
        setCanInstallCodec(false);
        setErrorMessage("无法解码该媒体文件，文件可能已损坏或编码不受支持");
      }
    };

    el.addEventListener("loadedmetadata", onLoadedMetadata);
    el.addEventListener("loadeddata", onLoadedData);
    el.addEventListener("canplay", onCanPlay);
    el.addEventListener("waiting", onWaiting);
    el.addEventListener("playing", onPlaying);
    el.addEventListener("play", onPlay);
    el.addEventListener("pause", onPause);
    el.addEventListener("ended", onEnded);
    el.addEventListener("timeupdate", onTimeUpdate);
    el.addEventListener("seeked", onSeeked);
    el.addEventListener("durationchange", onDurationChange);
    el.addEventListener("progress", onProgress);
    el.addEventListener("error", onError);

    if (resolvedSrc && el.readyState >= 1) {
      onLoadedMetadata();
    }

    return () => {
      el.removeEventListener("loadedmetadata", onLoadedMetadata);
      el.removeEventListener("loadeddata", onLoadedData);
      el.removeEventListener("canplay", onCanPlay);
      el.removeEventListener("waiting", onWaiting);
      el.removeEventListener("playing", onPlaying);
      el.removeEventListener("play", onPlay);
      el.removeEventListener("pause", onPause);
      el.removeEventListener("ended", onEnded);
      el.removeEventListener("timeupdate", onTimeUpdate);
      el.removeEventListener("seeked", onSeeked);
      el.removeEventListener("durationchange", onDurationChange);
      el.removeEventListener("progress", onProgress);
      el.removeEventListener("error", onError);
    };
  }, [mediaElement, media, resolvedSrc, restartCurrentFromStart, showToast, useMpv, useNativeAudio]);

  // Smooth 60fps playhead sync for HTML5 fallback
  useEffect(() => {
    if (!mediaElement || !isPlaying || useMpv || useNativeAudio) return;
    let rafId = 0;

    const tick = () => {
      const hint = durationHintRef.current;
      const total =
        isStreamedRef.current && hint && hint > 0
          ? hint
          : Number.isFinite(mediaElement.duration) && mediaElement.duration > 0
            ? mediaElement.duration
            : hint && hint > 0
              ? hint
              : 0;
      const raw = isStreamedRef.current
        ? streamOffsetRef.current + mediaElement.currentTime
        : mediaElement.currentTime;
      setCurrentTime(total > 0 ? Math.min(total, raw) : raw);
      if (total > 0) setDuration((prev) => (prev === total ? prev : total));
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [mediaElement, isPlaying, useMpv, useNativeAudio]);

  const togglePlay = useCallback(
    (withCenterPulse = false) => {
      if (!media) return;
      wakeHud();

      if (useNativeAudioRef.current) {
        const nextPaused = isPlayingRef.current;
        if (
          !nextPaused &&
          durationRef.current > 0 &&
          currentTimeRef.current >= durationRef.current - 0.25
        ) {
          void audioSeek(0);
        }
        void audioSetPaused(nextPaused);
        return;
      }

      if (useMpvRef.current) {
        const nextPaused = isPlayingRef.current;
        if (
          !nextPaused &&
          durationRef.current > 0 &&
          currentTimeRef.current >= durationRef.current - 0.25
        ) {
          void mpvSeek(0, true);
        }
        void mpvSetPaused(nextPaused);
        if (nextPaused) {
          persistCurrentResumeIfNeeded();
        }
        if (withCenterPulse) {
          setCenterPulse({ id: Date.now(), kind: nextPaused ? "pause" : "play" });
        }
        return;
      }

      const el = mediaElRef.current;
      if (!el) return;
      if (el.paused) {
        el.play().catch(() => {});
        if (withCenterPulse) {
          setCenterPulse({ id: Date.now(), kind: "play" });
        }
      } else {
        el.pause();
        if (withCenterPulse) {
          setCenterPulse({ id: Date.now(), kind: "pause" });
        }
      }
    },
    [media, persistCurrentResumeIfNeeded, wakeHud]
  );

  const seekTo = useCallback(
    (targetTime: number, commit = true) => {
      if (!media) return;

      if (useNativeAudioRef.current) {
        const maxDuration = durationRef.current;
        if (maxDuration <= 0) return;
        const clamped = Math.max(0, Math.min(maxDuration, targetTime));
        setCurrentTime(clamped);
        if (commit) {
          void audioSeek(clamped);
        }
        return;
      }

      if (useMpvRef.current) {
        const maxDuration = durationRef.current;
        if (maxDuration <= 0) return;
        const clamped = Math.max(0, Math.min(maxDuration, targetTime));
        setCurrentTime(clamped);
        void mpvSeek(clamped, commit);
        wakeHud();
        return;
      }

      const el = mediaElRef.current;
      if (!el) return;
      const hint = durationHintRef.current;
      const maxDuration =
        isStreamedRef.current && hint && hint > 0
          ? hint
          : Number.isFinite(el.duration) && el.duration > 0
            ? el.duration
            : duration;
      if (maxDuration <= 0) return;
      const clamped = Math.max(0, Math.min(maxDuration, targetTime));

      if (isStreamedRef.current) {
        setCurrentTime(clamped);
        if (commit && streamBaseUrlRef.current) {
          streamOffsetRef.current = clamped;
          setBuffered(clamped);
          setIsLoading(true);
          setResolvedSrc(
            `${streamBaseUrlRef.current}&t=${clamped.toFixed(2)}&seq=${++seekSeqRef.current}`
          );
        }
        wakeHud();
        return;
      }

      el.currentTime = clamped;
      setCurrentTime(clamped);
      wakeHud();
    },
    [duration, media, wakeHud]
  );

  const seekBy = useCallback(
    (deltaSeconds: number) => {
      if (!media) return;
      if (useMpvRef.current || useNativeAudioRef.current) {
        seekTo(currentTimeRef.current + deltaSeconds, true);
        const label = deltaSeconds > 0 ? `+${deltaSeconds}s` : `${deltaSeconds}s`;
        showToast(label, deltaSeconds > 0 ? "seek-forward" : "seek-back");
        return;
      }
      const el = mediaElRef.current;
      if (!el) return;
      const baseTime = isStreamedRef.current
        ? streamOffsetRef.current + el.currentTime
        : el.currentTime;
      seekTo(baseTime + deltaSeconds, true);
      const label = deltaSeconds > 0 ? `+${deltaSeconds}s` : `${deltaSeconds}s`;
      showToast(label, deltaSeconds > 0 ? "seek-forward" : "seek-back");
    },
    [media, seekTo, showToast]
  );

  const installCodecAndRetry = useCallback(async () => {
    if (isInstallingCodec) return;
    setIsInstallingCodec(true);
    setErrorMessage("正在自动下载并安装万能解码组件（FFmpeg），请稍候…");
    try {
      await installCodecEngine();
      ffmpegAvailableRef.current = true;
      setCanInstallCodec(false);
      setErrorMessage(null);
      showToast("解码组件安装完成");
      setPlanReloadNonce((n) => n + 1);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMessage(msg);
    } finally {
      setIsInstallingCodec(false);
    }
  }, [isInstallingCodec, showToast]);

  const installMpvAndSwitch = useCallback(async () => {
    if (isInstallingMpv) return;
    setIsInstallingMpv(true);
    showToast("正在下载 libmpv 原生硬解内核…", "settings");
    try {
      const st = await mpvInstallEngine();
      mpvAvailableRef.current = st.available;
      setMpvAvailable(st.available);
      if (st.available) {
        showToast("libmpv 原生硬解内核已就绪", "settings");
        setPlanReloadNonce((n) => n + 1);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(msg, "settings");
    } finally {
      setIsInstallingMpv(false);
    }
  }, [isInstallingMpv, showToast]);

  const setVolume = useCallback(
    (next: number, silent = false) => {
      const maxVol = useMpvRef.current || useNativeAudioRef.current ? 1.5 : 1;
      const clamped = Math.max(0, Math.min(maxVol, Number(next.toFixed(2))));
      setVolumeState(clamped);
      if (clamped > 0 && mutedRef.current) {
        setMuted(false);
        if (useMpvRef.current) void mpvSetMute(false);
        if (useNativeAudioRef.current) void audioSetMute(false);
      }
      if (useMpvRef.current) {
        void mpvSetVolume(Math.round(clamped * 100));
      } else if (useNativeAudioRef.current) {
        void audioSetVolume(clamped);
      }
      if (!silent) {
        showToast(
          clamped === 0 ? "0%" : `${Math.round(clamped * 100)}%`,
          clamped === 0 ? "mute" : "volume"
        );
      }
      wakeHud();
    },
    [showToast, wakeHud]
  );

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      if (useMpvRef.current) void mpvSetMute(next);
      if (useNativeAudioRef.current) void audioSetMute(next);
      showToast(next ? "0%" : `${Math.round(volumeRef.current * 100)}%`, next ? "mute" : "volume");
      return next;
    });
    wakeHud();
  }, [showToast, wakeHud]);

  const setPlaybackRate = useCallback(
    (next: number) => {
      const clamped = useNativeAudioRef.current ? Math.min(2, next) : next;
      setPlaybackRateState(clamped);
      if (useMpvRef.current) void mpvSetSpeed(clamped);
      if (useNativeAudioRef.current) void audioSetSpeed(clamped);
      if (prefsRef.current.rememberSpeed) {
        const updated = { ...prefsRef.current, savedSpeed: clamped };
        setPrefs(updated);
        savePrefs(updated);
      }
      showToast(`${clamped}×`, "speed");
      wakeHud();
    },
    [showToast, wakeHud]
  );

  const cyclePlaybackRate = useCallback(() => {
    const rates = useNativeAudioRef.current
      ? PLAYBACK_RATES.filter((r) => r <= 2)
      : [...PLAYBACK_RATES];
    const idx = rates.indexOf(playbackRate as (typeof PLAYBACK_RATES)[number]);
    const next = rates[(idx + 1) % rates.length];
    setPlaybackRate(next);
  }, [playbackRate, setPlaybackRate]);

  const cyclePlayMode = useCallback(() => {
    const idx = PLAY_MODES.indexOf(playMode);
    const next = PLAY_MODES[(idx + 1) % PLAY_MODES.length];
    setPlayMode(next);
    if (next === "sequence") {
      showToast("顺序连播", "loop");
    } else if (next === "loop-one") {
      showToast("单曲循环", "loop-one");
    } else {
      showToast("随机播放", "shuffle");
    }
    wakeHud();
  }, [playMode, showToast, wakeHud]);

  const togglePlaylistDrawer = useCallback(() => {
    setSubtitleMenuOpen(false);
    setVideoSettingsOpen(false);
    setAudioSettingsOpen(false);
    setPlaylistOpen((prev) => !prev);
    wakeHud();
  }, [wakeHud]);

  const closePlaylistDrawer = useCallback(() => {
    setPlaylistOpen(false);
  }, []);

  const toggleVideoSettingsDrawer = useCallback(() => {
    setSubtitleMenuOpen(false);
    setPlaylistOpen(false);
    setAudioSettingsOpen(false);
    setVideoSettingsOpen((prev) => !prev);
    wakeHud();
  }, [wakeHud]);

  const closeVideoSettingsDrawer = useCallback(() => {
    setVideoSettingsOpen(false);
  }, []);

  const refreshAudioDevices = useCallback(() => {
    void audioListDevices().then(setAudioDevices);
  }, []);

  const toggleAudioSettingsDrawer = useCallback(() => {
    setPlaylistOpen(false);
    setVideoSettingsOpen(false);
    setSubtitleMenuOpen(false);
    setAudioSettingsOpen((prev) => {
      const next = !prev;
      if (next) {
        void audioListDevices().then(setAudioDevices);
      }
      return next;
    });
  }, []);

  const closeAudioSettingsDrawer = useCallback(() => {
    setAudioSettingsOpen(false);
  }, []);

  const toggleSubtitleMenu = useCallback(() => {
    setPlaylistOpen(false);
    setVideoSettingsOpen(false);
    setAudioSettingsOpen(false);
    setSubtitleMenuOpen((prev) => !prev);
    wakeHud();
  }, [wakeHud]);

  const closeSubtitleMenu = useCallback(() => {
    setSubtitleMenuOpen(false);
  }, []);

  // --- Rust Native Hi-Fi Audio Settings Actions ---
  const updateAudioDspConfig = useCallback((patch: Partial<AudioDspConfig>) => {
    setAudioDsp((prev) => {
      const next: AudioDspConfig = {
        ...prev,
        ...patch,
        bandsDb: patch.bandsDb ? [...patch.bandsDb] : [...prev.bandsDb],
      };
      saveAudioDsp(next);
      void audioUpdateDsp(next);
      return next;
    });
  }, []);

  const setAudioEqBand = useCallback((index: number, gainDb: number) => {
    setAudioDsp((prev) => {
      const bands = [...prev.bandsDb];
      bands[index] = Math.max(-12, Math.min(12, gainDb));
      const next: AudioDspConfig = { ...prev, eqEnabled: true, bandsDb: bands };
      saveAudioDsp(next);
      void audioUpdateDsp(next);
      return next;
    });
  }, []);

  const applyAudioEqPreset = useCallback(
    (preset: Exclude<AudioEqPresetKey, "custom">) => {
      const def = AUDIO_EQ_PRESETS[preset];
      const next: AudioDspConfig = {
        ...audioDsp,
        eqEnabled: preset !== "flat" ? true : audioDsp.eqEnabled,
        bandsDb: [...def.bands],
      };
      setAudioDsp(next);
      saveAudioDsp(next);
      void audioUpdateDsp(next);
      showToast(`均衡器 · ${def.label}`, "eq");
    },
    [audioDsp, showToast]
  );

  const resetAudioDsp = useCallback(() => {
    const fresh: AudioDspConfig = {
      ...DEFAULT_AUDIO_DSP,
      bandsDb: [...DEFAULT_AUDIO_DSP.bandsDb],
    };
    setAudioDsp(fresh);
    saveAudioDsp(fresh);
    void audioUpdateDsp(fresh);
    showToast("音效已还原（保真直通）", "eq");
  }, [showToast]);

  const selectAudioOutputDevice = useCallback(
    (deviceId: string | null) => {
      setAudioOutput((prev) => {
        const next = { ...prev, deviceId };
        saveAudioOutput(next);
        void audioSetOutputConfig(next);
        return next;
      });
      const dev = deviceId ? audioDevices.find((d) => d.id === deviceId) : null;
      showToast(dev ? `输出 · ${dev.name}` : "输出 · 跟随系统默认", "output");
    },
    [audioDevices, showToast]
  );

  const toggleWasapiExclusive = useCallback(() => {
    setAudioOutput((prev) => {
      const next = { ...prev, exclusiveMode: !prev.exclusiveMode };
      saveAudioOutput(next);
      void audioSetOutputConfig(next);
      showToast(
        next.exclusiveMode ? "WASAPI 独占模式已开" : "WASAPI 共享模式",
        "output"
      );
      return next;
    });
  }, [showToast]);

  const setAudioCrossfade = useCallback(
    (sec: number) => {
      setAudioOutput((prev) => {
        const next = { ...prev, crossfadeSec: sec };
        saveAudioOutput(next);
        void audioSetOutputConfig(next);
        return next;
      });
      showToast(sec > 0 ? `切歌淡入淡出 · ${sec}s` : "淡入淡出已关闭", "eq");
    },
    [showToast]
  );

  const setSleepTimer = useCallback(
    (mode: SleepTimerMode) => {
      setSleepMode(mode);
      if (mode === "off") {
        sleepDeadlineRef.current = null;
        setSleepRemainingSec(null);
        showToast("睡眠定时已取消", "timer");
      } else if (mode === "track-end") {
        sleepDeadlineRef.current = null;
        setSleepRemainingSec(null);
        showToast("睡眠定时 · 播完本首暂停", "timer");
      } else {
        const mins = mode === "15m" ? 15 : mode === "30m" ? 30 : 60;
        sleepDeadlineRef.current = Date.now() + mins * 60_000;
        setSleepRemainingSec(mins * 60);
        showToast(`睡眠定时 · ${mins} 分钟后暂停`, "timer");
      }
    },
    [showToast]
  );

  const toggleAudioMini = useCallback(async () => {
    if (!media || media.kind !== "audio") return;
    const nextMini = !isAudioMiniRef.current;
    isAudioMiniRef.current = nextMini;
    setIsAudioMini(nextMini);
    if (nextMini) {
      setPlaylistOpen(false);
      setAudioSettingsOpen(false);
      await setWindowShellMode("audiomini", true);
    } else {
      await setWindowShellMode("player", isPinnedRef.current);
    }
  }, [media]);

  // --- Subtitles & Video Quick Settings Actions ---
  const selectSubtitleTrack = useCallback(
    (trackId: string | number | null) => {
      if (!media) return;
      if (useMpvRef.current) {
        setSubtitleMenuOpen(false);
        const numericId = typeof trackId === "number" ? trackId : null;
        setActiveMpvSubtitleId(numericId);
        void mpvSetSubtitleTrack(numericId);
        if (numericId === null) {
          showToast("字幕已关闭", "subtitle");
        } else {
          const found = mpvSubtitleTracks.find((t) => t.id === numericId);
          showToast(`字幕 · ${found?.label ?? `#${numericId}`}`, "subtitle");
        }
        wakeHud();
        return;
      }
      const strId = typeof trackId === "string" ? trackId : null;
      const track = strId ? subtitleTracks.find((t) => t.id === strId) ?? null : null;
      void activateSubtitleTrack(media.id, track, true);
      wakeHud();
    },
    [activateSubtitleTrack, media, mpvSubtitleTracks, showToast, subtitleTracks, wakeHud]
  );

  const pickExternalSubtitle = useCallback(async () => {
    if (!media || media.kind !== "video") return;
    setSubtitleMenuOpen(false);
    if (useMpvRef.current) {
      try {
        const path = await openRawSubtitleFileDialog();
        if (!path) return;
        await mpvAddSubtitleFile(path);
        const name = path.split(/[\\/]/).pop() ?? "外挂字幕";
        showToast(`字幕 · ${name}`, "subtitle");
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        showToast(msg, "subtitle");
      }
      return;
    }
    try {
      const track = await openSubtitleFileDialog();
      if (!track) return;
      setSubtitleTracks((prev) => {
        if (prev.some((t) => t.filePath === track.filePath)) return prev;
        return [track, ...prev];
      });
      await activateSubtitleTrack(media.id, track, true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(msg, "subtitle");
    }
  }, [activateSubtitleTrack, media, showToast]);

  const cycleSubtitleTrack = useCallback(() => {
    if (!media || media.kind !== "video") return;
    if (useMpvRef.current) {
      if (mpvSubtitleTracks.length === 0) {
        showToast("当前视频暂无字幕，可拖入 .srt / .ass 文件", "subtitle");
        return;
      }
      const idx =
        activeMpvSubtitleId !== null
          ? mpvSubtitleTracks.findIndex((t) => t.id === activeMpvSubtitleId)
          : -1;
      const next = idx + 1 < mpvSubtitleTracks.length ? mpvSubtitleTracks[idx + 1] : null;
      selectSubtitleTrack(next ? next.id : null);
      return;
    }
    if (subtitleTracks.length === 0) {
      showToast("当前视频暂无字幕，可拖入 .srt / .ass 文件", "subtitle");
      return;
    }
    const idx = activeSubtitleId
      ? subtitleTracks.findIndex((t) => t.id === activeSubtitleId)
      : -1;
    const nextTrack = idx + 1 < subtitleTracks.length ? subtitleTracks[idx + 1] : null;
    void activateSubtitleTrack(media.id, nextTrack, true);
    wakeHud();
  }, [
    activateSubtitleTrack,
    activeMpvSubtitleId,
    activeSubtitleId,
    media,
    mpvSubtitleTracks,
    selectSubtitleTrack,
    showToast,
    subtitleTracks,
    wakeHud,
  ]);

  const setAspectMode = useCallback(
    (aspect: VideoAspectMode) => {
      setVideoSettings((prev) => ({ ...prev, aspect }));
      if (useMpvRef.current) void mpvSetAspectMode(aspect);
      const labels: Record<VideoAspectMode, string> = {
        auto: "原始比例",
        "16:9": "16:9",
        "4:3": "4:3",
        "21:9": "21:9",
        "1:1": "1:1",
        fill: "铺满裁剪",
      };
      showToast(`画面 · ${labels[aspect]}`, "settings");
    },
    [showToast]
  );

  const rotateVideoBy = useCallback(
    (delta: number) => {
      setVideoSettings((prev) => {
        const nextDeg = (((prev.rotate + delta) % 360) + 360) % 360;
        if (useMpvRef.current) void mpvSetRotate(nextDeg);
        showToast(`旋转 ${nextDeg}°`, "settings");
        return { ...prev, rotate: nextDeg };
      });
    },
    [showToast]
  );

  const toggleFlipH = useCallback(() => {
    setVideoSettings((prev) => {
      const nextH = !prev.flipH;
      if (useMpvRef.current) void mpvSetFlip(nextH, prev.flipV);
      showToast(nextH ? "水平镜像已开" : "水平镜像已关", "settings");
      return { ...prev, flipH: nextH };
    });
  }, [showToast]);

  const toggleFlipV = useCallback(() => {
    setVideoSettings((prev) => {
      const nextV = !prev.flipV;
      if (useMpvRef.current) void mpvSetFlip(prev.flipH, nextV);
      showToast(nextV ? "垂直镜像已开" : "垂直镜像已关", "settings");
      return { ...prev, flipV: nextV };
    });
  }, [showToast]);

  const updateVideoEq = useCallback((patch: Partial<VideoEqPayload>) => {
    setVideoSettings((prev) => {
      const nextEq = { ...prev.eq, ...patch };
      if (useMpvRef.current) void mpvSetVideoEq(nextEq);
      return { ...prev, eq: nextEq };
    });
  }, []);

  const resetVideoAdjustments = useCallback(() => {
    setVideoSettings((prev) => ({
      ...prev,
      aspect: "auto",
      rotate: 0,
      flipH: false,
      flipV: false,
      eq: { ...DEFAULT_VIDEO_EQ },
    }));
    if (useMpvRef.current) {
      void mpvSetAspectMode("auto");
      void mpvSetRotate(0);
      void mpvSetFlip(false, false);
      void mpvSetVideoEq(DEFAULT_VIDEO_EQ);
    }
    showToast("画面设置已还原", "settings");
  }, [showToast]);

  const setHwdecMode = useCallback(
    (hwdec: HwdecMode) => {
      setVideoSettings((prev) => ({ ...prev, hwdec }));
      setPrefs((prev) => {
        const updated = { ...prev, hwdec };
        savePrefs(updated);
        return updated;
      });
      if (useMpvRef.current) void mpvSetHwdec(hwdec);
      const label = hwdec === "no" ? "软件解码" : hwdec === "d3d11va" ? "D3D11VA 硬解" : "自动硬解";
      showToast(`解码 · ${label}`, "settings");
    },
    [showToast]
  );

  const toggleDeinterlace = useCallback(() => {
    setVideoSettings((prev) => {
      const next = !prev.deinterlace;
      if (useMpvRef.current) void mpvSetDeinterlace(next);
      showToast(next ? "反交错已开" : "反交错已关", "settings");
      return { ...prev, deinterlace: next };
    });
  }, [showToast]);

  const selectAudioTrack = useCallback(
    (id: number) => {
      if (!useMpvRef.current) return;
      setActiveAudioId(id);
      void mpvSetAudioTrack(id);
      const found = mpvAudioTracks.find((t) => t.id === id);
      showToast(`音轨 · ${found?.label ?? `#${id}`}`, "audio-track");
    },
    [mpvAudioTracks, showToast]
  );

  const setAudioDelay = useCallback(
    (sec: number) => {
      const clamped = Math.max(-5, Math.min(5, sec));
      setVideoSettings((prev) => ({ ...prev, audioDelay: clamped }));
      if (useMpvRef.current) void mpvSetAudioDelay(clamped);
      showToast(`音频延迟 ${clamped >= 0 ? "+" : ""}${clamped.toFixed(2)}s`, "audio-track");
    },
    [showToast]
  );

  const setSubtitleDelay = useCallback(
    (sec: number) => {
      const clamped = Math.max(-30, Math.min(30, sec));
      setVideoSettings((prev) => ({ ...prev, subDelay: clamped }));
      if (useMpvRef.current) void mpvSetSubtitleDelay(clamped);
      showToast(`字幕延迟 ${clamped >= 0 ? "+" : ""}${clamped.toFixed(1)}s`, "subtitle");
    },
    [showToast]
  );

  const setSubtitleScale = useCallback((scale: number) => {
    const clamped = Math.max(0.5, Math.min(2.0, scale));
    setVideoSettings((prev) => ({ ...prev, subScale: clamped }));
    setPrefs((prev) => {
      const updated = { ...prev, subScale: clamped };
      savePrefs(updated);
      return updated;
    });
    if (useMpvRef.current) void mpvSetSubtitleScale(clamped);
  }, []);

  const setSubtitlePos = useCallback((pos: number) => {
    const clamped = Math.max(15, Math.min(100, Math.round(pos)));
    setVideoSettings((prev) => ({ ...prev, subPos: clamped }));
    setPrefs((prev) => {
      const updated = { ...prev, subPos: clamped };
      savePrefs(updated);
      return updated;
    });
    if (useMpvRef.current) void mpvSetSubtitlePos(clamped);
  }, []);

  const setAbLoopPoint = useCallback(
    (which: "a" | "b") => {
      if (!media || media.kind !== "video") return;
      const nowT = currentTimeRef.current;
      if (which === "a") {
        const nextB = abLoopB !== null && abLoopB > nowT + 0.2 ? abLoopB : null;
        setAbLoopA(nowT);
        setAbLoopB(nextB);
        if (useMpvRef.current) void mpvSetAbLoop(nowT, nextB);
        showToast(`A 点 · ${formatTime(nowT)}`, "ab-loop");
      } else {
        const nextA = abLoopA !== null && abLoopA < nowT - 0.2 ? abLoopA : 0;
        setAbLoopA(nextA);
        setAbLoopB(nowT);
        if (useMpvRef.current) void mpvSetAbLoop(nextA, nowT);
        showToast(`A-B 循环 · ${formatTime(nextA)} → ${formatTime(nowT)}`, "ab-loop");
      }
    },
    [abLoopA, abLoopB, media, showToast]
  );

  const clearAbLoop = useCallback(() => {
    setAbLoopA(null);
    setAbLoopB(null);
    if (useMpvRef.current) void mpvSetAbLoop(null, null);
    showToast("A-B 循环已清除", "ab-loop");
  }, [showToast]);

  useEffect(() => {
    if (useMpv || abLoopA === null || abLoopB === null || abLoopB <= abLoopA) return;
    if (currentTime >= abLoopB) {
      seekTo(abLoopA, true);
    }
  }, [useMpv, abLoopA, abLoopB, currentTime, seekTo]);

  const stepFrame = useCallback(
    (forward: boolean) => {
      if (!media || media.kind !== "video") return;
      if (useMpvRef.current) {
        void mpvFrameStep(forward);
        showToast(forward ? "下一帧" : "上一帧", "frame");
        return;
      }
      const el = mediaElRef.current;
      if (el) {
        el.pause();
        const delta = forward ? 1 / 24 : -1 / 24;
        seekTo(currentTimeRef.current + delta, true);
        showToast(forward ? "下一帧" : "上一帧", "frame");
      }
    },
    [media, seekTo, showToast]
  );

  const takeScreenshot = useCallback(
    async (withSubtitles = true) => {
      if (!media || media.kind !== "video") return;
      if (useMpvRef.current) {
        try {
          const savedPath = await mpvTakeScreenshot(withSubtitles);
          const fileName = savedPath.split(/[\\/]/).pop() ?? "截图";
          showToast(`已保存截图 · ${fileName}`, "screenshot");
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          showToast(msg, "screenshot");
        }
        return;
      }
      showToast("需启用 libmpv 内核支持高清截图", "screenshot");
    },
    [media, showToast]
  );

  const togglePip = useCallback(async () => {
    if (!media || media.kind !== "video") return;
    const nextPip = !isPipRef.current;
    isPipRef.current = nextPip;
    setIsPip(nextPip);
    if (nextPip) {
      setPlaylistOpen(false);
      setVideoSettingsOpen(false);
      setSubtitleMenuOpen(false);
      await setWindowShellMode("pip", true);
      showToast("已进入迷你画中画", "pip");
    } else {
      await setWindowShellMode("player", isPinnedRef.current);
      showToast("已还原播放窗口", "pip");
    }
  }, [media, showToast]);

  const updatePrefs = useCallback((patch: Partial<PlaybackPreferences>) => {
    setPrefs((prev) => {
      const updated = { ...prev, ...patch };
      savePrefs(updated);
      return updated;
    });
  }, []);

  const toggleLyricsOrPick = useCallback(async () => {
    if (!media || media.kind !== "audio") return;
    const hasLyrics = Boolean(audioMeta && audioMeta.lyrics.length > 0);
    if (hasLyrics) {
      setLyricsVisible((prev) => {
        const next = !prev;
        showToast(next ? "歌词已显示" : "歌词已隐藏", "lyrics");
        return next;
      });
      return;
    }
    try {
      const loaded = await openLyricsFileDialog();
      if (!loaded) return;
      setAudioMeta((prev) => ({
        artist: prev?.artist ?? null,
        album: prev?.album ?? null,
        coverUrl: prev?.coverUrl ?? null,
        lyrics: loaded.lines,
        lyricsSynced: loaded.synced,
        lyricsSource: "lrc",
      }));
      setLyricsVisible(true);
      showToast(`已加载歌词 · ${loaded.label}`, "lyrics");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(msg, "lyrics");
    }
  }, [audioMeta, media, showToast]);

  const pickLocalLyricsFile = useCallback(async () => {
    if (!media || media.kind !== "audio") return;
    try {
      const loaded = await openLyricsFileDialog();
      if (!loaded) return;
      setAudioMeta((prev) => ({
        artist: prev?.artist ?? null,
        album: prev?.album ?? null,
        coverUrl: prev?.coverUrl ?? null,
        lyrics: loaded.lines,
        lyricsSynced: loaded.synced,
        lyricsSource: "lrc",
      }));
      setLyricsVisible(true);
      showToast(`已导入歌词 · ${loaded.label}`, "lyrics");
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(msg, "lyrics");
    }
  }, [media, showToast]);

  const searchOnlineLyrics = useCallback(
    async (query: string): Promise<OnlineLyricCandidate[]> => {
      return lyricsSearchOnline(query, durationRef.current > 0 ? durationRef.current : null);
    },
    []
  );

  const applyOnlineLyricCandidate = useCallback(
    async (candidate: OnlineLyricCandidate) => {
      if (!media || media.kind !== "audio") return;
      try {
        const res = await lyricsApplyOnline({
          mediaPath: media.path,
          rawLrc: candidate.rawLrc,
          source: `online-${candidate.provider}`,
          matchedTitle: candidate.title,
          matchedArtist: candidate.artist,
        });
        setAudioMeta((prev) => ({
          artist: prev?.artist ?? (res.matchedArtist || null),
          album: prev?.album ?? null,
          coverUrl: prev?.coverUrl ?? null,
          lyrics: res.lines,
          lyricsSynced: res.synced,
          lyricsSource: res.source,
        }));
        setLyricsVisible(true);
        showToast(`已切换歌词 · ${candidate.title}`, "lyrics");
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        showToast(msg, "lyrics");
      }
    },
    [media, showToast]
  );

  const toggleFullscreen = useCallback(async () => {
    if (isPipRef.current) {
      await togglePip();
      return;
    }
    if (isAudioMiniRef.current) {
      await toggleAudioMini();
      return;
    }
    const next = await setWindowFullscreen(!isFullscreen);
    setIsFullscreen(next.fullscreen);
    setIsMaximized(next.maximized);
    wakeHud();
  }, [isFullscreen, toggleAudioMini, togglePip, wakeHud]);

  const togglePin = useCallback(async () => {
    const next = await setWindowAlwaysOnTop(!isPinned);
    isPinnedRef.current = next;
    setIsPinned(next);
    showToast(next ? "置顶" : "取消置顶", "pin");
  }, [isPinned, showToast]);

  const handleMinimize = useCallback(() => {
    void minimizeWindow();
  }, []);

  const handleToggleMaximize = useCallback(async () => {
    const next = await toggleMaximizeWindow();
    setIsMaximized(next.maximized);
    setIsFullscreen(next.fullscreen);
  }, []);

  const quitApp = useCallback(async () => {
    persistCurrentResumeIfNeeded();
    void stopActiveTranscode();
    await mpvStop();
    await audioStop();
    const el = mediaElRef.current;
    if (el) {
      el.pause();
    }
    await closeWindow();
  }, [persistCurrentResumeIfNeeded]);

  const handleClose = useCallback(() => {
    // Closing the Main Home/Library window:
    // - If audio is actively playing in background -> shrink to Living Floating Audio Mini
    // - Otherwise -> stop any paused video and fold neatly into the Desktop Floating Triangle Sprite
    if (libraryOpen) {
      if (media && media.kind === "audio" && isPlayingRef.current) {
        setLibraryOpen(false);
        isAudioMiniRef.current = true;
        setIsAudioMini(true);
        void setWindowShellMode("audiomini", true);
        return;
      }
      if (media) {
        void returnToSanctuary();
        return;
      }
      void closeLibrary();
      return;
    }

    // Closing Full Player keeps playback alive in a compact hand-drawn Mini Player;
    // Clicking × directly on the Mini Player quits the application immediately.
    if (media) {
      if (media.kind === "video" && !isPipRef.current) {
        void togglePip();
        return;
      }
      if (media.kind === "audio" && !isAudioMiniRef.current) {
        void toggleAudioMini();
        return;
      }
      void quitApp();
      return;
    }
    void closeWindow();
  }, [closeLibrary, libraryOpen, media, quitApp, returnToSanctuary, toggleAudioMini, togglePip]);

  const openLocalPathsRef = useRef(openLocalPaths);
  useEffect(() => {
    openLocalPathsRef.current = openLocalPaths;
  }, [openLocalPaths]);

  // Subscribe to native Tauri drag-and-drop & live window resize state strictly once on mount
  useEffect(() => {
    let cleanupDrop: (() => void) | undefined;
    let cleanupResize: (() => void) | undefined;

    void subscribeNativeDragDrop({
      onDragEnter: () => setIsDraggingFile(true),
      onDragLeave: () => setIsDraggingFile(false),
      onFileDrop: (paths) => {
        setIsDraggingFile(false);
        if (paths.length > 0) {
          void openLocalPathsRef.current(paths);
        }
      },
    }).then((fn) => {
      cleanupDrop = fn;
    });

    void subscribeWindowSizeState((state) => {
      setIsMaximized(state.maximized);
      setIsFullscreen(state.fullscreen);
    }).then((fn) => {
      cleanupResize = fn;
    });

    void showAndFocusWindow().catch(() => {});
    void readWindowSizeState().then((state) => {
      setIsMaximized(state.maximized);
      setIsFullscreen(state.fullscreen);
    });

    return () => {
      cleanupDrop?.();
      cleanupResize?.();
    };
  }, []);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) {
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "o") {
        event.preventDefault();
        void openFilePicker();
        return;
      }

      if (event.key === "Escape") {
        if (libraryOpen) {
          event.preventDefault();
          void closeLibrary();
          return;
        }
        if (videoSettingsOpen) {
          event.preventDefault();
          setVideoSettingsOpen(false);
          return;
        }
        if (audioSettingsOpen) {
          event.preventDefault();
          setAudioSettingsOpen(false);
          return;
        }
        if (subtitleMenuOpen) {
          event.preventDefault();
          setSubtitleMenuOpen(false);
          return;
        }
        if (playlistOpen) {
          event.preventDefault();
          setPlaylistOpen(false);
          return;
        }
        if (isPip) {
          event.preventDefault();
          void togglePip();
          return;
        }
        if (isAudioMini) {
          event.preventDefault();
          void toggleAudioMini();
          return;
        }
        if (isFullscreen) {
          event.preventDefault();
          void setWindowFullscreen(false).then((next) => {
            setIsFullscreen(next.fullscreen);
            setIsMaximized(next.maximized);
          });
          return;
        }
      }

      if (!media || libraryOpen) return;
      const step = prefsRef.current.seekStep;

      switch (event.code) {
        case "Space":
          event.preventDefault();
          togglePlay(stage === "cinema" && !isPip);
          break;
        case "ArrowLeft":
          event.preventDefault();
          seekBy(event.shiftKey ? -(step * 3) : -step);
          break;
        case "ArrowRight":
          event.preventDefault();
          seekBy(event.shiftKey ? step * 3 : step);
          break;
        case "ArrowUp":
          event.preventDefault();
          setVolume(volume + 0.05);
          break;
        case "ArrowDown":
          event.preventDefault();
          setVolume(volume - 0.05);
          break;
        case "KeyM":
          event.preventDefault();
          toggleMute();
          break;
        case "KeyL":
          event.preventDefault();
          togglePlaylistDrawer();
          break;
        case "KeyV":
        case "KeyG":
          if (stage === "cinema" && !isPip) {
            event.preventDefault();
            toggleVideoSettingsDrawer();
          } else if (stage === "soundscape" && !isAudioMini) {
            event.preventDefault();
            toggleAudioSettingsDrawer();
          }
          break;
        case "KeyP":
          if (stage === "cinema") {
            event.preventDefault();
            void togglePip();
          } else if (stage === "soundscape") {
            event.preventDefault();
            void toggleAudioMini();
          }
          break;
        case "Comma":
          if (stage === "cinema") {
            event.preventDefault();
            stepFrame(false);
          }
          break;
        case "Period":
          if (stage === "cinema") {
            event.preventDefault();
            stepFrame(true);
          }
          break;
        case "KeyA":
          if (stage === "cinema" && !event.ctrlKey && !event.metaKey) {
            event.preventDefault();
            setAbLoopPoint("a");
          }
          break;
        case "KeyB":
          if (stage === "cinema" && !event.ctrlKey && !event.metaKey) {
            event.preventDefault();
            if (abLoopA !== null && abLoopB !== null) {
              clearAbLoop();
            } else {
              setAbLoopPoint("b");
            }
          }
          break;
        case "Backslash":
          if (stage === "cinema" && (abLoopA !== null || abLoopB !== null)) {
            event.preventDefault();
            clearAbLoop();
          }
          break;
        case "KeyS":
          if (stage === "cinema") {
            event.preventDefault();
            void takeScreenshot(!event.shiftKey);
          }
          break;
        case "KeyR":
          if (stage === "cinema" && !event.ctrlKey && !event.metaKey) {
            event.preventDefault();
            rotateVideoBy(90);
          }
          break;
        case "BracketLeft":
        case "PageUp":
          event.preventDefault();
          playPrevious();
          break;
        case "BracketRight":
        case "PageDown":
          event.preventDefault();
          playNext(true);
          break;
        case "KeyC":
          if (stage === "cinema") {
            event.preventDefault();
            cycleSubtitleTrack();
          } else if (stage === "soundscape") {
            event.preventDefault();
            void toggleLyricsOrPick();
          }
          break;
        case "KeyF":
          if (stage === "cinema" || stage === "soundscape") {
            event.preventDefault();
            void toggleFullscreen();
          }
          break;
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    abLoopA,
    abLoopB,
    audioSettingsOpen,
    clearAbLoop,
    closeLibrary,
    cycleSubtitleTrack,
    isAudioMini,
    isFullscreen,
    isPip,
    libraryOpen,
    media,
    openFilePicker,
    playNext,
    playPrevious,
    playlistOpen,
    rotateVideoBy,
    seekBy,
    setAbLoopPoint,
    setVolume,
    stage,
    stepFrame,
    subtitleMenuOpen,
    takeScreenshot,
    toggleAudioMini,
    toggleAudioSettingsDrawer,
    toggleFullscreen,
    toggleLyricsOrPick,
    toggleMute,
    togglePip,
    togglePlay,
    togglePlaylistDrawer,
    toggleVideoSettingsDrawer,
    videoSettingsOpen,
    volume,
  ]);

  // Cleanup timers, native engines, active FFmpeg transcode & blob URLs on unmount
  useEffect(() => {
    return () => {
      clearIdleTimer();
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      revokeOldBlobs(new Set());
      void stopActiveTranscode();
      void mpvStop();
      void audioStop();
    };
  }, [clearIdleTimer, revokeOldBlobs]);

  const audioEqActive =
    audioDsp.eqEnabled ||
    Math.abs(audioDsp.preampDb) > 0.05 ||
    Math.abs(audioDsp.balance) > 0.01 ||
    audioDsp.mono ||
    audioOutput.exclusiveMode ||
    sleepMode !== "off";

  return {
    media,
    useMpv,
    useNativeAudio,
    mpvAvailable,
    isInstallingMpv,
    installMpvAndSwitch,
    thumbBaseUrl,
    resolvedSrc,
    canInstallCodec,
    isInstallingCodec,
    installCodecAndRetry,
    videoSettings,
    videoMeta,
    prefs,
    updatePrefs,
    abLoopA,
    abLoopB,
    setAbLoopPoint,
    clearAbLoop,
    setAspectMode,
    rotateVideoBy,
    toggleFlipH,
    toggleFlipV,
    updateVideoEq,
    resetVideoAdjustments,
    setHwdecMode,
    toggleDeinterlace,
    mpvAudioTracks,
    activeAudioId,
    selectAudioTrack,
    setAudioDelay,
    mpvSubtitleTracks,
    activeMpvSubtitleId,
    setSubtitleDelay,
    setSubtitleScale,
    setSubtitlePos,
    stepFrame,
    takeScreenshot,
    isPip,
    togglePip,
    audioDsp,
    audioOutput,
    audioDevices,
    nativeAudioState,
    audioSettingsOpen,
    audioEqActive,
    toggleAudioSettingsDrawer,
    closeAudioSettingsDrawer,
    updateAudioDspConfig,
    setAudioEqBand,
    applyAudioEqPreset,
    resetAudioDsp,
    refreshAudioDevices,
    selectAudioOutputDevice,
    toggleWasapiExclusive,
    setAudioCrossfade,
    sleepMode,
    sleepRemainingSec,
    setSleepTimer,
    isAudioMini,
    toggleAudioMini,
    subtitleTracks,
    activeSubtitleId,
    subtitleCues,
    subtitleLoading,
    subtitleMenuOpen,
    toggleSubtitleMenu,
    closeSubtitleMenu,
    selectSubtitleTrack,
    pickExternalSubtitle,
    videoSettingsOpen,
    toggleVideoSettingsDrawer,
    closeVideoSettingsDrawer,
    audioMeta,
    lyricsVisible,
    toggleLyricsOrPick,
    pickLocalLyricsFile,
    searchOnlineLyrics,
    applyOnlineLyricCandidate,
    libraryOpen,
    openLibrary,
    closeLibrary,
    playFromLibrary,
    recentItems,
    clearRecentItems,
    openLocalPaths,
    playlist,
    activeIndex,
    playlistLabel,
    playlistOpen,
    stage,
    isPlaying,
    isLoading,
    errorMessage,
    currentTime,
    duration,
    buffered,
    volume,
    muted,
    playbackRate,
    playMode,
    isFullscreen,
    isMaximized,
    isPinned,
    isDraggingFile,
    setIsDraggingFile,
    hudVisible,
    toast,
    centerPulse,
    mediaElRef,
    bindMediaElement,
    wakeHud,
    setHudHovered,
    openFilePicker,
    openBrowserFiles,
    returnToSanctuary,
    selectPlaylistIndex,
    playNext,
    playPrevious,
    togglePlaylistDrawer,
    closePlaylistDrawer,
    togglePlay,
    seekTo,
    seekBy,
    setVolume,
    toggleMute,
    cyclePlaybackRate,
    cyclePlayMode,
    toggleFullscreen,
    togglePin,
    handleMinimize,
    handleToggleMaximize,
    handleClose,
    quitApp,
  };
}
