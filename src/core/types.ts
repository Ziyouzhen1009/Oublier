export type MediaKind = "video" | "audio";

export type StageMode = "sanctuary" | "cinema" | "soundscape";

export type PlayMode = "sequence" | "loop-one" | "shuffle";

export type SketchTheme = "default" | "pink" | "colorful";

export interface MediaItem {
  id: string;
  path: string;
  title: string;
  extension: string;
  kind: MediaKind;
  mimeType: string;
  fileSize: number;
  streamUrl: string;
}

export interface PlaylistPayload {
  items: MediaItem[];
  activeIndex: number;
  sourceLabel: string;
}

export interface HudToast {
  id: number;
  label: string;
  icon?:
    | "play"
    | "pause"
    | "volume"
    | "mute"
    | "seek-back"
    | "seek-forward"
    | "speed"
    | "pin"
    | "loop"
    | "loop-one"
    | "shuffle"
    | "playlist";
}

export const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;

export const PLAY_MODES: readonly PlayMode[] = ["sequence", "loop-one", "shuffle"];

export const VIDEO_EXTS = new Set(["mp4", "m4v", "mov", "webm", "mkv", "ogv", "avi"]);
export const AUDIO_EXTS = new Set(["mp3", "flac", "wav", "m4a", "aac", "ogg", "opus", "weba"]);

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n: number) => n.toString().padStart(2, "0");
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  const units = ["B", "KB", "MB", "GB"];
  let size = bytes;
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024;
    unit++;
  }
  return `${size.toFixed(unit >= 2 ? 1 : 0)} ${units[unit]}`;
}
