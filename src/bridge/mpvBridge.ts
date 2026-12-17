import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import {
  SUBTITLE_EXTS,
  type MpvEngineStatus,
  type MpvStateSnapshot,
  type VideoAspectMode,
  type VideoEqPayload,
} from "@/core/types";
import { isTauriRuntime } from "./mediaBridge";

export async function mpvGetStatus(): Promise<MpvEngineStatus> {
  if (!isTauriRuntime()) {
    return { available: false, dllPath: null, apiVersion: null };
  }
  try {
    return await invoke<MpvEngineStatus>("mpv_get_status");
  } catch {
    return { available: false, dllPath: null, apiVersion: null };
  }
}

export async function mpvInstallEngine(): Promise<MpvEngineStatus> {
  if (!isTauriRuntime()) {
    throw new Error("仅桌面端支持安装 libmpv 内核");
  }
  return invoke<MpvEngineStatus>("mpv_install_engine");
}

export async function mpvLoadFile(params: {
  path: string;
  startTime?: number | null;
  volume: number;
  muted: boolean;
  speed: number;
  hwdec?: string;
}): Promise<void> {
  await invoke("mpv_load_file", {
    path: params.path,
    startTime: params.startTime ?? null,
    volume: params.volume,
    muted: params.muted,
    speed: params.speed,
    hwdec: params.hwdec ?? null,
  });
}

export async function mpvStop(): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("mpv_stop").catch(() => {});
}

export async function mpvSetSurfaceVisible(visible: boolean): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("mpv_set_surface_visible", { visible }).catch(() => {});
}

export async function mpvSetPaused(paused: boolean): Promise<void> {
  await invoke("mpv_set_paused", { paused });
}

export async function mpvSeek(seconds: number, exact = true): Promise<void> {
  await invoke("mpv_seek", { seconds, exact });
}

export async function mpvSeekRelative(delta: number): Promise<void> {
  await invoke("mpv_seek_relative", { delta });
}

export async function mpvFrameStep(forward: boolean): Promise<void> {
  await invoke("mpv_frame_step", { forward });
}

export async function mpvSetVolume(volume0To150: number): Promise<void> {
  await invoke("mpv_set_volume", { volume: volume0To150 });
}

export async function mpvSetMute(muted: boolean): Promise<void> {
  await invoke("mpv_set_mute", { muted });
}

export async function mpvSetSpeed(speed: number): Promise<void> {
  await invoke("mpv_set_speed", { speed });
}

export async function mpvSetAudioTrack(id: number | null): Promise<void> {
  await invoke("mpv_set_audio_track", { id });
}

export async function mpvSetAudioDelay(seconds: number): Promise<void> {
  await invoke("mpv_set_audio_delay", { seconds });
}

export async function mpvSetSubtitleTrack(id: number | null): Promise<void> {
  await invoke("mpv_set_subtitle_track", { id });
}

export async function mpvAddSubtitleFile(path: string): Promise<void> {
  await invoke("mpv_add_subtitle_file", { path });
}

export async function mpvSetSubtitleDelay(seconds: number): Promise<void> {
  await invoke("mpv_set_subtitle_delay", { seconds });
}

export async function mpvSetSubtitleScale(scale: number): Promise<void> {
  await invoke("mpv_set_subtitle_scale", { scale });
}

export async function mpvSetSubtitlePos(pos: number): Promise<void> {
  await invoke("mpv_set_subtitle_pos", { pos: Math.round(pos) });
}

export async function mpvSetAspectMode(mode: VideoAspectMode): Promise<void> {
  await invoke("mpv_set_aspect_mode", { mode });
}

export async function mpvSetRotate(degrees: number): Promise<void> {
  await invoke("mpv_set_rotate", { degrees });
}

export async function mpvSetFlip(flipH: boolean, flipV: boolean): Promise<void> {
  await invoke("mpv_set_flip", { flipH, flipV });
}

export async function mpvSetVideoEq(eq: VideoEqPayload): Promise<void> {
  await invoke("mpv_set_video_eq", { eq });
}

export async function mpvSetHwdec(mode: string): Promise<void> {
  await invoke("mpv_set_hwdec", { mode });
}

export async function mpvSetDeinterlace(enabled: boolean): Promise<void> {
  await invoke("mpv_set_deinterlace", { enabled });
}

export async function mpvSetAbLoop(a: number | null, b: number | null): Promise<void> {
  await invoke("mpv_set_ab_loop", { a, b });
}

export async function mpvTakeScreenshot(withSubtitles: boolean): Promise<string> {
  return invoke<string>("mpv_take_screenshot", { withSubtitles });
}

export async function openRawSubtitleFileDialog(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const selected = await open({
    multiple: false,
    directory: false,
    title: "加载外挂字幕",
    filters: [
      {
        name: "字幕文件",
        extensions: [...SUBTITLE_EXTS, "sub", "sup", "idx", "lrc"],
      },
    ],
  });
  if (!selected || Array.isArray(selected)) {
    return null;
  }
  return selected;
}

export interface MpvEventHandlers {
  onState: (state: MpvStateSnapshot) => void;
  onEof: () => void;
  onError: (message: string) => void;
}

export async function subscribeMpvEvents(
  handlers: MpvEventHandlers
): Promise<() => void> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  const unlisteners: UnlistenFn[] = [];
  unlisteners.push(
    await listen<MpvStateSnapshot>("oublier://mpv-state", (event) => {
      handlers.onState(event.payload);
    })
  );
  unlisteners.push(
    await listen("oublier://mpv-eof", () => {
      handlers.onEof();
    })
  );
  unlisteners.push(
    await listen<string>("oublier://mpv-error", (event) => {
      handlers.onError(event.payload);
    })
  );
  return () => {
    for (const u of unlisteners) {
      u();
    }
  };
}
