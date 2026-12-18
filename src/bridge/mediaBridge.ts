import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import {
  AUDIO_EXTS,
  LYRIC_EXTS,
  SUBTITLE_EXTS,
  VIDEO_EXTS,
  type AudioMetadataPayload,
  type ExternalLyricsPayload,
  type LibraryFolder,
  type LibraryScanPayload,
  type MediaItem,
  type MediaKind,
  type OnlineLyricCandidate,
  type OnlineLyricsResult,
  type PlaybackPlan,
  type PlaylistPayload,
  type SubtitleCue,
  type SubtitleTrack,
} from "@/core/types";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function isSubtitleFilePath(filePath: string): boolean {
  const dotIdx = filePath.lastIndexOf(".");
  if (dotIdx < 0) return false;
  const ext = filePath.slice(dotIdx + 1).toLowerCase();
  return SUBTITLE_EXTS.has(ext);
}

export function isLyricsFilePath(filePath: string): boolean {
  const dotIdx = filePath.lastIndexOf(".");
  if (dotIdx < 0) return false;
  const ext = filePath.slice(dotIdx + 1).toLowerCase();
  return LYRIC_EXTS.has(ext);
}

export async function openLocalMediaPaths(paths: string[]): Promise<PlaylistPayload> {
  if (!isTauriRuntime()) {
    throw new Error("当前不在桌面运行环境中");
  }
  return invoke<PlaylistPayload>("open_media_paths", { paths });
}

export async function prepareMediaPlayback(id: string): Promise<PlaybackPlan> {
  return invoke<PlaybackPlan>("prepare_media_playback", { id });
}

export async function stopActiveTranscode(): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("stop_active_transcode").catch(() => {});
}

export async function installCodecEngine(): Promise<string> {
  if (!isTauriRuntime()) {
    throw new Error("仅桌面端支持自动安装解码组件");
  }
  return invoke<string>("install_codec_engine");
}

export async function loadSubtitleCues(
  mediaId: string,
  track: SubtitleTrack
): Promise<SubtitleCue[]> {
  if (!isTauriRuntime()) return [];
  return invoke<SubtitleCue[]>("load_subtitle_cues", {
    mediaId,
    streamIndex: track.streamIndex,
    filePath: track.filePath,
  });
}

export async function inspectExternalSubtitle(path: string): Promise<SubtitleTrack> {
  if (!isTauriRuntime()) {
    throw new Error("仅桌面端支持加载本地字幕文件");
  }
  return invoke<SubtitleTrack>("inspect_external_subtitle", { path });
}

export async function getBitmapSubtitleStreamBase(
  mediaId: string,
  streamIndex: number
): Promise<string> {
  return invoke<string>("get_bitmap_subtitle_stream_base", {
    mediaId,
    streamIndex,
  });
}

export async function openSubtitleFileDialog(): Promise<SubtitleTrack | null> {
  if (!isTauriRuntime()) return null;
  const selected = await open({
    multiple: false,
    directory: false,
    title: "加载外挂字幕",
    filters: [
      {
        name: "字幕文件",
        extensions: [...SUBTITLE_EXTS],
      },
    ],
  });
  if (!selected || Array.isArray(selected)) {
    return null;
  }
  return inspectExternalSubtitle(selected);
}

export async function getAudioMetadata(mediaId: string): Promise<AudioMetadataPayload> {
  if (!isTauriRuntime()) {
    return {
      artist: null,
      album: null,
      coverUrl: null,
      lyrics: [],
      lyricsSynced: false,
      lyricsSource: null,
    };
  }
  return invoke<AudioMetadataPayload>("get_audio_metadata", { mediaId });
}

export async function loadExternalLyrics(path: string): Promise<ExternalLyricsPayload> {
  if (!isTauriRuntime()) {
    throw new Error("仅桌面端支持加载本地歌词文件");
  }
  return invoke<ExternalLyricsPayload>("load_external_lyrics", { path });
}

export async function lyricsAutoFetch(params: {
  mediaPath: string;
  title: string;
  artist?: string | null;
  album?: string | null;
  duration?: number | null;
}): Promise<OnlineLyricsResult | null> {
  if (!isTauriRuntime()) return null;
  return invoke<OnlineLyricsResult | null>("lyrics_auto_fetch", {
    mediaPath: params.mediaPath,
    title: params.title,
    artist: params.artist ?? null,
    album: params.album ?? null,
    duration: params.duration && params.duration > 0 ? params.duration : null,
  });
}

export async function lyricsSearchOnline(
  query: string,
  duration?: number | null
): Promise<OnlineLyricCandidate[]> {
  if (!isTauriRuntime()) return [];
  return invoke<OnlineLyricCandidate[]>("lyrics_search_online", {
    query,
    duration: duration && duration > 0 ? duration : null,
  });
}

export async function lyricsApplyOnline(params: {
  mediaPath: string;
  rawLrc: string;
  source: string;
  matchedTitle: string;
  matchedArtist: string;
}): Promise<OnlineLyricsResult> {
  if (!isTauriRuntime()) {
    throw new Error("仅桌面端支持应用在线歌词");
  }
  return invoke<OnlineLyricsResult>("lyrics_apply_online", params);
}

export async function libraryGetFolders(): Promise<LibraryFolder[]> {
  if (!isTauriRuntime()) return [];
  return invoke<LibraryFolder[]>("library_get_folders");
}

export async function libraryAddFolder(path: string): Promise<LibraryFolder[]> {
  if (!isTauriRuntime()) return [];
  return invoke<LibraryFolder[]>("library_add_folder", { path });
}

export async function libraryRemoveFolder(path: string): Promise<LibraryFolder[]> {
  if (!isTauriRuntime()) return [];
  return invoke<LibraryFolder[]>("library_remove_folder", { path });
}

export async function libraryScan(): Promise<LibraryScanPayload> {
  if (!isTauriRuntime()) {
    return { folders: [], items: [], truncated: false };
  }
  return invoke<LibraryScanPayload>("library_scan");
}

export async function libraryOpenPlaylist(params: {
  paths: string[];
  activePath: string;
  sourceLabel: string;
}): Promise<PlaylistPayload> {
  if (!isTauriRuntime()) {
    throw new Error("仅桌面端支持打开本地媒体库");
  }
  return invoke<PlaylistPayload>("library_open_playlist", params);
}

export async function getMediaArtworkUrl(path: string): Promise<string | null> {
  if (!isTauriRuntime() || !path) return null;
  try {
    return await invoke<string | null>("get_media_artwork_url", { path });
  } catch {
    return null;
  }
}

export async function openFolderDialog(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const selected = await open({
    multiple: false,
    directory: true,
    title: "添加本地媒体文件夹",
  });
  if (!selected || Array.isArray(selected)) return null;
  return selected;
}

export async function openLyricsFileDialog(): Promise<ExternalLyricsPayload | null> {
  if (!isTauriRuntime()) return null;
  const selected = await open({
    multiple: false,
    directory: false,
    title: "加载外挂歌词",
    filters: [
      {
        name: "歌词文件",
        extensions: [...LYRIC_EXTS],
      },
    ],
  });
  if (!selected || Array.isArray(selected)) {
    return null;
  }
  return loadExternalLyrics(selected);
}

export type MediaPickerFilter = "all" | "video" | "audio";

export async function openMediaFileDialog(
  filter: MediaPickerFilter = "all"
): Promise<PlaylistPayload | null> {
  if (isTauriRuntime()) {
    const allFilter = {
      name: "所有媒体文件",
      extensions: [...VIDEO_EXTS, ...AUDIO_EXTS],
    };
    const videoFilter = {
      name: "视频文件",
      extensions: [...VIDEO_EXTS],
    };
    const audioFilter = {
      name: "音频文件",
      extensions: [...AUDIO_EXTS],
    };

    const filters =
      filter === "video"
        ? [videoFilter, allFilter]
        : filter === "audio"
          ? [audioFilter, allFilter]
          : [allFilter, videoFilter, audioFilter];

    const title =
      filter === "video"
        ? "选择本地视频"
        : filter === "audio"
          ? "选择本地音频"
          : "打开本地视频或音频";

    const selected = await open({
      multiple: true,
      directory: false,
      title,
      filters,
    });

    if (!selected) {
      return null;
    }

    const paths = Array.isArray(selected) ? selected : [selected];
    if (paths.length === 0) {
      return null;
    }
    return openLocalMediaPaths(paths);
  }

  // Graceful browser fallback for rapid UI preview
  return openBrowserFilesFallback(filter);
}

export function createPlaylistFromBrowserFiles(files: FileList | File[]): PlaylistPayload | null {
  const list = Array.from(files);
  const items: MediaItem[] = [];

  for (let i = 0; i < list.length; i++) {
    const file = list[i];
    const dotIdx = file.name.lastIndexOf(".");
    const ext = dotIdx >= 0 ? file.name.slice(dotIdx + 1).toLowerCase() : "";
    let kind: MediaKind | null = null;
    if (VIDEO_EXTS.has(ext) || file.type.startsWith("video/")) {
      kind = "video";
    } else if (AUDIO_EXTS.has(ext) || file.type.startsWith("audio/")) {
      kind = "audio";
    }
    if (!kind) continue;

    const title = dotIdx > 0 ? file.name.slice(0, dotIdx) : file.name;
    items.push({
      id: `browser-${Date.now()}-${i}`,
      path: file.name,
      title,
      extension: ext || kind,
      kind,
      mimeType: file.type || (kind === "video" ? "video/mp4" : "audio/mpeg"),
      fileSize: file.size,
      streamUrl: URL.createObjectURL(file),
    });
  }

  if (items.length === 0) return null;

  items.sort((a, b) =>
    a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: "base" })
  );

  return {
    items,
    activeIndex: 0,
    sourceLabel: "本地列表",
  };
}

function openBrowserFilesFallback(
  filter: MediaPickerFilter = "all"
): Promise<PlaylistPayload | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.accept =
      filter === "video"
        ? "video/*,.mkv,.mov,.webm,.m4v,.avi,.flv,.ts,.m2ts,.wmv,.rmvb,.mpg,.mpeg,.vob,.3gp,.mxf"
        : filter === "audio"
          ? "audio/*,.flac,.m4a,.opus,.wav,.ogg,.wma,.ape,.aiff,.ac3,.dts,.mka,.wv"
          : "video/*,audio/*,.mkv,.mov,.webm,.avi,.flv,.ts,.m2ts,.wmv,.rmvb,.flac,.m4a,.opus,.wma,.ape,.ac3,.dts";
    input.onchange = () => {
      if (!input.files || input.files.length === 0) {
        resolve(null);
        return;
      }
      resolve(createPlaylistFromBrowserFiles(input.files));
    };
    input.oncancel = () => resolve(null);
    input.click();
  });
}

export interface NativeDropHandlers {
  onDragEnter: () => void;
  onDragLeave: () => void;
  onFileDrop: (paths: string[]) => void;
}

export async function subscribeNativeDragDrop(
  handlers: NativeDropHandlers
): Promise<() => void> {
  if (!isTauriRuntime()) {
    return () => {};
  }

  const unlisteners: UnlistenFn[] = [];
  unlisteners.push(await listen("oublier://drag-enter", () => handlers.onDragEnter()));
  unlisteners.push(await listen("oublier://drag-leave", () => handlers.onDragLeave()));
  unlisteners.push(
    await listen<string[]>("oublier://file-drop", (event) => {
      if (Array.isArray(event.payload) && event.payload.length > 0) {
        handlers.onFileDrop(event.payload);
      }
    })
  );

  return () => {
    for (const unlisten of unlisteners) {
      unlisten();
    }
  };
}
