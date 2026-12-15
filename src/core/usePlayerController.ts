import { useCallback, useEffect, useRef, useState } from "react";
import {
  createMediaItemFromBrowserFile,
  openMediaFileDialog,
  registerLocalMedia,
  subscribeNativeDragDrop,
} from "@/bridge/mediaBridge";
import {
  closeWindow,
  isWindowFullscreen,
  isWindowMaximized,
  minimizeWindow,
  setWindowAlwaysOnTop,
  setWindowFullscreen,
  showAndFocusWindow,
  toggleMaximizeWindow,
} from "@/bridge/windowBridge";
import {
  PLAYBACK_RATES,
  type HudToast,
  type MediaItem,
  type StageMode,
} from "./types";

const HUD_IDLE_TIMEOUT_MS = 2600;

export function usePlayerController() {
  const mediaElRef = useRef<HTMLMediaElement | null>(null);
  const idleTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const hudHoveredRef = useRef(false);
  const blobUrlRef = useRef<string | null>(null);

  const [media, setMedia] = useState<MediaItem | null>(null);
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
  const [loop, setLoop] = useState(false);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isMaximized, setIsMaximized] = useState(false);
  const [isPinned, setIsPinned] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [hudVisible, setHudVisible] = useState(true);
  const [toast, setToast] = useState<HudToast | null>(null);
  const [centerPulse, setCenterPulse] = useState<{ id: number; kind: "play" | "pause" } | null>(
    null
  );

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
    if (stage !== "cinema" || !isPlaying || hudHoveredRef.current) {
      return;
    }
    idleTimerRef.current = window.setTimeout(() => {
      if (!hudHoveredRef.current) {
        setHudVisible(false);
      }
    }, HUD_IDLE_TIMEOUT_MS);
  }, [clearIdleTimer, isPlaying, stage]);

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
    if (stage !== "cinema" || !isPlaying) {
      clearIdleTimer();
      setHudVisible(true);
    } else {
      scheduleHudHide();
    }
  }, [stage, isPlaying, clearIdleTimer, scheduleHudHide]);

  const activateMediaItem = useCallback((item: MediaItem) => {
    if (blobUrlRef.current && blobUrlRef.current !== item.streamUrl) {
      URL.revokeObjectURL(blobUrlRef.current);
      blobUrlRef.current = null;
    }
    if (item.streamUrl.startsWith("blob:")) {
      blobUrlRef.current = item.streamUrl;
    }
    setErrorMessage(null);
    setCurrentTime(0);
    setDuration(0);
    setBuffered(0);
    setIsLoading(true);
    setIsPlaying(false);
    setHudVisible(true);
    setMedia(item);
  }, []);

  const openFilePicker = useCallback(async () => {
    try {
      const item = await openMediaFileDialog();
      if (item) {
        activateMediaItem(item);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMessage(msg);
      showToast(msg);
    }
  }, [activateMediaItem, showToast]);

  const openLocalPath = useCallback(
    async (filePath: string) => {
      try {
        const item = await registerLocalMedia(filePath);
        activateMediaItem(item);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setErrorMessage(msg);
        showToast(msg);
      }
    },
    [activateMediaItem, showToast]
  );

  const openBrowserFile = useCallback(
    (file: File) => {
      const item = createMediaItemFromBrowserFile(file);
      if (!item) {
        const msg = "暂不支持该文件格式，请拖入常见视频或音频文件";
        setErrorMessage(msg);
        showToast(msg);
        return;
      }
      activateMediaItem(item);
    },
    [activateMediaItem, showToast]
  );

  const returnToSanctuary = useCallback(async () => {
    const el = mediaElRef.current;
    if (el) {
      el.pause();
    }
    if (isFullscreen) {
      const fs = await setWindowFullscreen(false);
      setIsFullscreen(fs);
    }
    setMedia(null);
    setIsPlaying(false);
    setIsLoading(false);
    setCurrentTime(0);
    setDuration(0);
    setBuffered(0);
    setErrorMessage(null);
    setHudVisible(true);
  }, [isFullscreen]);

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
    mediaElement.loop = loop;
  }, [mediaElement, volume, muted, playbackRate, loop]);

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
      if (!el.loop) {
        setIsPlaying(false);
        setCurrentTime(Number.isFinite(el.duration) ? el.duration : el.currentTime);
        setHudVisible(true);
      }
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

    // Handle the case where metadata already loaded before listeners attached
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

  const toggleLoop = useCallback(() => {
    setLoop((prev) => {
      const next = !prev;
      showToast(next ? "单曲循环已开启" : "单曲循环已关闭", "loop");
      return next;
    });
    wakeHud();
  }, [showToast, wakeHud]);

  const toggleFullscreen = useCallback(async () => {
    const next = await setWindowFullscreen(!isFullscreen);
    setIsFullscreen(next);
    wakeHud();
  }, [isFullscreen, wakeHud]);

  const togglePin = useCallback(async () => {
    const next = await setWindowAlwaysOnTop(!isPinned);
    setIsPinned(next);
    showToast(next ? "窗口已置顶" : "已取消置顶", "pin");
  }, [isPinned, showToast]);

  const handleMinimize = useCallback(() => {
    void minimizeWindow();
  }, []);

  const handleToggleMaximize = useCallback(async () => {
    const next = await toggleMaximizeWindow();
    setIsMaximized(next);
  }, []);

  const handleClose = useCallback(() => {
    void closeWindow();
  }, []);

  // Subscribe to native Tauri drag-and-drop & sync initial window states
  useEffect(() => {
    let cleanup: (() => void) | undefined;
    void subscribeNativeDragDrop({
      onDragEnter: () => setIsDraggingFile(true),
      onDragLeave: () => setIsDraggingFile(false),
      onFileDrop: (paths) => {
        setIsDraggingFile(false);
        if (paths[0]) {
          void openLocalPath(paths[0]);
        }
      },
    }).then((fn) => {
      cleanup = fn;
    });

    void showAndFocusWindow().catch(() => {});
    void isWindowMaximized().then(setIsMaximized);
    void isWindowFullscreen().then(setIsFullscreen);

    return () => {
      cleanup?.();
    };
  }, [openLocalPath]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "o") {
        event.preventDefault();
        void openFilePicker();
        return;
      }

      if (event.key === "Escape" && isFullscreen) {
        event.preventDefault();
        void setWindowFullscreen(false).then(setIsFullscreen);
        return;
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
    seekBy,
    setVolume,
    stage,
    toggleFullscreen,
    toggleMute,
    togglePlay,
    volume,
  ]);

  // Cleanup timers & blob URLs on unmount
  useEffect(() => {
    return () => {
      clearIdleTimer();
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
    };
  }, [clearIdleTimer]);

  return {
    media,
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
    loop,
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
    openBrowserFile,
    returnToSanctuary,
    togglePlay,
    seekTo,
    seekBy,
    setVolume,
    toggleMute,
    cyclePlaybackRate,
    toggleLoop,
    toggleFullscreen,
    togglePin,
    handleMinimize,
    handleToggleMaximize,
    handleClose,
  };
}
