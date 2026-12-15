import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import { AUDIO_EXTS, VIDEO_EXTS, type MediaItem, type MediaKind } from "@/core/types";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function registerLocalMedia(filePath: string): Promise<MediaItem> {
  if (!isTauriRuntime()) {
    throw new Error("当前不在桌面运行环境中");
  }
  return invoke<MediaItem>("register_media_file", { path: filePath });
}

export async function openMediaFileDialog(): Promise<MediaItem | null> {
  if (isTauriRuntime()) {
    const selected = await open({
      multiple: false,
      directory: false,
      title: "打开本地视频或音频",
      filters: [
        {
          name: "所有媒体文件",
          extensions: [...VIDEO_EXTS, ...AUDIO_EXTS],
        },
        {
          name: "视频文件",
          extensions: [...VIDEO_EXTS],
        },
        {
          name: "音频文件",
          extensions: [...AUDIO_EXTS],
        },
      ],
    });

    if (!selected || Array.isArray(selected)) {
      return null;
    }
    return registerLocalMedia(selected);
  }

  // Graceful browser fallback for rapid UI preview
  return openBrowserFileFallback();
}

export function createMediaItemFromBrowserFile(file: File): MediaItem | null {
  const dotIdx = file.name.lastIndexOf(".");
  const ext = dotIdx >= 0 ? file.name.slice(dotIdx + 1).toLowerCase() : "";
  let kind: MediaKind | null = null;
  if (VIDEO_EXTS.has(ext) || file.type.startsWith("video/")) {
    kind = "video";
  } else if (AUDIO_EXTS.has(ext) || file.type.startsWith("audio/")) {
    kind = "audio";
  }
  if (!kind) return null;

  const title = dotIdx > 0 ? file.name.slice(0, dotIdx) : file.name;
  return {
    id: `browser-${Date.now()}`,
    path: file.name,
    title,
    extension: ext || kind,
    kind,
    mimeType: file.type || (kind === "video" ? "video/mp4" : "audio/mpeg"),
    fileSize: file.size,
    streamUrl: URL.createObjectURL(file),
  };
}

function openBrowserFileFallback(): Promise<MediaItem | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "video/*,audio/*,.mkv,.flac,.m4a,.opus,.mov,.webm";
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      resolve(createMediaItemFromBrowserFile(file));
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
