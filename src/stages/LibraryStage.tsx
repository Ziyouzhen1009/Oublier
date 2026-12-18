import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
} from "react";
import { LayoutGroup, motion } from "motion/react";
import {
  SketchAlbumIcon,
  SketchArtistIcon,
  SketchBackIcon,
  SketchClapboardArtwork,
  SketchClockIcon,
  SketchCloseIcon,
  SketchFilmIcon,
  SketchFolderIcon,
  SketchGearIcon,
  SketchGridIcon,
  SketchHomeTriangleIcon,
  SketchListIcon,
  SketchMaximizeIcon,
  SketchMenuIcon,
  SketchMinusIcon,
  SketchNoteIcon,
  SketchPauseIcon,
  SketchPinIcon,
  SketchPlayMiniIcon,
  SketchPlayTriangle,
  SketchPlusIcon,
  SketchResetIcon,
  SketchRestoreIcon,
  SketchSearchIcon,
  SketchSkipBackIcon,
  SketchSkipForwardIcon,
  SketchSpinnerIcon,
  SketchVinylArtwork,
} from "@/components/sketch/SketchIcons";
import { SketchCoverCanvas } from "@/components/sketch/SketchCoverCanvas";
import { SettingsView } from "@/components/settings/SettingsView";
import {
  getMediaArtworkUrl,
  libraryAddFolder,
  libraryRemoveFolder,
  libraryScan,
  openFolderDialog,
} from "@/bridge/mediaBridge";
import { isInteractiveDragTarget, startWindowDrag } from "@/bridge/windowBridge";
import {
  formatFileSize,
  formatTime,
  type AudioMetadataPayload,
  type AudioOutputConfig,
  type AudioOutputDevice,
  type LibraryFolder,
  type LibraryMediaItem,
  type MediaItem,
  type PlaybackPreferences,
  type RecentMediaItem,
} from "@/core/types";

type NavKey = "home" | "video" | "audio" | "recent" | "folder" | "settings";
type MusicTabKey = "songs" | "artists" | "albums";
type SortKey = "modified" | "name" | "size" | "artist" | "album";
type ViewMode = "grid" | "list";

interface ArtistGroup {
  key: string;
  name: string;
  coverUrl: string | null;
  songs: LibraryMediaItem[];
  albumKeys: string[];
  albumCount: number;
}

interface AlbumGroup {
  key: string;
  name: string;
  artist: string;
  coverUrl: string | null;
  songs: LibraryMediaItem[];
  totalDuration: number;
}

interface LibraryStageProps {
  activeMedia: MediaItem | null;
  activeAudioMeta: AudioMetadataPayload | null;
  isPlaying: boolean;
  hasMultiple: boolean;
  isDraggingFile: boolean;
  recentItems: RecentMediaItem[];
  isMaximized: boolean;
  isFullscreen: boolean;
  isPinned: boolean;
  audioOutput: AudioOutputConfig;
  audioDevices: AudioOutputDevice[];
  prefs: PlaybackPreferences;
  onRefreshAudioDevices: () => void;
  onSelectAudioOutputDevice: (deviceId: string | null) => void;
  onToggleWasapiExclusive: () => void;
  onUpdatePrefs: (patch: Partial<PlaybackPreferences>) => void;
  onPlayItems: (paths: string[], activePath: string, sourceLabel: string) => void;
  onPlaySinglePath: (path: string) => void;
  onClearRecent: () => void;
  onResumePlaybackView: () => void;
  onTogglePlay: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onOpenFilePicker: () => void;
  onTogglePin: () => void;
  onMinimize: () => void;
  onToggleMaximize: () => void;
  onClose: () => void;
}

const INITIAL_RENDER_CAP = 140;
const UNKNOWN_ARTIST = "未知艺人";
const UNKNOWN_ALBUM = "未归类专辑";

function formatModifiedDate(ms: number): string {
  if (!ms || !Number.isFinite(ms)) return "";
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatTotalDuration(sec: number): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return "";
  const mins = Math.round(sec / 60);
  if (mins < 1) return "不足 1 分钟";
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? `${h} 小时 ${m} 分钟` : `${h} 小时`;
  }
  return `${mins} 分钟`;
}

function compareTracksForAlbum(a: LibraryMediaItem, b: LibraryMediaItem): number {
  const ta = a.trackNumber ?? Number.MAX_SAFE_INTEGER;
  const tb = b.trackNumber ?? Number.MAX_SAFE_INTEGER;
  if (ta !== tb) return ta - tb;
  return a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: "base" });
}

function LibraryThumb({
  item,
  compact = false,
  round = false,
}: {
  item: Pick<LibraryMediaItem, "kind" | "thumbUrl" | "coverUrl" | "title">;
  compact?: boolean;
  round?: boolean;
}) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const src = item.kind === "video" ? item.thumbUrl : item.coverUrl;

  useEffect(() => {
    setLoaded(false);
    setFailed(false);
  }, [src]);

  return (
    <div
      className={`lib-art-box ${compact ? "lib-art-compact" : ""} ${round ? "lib-art-round" : ""}`}
      data-kind={item.kind}
    >
      {src && !failed && (
        <img
          src={src}
          alt={item.title}
          loading="lazy"
          decoding="async"
          className="lib-art-img"
          data-loaded={loaded ? "true" : "false"}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
        />
      )}
      {(!src || failed || !loaded) && (
        <div className="lib-art-fallback" aria-hidden="true">
          {item.kind === "video" ? (
            <SketchClapboardArtwork size={compact ? 26 : 52} tone="light" />
          ) : (
            <SketchVinylArtwork size={compact ? 28 : 66} tone="light" />
          )}
        </div>
      )}
    </div>
  );
}

export function LibraryStage({
  activeMedia,
  activeAudioMeta,
  isPlaying,
  hasMultiple,
  isDraggingFile,
  recentItems,
  isMaximized,
  isFullscreen,
  isPinned,
  audioOutput,
  audioDevices,
  prefs,
  onRefreshAudioDevices,
  onSelectAudioOutputDevice,
  onToggleWasapiExclusive,
  onUpdatePrefs,
  onPlayItems,
  onPlaySinglePath,
  onClearRecent,
  onResumePlaybackView,
  onTogglePlay,
  onPrevious,
  onNext,
  onOpenFilePicker,
  onTogglePin,
  onMinimize,
  onToggleMaximize,
  onClose,
}: LibraryStageProps) {
  const [folders, setFolders] = useState<LibraryFolder[]>([]);
  const [items, setItems] = useState<LibraryMediaItem[]>([]);
  const [scanning, setScanning] = useState(true);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [nav, setNav] = useState<NavKey>("home");
  const [selectedFolder, setSelectedFolder] = useState<string | null>(null);
  const [musicTab, setMusicTab] = useState<MusicTabKey>("songs");
  const [selectedArtistKey, setSelectedArtistKey] = useState<string | null>(null);
  const [selectedAlbumKey, setSelectedAlbumKey] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<SortKey>("modified");
  const [videoViewMode, setVideoViewMode] = useState<ViewMode>("grid");
  const [songsViewMode, setSongsViewMode] = useState<ViewMode>("list");
  const [renderLimit, setRenderLimit] = useState(INITIAL_RENDER_CAP);

  // Subtle proximity & hover reactions on the iconic pure-white Home play triangle
  const homeCanvasRef = useRef<HTMLDivElement | null>(null);
  const [triHovering, setTriHovering] = useState(false);
  const [triNear, setTriNear] = useState(false);

  const isExpanded = isMaximized || isFullscreen;

  const runScan = useCallback(async () => {
    setScanning(true);
    try {
      const payload = await libraryScan();
      setFolders(payload.folders);
      setItems(payload.items);
    } catch {
      // Preserve last known library state
    } finally {
      setScanning(false);
    }
  }, []);

  useEffect(() => {
    void runScan();
  }, [runScan]);

  useEffect(() => {
    setRenderLimit(INITIAL_RENDER_CAP);
  }, [nav, selectedFolder, musicTab, selectedArtistKey, selectedAlbumKey, query, sortBy]);

  const handleAddFolder = async () => {
    const picked = await openFolderDialog();
    if (!picked) return;
    try {
      const nextFolders = await libraryAddFolder(picked);
      setFolders(nextFolders);
      setNav("folder");
      setSelectedFolder(picked);
      await runScan();
    } catch {
      // Ignore invalid path
    }
  };

  const handleRemoveFolder = async (folderPath: string) => {
    const nextFolders = await libraryRemoveFolder(folderPath);
    setFolders(nextFolders);
    if (selectedFolder === folderPath) {
      setSelectedFolder(null);
      if (nav === "folder") setNav("home");
    }
    await runScan();
  };

  const handleHeaderMouseDown = (e: MouseEvent<HTMLElement>) => {
    if (e.button !== 0 || isInteractiveDragTarget(e.target)) return;
    e.preventDefault();
    if (e.detail === 2) {
      onToggleMaximize();
    } else {
      void startWindowDrag();
    }
  };

  const handleHomeMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    const rect = homeCanvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dist = Math.hypot(e.clientX - cx, e.clientY - cy);
    setTriNear(dist < 185);
  };

  const counts = useMemo(() => {
    let video = 0;
    let audio = 0;
    const byFolder = new Map<string, number>();
    for (const item of items) {
      if (item.kind === "video") video++;
      else audio++;
      byFolder.set(item.folderPath, (byFolder.get(item.folderPath) ?? 0) + 1);
    }
    return { total: items.length, video, audio, byFolder };
  }, [items]);

  const scannedByPath = useMemo(() => {
    const map = new Map<string, LibraryMediaItem>();
    for (const item of items) {
      map.set(item.path.toLowerCase(), item);
    }
    return map;
  }, [items]);

  const allAudioItems = useMemo(
    () => items.filter((it) => it.kind === "audio"),
    [items]
  );

  // Build Artists & Albums indexes across local music
  const { artistGroups, albumGroups, artistByKey, albumByKey } = useMemo(() => {
    const artistMap = new Map<string, ArtistGroup>();
    const albumMap = new Map<string, AlbumGroup>();

    for (const song of allAudioItems) {
      const rawArtist = song.artist?.trim() || UNKNOWN_ARTIST;
      const artistKey = rawArtist.toLowerCase();
      const rawAlbum = song.album?.trim() || UNKNOWN_ALBUM;
      const albumKey = `${rawAlbum.toLowerCase()}__${rawAlbum === UNKNOWN_ALBUM ? "misc" : artistKey}`;

      let ag = artistMap.get(artistKey);
      if (!ag) {
        ag = {
          key: artistKey,
          name: rawArtist,
          coverUrl: song.coverUrl,
          songs: [],
          albumKeys: [],
          albumCount: 0,
        };
        artistMap.set(artistKey, ag);
      }
      ag.songs.push(song);
      if (!ag.coverUrl && song.coverUrl) ag.coverUrl = song.coverUrl;
      if (!ag.albumKeys.includes(albumKey)) {
        ag.albumKeys.push(albumKey);
      }

      let alb = albumMap.get(albumKey);
      if (!alb) {
        alb = {
          key: albumKey,
          name: rawAlbum,
          artist: rawArtist,
          coverUrl: song.coverUrl,
          songs: [],
          totalDuration: 0,
        };
        albumMap.set(albumKey, alb);
      }
      alb.songs.push(song);
      if (!alb.coverUrl && song.coverUrl) alb.coverUrl = song.coverUrl;
      if (song.durationSec && song.durationSec > 0) {
        alb.totalDuration += song.durationSec;
      }
    }

    const artists = Array.from(artistMap.values()).map((a) => {
      a.songs.sort(compareTracksForAlbum);
      a.albumCount = a.albumKeys.length;
      return a;
    });
    artists.sort((a, b) => {
      if (a.name === UNKNOWN_ARTIST) return 1;
      if (b.name === UNKNOWN_ARTIST) return -1;
      if (b.songs.length !== a.songs.length) return b.songs.length - a.songs.length;
      return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
    });

    const albums = Array.from(albumMap.values()).map((al) => {
      al.songs.sort(compareTracksForAlbum);
      return al;
    });
    albums.sort((a, b) => {
      if (a.name === UNKNOWN_ALBUM) return 1;
      if (b.name === UNKNOWN_ALBUM) return -1;
      return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
    });

    return {
      artistGroups: artists,
      albumGroups: albums,
      artistByKey: artistMap,
      albumByKey: albumMap,
    };
  }, [allAudioItems]);

  const normalizedQuery = query.trim().toLowerCase();

  // Filtered Audio songs (for 音乐 -> 全部歌曲)
  const filteredAudioSongs = useMemo(() => {
    let list = allAudioItems;
    if (normalizedQuery) {
      list = list.filter(
        (it) =>
          it.title.toLowerCase().includes(normalizedQuery) ||
          (it.artist ?? "").toLowerCase().includes(normalizedQuery) ||
          (it.album ?? "").toLowerCase().includes(normalizedQuery) ||
          it.parentName.toLowerCase().includes(normalizedQuery) ||
          it.extension.toLowerCase().includes(normalizedQuery)
      );
    }
    const sorted = [...list];
    if (sortBy === "name") {
      sorted.sort((a, b) =>
        a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: "base" })
      );
    } else if (sortBy === "artist") {
      sorted.sort((a, b) =>
        (a.artist ?? "zzz").localeCompare(b.artist ?? "zzz", undefined, { sensitivity: "base" }) ||
        a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: "base" })
      );
    } else if (sortBy === "album") {
      sorted.sort((a, b) =>
        (a.album ?? "zzz").localeCompare(b.album ?? "zzz", undefined, { sensitivity: "base" }) ||
        compareTracksForAlbum(a, b)
      );
    } else if (sortBy === "size") {
      sorted.sort((a, b) => b.fileSize - a.fileSize);
    } else {
      sorted.sort((a, b) => b.modifiedMs - a.modifiedMs);
    }
    return sorted;
  }, [allAudioItems, normalizedQuery, sortBy]);

  const filteredArtists = useMemo(() => {
    if (!normalizedQuery) return artistGroups;
    return artistGroups.filter(
      (a) =>
        a.name.toLowerCase().includes(normalizedQuery) ||
        a.songs.some((s) => s.title.toLowerCase().includes(normalizedQuery))
    );
  }, [artistGroups, normalizedQuery]);

  const filteredAlbums = useMemo(() => {
    if (!normalizedQuery) return albumGroups;
    return albumGroups.filter(
      (al) =>
        al.name.toLowerCase().includes(normalizedQuery) ||
        al.artist.toLowerCase().includes(normalizedQuery) ||
        al.songs.some((s) => s.title.toLowerCase().includes(normalizedQuery))
    );
  }, [albumGroups, normalizedQuery]);

  // Filtered Video or Folder items
  const filteredGeneralItems = useMemo(() => {
    if (nav !== "video" && nav !== "folder") return [];
    let list = items;
    if (nav === "video") {
      list = list.filter((it) => it.kind === "video");
    } else if (selectedFolder) {
      list = list.filter((it) => it.folderPath === selectedFolder);
    }
    if (normalizedQuery) {
      list = list.filter(
        (it) =>
          it.title.toLowerCase().includes(normalizedQuery) ||
          (it.artist ?? "").toLowerCase().includes(normalizedQuery) ||
          (it.album ?? "").toLowerCase().includes(normalizedQuery) ||
          it.parentName.toLowerCase().includes(normalizedQuery) ||
          it.extension.toLowerCase().includes(normalizedQuery)
      );
    }
    const sorted = [...list];
    if (sortBy === "name") {
      sorted.sort((a, b) =>
        a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: "base" })
      );
    } else if (sortBy === "size") {
      sorted.sort((a, b) => b.fileSize - a.fileSize);
    } else {
      sorted.sort((a, b) => b.modifiedMs - a.modifiedMs);
    }
    return sorted;
  }, [items, nav, normalizedQuery, selectedFolder, sortBy]);

  const filteredRecent = useMemo(() => {
    if (!normalizedQuery) return recentItems;
    return recentItems.filter(
      (it) =>
        it.title.toLowerCase().includes(normalizedQuery) ||
        it.parentName.toLowerCase().includes(normalizedQuery)
    );
  }, [normalizedQuery, recentItems]);

  const activeArtistDetail = selectedArtistKey
    ? artistByKey.get(selectedArtistKey) ?? null
    : null;
  const activeAlbumDetail = selectedAlbumKey
    ? albumByKey.get(selectedAlbumKey) ?? null
    : null;

  const jumpToArtist = (artistName: string | null | undefined) => {
    const clean = artistName?.trim() || UNKNOWN_ARTIST;
    const key = clean.toLowerCase();
    if (!artistByKey.has(key)) return;
    setNav("audio");
    setMusicTab("artists");
    setSelectedAlbumKey(null);
    setSelectedArtistKey(key);
  };

  const jumpToAlbum = (
    albumName: string | null | undefined,
    artistName: string | null | undefined
  ) => {
    const cleanAlb = albumName?.trim() || UNKNOWN_ALBUM;
    const cleanArt = artistName?.trim() || UNKNOWN_ARTIST;
    const key = `${cleanAlb.toLowerCase()}__${cleanAlb === UNKNOWN_ALBUM ? "misc" : cleanArt.toLowerCase()}`;
    if (!albumByKey.has(key)) return;
    setNav("audio");
    setMusicTab("albums");
    setSelectedArtistKey(null);
    setSelectedAlbumKey(key);
  };

  const playSongPool = (pool: LibraryMediaItem[], target: LibraryMediaItem, label: string) => {
    if (pool.length === 0) return;
    onPlayItems(
      pool.map((it) => it.path),
      target.path,
      label
    );
  };

  const handlePlayGeneralItem = (target: LibraryMediaItem) => {
    const sameKind = filteredGeneralItems.filter((it) => it.kind === target.kind);
    const pool = sameKind.length > 0 ? sameKind : filteredGeneralItems;
    const label =
      nav === "video"
        ? "本地视频"
        : folders.find((f) => f.path === selectedFolder)?.label ?? "本地文件夹";
    onPlayItems(
      pool.map((it) => it.path),
      target.path,
      label
    );
  };

  const selectNav = (next: NavKey) => {
    setNav(next);
    if (next !== "folder") setSelectedFolder(null);
    if (next === "audio") {
      setSelectedArtistKey(null);
      setSelectedAlbumKey(null);
    }
    if (next === "video" && (sortBy === "artist" || sortBy === "album")) {
      setSortBy("modified");
    }
  };

  const activeFolderLabel = selectedFolder
    ? folders.find((f) => f.path === selectedFolder)?.label ?? "本地文件夹"
    : "本地文件夹";

  const isHomeCanvas = nav === "home";

  // Latest played media item for Home spinning disc & Dock morph
  const latestHomeMedia = useMemo(() => {
    if (activeMedia) {
      const matched = scannedByPath.get(activeMedia.path.toLowerCase());
      return {
        path: activeMedia.path,
        title: activeMedia.title,
        kind: activeMedia.kind,
        isActive: true,
        artist: activeAudioMeta?.artist ?? matched?.artist ?? null,
        album: activeAudioMeta?.album ?? matched?.album ?? null,
        parentName: matched?.parentName ?? null,
        matched,
      };
    }
    const latest = recentItems[0];
    if (!latest) return null;
    const matched = scannedByPath.get(latest.path.toLowerCase());
    return {
      path: latest.path,
      title: latest.title,
      kind: latest.kind,
      isActive: false,
      artist: matched?.artist ?? null,
      album: matched?.album ?? null,
      parentName: matched?.parentName ?? latest.parentName,
      matched,
    };
  }, [activeAudioMeta?.album, activeAudioMeta?.artist, activeMedia, recentItems, scannedByPath]);

  const directHomeArtworkUrl = useMemo(() => {
    if (!latestHomeMedia) return null;
    if (latestHomeMedia.isActive && latestHomeMedia.kind === "audio" && activeAudioMeta?.coverUrl) {
      return activeAudioMeta.coverUrl;
    }
    const matched = latestHomeMedia.matched;
    if (matched) {
      if (latestHomeMedia.kind === "audio" && matched.coverUrl) {
        return matched.coverUrl;
      }
      if (latestHomeMedia.kind === "video" && matched.thumbUrl) {
        const base = matched.thumbUrl.split("?")[0];
        return `${base}?t=6&w=960`;
      }
    }
    return null;
  }, [activeAudioMeta?.coverUrl, latestHomeMedia]);

  const [fallbackHomeArtworkUrl, setFallbackHomeArtworkUrl] = useState<string | null>(null);

  useEffect(() => {
    setFallbackHomeArtworkUrl(null);
    if (!latestHomeMedia?.path || directHomeArtworkUrl) return;
    let cancelled = false;
    void getMediaArtworkUrl(latestHomeMedia.path).then((url) => {
      if (!cancelled && url) {
        setFallbackHomeArtworkUrl(url);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [directHomeArtworkUrl, latestHomeMedia?.path]);

  const resolvedHomeArtworkUrl = directHomeArtworkUrl ?? fallbackHomeArtworkUrl;

  const isSettingsView = nav === "settings";
  const hasFullBleedHomeArt = isHomeCanvas && Boolean(resolvedHomeArtworkUrl);
  const homeMediaSubtitle = latestHomeMedia
    ? latestHomeMedia.kind === "audio"
      ? [latestHomeMedia.artist, latestHomeMedia.album].filter(Boolean).join(" · ") ||
        latestHomeMedia.parentName ||
        ""
      : latestHomeMedia.parentName || ""
    : "";

  const handlePrimaryPlayToggle = () => {
    if (!latestHomeMedia) {
      onOpenFilePicker();
      return;
    }
    if (latestHomeMedia.isActive) {
      onTogglePlay();
    } else {
      onPlaySinglePath(latestHomeMedia.path);
    }
  };

  const handleEnterPlaybackStage = () => {
    if (!latestHomeMedia) {
      onOpenFilePicker();
      return;
    }
    if (latestHomeMedia.isActive) {
      onResumePlaybackView();
    } else {
      onPlaySinglePath(latestHomeMedia.path);
    }
  };

  const isHomeDiscSpinning = latestHomeMedia
    ? latestHomeMedia.isActive
      ? isPlaying
      : true
    : false;

  return (
    <motion.section
      className="stage library-stage"
      data-home={isHomeCanvas ? "true" : "false"}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
    >
      {/* Left Collapsible Classic Sketchbook Rail (54px collapsed matching user's home screenshot!) */}
      <motion.aside
        className="lib-rail"
        data-expanded={sidebarOpen ? "true" : "false"}
        initial={false}
        animate={{ width: sidebarOpen ? 220 : 54 }}
        transition={{ type: "spring", stiffness: 380, damping: 34 }}
      >
        {/* Top ≡ Hamburger Toggle */}
        <div className="lib-rail-top">
          <button
            type="button"
            className="lib-rail-menu-btn"
            onClick={() => setSidebarOpen((v) => !v)}
            title={sidebarOpen ? "收起侧边栏" : "展开媒体书架侧栏"}
            aria-label={sidebarOpen ? "收起侧边栏" : "展开媒体书架侧栏"}
            aria-expanded={sidebarOpen}
          >
            <SketchMenuIcon size={20} expanded={sidebarOpen} />
          </button>
          {sidebarOpen && <span className="lib-rail-brand">Oublier</span>}
        </div>

        {/* Core Navigation Rail */}
        <nav className="lib-rail-nav" aria-label="主导航">
          <button
            type="button"
            className="lib-rail-item"
            data-active={nav === "home" ? "true" : "false"}
            onClick={() => selectNav("home")}
            title="首页"
          >
            <span className="lib-rail-ico">
              <SketchHomeTriangleIcon size={17} />
            </span>
            {sidebarOpen && (
              <>
                <span className="lib-rail-text">首页</span>
              </>
            )}
          </button>

          <button
            type="button"
            className="lib-rail-item"
            data-active={nav === "video" ? "true" : "false"}
            onClick={() => selectNav("video")}
            title="本地视频"
          >
            <span className="lib-rail-ico">
              <SketchFilmIcon size={16.5} />
            </span>
            {sidebarOpen && (
              <>
                <span className="lib-rail-text">本地视频</span>
                <span className="lib-rail-count tabular-nums">{counts.video}</span>
              </>
            )}
          </button>

          <button
            type="button"
            className="lib-rail-item"
            data-active={nav === "audio" ? "true" : "false"}
            onClick={() => selectNav("audio")}
            title="本地音乐"
          >
            <span className="lib-rail-ico">
              <SketchNoteIcon size={16.5} />
            </span>
            {sidebarOpen && (
              <>
                <span className="lib-rail-text">本地音乐</span>
                <span className="lib-rail-count tabular-nums">{counts.audio}</span>
              </>
            )}
          </button>

          <button
            type="button"
            className="lib-rail-item"
            data-active={nav === "recent" ? "true" : "false"}
            onClick={() => selectNav("recent")}
            title="最近播放"
          >
            <span className="lib-rail-ico">
              <SketchClockIcon size={16.5} />
            </span>
            {sidebarOpen && (
              <>
                <span className="lib-rail-text">最近播放</span>
                <span className="lib-rail-count tabular-nums">{recentItems.length}</span>
              </>
            )}
          </button>
        </nav>

        {/* Watched Folders (Expanded View) */}
        {sidebarOpen && (
          <div className="lib-rail-folders">
            <div className="lib-rail-divider" />
            <div className="lib-rail-section-hdr">
              <span>本地文件夹</span>
              <button
                type="button"
                className="lib-rail-add-chip"
                onClick={() => void handleAddFolder()}
                title="添加本地媒体文件夹"
              >
                <SketchPlusIcon size={12} />
                <span>添加</span>
              </button>
            </div>

            <div className="lib-folder-list">
              {folders.map((folder) => {
                const isSelected = nav === "folder" && selectedFolder === folder.path;
                const count = counts.byFolder.get(folder.path) ?? 0;
                return (
                  <div
                    key={folder.path}
                    className="lib-folder-row"
                    data-active={isSelected ? "true" : "false"}
                  >
                    <button
                      type="button"
                      className="lib-folder-select-btn"
                      onClick={() => {
                        setNav("folder");
                        setSelectedFolder(folder.path);
                      }}
                      title={folder.path}
                    >
                      <SketchFolderIcon size={14} />
                      <span className="lib-folder-name">{folder.label}</span>
                      <span className="lib-rail-count tabular-nums">{count}</span>
                    </button>
                    <button
                      type="button"
                      className="lib-folder-remove-btn"
                      onClick={() => void handleRemoveFolder(folder.path)}
                      title="从书架移除（不删除硬盘文件）"
                      aria-label={`移除 ${folder.label}`}
                    >
                      <SketchCloseIcon size={11} />
                    </button>
                  </div>
                );
              })}

              {folders.length === 0 && (
                <div className="lib-folder-empty">尚未添加媒体目录</div>
              )}
            </div>
          </div>
        )}

        {/* Settings Entry pinned cleanly at Rail Bottom */}
        <div className="lib-rail-bottom">
          <button
            type="button"
            className="lib-rail-item"
            data-active={nav === "settings" ? "true" : "false"}
            onClick={() => selectNav("settings")}
            title="设置"
          >
            <span className="lib-rail-ico">
              <SketchGearIcon size={16.5} />
            </span>
            {sidebarOpen && <span className="lib-rail-text">设置</span>}
          </button>
        </div>
      </motion.aside>

      {/* Right Unified Workspace wrapped in LayoutGroup for Center Disc <-> Bottom-Left Dock flight */}
      <LayoutGroup id="oublier-home-dock-morph">
      <div className="lib-main-column" data-home-fullbleed={isHomeCanvas ? "true" : "false"}>
        {/* Draggable Top Header — Floating overlay on full-bleed 首页, clean title on 设置, searchable on Library */}
        <header
          className="lib-topbar"
          data-minimal={isHomeCanvas ? "true" : "false"}
          data-overlay={isHomeCanvas ? "true" : "false"}
          data-has-art={hasFullBleedHomeArt ? "true" : "false"}
          onMouseDown={handleHeaderMouseDown}
        >
          {isSettingsView ? (
            <div className="lib-topbar-title-bar">
              <SketchGearIcon size={17} />
              <h1 className="lib-topbar-page-title">设置</h1>
            </div>
          ) : !isHomeCanvas ? (
            <>
              <div
                className="lib-search-wrap"
                data-no-drag="true"
                onMouseDown={(e) => e.stopPropagation()}
              >
                <SketchSearchIcon size={15} className="lib-search-icon" />
                <input
                  type="text"
                  className="lib-search-input"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={
                    nav === "audio"
                      ? "搜歌名、艺人或专辑…"
                      : nav === "video"
                        ? "搜视频名称或文件夹…"
                        : "搜歌名、艺人、专辑或影片…"
                  }
                  aria-label="搜索本地媒体"
                />
                {query && (
                  <button
                    type="button"
                    className="lib-search-clear"
                    onClick={() => setQuery("")}
                    title="清空搜索"
                    aria-label="清空搜索"
                  >
                    <SketchCloseIcon size={12} />
                  </button>
                )}
              </div>

              <div
                className="lib-topbar-actions"
                data-no-drag="true"
                onMouseDown={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  className="lib-ink-pill-btn"
                  onClick={onOpenFilePicker}
                  title="打开本地文件"
                >
                  <SketchFolderIcon size={14} />
                  <span>选文件</span>
                </button>
                <button
                  type="button"
                  className="lib-ink-icon-btn"
                  onClick={() => void runScan()}
                  disabled={scanning}
                  title="刷新本地扫描"
                  aria-label="刷新本地扫描"
                >
                  <SketchResetIcon size={15.5} className={scanning ? "sketch-spinner-svg" : ""} />
                </button>
              </div>
            </>
          ) : (
            <div className="lib-topbar-drag-fill" />
          )}

          {/* Classic Monochrome Hand-Drawn Window Controls (📌 — ↓ ×) matching screenshot */}
          <div
            className="lib-win-controls"
            data-no-drag="true"
            onMouseDown={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="lib-win-btn"
              data-active={isPinned ? "true" : "false"}
              onClick={onTogglePin}
              title={isPinned ? "取消置顶" : "窗口置顶"}
              aria-label="置顶窗口"
            >
              <SketchPinIcon size={16} />
            </button>
            <button
              type="button"
              className="lib-win-btn"
              onClick={onMinimize}
              title="最小化"
              aria-label="最小化"
            >
              <SketchMinusIcon size={16} />
            </button>
            <button
              type="button"
              className="lib-win-btn"
              onClick={onToggleMaximize}
              title={isExpanded ? "还原窗口" : "最大化窗口"}
              aria-label={isExpanded ? "还原窗口" : "最大化窗口"}
            >
              {isExpanded ? (
                <SketchRestoreIcon size={16} />
              ) : (
                <SketchMaximizeIcon size={16} />
              )}
            </button>
            <button
              type="button"
              className="lib-win-btn"
              data-danger="true"
              onClick={onClose}
              title={
                activeMedia?.kind === "audio" && isPlaying
                  ? "收为手绘精灵小窗继续播放"
                  : "收起为桌面悬浮精灵"
              }
              aria-label="收起窗口"
            >
              <SketchCloseIcon size={16} />
            </button>
          </div>
        </header>

        {/* Main Content Switcher */}
        <div className="lib-stage-body">
          {/* ============================================================== */}
          {/* TAB 1: Colorful Blurred Backdrop + Spinning Hand-Drawn Disc    */}
          {/* Controls sit neatly beneath the disc (no bottom bar on Home!)  */}
          {/* ============================================================== */}
          {nav === "home" && (
            <div
              ref={homeCanvasRef}
              className="lib-home-canvas lib-home-turntable"
              onMouseMove={handleHomeMouseMove}
              onMouseLeave={() => {
                setTriNear(false);
                setTriHovering(false);
              }}
            >
              {/* Soft Colorful Blurred Album / Video Ambient Backdrop */}
              {resolvedHomeArtworkUrl && (
                <div className="home-color-blur-backdrop" aria-hidden="true">
                  <img
                    src={resolvedHomeArtworkUrl}
                    alt=""
                    className="home-color-blur-img"
                    draggable={false}
                  />
                  <div className="home-color-blur-wash" />
                </div>
              )}

              {latestHomeMedia ? (
                <div className="home-disc-stage">
                  {/* Shared-element circular spinning hand-drawn cover disc (morphs to bottom-left dock!) */}
                  <motion.div
                    layoutId="oublier-vinyl-disc"
                    className="home-disc-orbit"
                    style={{ borderRadius: "50%" }}
                    transition={{ type: "spring", stiffness: 245, damping: 27, mass: 0.92 }}
                  >
                    <button
                      type="button"
                      className="home-disc-hit"
                      onClick={handleEnterPlaybackStage}
                      title={latestHomeMedia.isActive ? "回到播放界面" : `继续播放 · ${latestHomeMedia.title}`}
                      aria-label={latestHomeMedia.title}
                    >
                      <span
                        className="home-disc-rotor"
                        data-spinning={isHomeDiscSpinning ? "true" : "false"}
                        data-idle={!latestHomeMedia.isActive ? "true" : "false"}
                      >
                        <SketchCoverCanvas
                          src={resolvedHomeArtworkUrl}
                          alt={latestHomeMedia.title}
                          size={560}
                          className="home-disc-sketch-img"
                          fallback={
                            <span className="home-disc-fallback" aria-hidden="true">
                              {latestHomeMedia.kind === "audio" ? (
                                <SketchVinylArtwork size={252} tone="light" />
                              ) : (
                                <SketchClapboardArtwork size={112} tone="light" />
                              )}
                            </span>
                          }
                        />
                        <span className="home-disc-grooves" aria-hidden="true" />
                        <span className="home-disc-spindle" aria-hidden="true" />
                      </span>
                    </button>
                  </motion.div>

                  {/* Track Title & Inline Controls (moved up directly under the spinning disc!) */}
                  <motion.div
                    className="home-disc-meta"
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                  >
                    <h2 className="home-disc-title" title={latestHomeMedia.title}>
                      {latestHomeMedia.title}
                    </h2>
                    {homeMediaSubtitle && (
                      <p className="home-disc-sub" title={homeMediaSubtitle}>
                        {homeMediaSubtitle}
                      </p>
                    )}

                    <div className="home-inline-bar">
                      <button
                        type="button"
                        className="lib-dock-btn home-inline-circle-btn"
                        onClick={onPrevious}
                        disabled={!latestHomeMedia.isActive || !hasMultiple}
                        title="上一项"
                        aria-label="上一项"
                      >
                        <SketchSkipBackIcon size={15.5} />
                      </button>
                      <button
                        type="button"
                        className="lib-dock-btn lib-dock-play-btn home-inline-play-btn"
                        onClick={handlePrimaryPlayToggle}
                        title={latestHomeMedia.isActive && isPlaying ? "暂停" : "播放"}
                        aria-label={latestHomeMedia.isActive && isPlaying ? "暂停" : "播放"}
                      >
                        {latestHomeMedia.isActive && isPlaying ? (
                          <SketchPauseIcon size={17} />
                        ) : (
                          <SketchPlayMiniIcon size={18} className="play-orb-sketch-tri" />
                        )}
                      </button>
                      <button
                        type="button"
                        className="lib-dock-btn home-inline-circle-btn"
                        onClick={onNext}
                        disabled={!latestHomeMedia.isActive || !hasMultiple}
                        title="下一项"
                        aria-label="下一项"
                      >
                        <SketchSkipForwardIcon size={15.5} />
                      </button>
                    </div>
                  </motion.div>
                </div>
              ) : (
                <motion.button
                  type="button"
                  className="lib-home-triangle-btn"
                  onClick={onOpenFilePicker}
                  onMouseEnter={() => setTriHovering(true)}
                  onMouseLeave={() => setTriHovering(false)}
                  whileHover={{ scale: 1.045, rotate: -1.2 }}
                  whileTap={{ scale: 0.94, rotate: 0.8 }}
                  transition={{ type: "spring", stiffness: 360, damping: 24 }}
                  title="轻点选择本地视频或音频，或直接拖入播放"
                  aria-label="选择本地视频或音频播放"
                >
                  <SketchPlayTriangle
                    isNear={triNear}
                    isHovering={triHovering}
                    isDragging={isDraggingFile}
                  />
                </motion.button>
              )}
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 5: Minimalist Single-Page Hand-Drawn Settings              */}
          {/* ============================================================== */}
          {nav === "settings" && (
            <SettingsView
              audioOutput={audioOutput}
              audioDevices={audioDevices}
              prefs={prefs}
              onRefreshAudioDevices={onRefreshAudioDevices}
              onSelectAudioOutputDevice={onSelectAudioOutputDevice}
              onToggleWasapiExclusive={onToggleWasapiExclusive}
              onUpdatePrefs={onUpdatePrefs}
            />
          )}

          {/* ============================================================== */}
          {/* TAB 2: Local Music (全部歌曲 / 艺人 / 专辑 + Detail Drilldown)  */}
          {/* ============================================================== */}
          {nav === "audio" && (
            <div className="lib-content">
              {/* Music Sub-header: Sub-tabs + Sort/View + Play All */}
              {!activeArtistDetail && !activeAlbumDetail && (
                <div className="lib-toolbar">
                  <div className="lib-music-tabs" role="tablist" aria-label="本地音乐分类">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={musicTab === "songs"}
                      className="lib-music-tab"
                      data-active={musicTab === "songs" ? "true" : "false"}
                      onClick={() => setMusicTab("songs")}
                    >
                      <SketchNoteIcon size={14} />
                      <span>全部歌曲</span>
                      <span className="lib-tab-num tabular-nums">{filteredAudioSongs.length}</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={musicTab === "artists"}
                      className="lib-music-tab"
                      data-active={musicTab === "artists" ? "true" : "false"}
                      onClick={() => setMusicTab("artists")}
                    >
                      <SketchArtistIcon size={14.5} />
                      <span>艺人</span>
                      <span className="lib-tab-num tabular-nums">{filteredArtists.length}</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={musicTab === "albums"}
                      className="lib-music-tab"
                      data-active={musicTab === "albums" ? "true" : "false"}
                      onClick={() => setMusicTab("albums")}
                    >
                      <SketchAlbumIcon size={14.5} />
                      <span>专辑</span>
                      <span className="lib-tab-num tabular-nums">{filteredAlbums.length}</span>
                    </button>
                  </div>

                  <div className="lib-toolbar-controls">
                    {musicTab === "songs" && (
                      <>
                        <div className="lib-seg-group" role="group" aria-label="歌曲排序">
                          {(
                            [
                              ["modified", "最新"],
                              ["name", "歌名"],
                              ["artist", "艺人"],
                              ["album", "专辑"],
                            ] as [SortKey, string][]
                          ).map(([key, label]) => (
                            <button
                              key={key}
                              type="button"
                              className="lib-seg-btn"
                              data-active={sortBy === key ? "true" : "false"}
                              onClick={() => setSortBy(key)}
                            >
                              {label}
                            </button>
                          ))}
                        </div>

                        <div className="lib-seg-group" role="group" aria-label="视图切换">
                          <button
                            type="button"
                            className="lib-seg-btn lib-seg-icon"
                            data-active={songsViewMode === "list" ? "true" : "false"}
                            onClick={() => setSongsViewMode("list")}
                            title="曲目列表"
                            aria-label="曲目列表"
                          >
                            <SketchListIcon size={14} />
                          </button>
                          <button
                            type="button"
                            className="lib-seg-btn lib-seg-icon"
                            data-active={songsViewMode === "grid" ? "true" : "false"}
                            onClick={() => setSongsViewMode("grid")}
                            title="封面网格"
                            aria-label="封面网格"
                          >
                            <SketchGridIcon size={14} />
                          </button>
                        </div>

                        {filteredAudioSongs.length > 0 && (
                          <button
                            type="button"
                            className="lib-play-all-btn"
                            onClick={() =>
                              playSongPool(filteredAudioSongs, filteredAudioSongs[0], "本地音乐")
                            }
                          >
                            <SketchPlayMiniIcon size={15} className="play-orb-sketch-tri" />
                            <span>播放全部</span>
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}

              {/* Scrollable Music Body (safely inset from right window-resize edge!) */}
              <div className="lib-scroll-area">
                {scanning && allAudioItems.length === 0 ? (
                  <div className="lib-empty-canvas">
                    <SketchSpinnerIcon size={34} className="sketch-spinner-svg" />
                    <p className="lib-empty-title">正在整理本地音乐与唱片标签…</p>
                  </div>
                ) : activeArtistDetail ? (
                  /* ---------- Artist Detail Drill-down ---------- */
                  <div className="lib-detail-view">
                    <button
                      type="button"
                      className="lib-back-chip"
                      onClick={() => setSelectedArtistKey(null)}
                    >
                      <SketchBackIcon size={14} />
                      <span>返回艺人列表</span>
                    </button>

                    <div className="lib-detail-hero">
                      <div className="lib-detail-avatar lib-detail-avatar-round">
                        <LibraryThumb
                          round
                          item={{
                            kind: "audio",
                            title: activeArtistDetail.name,
                            thumbUrl: null,
                            coverUrl: activeArtistDetail.coverUrl,
                          }}
                        />
                      </div>
                      <div className="lib-detail-meta">
                        <span className="lib-detail-eyebrow">艺人</span>
                        <h2 className="lib-detail-title">{activeArtistDetail.name}</h2>
                        <p className="lib-detail-sub tabular-nums">
                          {activeArtistDetail.albumCount} 张专辑 · {activeArtistDetail.songs.length} 首歌曲
                        </p>
                        <div className="lib-detail-actions">
                          <button
                            type="button"
                            className="lib-play-all-btn"
                            onClick={() =>
                              playSongPool(
                                activeArtistDetail.songs,
                                activeArtistDetail.songs[0],
                                activeArtistDetail.name
                              )
                            }
                          >
                            <SketchPlayMiniIcon size={15} className="play-orb-sketch-tri" />
                            <span>播放全部</span>
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Artist's Albums Horizontal Strip */}
                    {activeArtistDetail.albumKeys.length > 0 && (
                      <div className="lib-detail-section">
                        <h3 className="lib-detail-section-title">TA 的专辑</h3>
                        <div className="lib-album-strip">
                          {activeArtistDetail.albumKeys
                            .map((k) => albumByKey.get(k))
                            .filter((al): al is AlbumGroup => Boolean(al))
                            .map((al) => (
                              <button
                                key={al.key}
                                type="button"
                                className="lib-album-mini-card"
                                onClick={() => {
                                  setMusicTab("albums");
                                  setSelectedArtistKey(null);
                                  setSelectedAlbumKey(al.key);
                                }}
                              >
                                <div className="lib-album-mini-art">
                                  <LibraryThumb
                                    item={{
                                      kind: "audio",
                                      title: al.name,
                                      thumbUrl: null,
                                      coverUrl: al.coverUrl,
                                    }}
                                  />
                                </div>
                                <span className="lib-album-mini-name" title={al.name}>
                                  {al.name}
                                </span>
                                <span className="lib-album-mini-meta tabular-nums">
                                  {al.songs.length} 首
                                </span>
                              </button>
                            ))}
                        </div>
                      </div>
                    )}

                    {/* Artist's Full Songs Table */}
                    <div className="lib-detail-section">
                      <h3 className="lib-detail-section-title">全部歌曲</h3>
                      <div className="lib-song-table">
                        {activeArtistDetail.songs.map((song, idx) => {
                          const isCurrent =
                            activeMedia?.path.toLowerCase() === song.path.toLowerCase();
                          return (
                            <div
                              key={song.path}
                              className="lib-song-row"
                              data-active={isCurrent ? "true" : "false"}
                              onClick={() =>
                                playSongPool(activeArtistDetail.songs, song, activeArtistDetail.name)
                              }
                            >
                              <span className="lib-song-num tabular-nums">
                                {isCurrent && isPlaying ? "♪" : String(idx + 1).padStart(2, "0")}
                              </span>
                              <LibraryThumb compact item={song} />
                              <div className="lib-song-primary">
                                <span className="lib-song-title" title={song.title}>
                                  {song.title}
                                </span>
                                <span className="lib-song-ext-inline">
                                  {song.extension.toUpperCase()}
                                </span>
                              </div>
                              <button
                                type="button"
                                className="lib-song-link"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  jumpToAlbum(song.album, song.artist);
                                }}
                                title={song.album || UNKNOWN_ALBUM}
                              >
                                {song.album || UNKNOWN_ALBUM}
                              </button>
                              <span className="lib-song-dur tabular-nums">
                                {song.durationSec ? formatTime(song.durationSec) : "--:--"}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                ) : activeAlbumDetail ? (
                  /* ---------- Album Detail Drill-down ---------- */
                  <div className="lib-detail-view">
                    <button
                      type="button"
                      className="lib-back-chip"
                      onClick={() => setSelectedAlbumKey(null)}
                    >
                      <SketchBackIcon size={14} />
                      <span>返回专辑列表</span>
                    </button>

                    <div className="lib-detail-hero">
                      <div className="lib-detail-avatar lib-detail-avatar-square">
                        <LibraryThumb
                          item={{
                            kind: "audio",
                            title: activeAlbumDetail.name,
                            thumbUrl: null,
                            coverUrl: activeAlbumDetail.coverUrl,
                          }}
                        />
                      </div>
                      <div className="lib-detail-meta">
                        <span className="lib-detail-eyebrow">专辑</span>
                        <h2 className="lib-detail-title">{activeAlbumDetail.name}</h2>
                        <div className="lib-detail-sub-row">
                          <button
                            type="button"
                            className="lib-detail-artist-link"
                            onClick={() => jumpToArtist(activeAlbumDetail.artist)}
                          >
                            {activeAlbumDetail.artist}
                          </button>
                          <span className="lib-detail-dot">·</span>
                          <span className="tabular-nums">
                            {activeAlbumDetail.songs.length} 首歌曲
                            {activeAlbumDetail.totalDuration > 0
                              ? ` · ${formatTotalDuration(activeAlbumDetail.totalDuration)}`
                              : ""}
                          </span>
                        </div>
                        <div className="lib-detail-actions">
                          <button
                            type="button"
                            className="lib-play-all-btn"
                            onClick={() =>
                              playSongPool(
                                activeAlbumDetail.songs,
                                activeAlbumDetail.songs[0],
                                activeAlbumDetail.name
                              )
                            }
                          >
                            <SketchPlayMiniIcon size={15} className="play-orb-sketch-tri" />
                            <span>顺序播放专辑</span>
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="lib-detail-section">
                      <div className="lib-song-table">
                        {activeAlbumDetail.songs.map((song, idx) => {
                          const isCurrent =
                            activeMedia?.path.toLowerCase() === song.path.toLowerCase();
                          const trackNo = song.trackNumber ?? idx + 1;
                          return (
                            <div
                              key={song.path}
                              className="lib-song-row lib-song-row-album"
                              data-active={isCurrent ? "true" : "false"}
                              onClick={() =>
                                playSongPool(activeAlbumDetail.songs, song, activeAlbumDetail.name)
                              }
                            >
                              <span className="lib-song-num tabular-nums">
                                {isCurrent && isPlaying ? "♪" : String(trackNo).padStart(2, "0")}
                              </span>
                              <div className="lib-song-primary">
                                <span className="lib-song-title" title={song.title}>
                                  {song.title}
                                </span>
                                <span className="lib-song-ext-inline">
                                  {song.extension.toUpperCase()}
                                </span>
                              </div>
                              <button
                                type="button"
                                className="lib-song-link"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  jumpToArtist(song.artist);
                                }}
                                title={song.artist || UNKNOWN_ARTIST}
                              >
                                {song.artist || UNKNOWN_ARTIST}
                              </button>
                              <span className="lib-song-dur tabular-nums">
                                {song.durationSec ? formatTime(song.durationSec) : "--:--"}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                ) : musicTab === "artists" ? (
                  /* ---------- Artists Directory Grid ---------- */
                  filteredArtists.length === 0 ? (
                    <div className="lib-empty-canvas">
                      <SketchArtistIcon size={34} />
                      <p className="lib-empty-title">
                        {normalizedQuery ? "没有找到匹配的艺人" : "还没有发现本地音乐艺人"}
                      </p>
                      <button
                        type="button"
                        className="lib-ink-pill-btn"
                        onClick={() => void handleAddFolder()}
                      >
                        <SketchPlusIcon size={14} />
                        <span>添加音乐文件夹</span>
                      </button>
                    </div>
                  ) : (
                    <div className="lib-artist-grid">
                      {filteredArtists.map((artist) => (
                        <button
                          key={artist.key}
                          type="button"
                          className="lib-artist-card"
                          onClick={() => setSelectedArtistKey(artist.key)}
                        >
                          <div className="lib-artist-avatar">
                            <LibraryThumb
                              round
                              item={{
                                kind: "audio",
                                title: artist.name,
                                thumbUrl: null,
                                coverUrl: artist.coverUrl,
                              }}
                            />
                          </div>
                          <span className="lib-artist-name" title={artist.name}>
                            {artist.name}
                          </span>
                          <span className="lib-artist-meta tabular-nums">
                            {artist.albumCount} 专辑 · {artist.songs.length} 首
                          </span>
                        </button>
                      ))}
                    </div>
                  )
                ) : musicTab === "albums" ? (
                  /* ---------- Albums Sleeve Grid ---------- */
                  filteredAlbums.length === 0 ? (
                    <div className="lib-empty-canvas">
                      <SketchAlbumIcon size={34} />
                      <p className="lib-empty-title">
                        {normalizedQuery ? "没有找到匹配的专辑" : "还没有发现本地专辑"}
                      </p>
                      <button
                        type="button"
                        className="lib-ink-pill-btn"
                        onClick={() => void handleAddFolder()}
                      >
                        <SketchPlusIcon size={14} />
                        <span>添加音乐文件夹</span>
                      </button>
                    </div>
                  ) : (
                    <div className="lib-album-grid">
                      {filteredAlbums.map((album) => (
                        <button
                          key={album.key}
                          type="button"
                          className="lib-album-card"
                          onClick={() => setSelectedAlbumKey(album.key)}
                        >
                          <div className="lib-album-sleeve-wrap">
                            <div className="lib-album-peek-disc" aria-hidden="true">
                              <SketchVinylArtwork size={118} tone="light" />
                            </div>
                            <div className="lib-album-cover-box">
                              <LibraryThumb
                                item={{
                                  kind: "audio",
                                  title: album.name,
                                  thumbUrl: null,
                                  coverUrl: album.coverUrl,
                                }}
                              />
                              <span className="lib-card-play-badge" aria-hidden="true">
                                <SketchPlayMiniIcon size={16} className="play-orb-sketch-tri" />
                              </span>
                            </div>
                          </div>
                          <span className="lib-album-name" title={album.name}>
                            {album.name}
                          </span>
                          <span className="lib-album-artist" title={album.artist}>
                            {album.artist} · {album.songs.length} 首
                          </span>
                        </button>
                      ))}
                    </div>
                  )
                ) : /* ---------- All Songs (List or Grid) ---------- */
                filteredAudioSongs.length === 0 ? (
                  <div className="lib-empty-canvas">
                    <SketchNoteIcon size={34} />
                    <p className="lib-empty-title">
                      {normalizedQuery ? "没有找到匹配的歌曲" : "音乐书架还是空的"}
                    </p>
                    <p className="lib-empty-desc">
                      点下方添加存放音乐的文件夹，或直接把音频拖进窗口播放
                    </p>
                    <button
                      type="button"
                      className="lib-ink-pill-btn"
                      onClick={() => void handleAddFolder()}
                    >
                      <SketchPlusIcon size={14} />
                      <span>添加音乐文件夹</span>
                    </button>
                  </div>
                ) : songsViewMode === "list" ? (
                  <>
                    <div className="lib-song-table">
                      <div className="lib-song-head" aria-hidden="true">
                        <span>#</span>
                        <span />
                        <span>歌曲</span>
                        <span>艺人</span>
                        <span>专辑</span>
                        <span className="lib-song-dur-head">时长</span>
                      </div>
                      {filteredAudioSongs.slice(0, renderLimit).map((song, idx) => {
                        const isCurrent =
                          activeMedia?.path.toLowerCase() === song.path.toLowerCase();
                        return (
                          <div
                            key={song.path}
                            className="lib-song-row lib-song-row-full"
                            data-active={isCurrent ? "true" : "false"}
                            onClick={() => playSongPool(filteredAudioSongs, song, "本地音乐")}
                          >
                            <span className="lib-song-num tabular-nums">
                              {isCurrent && isPlaying ? "♪" : String(idx + 1).padStart(2, "0")}
                            </span>
                            <LibraryThumb compact item={song} />
                            <div className="lib-song-primary">
                              <span className="lib-song-title" title={song.title}>
                                {song.title}
                              </span>
                              <span className="lib-song-ext-inline">
                                {song.extension.toUpperCase()}
                              </span>
                            </div>
                            <button
                              type="button"
                              className="lib-song-link"
                              onClick={(e) => {
                                e.stopPropagation();
                                jumpToArtist(song.artist);
                              }}
                              title={song.artist || UNKNOWN_ARTIST}
                            >
                              {song.artist || UNKNOWN_ARTIST}
                            </button>
                            <button
                              type="button"
                              className="lib-song-link"
                              onClick={(e) => {
                                e.stopPropagation();
                                jumpToAlbum(song.album, song.artist);
                              }}
                              title={song.album || UNKNOWN_ALBUM}
                            >
                              {song.album || UNKNOWN_ALBUM}
                            </button>
                            <span className="lib-song-dur tabular-nums">
                              {song.durationSec ? formatTime(song.durationSec) : "--:--"}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                    {filteredAudioSongs.length > renderLimit && (
                      <div className="lib-load-more-wrap">
                        <button
                          type="button"
                          className="lib-ink-pill-btn"
                          onClick={() => setRenderLimit((n) => n + 140)}
                        >
                          加载更多（剩余 {filteredAudioSongs.length - renderLimit} 首）
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <div className="lib-audio-card-grid">
                      {filteredAudioSongs.slice(0, renderLimit).map((song) => {
                        const isCurrent =
                          activeMedia?.path.toLowerCase() === song.path.toLowerCase();
                        return (
                          <button
                            key={song.path}
                            type="button"
                            className="lib-media-card lib-media-card-square"
                            data-active={isCurrent ? "true" : "false"}
                            onClick={() => playSongPool(filteredAudioSongs, song, "本地音乐")}
                          >
                            <div className="lib-card-media lib-card-media-square">
                              <LibraryThumb item={song} />
                              <span className="lib-card-ext">{song.extension.toUpperCase()}</span>
                              {song.durationSec && (
                                <span className="lib-card-size tabular-nums">
                                  {formatTime(song.durationSec)}
                                </span>
                              )}
                              <span className="lib-card-play-badge" aria-hidden="true">
                                <SketchPlayMiniIcon size={16} className="play-orb-sketch-tri" />
                              </span>
                            </div>
                            <div className="lib-card-info">
                              <span className="lib-card-title" title={song.title}>
                                {song.title}
                              </span>
                              <span className="lib-card-sub">
                                {song.artist || UNKNOWN_ARTIST}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    {filteredAudioSongs.length > renderLimit && (
                      <div className="lib-load-more-wrap">
                        <button
                          type="button"
                          className="lib-ink-pill-btn"
                          onClick={() => setRenderLimit((n) => n + 140)}
                        >
                          加载更多（剩余 {filteredAudioSongs.length - renderLimit} 首）
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 3 & 4: Videos / Folder / Recent                            */}
          {/* ============================================================== */}
          {(nav === "video" || nav === "folder" || nav === "recent") && (
            <div className="lib-content">
              <div className="lib-toolbar">
                <div className="lib-toolbar-title-wrap">
                  <h2 className="lib-toolbar-heading">
                    {nav === "video"
                      ? "本地视频"
                      : nav === "recent"
                        ? "最近播放"
                        : activeFolderLabel}
                  </h2>
                  <span className="lib-toolbar-count tabular-nums">
                    共 {nav === "recent" ? filteredRecent.length : filteredGeneralItems.length} 项
                  </span>
                </div>

                <div className="lib-toolbar-controls">
                  {nav !== "recent" ? (
                    <div className="lib-seg-group" role="group" aria-label="排序方式">
                      {(
                        [
                          ["modified", "最新"],
                          ["name", "名称"],
                          ["size", "大小"],
                        ] as [SortKey, string][]
                      ).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          className="lib-seg-btn"
                          data-active={sortBy === key ? "true" : "false"}
                          onClick={() => setSortBy(key)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  ) : (
                    recentItems.length > 0 && (
                      <button
                        type="button"
                        className="lib-ink-pill-btn"
                        onClick={onClearRecent}
                      >
                        清空记录
                      </button>
                    )
                  )}

                  <div className="lib-seg-group" role="group" aria-label="视图切换">
                    <button
                      type="button"
                      className="lib-seg-btn lib-seg-icon"
                      data-active={videoViewMode === "grid" ? "true" : "false"}
                      onClick={() => setVideoViewMode("grid")}
                      title="卡片视图"
                      aria-label="卡片视图"
                    >
                      <SketchGridIcon size={14} />
                    </button>
                    <button
                      type="button"
                      className="lib-seg-btn lib-seg-icon"
                      data-active={videoViewMode === "list" ? "true" : "false"}
                      onClick={() => setVideoViewMode("list")}
                      title="列表视图"
                      aria-label="列表视图"
                    >
                      <SketchListIcon size={14} />
                    </button>
                  </div>
                </div>
              </div>

              <div className="lib-scroll-area">
                {scanning && items.length === 0 && nav !== "recent" ? (
                  <div className="lib-empty-canvas">
                    <SketchSpinnerIcon size={34} className="sketch-spinner-svg" />
                    <p className="lib-empty-title">正在整理你的本地媒体…</p>
                  </div>
                ) : nav === "recent" ? (
                  filteredRecent.length === 0 ? (
                    <div className="lib-empty-canvas">
                      <SketchClockIcon size={34} />
                      <p className="lib-empty-title">
                        {normalizedQuery ? "没有匹配的最近播放记录" : "还没有最近播放记录"}
                      </p>
                      <p className="lib-empty-desc">播放任意视频或音乐后会自动记录在这里</p>
                    </div>
                  ) : videoViewMode === "grid" ? (
                    <div className="lib-media-grid">
                      {filteredRecent.map((rec) => {
                        const matched = scannedByPath.get(rec.path.toLowerCase());
                        const isCurrent =
                          activeMedia?.path.toLowerCase() === rec.path.toLowerCase();
                        return (
                          <button
                            key={rec.path}
                            type="button"
                            className="lib-media-card"
                            data-active={isCurrent ? "true" : "false"}
                            onClick={() => onPlaySinglePath(rec.path)}
                          >
                            <div className="lib-card-media">
                              <LibraryThumb
                                item={{
                                  kind: rec.kind,
                                  title: rec.title,
                                  thumbUrl: matched?.thumbUrl ?? null,
                                  coverUrl: matched?.coverUrl ?? null,
                                }}
                              />
                              <span className="lib-card-ext">{rec.extension.toUpperCase()}</span>
                              {rec.fileSize > 0 && (
                                <span className="lib-card-size tabular-nums">
                                  {formatFileSize(rec.fileSize)}
                                </span>
                              )}
                              <span className="lib-card-play-badge" aria-hidden="true">
                                <SketchPlayMiniIcon size={16} className="play-orb-sketch-tri" />
                              </span>
                            </div>
                            <div className="lib-card-info">
                              <span className="lib-card-title" title={rec.title}>
                                {rec.title}
                              </span>
                              <span className="lib-card-sub">
                                {matched?.artist || rec.parentName} · {formatModifiedDate(rec.playedAt)}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="lib-media-list">
                      {filteredRecent.map((rec, idx) => {
                        const matched = scannedByPath.get(rec.path.toLowerCase());
                        const isCurrent =
                          activeMedia?.path.toLowerCase() === rec.path.toLowerCase();
                        return (
                          <button
                            key={rec.path}
                            type="button"
                            className="lib-list-row"
                            data-active={isCurrent ? "true" : "false"}
                            onClick={() => onPlaySinglePath(rec.path)}
                          >
                            <span className="lib-list-idx tabular-nums">
                              {String(idx + 1).padStart(2, "0")}
                            </span>
                            <LibraryThumb
                              compact
                              item={{
                                kind: rec.kind,
                                title: rec.title,
                                thumbUrl: matched?.thumbUrl ?? null,
                                coverUrl: matched?.coverUrl ?? null,
                              }}
                            />
                            <span className="lib-list-title" title={rec.title}>
                              {rec.title}
                            </span>
                            <span className="lib-list-folder">
                              {matched?.artist || rec.parentName}
                            </span>
                            <span className="lib-list-ext">{rec.extension.toUpperCase()}</span>
                            <span className="lib-list-size tabular-nums">
                              {formatModifiedDate(rec.playedAt)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )
                ) : filteredGeneralItems.length === 0 ? (
                  <div className="lib-empty-canvas">
                    <SketchFolderIcon size={34} />
                    <p className="lib-empty-title">
                      {normalizedQuery ? "没有匹配的本地媒体" : "这里还没有扫描到媒体文件"}
                    </p>
                    <p className="lib-empty-desc">可以添加你的电影/下载文件夹，或直接拖入播放</p>
                    <button
                      type="button"
                      className="lib-ink-pill-btn"
                      onClick={() => void handleAddFolder()}
                    >
                      <SketchPlusIcon size={14} />
                      <span>添加文件夹</span>
                    </button>
                  </div>
                ) : videoViewMode === "grid" ? (
                  <>
                    <div className="lib-media-grid">
                      {filteredGeneralItems.slice(0, renderLimit).map((item) => {
                        const isCurrent =
                          activeMedia?.path.toLowerCase() === item.path.toLowerCase();
                        return (
                          <button
                            key={item.path}
                            type="button"
                            className="lib-media-card"
                            data-active={isCurrent ? "true" : "false"}
                            onClick={() => handlePlayGeneralItem(item)}
                          >
                            <div className="lib-card-media">
                              <LibraryThumb item={item} />
                              <span className="lib-card-ext">{item.extension.toUpperCase()}</span>
                              {item.fileSize > 0 && (
                                <span className="lib-card-size tabular-nums">
                                  {formatFileSize(item.fileSize)}
                                </span>
                              )}
                              <span className="lib-card-play-badge" aria-hidden="true">
                                <SketchPlayMiniIcon size={16} className="play-orb-sketch-tri" />
                              </span>
                            </div>
                            <div className="lib-card-info">
                              <span className="lib-card-title" title={item.title}>
                                {item.title}
                              </span>
                              <span className="lib-card-sub">
                                {item.artist || item.parentName}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    {filteredGeneralItems.length > renderLimit && (
                      <div className="lib-load-more-wrap">
                        <button
                          type="button"
                          className="lib-ink-pill-btn"
                          onClick={() => setRenderLimit((n) => n + 140)}
                        >
                          加载更多（剩余 {filteredGeneralItems.length - renderLimit} 项）
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <div className="lib-media-list">
                      {filteredGeneralItems.slice(0, renderLimit).map((item, idx) => {
                        const isCurrent =
                          activeMedia?.path.toLowerCase() === item.path.toLowerCase();
                        return (
                          <button
                            key={item.path}
                            type="button"
                            className="lib-list-row"
                            data-active={isCurrent ? "true" : "false"}
                            onClick={() => handlePlayGeneralItem(item)}
                          >
                            <span className="lib-list-idx tabular-nums">
                              {String(idx + 1).padStart(2, "0")}
                            </span>
                            <LibraryThumb compact item={item} />
                            <span className="lib-list-title" title={item.title}>
                              {item.title}
                            </span>
                            <span className="lib-list-folder">
                              {item.artist || item.parentName}
                            </span>
                            <span className="lib-list-ext">{item.extension.toUpperCase()}</span>
                            <span className="lib-list-size tabular-nums">
                              {item.durationSec
                                ? formatTime(item.durationSec)
                                : formatFileSize(item.fileSize)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    {filteredGeneralItems.length > renderLimit && (
                      <div className="lib-load-more-wrap">
                        <button
                          type="button"
                          className="lib-ink-pill-btn"
                          onClick={() => setRenderLimit((n) => n + 140)}
                        >
                          加载更多（剩余 {filteredGeneralItems.length - renderLimit} 项）
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Bottom Horizontal Playback Bar on non-Home views (receives the flying vinyl disc!) */}
        {latestHomeMedia && !isHomeCanvas && (
          <motion.div
            key="lib-player-dock"
            className="lib-bottom-dock"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
          >
            <button
              type="button"
              className="lib-dock-info"
              onClick={handleEnterPlaybackStage}
              title={latestHomeMedia.isActive ? "展开播放界面" : "继续播放"}
            >
              {/* Shared-element target: catches the flying circular disc from Home! */}
              <motion.span
                layoutId="oublier-vinyl-disc"
                className="lib-dock-art"
                style={{ borderRadius: "50%" }}
                transition={{ type: "spring", stiffness: 245, damping: 27, mass: 0.92 }}
              >
                <span
                  className="lib-dock-art-rotor"
                  data-spinning={latestHomeMedia.isActive && isPlaying ? "true" : "false"}
                >
                  <SketchCoverCanvas
                    src={resolvedHomeArtworkUrl}
                    alt={latestHomeMedia.title}
                    size={560}
                    className="lib-dock-art-img"
                    fallback={
                      latestHomeMedia.kind === "audio" ? (
                        <SketchVinylArtwork size={38} tone="light" />
                      ) : (
                        <SketchClapboardArtwork size={34} tone="light" />
                      )
                    }
                  />
                  <span className="lib-dock-spindle" aria-hidden="true" />
                </span>
              </motion.span>

              <span className="lib-dock-copy">
                <span className="lib-dock-title">{latestHomeMedia.title}</span>
                <span className="lib-dock-sub">
                  {homeMediaSubtitle
                    ? homeMediaSubtitle
                    : latestHomeMedia.isActive && isPlaying
                      ? "正在后台播放 · 点击展开"
                      : "点击继续播放"}
                </span>
              </span>
            </button>

            <div className="lib-dock-controls">
              {latestHomeMedia.isActive && hasMultiple && (
                <button
                  type="button"
                  className="lib-dock-btn"
                  onClick={onPrevious}
                  title="上一项"
                  aria-label="上一项"
                >
                  <SketchSkipBackIcon size={15} />
                </button>
              )}
              <button
                type="button"
                className="lib-dock-btn lib-dock-play-btn"
                onClick={handlePrimaryPlayToggle}
                title={latestHomeMedia.isActive && isPlaying ? "暂停" : "播放"}
                aria-label={latestHomeMedia.isActive && isPlaying ? "暂停" : "播放"}
              >
                {latestHomeMedia.isActive && isPlaying ? (
                  <SketchPauseIcon size={15} />
                ) : (
                  <SketchPlayMiniIcon size={16} className="play-orb-sketch-tri" />
                )}
              </button>
              {latestHomeMedia.isActive && hasMultiple && (
                <button
                  type="button"
                  className="lib-dock-btn"
                  onClick={onNext}
                  title="下一项"
                  aria-label="下一项"
                >
                  <SketchSkipForwardIcon size={15} />
                </button>
              )}
              <button
                type="button"
                className="lib-ink-pill-btn lib-dock-expand-btn"
                onClick={handleEnterPlaybackStage}
              >
                {latestHomeMedia.isActive ? "返回播放" : "继续播放"}
              </button>
            </div>
          </motion.div>
        )}
      </div>
      </LayoutGroup>
    </motion.section>
  );
}
