import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  AudioDspConfig,
  AudioOutputConfig,
  AudioOutputDevice,
  NativeAudioState,
} from "@/core/types";
import { isTauriRuntime } from "./mediaBridge";

export async function audioListDevices(): Promise<AudioOutputDevice[]> {
  if (!isTauriRuntime()) return [];
  try {
    return await invoke<AudioOutputDevice[]>("audio_list_devices");
  } catch {
    return [];
  }
}

export async function audioLoadFile(params: {
  path: string;
  volume: number;
  muted: boolean;
  speed: number;
  crossfade: boolean;
}): Promise<void> {
  await invoke("audio_load_file", {
    path: params.path,
    volume: params.volume,
    muted: params.muted,
    speed: params.speed,
    crossfade: params.crossfade,
  });
}

export async function audioSetPaused(paused: boolean): Promise<void> {
  await invoke("audio_set_paused", { paused });
}

export async function audioSeek(seconds: number): Promise<void> {
  await invoke("audio_seek", { seconds });
}

export async function audioStop(): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("audio_stop").catch(() => {});
}

export async function audioSetVolume(volume: number): Promise<void> {
  await invoke("audio_set_volume", { volume });
}

export async function audioSetMute(muted: boolean): Promise<void> {
  await invoke("audio_set_mute", { muted });
}

export async function audioSetSpeed(speed: number): Promise<void> {
  await invoke("audio_set_speed", { speed });
}

export async function audioUpdateDsp(config: AudioDspConfig): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("audio_update_dsp", { config }).catch(() => {});
}

export async function audioSetOutputConfig(config: AudioOutputConfig): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("audio_set_output_config", { config }).catch(() => {});
}

export interface NativeAudioHandlers {
  onState: (state: NativeAudioState) => void;
  onEof: () => void;
  onError: (message: string) => void;
}

export async function subscribeNativeAudioEvents(
  handlers: NativeAudioHandlers
): Promise<() => void> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  const unlisteners: UnlistenFn[] = [];
  unlisteners.push(
    await listen<NativeAudioState>("oublier://audio-state", (event) => {
      handlers.onState(event.payload);
    })
  );
  unlisteners.push(
    await listen("oublier://audio-eof", () => {
      handlers.onEof();
    })
  );
  unlisteners.push(
    await listen<string>("oublier://audio-error", (event) => {
      handlers.onError(event.payload);
    })
  );
  return () => {
    for (const u of unlisteners) {
      u();
    }
  };
}
