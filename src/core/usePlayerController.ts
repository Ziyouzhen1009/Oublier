import { useCallback, useEffect, useRef, useState } from "react";
import {
  createPlaylistFromBrowserFiles,
  openLocalMediaPaths,
  openMediaFileDialog,
  subscribeNativeDragDrop,
  type MediaPickerFilter,
} from "@/bridge/mediaBridge";
import {
  closeWindow,
  minimizeWindow,
  readWindowSizeState,
  setWindowAlwaysOnTop,
  setWindowFullscreen,
  showAndFocusWindow,
  subscribeWindowSizeState,
  toggleMaximizeWindow,
} from "@/bridge/windowBridge";
import {
  PLAY_MODES,
  PLAYBACK_RATES,
  type HudToast,
  type MediaItem,
  type PlayMode,
  type PlaylistPayload,
  type SketchTheme,
  type StageMode,
} from "./types";

const HUD_IDLE_TIMEOUT_MS = 2600;
const THEME_STORAGE_KEY = "oublier-sketch-theme";

function loadSavedTheme(): SketchTheme {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === "pink" || raw === "colorful" || raw === "default") {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return "default";
}

export function usePlayerController() {
  const mediaElRef = useRef<HTMLMediaElement | null>(null);
  const idleTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const hudHoveredRef = useRef(false);
  const blobUrlsRef = useRef<string[]>([]);

  const [playlist, setPlaylist] = useState<MediaItem[]>([]);
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [playlistLabel, setPlaylistLabel] = useState<string>("");
  const [playlistOpen, setPlaylistOpen] = useState(false);
  const [sketchTheme, setSketchThemeState] = useState<SketchTheme>(loadSavedTheme);

  const [mediaElement, setMediaElement] = useState<HTMLMediaElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolumeState] = useState(0.85);
  const [muted, setMuted] = useState(false);
  const [playbackRate, setPlaybackRateState] = useState(1);
  const [playMode, setPlayMode] = useState<PlayMode>("sequence");

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [hudVisible, setHudVisible] = useState(true);
  const [toast, setToast] = useState<HudToast | null>(null);
  const [centerPulse, setCenterPulse] = useState<{ id: number; kind: "play" | "pause" } | null>(
    null
  );

  const media: MediaItem | null =
    activeIndex >= 0 && activeIndex < playlist.length ? playlist[activeIndex] : null;

  const stage: StageMode = !media
    ? "sanctuary"
    : media.kind === "video"
      ? "cinema"
      : "soundscape";

  const showToast = useCallback((label: string, icon?: HudToast["icon"]) => {
    setToast({ id: Date.now(), label, icon });
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 1450);
  }, []);

  const clearIdleTimer = useCallback(() => {
    if (idleTimerRef.current) {
      window.clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
  }, []);

  const scheduleHudHide = useCallback(() => {
    clearIdleTimer();
    if (stage !== "cinema" || !isPlaying || hudHoveredRef.current || playlistOpen) {
      return;
    }
    idleTimerRef.current = window.setTimeout(() => {
      if (!hudHoveredRef.current && !playlistOpen) {
        setHudVisible(false);
      }
    }, HUD_IDLE_TIMEOUT_MS);
  }, [clearIdleTimer, isPlaying, playlistOpen, stage]);

  const wakeHud = useCallback(() => {
    setHudVisible(true);
    scheduleHudHide();
  }, [scheduleHudHide]);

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
    if (stage !== "cinema" || !isPlaying || playlistOpen) {
      clearIdleTimer();
      setHudVisible(true);
    } else {
      scheduleHudHide();
    }
  }, [stage, isPlaying, playlistOpen, clearIdleTimer, scheduleHudHide]);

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

  const prepareMediaSwitch = useCallback(() => {
    setErrorMessage(null);
    setCurrentTime(0);
    setDuration(0);
    setBuffered(0);
    setIsLoading(true);
    setIsPlaying(false);
    setHudVisible(true);
  }, []);

  const applyPlaylistPayload = useCallback(
    (payload: PlaylistPayload) => {
      const nextBlobUrls = payload.items
        .map((item) => item.streamUrl)
        .filter((url) => url.startsWith("blob:"));
      revokeOldBlobs(new Set(nextBlobUrls));
      blobUrlsRef.current = nextBlobUrls;

      prepareMediaSwitch();
      setPlaylist(payload.items);
      setActiveIndex(payload.activeIndex);
      setPlaylistLabel(payload.sourceLabel);
    },
    [prepareMediaSwitch, revokeOldBlobs]
  );

  const selectPlaylistIndex = useCallback(
    (index: number) => {
      if (index < 0 || index >= playlist.length) return;
      if (index === activeIndex) {
        const el = mediaElRef.current;
        if (el) {
          el.currentTime = 0;
          void el.play().catch(() => {});
        }
        return;
      }
      prepareMediaSwitch();
      setActiveIndex(index);
    },
    [activeIndex, playlist.length, prepareMediaSwitch]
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
          const el = mediaElRef.current;
          if (el) {
            el.currentTime = 0;
            void el.play().catch(() => {});
          }
        }
        return;
      }

      if (playMode === "shuffle") {
        const nextIdx = pickRandomOtherIndex(playlist.length, activeIndex);
        prepareMediaSwitch();
        setActiveIndex(nextIdx);
        return;
      }

      const nextIdx = activeIndex + 1;
      if (nextIdx < playlist.length) {
        prepareMediaSwitch();
        setActiveIndex(nextIdx);
      } else if (manual) {
        prepareMediaSwitch();
        setActiveIndex(0);
      } else {
        setIsPlaying(false);
        setHudVisible(true);
      }
    },
    [activeIndex, pickRandomOtherIndex, playMode, playlist.length, prepareMediaSwitch]
  );

  const playPrevious = useCallback(() => {
    if (playlist.length === 0) return;
    if (playlist.length === 1) {
      const el = mediaElRef.current;
      if (el) {
        el.currentTime = 0;
        setCurrentTime(0);
        void el.play().catch(() => {});
      }
      return;
    }

    if (playMode === "shuffle") {
      const prevIdx = pickRandomOtherIndex(playlist.length, activeIndex);
      prepareMediaSwitch();
      setActiveIndex(prevIdx);
      return;
    }

    const prevIdx = (activeIndex - 1 + playlist.length) % playlist.length;
    prepareMediaSwitch();
    setActiveIndex(prevIdx);
  }, [activeIndex, pickRandomOtherIndex, playMode, playlist.length, prepareMediaSwitch]);

  // Keep latest playNext ref for media "ended" callback without re-binding listeners
  const playNextRef = useRef(playNext);
  useEffect(() => {
    playNextRef.current = playNext;
  }, [playNext]);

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

  const openLocalPaths = useCallback(
    async (filePaths: string[]) => {
      try {
        const payload = await openLocalMediaPaths(filePaths);
        applyPlaylistPayload(payload);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setErrorMessage(msg);
        showToast(msg);
      }
    },
    [applyPlaylistPayload, showToast]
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

  const returnToSanctuary = useCallback(async () => {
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
  }, [isFullscreen, revokeOldBlobs]);

  const bindMediaElement = useCallback((el: HTMLMediaElement | null) => {
    mediaElRef.current = el;
    setMediaElement(el);
  }, []);

  // Sync element properties whenever state or mounted media element changes
  useEffect(() => {
    if (!mediaElement) return;
    mediaElement.volume = volume;
    mediaElement.muted = muted;
    mediaElement.playbackRate = playbackRate;
    mediaElement.loop = playMode === "loop-one";
  }, [mediaElement, volume, muted, playbackRate, playMode]);

  // Attach media DOM events once the actual <video>/<audio> element is mounted
  useEffect(() => {
    const el = mediaElement;
    if (!el || !media) return;

    const syncDuration = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) {
        setDuration(el.duration);
      }
    };

    const syncBuffered = () => {
      if (el.buffered.length > 0) {
        setBuffered(el.buffered.end(el.buffered.length - 1));
      }
    };

    const onLoadedMetadata = () => {
      syncDuration();
      syncBuffered();
      setCurrentTime(el.currentTime);
      setIsLoading(false);
      el.play().catch(() => {
        setIsPlaying(false);
      });
    };
    const onLoadedData = () => {
      syncDuration();
      setIsLoading(false);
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
    };
    const onPlay = () => setIsPlaying(true);
    const onPause = () => {
      setIsPlaying(false);
      setCurrentTime(el.currentTime);
    };
    const onEnded = () => {
      if (el.loop) return;
      setCurrentTime(Number.isFinite(el.duration) ? el.duration : el.currentTime);
      playNextRef.current(false);
    };
    const onTimeUpdate = () => setCurrentTime(el.currentTime);
    const onSeeked = () => setCurrentTime(el.currentTime);
    const onDurationChange = () => syncDuration();
    const onProgress = () => syncBuffered();
    const onError = () => {
      setIsLoading(false);
      setIsPlaying(false);
      setErrorMessage("当前解码器暂不支持此媒体编码格式（后续阶段将通过扩展内核支持）");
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

    if (el.readyState >= 1) {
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
  }, [mediaElement, media]);

  // Smooth 60fps playhead synchronization while actively playing
  useEffect(() => {
    if (!mediaElement || !isPlaying) return;
    let rafId = 0;

    const tick = () => {
      setCurrentTime(mediaElement.currentTime);
      if (Number.isFinite(mediaElement.duration) && mediaElement.duration > 0) {
        setDuration((prev) => (prev === mediaElement.duration ? prev : mediaElement.duration));
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [mediaElement, isPlaying]);

  const togglePlay = useCallback(
    (withCenterPulse = false) => {
      const el = mediaElRef.current;
      if (!el || !media) return;
      wakeHud();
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
    [media, wakeHud]
  );

  const seekTo = useCallback(
    (targetTime: number) => {
      const el = mediaElRef.current;
      if (!el || !media) return;
      const maxDuration =
        Number.isFinite(el.duration) && el.duration > 0 ? el.duration : duration;
      if (maxDuration <= 0) return;
      const clamped = Math.max(0, Math.min(maxDuration, targetTime));
      el.currentTime = clamped;
      setCurrentTime(clamped);
      wakeHud();
    },
    [duration, media, wakeHud]
  );

  const seekBy = useCallback(
    (deltaSeconds: number) => {
      const el = mediaElRef.current;
      if (!el || !media) return;
      seekTo(el.currentTime + deltaSeconds);
      const label = deltaSeconds > 0 ? `+${deltaSeconds}s` : `${deltaSeconds}s`;
      showToast(label, deltaSeconds > 0 ? "seek-forward" : "seek-back");
    },
    [media, seekTo, showToast]
  );

  const setVolume = useCallback(
    (next: number, silent = false) => {
      const clamped = Math.max(0, Math.min(1, Number(next.toFixed(2))));
      setVolumeState(clamped);
      if (clamped > 0 && muted) {
        setMuted(false);
      }
      if (!silent) {
        showToast(
          clamped === 0 ? "0%" : `${Math.round(clamped * 100)}%`,
          clamped === 0 ? "mute" : "volume"
        );
      }
      wakeHud();
    },
    [muted, showToast, wakeHud]
  );

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      showToast(next ? "0%" : `${Math.round(volume * 100)}%`, next ? "mute" : "volume");
      return next;
    });
    wakeHud();
  }, [showToast, volume, wakeHud]);

  const cyclePlaybackRate = useCallback(() => {
    const idx = PLAYBACK_RATES.indexOf(playbackRate as (typeof PLAYBACK_RATES)[number]);
    const next = PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length];
    setPlaybackRateState(next);
    showToast(`${next}×`, "speed");
    wakeHud();
  }, [playbackRate, showToast, wakeHud]);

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
    setPlaylistOpen((prev) => !prev);
    wakeHud();
  }, [wakeHud]);

  const closePlaylistDrawer = useCallback(() => {
    setPlaylistOpen(false);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const next = await setWindowFullscreen(!isFullscreen);
    setIsFullscreen(next.fullscreen);
    setIsMaximized(next.maximized);
    wakeHud();
  }, [isFullscreen, wakeHud]);

  const togglePin = useCallback(async () => {
    const next = await setWindowAlwaysOnTop(!isPinned);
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

  const setSketchTheme = useCallback((next: SketchTheme) => {
    setSketchThemeState(next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }, []);

  // During playback, clicking Close returns cleanly to the Home screen instead of quitting the app
  const handleClose = useCallback(() => {
    if (media) {
      void returnToSanctuary();
      return;
    }
    void closeWindow();
  }, [media, returnToSanctuary]);

  // Subscribe to native Tauri drag-and-drop & live window resize state
  useEffect(() => {
    let cleanupDrop: (() => void) | undefined;
    let cleanupResize: (() => void) | undefined;

    void subscribeNativeDragDrop({
      onDragEnter: () => setIsDraggingFile(true),
      onDragLeave: () => setIsDraggingFile(false),
      onFileDrop: (paths) => {
        setIsDraggingFile(false);
        if (paths.length > 0) {
          void openLocalPaths(paths);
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
  }, [openLocalPaths]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "o") {
        event.preventDefault();
        void openFilePicker();
        return;
      }

      if (event.key === "Escape") {
        if (playlistOpen) {
          event.preventDefault();
          setPlaylistOpen(false);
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

      if (!media) return;

      switch (event.code) {
        case "Space":
          event.preventDefault();
          togglePlay(stage === "cinema");
          break;
        case "ArrowLeft":
          event.preventDefault();
          seekBy(event.shiftKey ? -15 : -5);
          break;
        case "ArrowRight":
          event.preventDefault();
          seekBy(event.shiftKey ? 15 : 5);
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
        case "KeyF":
          if (stage === "cinema") {
            event.preventDefault();
            void toggleFullscreen();
          }
          break;
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    isFullscreen,
    media,
    openFilePicker,
    playNext,
    playPrevious,
    playlistOpen,
    seekBy,
    setVolume,
    stage,
    toggleFullscreen,
    toggleMute,
    togglePlay,
    togglePlaylistDrawer,
    volume,
  ]);

  // Cleanup timers & blob URLs on unmount
  useEffect(() => {
    return () => {
      clearIdleTimer();
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      revokeOldBlobs(new Set());
    };
  }, [clearIdleTimer, revokeOldBlobs]);

  return {
    media,
    playlist,
    activeIndex,
    playlistLabel,
    playlistOpen,
    sketchTheme,
    setSketchTheme,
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
  };
}
