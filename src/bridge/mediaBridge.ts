import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import {
  AUDIO_EXTS,
  VIDEO_EXTS,
  type MediaItem,
  type MediaKind,
  type PlaylistPayload,
} from "@/core/types";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function openLocalMediaPaths(paths: string[]): Promise<PlaylistPayload> {
  if (!isTauriRuntime()) {
    throw new Error("当前不在桌面运行环境中");
  }
  return invoke<PlaylistPayload>("open_media_paths", { paths });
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
        ? "video/*,.mkv,.mov,.webm,.m4v,.avi"
        : filter === "audio"
          ? "audio/*,.flac,.m4a,.opus,.wav,.ogg"
          : "video/*,audio/*,.mkv,.flac,.m4a,.opus,.mov,.webm";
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
