export type MediaKind = "video" | "audio";

export type StageMode = "sanctuary" | "library" | "cinema" | "soundscape";

export type PlayMode = "sequence" | "loop-one" | "shuffle";

export type PlaybackMode =
  | "direct"
  | "remux-copy"
  | "remux-audio"
  | "transcode"
  | "audio-transcode";

export type SubtitleSource = "external" | "embedded";

export interface SubtitleTrack {
  id: string;
  label: string;
  format: string;
  language: string | null;
  source: SubtitleSource;
  isText: boolean;
  isDefault: boolean;
  streamIndex: number | null;
  filePath: string | null;
}

export interface SubtitleCue {
  start: number;
  end: number;
  text: string;
}

export interface LyricLine {
  time: number | null;
  text: string;
  subText: string | null;
}

export interface AudioMetadataPayload {
  artist: string | null;
  album: string | null;
  coverUrl: string | null;
  lyrics: LyricLine[];
  lyricsSynced: boolean;
  lyricsSource: string | null;
}

export interface ExternalLyricsPayload {
  lines: LyricLine[];
  synced: boolean;
  label: string;
}

export interface OnlineLyricCandidate {
  id: string;
  provider: "netease" | "lrclib" | string;
  title: string;
  artist: string;
  album: string | null;
  duration: number | null;
  synced: boolean;
  bilingual: boolean;
  preview: string;
  rawLrc: string;
}

export interface OnlineLyricsResult {
  lines: LyricLine[];
  synced: boolean;
  source: string;
  matchedTitle: string;
  matchedArtist: string;
  rawLrc: string;
}

export interface LibraryFolder {
  path: string;
  label: string;
  exists: boolean;
  isDefault: boolean;
}

export interface LibraryMediaItem {
  id: string;
  path: string;
  title: string;
  extension: string;
  kind: MediaKind;
  mimeType: string;
  fileSize: number;
  streamUrl: string;
  coverUrl: string | null;
  thumbUrl: string | null;
  folderPath: string;
  folderLabel: string;
  parentName: string;
  modifiedMs: number;
  artist: string | null;
  album: string | null;
  trackNumber: number | null;
  durationSec: number | null;
}

export interface LibraryScanPayload {
  folders: LibraryFolder[];
  items: LibraryMediaItem[];
  truncated: boolean;
}

export interface RecentMediaItem {
  path: string;
  title: string;
  kind: MediaKind;
  extension: string;
  fileSize: number;
  playedAt: number;
  parentName: string;
}

export interface PlaybackPlan {
  mode: PlaybackMode;
  isStreamed: boolean;
  streamUrl: string;
  streamBaseUrl: string | null;
  fallbackBaseUrl: string | null;
  durationHint: number | null;
  ffmpegAvailable: boolean;
  videoCodec: string | null;
  audioCodec: string | null;
  subtitleTracks: SubtitleTrack[];
  defaultSubtitleId: string | null;
}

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

export interface MpvTrack {
  id: number;
  trackType: string;
  title: string | null;
  lang: string | null;
  codec: string | null;
  external: boolean;
  selected: boolean;
  defaultTrack: boolean;
  label: string;
}

export interface MpvStateSnapshot {
  active: boolean;
  currentTime: number;
  duration: number;
  buffered: number;
  paused: boolean;
  loading: boolean;
  eofReached: boolean;
  volume: number;
  muted: boolean;
  speed: number;
  abLoopA: number | null;
  abLoopB: number | null;
  audioTracks: MpvTrack[];
  subtitleTracks: MpvTrack[];
  activeAudioId: number | null;
  activeSubtitleId: number | null;
  subVisible: boolean;
  videoWidth: number;
  videoHeight: number;
  fps: number;
  videoCodec: string | null;
  audioCodec: string | null;
  hwdecCurrent: string | null;
}

export interface MpvEngineStatus {
  available: boolean;
  dllPath: string | null;
  apiVersion: string | null;
}

export type VideoAspectMode = "auto" | "16:9" | "4:3" | "21:9" | "1:1" | "fill";

export type HwdecMode = "auto-safe" | "d3d11va" | "no";

export type WheelAction = "volume" | "seek";

export type OnEndBehavior = "next" | "loop" | "widget";

export interface VideoEqPayload {
  brightness: number;
  contrast: number;
  saturation: number;
  gamma: number;
}

export interface VideoSettingsState {
  aspect: VideoAspectMode;
  rotate: number;
  flipH: boolean;
  flipV: boolean;
  eq: VideoEqPayload;
  hwdec: HwdecMode;
  deinterlace: boolean;
  audioDelay: number;
  subDelay: number;
  subScale: number;
  subPos: number;
}

export interface PlaybackPreferences {
  resumePlayback: boolean;
  seekStep: 5 | 10 | 30;
  wheelAction: WheelAction;
  rememberSpeed: boolean;
  savedSpeed: number;
  onEndBehavior: OnEndBehavior;
  hwdec: HwdecMode;
  subScale: number;
  subPos: number;
  autoOnlineLyrics: boolean;
}

export const DEFAULT_VIDEO_EQ: VideoEqPayload = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  gamma: 0,
};

export const DEFAULT_PLAYBACK_PREFS: PlaybackPreferences = {
  resumePlayback: true,
  seekStep: 10,
  wheelAction: "volume",
  rememberSpeed: false,
  savedSpeed: 1,
  onEndBehavior: "next",
  hwdec: "auto-safe",
  subScale: 1,
  subPos: 95,
  autoOnlineLyrics: true,
};

export interface AudioOutputDevice {
  id: string;
  name: string;
  isDefault: boolean;
}

export interface AudioOutputConfig {
  deviceId: string | null;
  exclusiveMode: boolean;
  crossfadeSec: number;
}

export interface AudioDspConfig {
  eqEnabled: boolean;
  bandsDb: number[];
  preampDb: number;
  balance: number;
  mono: boolean;
  limiter: boolean;
}

export interface NativeAudioState {
  active: boolean;
  currentTime: number;
  duration: number;
  paused: boolean;
  loading: boolean;
  energy: number;
  codec: string | null;
  sampleRate: number;
  bitsPerSample: number;
  channels: number;
  outputDeviceName: string | null;
  outputSampleRate: number;
  outputBits: number;
  exclusiveActive: boolean;
  exclusiveFallbackReason: string | null;
  bitPerfect: boolean;
}

export type AudioEqPresetKey =
  | "flat"
  | "vocal"
  | "bass"
  | "classical"
  | "electronic"
  | "night"
  | "custom";

export type SleepTimerMode = "off" | "15m" | "30m" | "60m" | "track-end";

export const EQ_BAND_LABELS = [
  "32",
  "64",
  "125",
  "250",
  "500",
  "1K",
  "2K",
  "4K",
  "8K",
  "16K",
] as const;

export const AUDIO_EQ_PRESETS: Record<
  Exclude<AudioEqPresetKey, "custom">,
  { label: string; bands: number[] }
> = {
  flat: { label: "原声", bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  vocal: { label: "人声", bands: [-2, -1, 0, 2, 4, 4, 3, 1, 0, -1] },
  bass: { label: "低音", bands: [6, 5, 3, 1, 0, 0, 0, 1, 1, 0] },
  classical: { label: "古典", bands: [3, 2, 1, 0, -1, 0, 1, 2, 3, 3] },
  electronic: { label: "电子", bands: [4, 3, 1, 0, -1, 1, 2, 3, 4, 3] },
  night: { label: "深夜", bands: [-3, -2, 0, 2, 3, 2, 1, -1, -2, -4] },
};

export const DEFAULT_AUDIO_DSP: AudioDspConfig = {
  eqEnabled: false,
  bandsDb: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  preampDb: 0,
  balance: 0,
  mono: false,
  limiter: true,
};

export const DEFAULT_AUDIO_OUTPUT: AudioOutputConfig = {
  deviceId: null,
  exclusiveMode: false,
  crossfadeSec: 0,
};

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
    | "playlist"
    | "subtitle"
    | "lyrics"
    | "settings"
    | "screenshot"
    | "pip"
    | "ab-loop"
    | "frame"
    | "audio-track"
    | "eq"
    | "timer"
    | "output";
}

export const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2, 3] as const;

export const PLAY_MODES: readonly PlayMode[] = ["sequence", "loop-one", "shuffle"];

export const VIDEO_EXTS = new Set([
  "mp4",
  "m4v",
  "mov",
  "webm",
  "mkv",
  "avi",
  "flv",
  "ts",
  "m2ts",
  "mts",
  "wmv",
  "asf",
  "mpg",
  "mpeg",
  "vob",
  "rmvb",
  "rm",
  "3gp",
  "3g2",
  "ogv",
  "f4v",
  "mxf",
  "divx",
]);
export const AUDIO_EXTS = new Set([
  "mp3",
  "flac",
  "wav",
  "m4a",
  "aac",
  "ogg",
  "opus",
  "weba",
  "wma",
  "ape",
  "aiff",
  "aif",
  "ac3",
  "dts",
  "mka",
  "wv",
]);
export const SUBTITLE_EXTS = new Set(["srt", "vtt", "ass", "ssa"]);
export const LYRIC_EXTS = new Set(["lrc"]);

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
