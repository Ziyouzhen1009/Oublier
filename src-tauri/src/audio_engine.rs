//! Rust Native Hi-Fi Audio Engine for Oublier:
//! - Lossless & high-resolution decoding via `symphonia` (FLAC, ALAC, WAV, AIFF, MP3, AAC, Vorbis, MKA)
//! - Automatic FFmpeg PCM f32 fallback for exotic formats (APE, WMA, Opus, AC-3, DTS, WV)
//! - Direct Windows Core Audio (`wasapi`) Shared & Bit-Perfect Exclusive output + live device switching
//! - Real-time 10-band Biquad EQ, preamp, balance, mono, soft limiter, crossfade, speed & RMS energy push

use std::collections::VecDeque;
use std::fs::File;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdout, Command, Stdio};
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::Mutex;
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use symphonia::core::audio::SampleBuffer;
use symphonia::core::codecs::{Decoder, DecoderOptions, CODEC_TYPE_NULL};
use symphonia::core::errors::Error as SymphoniaError;
use symphonia::core::formats::{FormatOptions, FormatReader, SeekMode, SeekTo};
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::MetadataOptions;
use symphonia::core::probe::Hint;
use symphonia::core::units::Time;
use tauri::{AppHandle, Emitter};

use crate::audio_dsp::{pack_stereo_samples, AudioDspChain, AudioDspConfig, PcmWireFormat};
use crate::transcoder::{find_ffmpeg_binary, probe_media};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioOutputDevice {
    pub id: String,
    pub name: String,
    pub is_default: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioOutputConfig {
    pub device_id: Option<String>,
    pub exclusive_mode: bool,
    pub crossfade_sec: f32,
}

impl Default for AudioOutputConfig {
    fn default() -> Self {
        Self {
            device_id: None,
            exclusive_mode: false,
            crossfade_sec: 0.0,
        }
    }
}

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeAudioState {
    pub active: bool,
    pub current_time: f64,
    pub duration: f64,
    pub paused: bool,
    pub loading: bool,
    pub energy: f32,
    pub codec: Option<String>,
    pub sample_rate: u32,
    pub bits_per_sample: u16,
    pub channels: u16,
    pub output_device_name: Option<String>,
    pub output_sample_rate: u32,
    pub output_bits: u16,
    pub exclusive_active: bool,
    pub exclusive_fallback_reason: Option<String>,
    pub bit_perfect: bool,
}

enum AudioCmd {
    Load {
        path: String,
        volume: f32,
        muted: bool,
        speed: f64,
        crossfade: bool,
    },
    SetPaused(bool),
    Seek(f64),
    Stop,
    SetVolume(f32),
    SetMute(bool),
    SetSpeed(f64),
    UpdateDsp(AudioDspConfig),
    SetOutputConfig(AudioOutputConfig),
    Shutdown,
}

pub struct NativeAudioEngine {
    tx: Mutex<Option<Sender<AudioCmd>>>,
    worker: Mutex<Option<JoinHandle<()>>>,
}

impl NativeAudioEngine {
    pub fn new(app: AppHandle) -> Self {
        let (tx, rx) = mpsc::channel::<AudioCmd>();
        let handle = thread::Builder::new()
            .name("oublier-hifi-audio".to_string())
            .spawn(move || {
                run_audio_worker(rx, app);
            })
            .ok();
        Self {
            tx: Mutex::new(Some(tx)),
            worker: Mutex::new(handle),
        }
    }

    fn send(&self, cmd: AudioCmd) -> Result<(), String> {
        let guard = self
            .tx
            .lock()
            .map_err(|_| "音频引擎通道锁异常".to_string())?;
        let tx = guard
            .as_ref()
            .ok_or_else(|| "音频引擎已关闭".to_string())?;
        tx.send(cmd).map_err(|_| "音频引擎线程已退出".to_string())
    }

    pub fn load_file(
        &self,
        path: String,
        volume: f32,
        muted: bool,
        speed: f64,
        crossfade: bool,
    ) -> Result<(), String> {
        self.send(AudioCmd::Load {
            path,
            volume,
            muted,
            speed,
            crossfade,
        })
    }

    pub fn set_paused(&self, paused: bool) -> Result<(), String> {
        self.send(AudioCmd::SetPaused(paused))
    }

    pub fn seek(&self, seconds: f64) -> Result<(), String> {
        self.send(AudioCmd::Seek(seconds))
    }

    pub fn stop(&self) {
        let _ = self.send(AudioCmd::Stop);
    }

    pub fn set_volume(&self, volume: f32) -> Result<(), String> {
        self.send(AudioCmd::SetVolume(volume))
    }

    pub fn set_mute(&self, muted: bool) -> Result<(), String> {
        self.send(AudioCmd::SetMute(muted))
    }

    pub fn set_speed(&self, speed: f64) -> Result<(), String> {
        self.send(AudioCmd::SetSpeed(speed))
    }

    pub fn update_dsp(&self, config: AudioDspConfig) -> Result<(), String> {
        self.send(AudioCmd::UpdateDsp(config))
    }

    pub fn set_output_config(&self, config: AudioOutputConfig) -> Result<(), String> {
        self.send(AudioCmd::SetOutputConfig(config))
    }

    pub fn shutdown(&self) {
        let _ = self.send(AudioCmd::Shutdown);
        if let Ok(mut tx_guard) = self.tx.lock() {
            let _ = tx_guard.take();
        }
        if let Ok(mut w_guard) = self.worker.lock() {
            if let Some(handle) = w_guard.take() {
                let _ = handle.join();
            }
        }
    }
}

/// Enumerate all active Windows WASAPI playback devices.
#[cfg(target_os = "windows")]
pub fn list_output_devices() -> Vec<AudioOutputDevice> {
    use wasapi::{initialize_mta, DeviceEnumerator, DeviceState, Direction};

    let _ = initialize_mta();
    let Ok(enumerator) = DeviceEnumerator::new() else {
        return Vec::new();
    };
    let default_id = enumerator
        .get_default_device(Direction::Render)
        .ok()
        .and_then(|d| d.get_id().ok());

    let Ok(collection) = enumerator.get_device_collection(Direction::Render) else {
        return Vec::new();
    };

    let mut devices = Vec::new();
    for item in &collection {
        let Ok(dev) = item else { continue };
        let Ok(state) = dev.get_state() else { continue };
        if !matches!(state, DeviceState::Active) {
            continue;
        }
        let Ok(id) = dev.get_id() else { continue };
        let name = dev
            .get_friendlyname()
            .unwrap_or_else(|_| "音频输出设备".to_string());
        let is_default = default_id.as_deref() == Some(id.as_str());
        devices.push(AudioOutputDevice {
            id,
            name,
            is_default,
        });
    }

    // Place system default device first for ergonomic selection
    devices.sort_by(|a, b| b.is_default.cmp(&a.is_default).then_with(|| a.name.cmp(&b.name)));
    devices
}

#[cfg(not(target_os = "windows"))]
pub fn list_output_devices() -> Vec<AudioOutputDevice> {
    Vec::new()
}

// =========================================================================
// Audio Decoder Abstraction (Symphonia Native + FFmpeg PCM Fallback)
// =========================================================================

struct SourceInfo {
    codec: String,
    sample_rate: u32,
    bits_per_sample: u16,
    channels: u16,
    duration: f64,
}

enum DecodedSource {
    Symphonia(SymphoniaSource),
    Ffmpeg(FfmpegPcmSource),
}

impl DecodedSource {
    fn open(path: &Path) -> Result<(Self, SourceInfo), String> {
        match SymphoniaSource::open(path) {
            Ok((src, info)) => Ok((Self::Symphonia(src), info)),
            Err(sym_err) => {
                // Fall back seamlessly to local FFmpeg PCM stream for APE/WMA/Opus/AC3/DTS/WV
                FfmpegPcmSource::open(path, 0.0)
                    .map(|(src, info)| (Self::Ffmpeg(src), info))
                    .map_err(|ff_err| format!("无法解码该音频（{sym_err}；{ff_err}）"))
            }
        }
    }

    fn read_stereo_frames(&mut self, out: &mut Vec<f32>, frames_needed: usize) -> usize {
        match self {
            Self::Symphonia(s) => s.read_stereo_frames(out, frames_needed),
            Self::Ffmpeg(f) => f.read_stereo_frames(out, frames_needed),
        }
    }

    fn seek(&mut self, seconds: f64) -> Result<f64, String> {
        match self {
            Self::Symphonia(s) => s.seek(seconds),
            Self::Ffmpeg(f) => f.seek(seconds),
        }
    }

    fn sample_rate(&self) -> u32 {
        match self {
            Self::Symphonia(s) => s.sample_rate,
            Self::Ffmpeg(f) => f.sample_rate,
        }
    }

    fn position_seconds(&self) -> f64 {
        match self {
            Self::Symphonia(s) => s.position_frames as f64 / s.sample_rate.max(1) as f64,
            Self::Ffmpeg(f) => f.position_frames as f64 / f.sample_rate.max(1) as f64,
        }
    }
}

struct SymphoniaSource {
    format: Box<dyn FormatReader>,
    decoder: Box<dyn Decoder>,
    track_id: u32,
    sample_rate: u32,
    position_frames: u64,
    queue: VecDeque<f32>,
    eof: bool,
}

impl SymphoniaSource {
    fn open(path: &Path) -> Result<(Self, SourceInfo), String> {
        let file = File::open(path).map_err(|e| format!("无法打开文件: {e}"))?;
        let mss = MediaSourceStream::new(Box::new(file), Default::default());

        let mut hint = Hint::new();
        if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
            hint.with_extension(ext);
        }

        let probed = symphonia::default::get_probe()
            .format(
                &hint,
                mss,
                &FormatOptions {
                    enable_gapless: true,
                    ..Default::default()
                },
                &MetadataOptions::default(),
            )
            .map_err(|e| format!("容器解析失败: {e}"))?;

        let format = probed.format;
        let track = format
            .tracks()
            .iter()
            .find(|t| t.codec_params.codec != CODEC_TYPE_NULL)
            .ok_or_else(|| "文件中未找到可解码的音频轨".to_string())?;

        let track_id = track.id;
        let params = track.codec_params.clone();
        let sample_rate = params.sample_rate.unwrap_or(44100);
        let channels = params.channels.map(|c| c.count() as u16).unwrap_or(2).max(1);
        let bits_per_sample = params
            .bits_per_sample
            .or(params.bits_per_coded_sample)
            .unwrap_or(16) as u16;

        let codec_name = pretty_symphonia_codec(params.codec, path);

        let mut duration = 0.0_f64;
        if let (Some(n_frames), Some(tb)) = (params.n_frames, params.time_base) {
            let t = tb.calc_time(n_frames);
            duration = t.seconds as f64 + t.frac;
        } else if let Some(n_frames) = params.n_frames {
            duration = n_frames as f64 / sample_rate.max(1) as f64;
        }
        if duration <= 0.0 {
            if let Some(ffmpeg) = find_ffmpeg_binary() {
                let probe = probe_media(&ffmpeg, path);
                if let Some(d) = probe.duration_secs {
                    duration = d;
                }
            }
        }

        let decoder = symphonia::default::get_codecs()
            .make(&params, &DecoderOptions::default())
            .map_err(|e| format!("不支持的音频编码: {e}"))?;

        let info = SourceInfo {
            codec: codec_name,
            sample_rate,
            bits_per_sample,
            channels,
            duration,
        };

        Ok((
            Self {
                format,
                decoder,
                track_id,
                sample_rate,
                position_frames: 0,
                queue: VecDeque::with_capacity(16384),
                eof: false,
            },
            info,
        ))
    }

    fn decode_next_packet(&mut self) -> bool {
        if self.eof {
            return false;
        }
        loop {
            let packet = match self.format.next_packet() {
                Ok(p) => p,
                Err(SymphoniaError::IoError(err))
                    if err.kind() == std::io::ErrorKind::UnexpectedEof =>
                {
                    self.eof = true;
                    return false;
                }
                Err(SymphoniaError::ResetRequired) => {
                    self.decoder.reset();
                    continue;
                }
                Err(_) => {
                    self.eof = true;
                    return false;
                }
            };

            if packet.track_id() != self.track_id {
                continue;
            }

            match self.decoder.decode(&packet) {
                Ok(decoded) => {
                    let spec = *decoded.spec();
                    let ch = spec.channels.count().max(1);
                    let frames = decoded.frames();
                    if frames == 0 {
                        continue;
                    }
                    let mut sample_buf = SampleBuffer::<f32>::new(decoded.capacity() as u64, spec);
                    sample_buf.copy_interleaved_ref(decoded);
                    let interleaved = sample_buf.samples();

                    if ch == 2 {
                        self.queue.extend(interleaved.iter().copied());
                    } else if ch == 1 {
                        for &s in interleaved {
                            self.queue.push_back(s);
                            self.queue.push_back(s);
                        }
                    } else {
                        // Clean stereo downmix for 5.1 / 7.1 surround tracks
                        for chunk in interleaved.chunks_exact(ch) {
                            let mut l = chunk[0];
                            let mut r = chunk[1];
                            if ch >= 3 {
                                let center = chunk[2] * 0.707_106_77;
                                l += center;
                                r += center;
                            }
                            if ch >= 6 {
                                l += chunk[4] * 0.5;
                                r += chunk[5] * 0.5;
                            }
                            self.queue.push_back(l);
                            self.queue.push_back(r);
                        }
                    }
                    return true;
                }
                Err(SymphoniaError::DecodeError(_)) => continue,
                Err(_) => {
                    self.eof = true;
                    return false;
                }
            }
        }
    }

    fn read_stereo_frames(&mut self, out: &mut Vec<f32>, frames_needed: usize) -> usize {
        let samples_needed = frames_needed * 2;
        while self.queue.len() < samples_needed && !self.eof {
            if !self.decode_next_packet() {
                break;
            }
        }
        let avail_frames = (self.queue.len() / 2).min(frames_needed);
        for _ in 0..(avail_frames * 2) {
            if let Some(s) = self.queue.pop_front() {
                out.push(s);
            }
        }
        self.position_frames += avail_frames as u64;
        avail_frames
    }

    fn seek(&mut self, seconds: f64) -> Result<f64, String> {
        let clamped = seconds.max(0.0);
        let time = Time::from(clamped);
        let res = self
            .format
            .seek(
                SeekMode::Accurate,
                SeekTo::Time {
                    time,
                    track_id: Some(self.track_id),
                },
            )
            .or_else(|_| {
                self.format.seek(
                    SeekMode::Coarse,
                    SeekTo::Time {
                        time,
                        track_id: Some(self.track_id),
                    },
                )
            })
            .map_err(|e| format!("音频定位失败: {e}"))?;

        self.decoder.reset();
        self.queue.clear();
        self.eof = false;
        self.position_frames = res.actual_ts;
        let actual_sec = res.actual_ts as f64 / self.sample_rate.max(1) as f64;
        // Some containers report ts in different timebase; keep consistent with requested seconds if wildly off
        if (actual_sec - clamped).abs() > 30.0 && clamped > 1.0 {
            self.position_frames = (clamped * self.sample_rate as f64).round() as u64;
            Ok(clamped)
        } else {
            Ok(actual_sec)
        }
    }
}

struct FfmpegPcmSource {
    path: PathBuf,
    sample_rate: u32,
    position_frames: u64,
    child: Option<Child>,
    stdout: Option<ChildStdout>,
    byte_buf: Vec<u8>,
    eof: bool,
}

impl FfmpegPcmSource {
    fn open(path: &Path, start_sec: f64) -> Result<(Self, SourceInfo), String> {
        let probe = find_ffmpeg_binary().map(|ff| probe_media(&ff, path));
        let sample_rate = 48000u32;
        let duration = probe.as_ref().and_then(|p| p.duration_secs).unwrap_or(0.0);
        let codec = probe
            .as_ref()
            .and_then(|p| p.audio_codec.clone())
            .or_else(|| {
                path.extension()
                    .and_then(|e| e.to_str())
                    .map(|e| e.to_uppercase())
            })
            .unwrap_or_else(|| "PCM".to_string());

        let (child, stdout) = spawn_ffmpeg_pcm(path, start_sec, sample_rate)?;
        let start_frames = (start_sec.max(0.0) * sample_rate as f64).round() as u64;

        let info = SourceInfo {
            codec: codec.to_uppercase(),
            sample_rate,
            bits_per_sample: 32,
            channels: 2,
            duration,
        };

        Ok((
            Self {
                path: path.to_path_buf(),
                sample_rate,
                position_frames: start_frames,
                child: Some(child),
                stdout: Some(stdout),
                byte_buf: Vec::new(),
                eof: false,
            },
            info,
        ))
    }

    fn kill_child(&mut self) {
        self.stdout.take();
        if let Some(mut c) = self.child.take() {
            let _ = c.kill();
            let _ = c.wait();
        }
    }

    fn read_stereo_frames(&mut self, out: &mut Vec<f32>, frames_needed: usize) -> usize {
        if self.eof {
            return 0;
        }
        let Some(stdout) = self.stdout.as_mut() else {
            self.eof = true;
            return 0;
        };
        let bytes_needed = frames_needed * 8; // 2 ch * 4 bytes f32
        self.byte_buf.resize(bytes_needed, 0);
        let mut filled = 0usize;
        while filled < bytes_needed {
            match stdout.read(&mut self.byte_buf[filled..]) {
                Ok(0) => {
                    self.eof = true;
                    break;
                }
                Ok(n) => filled += n,
                Err(_) => {
                    self.eof = true;
                    break;
                }
            }
        }
        let complete_frames = filled / 8;
        for f in 0..complete_frames {
            let off = f * 8;
            let l = f32::from_le_bytes([
                self.byte_buf[off],
                self.byte_buf[off + 1],
                self.byte_buf[off + 2],
                self.byte_buf[off + 3],
            ]);
            let r = f32::from_le_bytes([
                self.byte_buf[off + 4],
                self.byte_buf[off + 5],
                self.byte_buf[off + 6],
                self.byte_buf[off + 7],
            ]);
            out.push(l);
            out.push(r);
        }
        self.position_frames += complete_frames as u64;
        complete_frames
    }

    fn seek(&mut self, seconds: f64) -> Result<f64, String> {
        self.kill_child();
        let clamped = seconds.max(0.0);
        let (child, stdout) = spawn_ffmpeg_pcm(&self.path, clamped, self.sample_rate)?;
        self.child = Some(child);
        self.stdout = Some(stdout);
        self.eof = false;
        self.position_frames = (clamped * self.sample_rate as f64).round() as u64;
        Ok(clamped)
    }
}

impl Drop for FfmpegPcmSource {
    fn drop(&mut self) {
        self.kill_child();
    }
}

fn spawn_ffmpeg_pcm(
    path: &Path,
    start_sec: f64,
    sample_rate: u32,
) -> Result<(Child, ChildStdout), String> {
    let ffmpeg = find_ffmpeg_binary()
        .ok_or_else(|| "需要 FFmpeg 组件来解码此扩展音频格式".to_string())?;
    let mut cmd = Command::new(&ffmpeg);
    cmd.args(["-hide_banner", "-loglevel", "error"]);
    if start_sec > 0.05 {
        cmd.args(["-ss", &format!("{start_sec:.3}")]);
    }
    cmd.args([
        "-i",
        &path.to_string_lossy(),
        "-vn",
        "-ac",
        "2",
        "-ar",
        &sample_rate.to_string(),
        "-f",
        "f32le",
        "pipe:1",
    ]);
    cmd.stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("无法启动 FFmpeg 音频解码: {e}"))?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| "无法读取 FFmpeg 音频流".to_string())?;
    Ok((child, stdout))
}

fn pretty_symphonia_codec(codec: symphonia::core::codecs::CodecType, path: &Path) -> String {
    use symphonia::core::codecs::*;
    match codec {
        CODEC_TYPE_FLAC => "FLAC".to_string(),
        CODEC_TYPE_ALAC => "ALAC".to_string(),
        CODEC_TYPE_MP3 => "MP3".to_string(),
        CODEC_TYPE_MP2 => "MP2".to_string(),
        CODEC_TYPE_AAC => "AAC".to_string(),
        CODEC_TYPE_VORBIS => "Vorbis".to_string(),
        CODEC_TYPE_OPUS => "Opus".to_string(),
        CODEC_TYPE_PCM_S16LE
        | CODEC_TYPE_PCM_S16BE
        | CODEC_TYPE_PCM_S24LE
        | CODEC_TYPE_PCM_S24BE
        | CODEC_TYPE_PCM_S32LE
        | CODEC_TYPE_PCM_S32BE
        | CODEC_TYPE_PCM_F32LE
        | CODEC_TYPE_PCM_F64LE => path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.to_uppercase())
            .unwrap_or_else(|| "PCM".to_string()),
        _ => path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.to_uppercase())
            .unwrap_or_else(|| "AUDIO".to_string()),
    }
}

// =========================================================================
// Stereo Fractional Resampler (Bit-Perfect Bypass at 1:1, Smooth at Any Ratio)
// =========================================================================

struct StereoResampler {
    buf: Vec<f32>,
    pos: f64,
    last_l: f32,
    last_r: f32,
}

impl StereoResampler {
    fn new() -> Self {
        Self {
            buf: Vec::with_capacity(8192),
            pos: 0.0,
            last_l: 0.0,
            last_r: 0.0,
        }
    }

    fn reset(&mut self) {
        self.buf.clear();
        self.pos = 0.0;
        self.last_l = 0.0;
        self.last_r = 0.0;
    }

    /// Pull `out_frames` stereo frames from `source` at playback ratio `step = (src_sr / dst_sr) * speed`.
    /// Returns `(frames_written, reached_eof)`.
    fn pull_frames(
        &mut self,
        source: &mut DecodedSource,
        out: &mut Vec<f32>,
        out_frames: usize,
        step: f64,
    ) -> (usize, bool) {
        out.clear();
        out.reserve(out_frames * 2);

        // Bit-perfect 1:1 fast path when sample rates match and speed == 1.0
        if (step - 1.0).abs() < 1e-6 && self.buf.is_empty() {
            let got = source.read_stereo_frames(out, out_frames);
            if got > 0 {
                self.last_l = out[(got - 1) * 2];
                self.last_r = out[(got - 1) * 2 + 1];
            }
            return (got, got < out_frames);
        }

        let needed_src_frames = ((out_frames as f64) * step).ceil() as usize + 4;
        let have_frames = self.buf.len() / 2;
        let mut source_eof = false;
        if have_frames < needed_src_frames {
            let to_read = needed_src_frames - have_frames;
            let got = source.read_stereo_frames(&mut self.buf, to_read);
            if got < to_read {
                source_eof = true;
            }
        }

        let avail = self.buf.len() / 2;
        if avail == 0 {
            return (0, true);
        }

        let mut written = 0usize;
        while written < out_frames {
            let idx = self.pos.floor() as usize;
            if idx >= avail {
                break;
            }
            let frac = (self.pos - (idx as f64)) as f32;
            let l0 = self.buf[idx * 2];
            let r0 = self.buf[idx * 2 + 1];
            let (l1, r1) = if idx + 1 < avail {
                (self.buf[(idx + 1) * 2], self.buf[(idx + 1) * 2 + 1])
            } else {
                (l0, r0)
            };
            let l = l0 + (l1 - l0) * frac;
            let r = r0 + (r1 - r0) * frac;
            out.push(l);
            out.push(r);
            self.last_l = l;
            self.last_r = r;
            self.pos += step;
            written += 1;
        }

        let consumed = (self.pos.floor() as usize).min(avail);
        if consumed > 0 {
            self.buf.drain(0..(consumed * 2));
            self.pos -= consumed as f64;
        }

        let done = source_eof && written < out_frames;
        (written, done)
    }
}

// =========================================================================
// Windows WASAPI Shared & Bit-Perfect Exclusive Render Sink
// =========================================================================

#[cfg(target_os = "windows")]
struct WasapiSink {
    client: wasapi::AudioClient,
    render: wasapi::AudioRenderClient,
    event: wasapi::Handle,
    wire_format: PcmWireFormat,
    sample_rate: u32,
    bits_per_sample: u16,
    buffer_frames: usize,
    device_name: String,
    exclusive_active: bool,
    exclusive_fallback_reason: Option<String>,
    started: bool,
    prefilled: bool,
}

#[cfg(target_os = "windows")]
impl WasapiSink {
    fn open(
        device_id: Option<&str>,
        preferred_rate: u32,
        exclusive_requested: bool,
    ) -> Result<Self, String> {
        use wasapi::{
            calculate_period_100ns, DeviceEnumerator, Direction, SampleType, StreamMode, WaveFormat,
        };

        let enumerator =
            DeviceEnumerator::new().map_err(|e| format!("无法初始化 Windows 音频枚举器: {e}"))?;

        let device = if let Some(id) = device_id {
            enumerator
                .get_device(id)
                .or_else(|_| enumerator.get_default_device(Direction::Render))
        } else {
            enumerator.get_default_device(Direction::Render)
        }
        .map_err(|e| format!("未找到可用音频输出设备: {e}"))?;

        let device_name = device
            .get_friendlyname()
            .unwrap_or_else(|_| "系统默认输出".to_string());

        let mut fallback_reason: Option<String> = None;

        // 1. Try true Bit-Perfect WASAPI Exclusive Mode when requested
        if exclusive_requested {
            let candidates = [
                (32u16, 32u16, SampleType::Float, PcmWireFormat::F32),
                (32, 24, SampleType::Int, PcmWireFormat::I32),
                (32, 32, SampleType::Int, PcmWireFormat::I32),
                (24, 24, SampleType::Int, PcmWireFormat::I24Packed),
                (16, 16, SampleType::Int, PcmWireFormat::I16),
            ];

            for (store_bits, valid_bits, stype, wire_fmt) in candidates {
                let Ok(mut client) = device.get_iaudioclient() else {
                    break;
                };
                let desired =
                    WaveFormat::new(store_bits as usize, valid_bits as usize, stype, preferred_rate as usize, 2, None);
                let Ok(matched) = client.is_supported_exclusive_with_quirks(&desired) else {
                    continue;
                };
                let Ok((def_period, min_period)) = client.get_device_period() else {
                    continue;
                };
                let target_period = (def_period.max(min_period * 2)).max(100_000);
                let aligned = client
                    .calculate_aligned_period_near(target_period, Some(128), &matched)
                    .unwrap_or(target_period);

                let mode = StreamMode::EventsExclusive {
                    period_hns: aligned,
                };
                let init_ok = match client.initialize_client(&matched, Direction::Render, mode, None)
                {
                    Ok(()) => true,
                    Err(_) => {
                        // Retry once with hardware-reported aligned frame buffer size
                        if let Ok(buf_frames) = client.get_buffer_size() {
                            let retry_period = calculate_period_100ns(
                                buf_frames as i64,
                                matched.get_samplespersec() as i64,
                            );
                            if let Ok(mut retry_client) = device.get_iaudioclient() {
                                let retry_mode = StreamMode::EventsExclusive {
                                    period_hns: retry_period,
                                };
                                if retry_client
                                    .initialize_client(&matched, Direction::Render, retry_mode, None)
                                    .is_ok()
                                {
                                    client = retry_client;
                                    true
                                } else {
                                    false
                                }
                            } else {
                                false
                            }
                        } else {
                            false
                        }
                    }
                };

                if init_ok {
                    if let (Ok(event), Ok(render), Ok(buf_frames)) = (
                        client.set_get_eventhandle(),
                        client.get_audiorenderclient(),
                        client.get_buffer_size(),
                    ) {
                        let actual_wire = wire_format_from_wave(&matched).unwrap_or(wire_fmt);
                        let valid_layout = matched.get_nchannels() == 2
                            && matched.get_blockalign() as usize
                                == actual_wire.bytes_per_stereo_frame()
                            && buf_frames > 0;
                        if valid_layout {
                            let valid_bits = matched.get_validbitspersample();
                            let reported_bits = if valid_bits > 0 {
                                valid_bits
                            } else {
                                matched.get_bitspersample()
                            };
                            return Ok(Self {
                                sample_rate: matched.get_samplespersec(),
                                bits_per_sample: reported_bits,
                                buffer_frames: buf_frames as usize,
                                client,
                                render,
                                event,
                                wire_format: actual_wire,
                                device_name,
                                exclusive_active: true,
                                exclusive_fallback_reason: None,
                                started: false,
                                prefilled: false,
                            });
                        }
                    }
                }
            }

            fallback_reason = Some("当前设备或采样率不支持 WASAPI 独占，已自动回退共享模式".to_string());
        }

        // 2. WASAPI Shared Mode with high-quality Windows autoconvert (32-bit float stereo)
        let mut client = device
            .get_iaudioclient()
            .map_err(|e| format!("无法打开 WASAPI 音频客户端: {e}"))?;
        let (def_period, _) = client.get_device_period().unwrap_or((100_000, 30_000));
        let buf_hns = (def_period * 2).max(200_000);
        let shared_mode = StreamMode::EventsShared {
            autoconvert: true,
            buffer_duration_hns: buf_hns,
        };

        let mut desired = WaveFormat::new(32, 32, SampleType::Float, preferred_rate as usize, 2, None);
        if client
            .initialize_client(&desired, Direction::Render, shared_mode, None)
            .is_err()
        {
            // Fallback to the Windows mixer's native sample rate if source rate is unsupported
            let mix_rate = client
                .get_mixformat()
                .map(|m| m.get_samplespersec())
                .unwrap_or(48000);
            client = device
                .get_iaudioclient()
                .map_err(|e| format!("无法重新初始化共享音频流: {e}"))?;
            desired = WaveFormat::new(32, 32, SampleType::Float, mix_rate as usize, 2, None);
            client
                .initialize_client(&desired, Direction::Render, shared_mode, None)
                .map_err(|e| format!("初始化 WASAPI 共享输出失败: {e}"))?;
        }

        let event = client
            .set_get_eventhandle()
            .map_err(|e| format!("创建 WASAPI 同步事件失败: {e}"))?;
        let render = client
            .get_audiorenderclient()
            .map_err(|e| format!("获取 WASAPI 渲染客户端失败: {e}"))?;
        let buffer_frames = client.get_buffer_size().unwrap_or(0) as usize;

        Ok(Self {
            sample_rate: desired.get_samplespersec(),
            bits_per_sample: 32,
            buffer_frames,
            client,
            render,
            event,
            wire_format: PcmWireFormat::F32,
            device_name,
            exclusive_active: false,
            exclusive_fallback_reason: fallback_reason,
            started: false,
            prefilled: false,
        })
    }

    fn ensure_started(&mut self) -> Result<(), String> {
        if !self.started {
            // In WASAPI Event-Driven Exclusive mode, pre-fill one full silent hardware
            // buffer before Start() so the DMA engine starts glitch-free and reliably
            // pulses the synchronization event at every exact hardware period.
            if self.exclusive_active && !self.prefilled && self.buffer_frames > 0 {
                let silence = vec![0u8; self.buffer_frames * self.wire_format.bytes_per_stereo_frame()];
                let _ = self.render.write_to_device(&silence, None);
                self.prefilled = true;
            }
            self.client
                .start_stream()
                .map_err(|e| format!("启动 WASAPI 音频流失败: {e}"))?;
            self.started = true;
        }
        Ok(())
    }

    fn stop(&mut self) {
        if self.started {
            let _ = self.client.stop_stream();
            if self.exclusive_active {
                let _ = self.client.reset_stream();
                self.prefilled = false;
            }
            self.started = false;
        }
    }

    fn wait_next_chunk_frames(&self) -> usize {
        if self.exclusive_active {
            // CRITICAL: In Event-Driven Exclusive mode, GetCurrentPadding() always returns 0,
            // so get_available_space_in_frames() is NEVER 0. We MUST block on the hardware
            // event handle on EVERY iteration and write one exact period (`buffer_frames`).
            let period_ms = (self.buffer_frames as u64)
                .saturating_mul(1000)
                .checked_div(self.sample_rate.max(1) as u64)
                .unwrap_or(20);
            let timeout_ms = (period_ms.saturating_mul(4)).clamp(80, 500) as u32;
            if !self.wait_ready(timeout_ms) {
                return 0;
            }
            self.buffer_frames
        } else {
            let mut avail = self.available_frames();
            if avail == 0 {
                if !self.wait_ready(45) {
                    return 0;
                }
                avail = self.available_frames();
            }
            avail
        }
    }

    fn available_frames(&self) -> usize {
        self.client
            .get_available_space_in_frames()
            .unwrap_or(0) as usize
    }

    fn wait_ready(&self, timeout_ms: u32) -> bool {
        self.event.wait_for_event(timeout_ms).is_ok()
    }

    fn write_bytes(&self, bytes: &[u8]) -> Result<(), String> {
        self.render
            .write_to_device(bytes, None)
            .map_err(|e| format!("写入 WASAPI 音频缓冲失败: {e}"))
    }
}

#[cfg(target_os = "windows")]
impl Drop for WasapiSink {
    fn drop(&mut self) {
        self.stop();
    }
}

#[cfg(target_os = "windows")]
fn wire_format_from_wave(wf: &wasapi::WaveFormat) -> Option<PcmWireFormat> {
    use wasapi::SampleType;
    match (wf.get_subformat().ok()?, wf.get_bitspersample()) {
        (SampleType::Float, 32) => Some(PcmWireFormat::F32),
        (SampleType::Int, 32) => Some(PcmWireFormat::I32),
        (SampleType::Int, 24) => Some(PcmWireFormat::I24Packed),
        (SampleType::Int, 16) => Some(PcmWireFormat::I16),
        _ => None,
    }
}

// =========================================================================
// Dedicated Hi-Fi Audio Worker Loop
// =========================================================================

struct OutgoingCrossfade {
    source: DecodedSource,
    resampler: StereoResampler,
    frames_left: usize,
    total_frames: usize,
}

fn run_audio_worker(rx: Receiver<AudioCmd>, app: AppHandle) {
    #[cfg(target_os = "windows")]
    let _ = wasapi::initialize_mta();

    let mut dsp_config = AudioDspConfig::default();
    let mut output_config = AudioOutputConfig::default();
    let mut dsp = AudioDspChain::new(48000, dsp_config.clone());

    let mut source: Option<DecodedSource> = None;
    let mut source_info: Option<SourceInfo> = None;
    let mut resampler = StereoResampler::new();
    let mut crossfade_tail: Option<OutgoingCrossfade> = None;

    #[cfg(target_os = "windows")]
    let mut sink: Option<WasapiSink> = None;

    let mut volume: f32 = 0.85;
    let mut muted: bool = false;
    let mut speed: f64 = 1.0;
    let mut paused: bool = true;
    let mut fade_in_remaining: usize = 0;
    let mut fade_in_total: usize = 1;

    let mut pcm_buf: Vec<f32> = Vec::with_capacity(8192);
    let mut tail_buf: Vec<f32> = Vec::with_capacity(8192);
    let mut wire_bytes: Vec<u8> = Vec::with_capacity(32768);
    let mut last_emit = Instant::now() - Duration::from_secs(1);
    let mut last_energy: f32 = 0.0;

    let emit_snapshot = |app: &AppHandle,
                         src: &Option<DecodedSource>,
                         info: &Option<SourceInfo>,
                         sink_opt: &Option<WasapiSink>,
                         dsp_ref: &AudioDspChain,
                         paused: bool,
                         energy: f32,
                         vol: f32,
                         muted: bool,
                         speed: f64| {
        let current_time = src.as_ref().map(|s| s.position_seconds()).unwrap_or(0.0);
        let snap = NativeAudioState {
            active: src.is_some(),
            current_time,
            duration: info.as_ref().map(|i| i.duration).unwrap_or(0.0),
            paused,
            loading: false,
            energy: if paused { 0.0 } else { energy },
            codec: info.as_ref().map(|i| i.codec.clone()),
            sample_rate: info.as_ref().map(|i| i.sample_rate).unwrap_or(0),
            bits_per_sample: info.as_ref().map(|i| i.bits_per_sample).unwrap_or(0),
            channels: info.as_ref().map(|i| i.channels).unwrap_or(0),
            output_device_name: sink_opt.as_ref().map(|s| s.device_name.clone()),
            output_sample_rate: sink_opt.as_ref().map(|s| s.sample_rate).unwrap_or(0),
            output_bits: sink_opt.as_ref().map(|s| s.bits_per_sample).unwrap_or(0),
            exclusive_active: sink_opt.as_ref().map(|s| s.exclusive_active).unwrap_or(false),
            exclusive_fallback_reason: sink_opt
                .as_ref()
                .and_then(|s| s.exclusive_fallback_reason.clone()),
            bit_perfect: sink_opt
                .as_ref()
                .map(|s| {
                    s.exclusive_active
                        && info.as_ref().map(|i| i.sample_rate == s.sample_rate).unwrap_or(false)
                        && dsp_ref.is_bit_perfect(vol, muted, speed)
                })
                .unwrap_or(false),
        };
        let _ = app.emit("oublier://audio-state", &snap);
    };

    loop {
        // Drain pending commands non-blockingly when playing, or block efficiently when idle/paused
        let next_cmd = if source.is_some() && !paused {
            rx.try_recv().ok()
        } else {
            match rx.recv_timeout(Duration::from_millis(60)) {
                Ok(c) => Some(c),
                Err(mpsc::RecvTimeoutError::Timeout) => None,
                Err(mpsc::RecvTimeoutError::Disconnected) => break,
            }
        };

        if let Some(cmd) = next_cmd {
            match cmd {
                AudioCmd::Shutdown => {
                    #[cfg(target_os = "windows")]
                    drop(sink.take());
                    break;
                }
                AudioCmd::Stop => {
                    source = None;
                    source_info = None;
                    crossfade_tail = None;
                    resampler.reset();
                    dsp.reset_state();
                    paused = true;
                    last_energy = 0.0;
                    #[cfg(target_os = "windows")]
                    {
                        sink = None; // Release WASAPI device immediately (especially Exclusive!)
                    }
                    emit_snapshot(
                        &app,
                        &source,
                        &source_info,
                        &sink,
                        &dsp,
                        paused,
                        0.0,
                        volume,
                        muted,
                        speed,
                    );
                    continue;
                }
                AudioCmd::Load {
                    path,
                    volume: v,
                    muted: m,
                    speed: sp,
                    crossfade,
                } => {
                    volume = v.clamp(0.0, 1.5);
                    muted = m;
                    speed = sp.clamp(0.5, 2.0);

                    let path_buf = PathBuf::from(&path);
                    match DecodedSource::open(&path_buf) {
                        Ok((new_src, new_info)) => {
                            let target_sr = new_info.sample_rate;

                            // Preserve outgoing tail for smooth crossfade if requested & active
                            let xf_sec = if crossfade {
                                output_config.crossfade_sec.clamp(0.0, 8.0)
                            } else {
                                0.0
                            };
                            if xf_sec >= 0.5 && !paused {
                                if let Some(old_src) = source.take() {
                                    let old_resampler =
                                        std::mem::replace(&mut resampler, StereoResampler::new());
                                    let total_xf = (xf_sec as f64 * target_sr as f64).round() as usize;
                                    crossfade_tail = Some(OutgoingCrossfade {
                                        source: old_src,
                                        resampler: old_resampler,
                                        frames_left: total_xf,
                                        total_frames: total_xf.max(1),
                                    });
                                } else {
                                    crossfade_tail = None;
                                    resampler.reset();
                                }
                            } else {
                                crossfade_tail = None;
                                resampler.reset();
                            }

                            source = Some(new_src);
                            source_info = Some(new_info);

                            #[cfg(target_os = "windows")]
                            {
                                // Reopen sink if absent or sample rate changed (critical for Bit-Perfect Exclusive!)
                                let need_reopen = match &sink {
                                    None => true,
                                    Some(s) => s.sample_rate != target_sr,
                                };
                                if need_reopen {
                                    sink = None;
                                    match WasapiSink::open(
                                        output_config.device_id.as_deref(),
                                        target_sr,
                                        output_config.exclusive_mode,
                                    ) {
                                        Ok(s) => {
                                            dsp.set_sample_rate(s.sample_rate);
                                            sink = Some(s);
                                        }
                                        Err(err) => {
                                            paused = true;
                                            let _ = app.emit("oublier://audio-error", err);
                                            continue;
                                        }
                                    }
                                }
                                if let Some(s) = sink.as_mut() {
                                    dsp.set_sample_rate(s.sample_rate);
                                    dsp.reset_state();
                                    fade_in_total = ((s.sample_rate as f64) * 0.015).round() as usize;
                                    fade_in_remaining = fade_in_total;
                                    if let Err(err) = s.ensure_started() {
                                        paused = true;
                                        let _ = app.emit("oublier://audio-error", err);
                                        continue;
                                    }
                                }
                            }

                            paused = false;
                            emit_snapshot(
                                &app,
                                &source,
                                &source_info,
                                &sink,
                                &dsp,
                                paused,
                                last_energy,
                                volume,
                                muted,
                                speed,
                            );
                            last_emit = Instant::now();
                        }
                        Err(err) => {
                            source = None;
                            source_info = None;
                            paused = true;
                            #[cfg(target_os = "windows")]
                            {
                                sink = None;
                            }
                            let _ = app.emit("oublier://audio-error", err);
                        }
                    }
                    continue;
                }
                AudioCmd::SetPaused(want_pause) => {
                    paused = want_pause;
                    if paused {
                        last_energy = 0.0;
                        #[cfg(target_os = "windows")]
                        if let Some(s) = sink.as_mut() {
                            s.stop();
                            // In exclusive mode, release DAC while paused so system audio isn't blocked
                            if s.exclusive_active {
                                sink = None;
                            }
                        }
                    } else if let Some(info) = &source_info {
                        #[cfg(target_os = "windows")]
                        {
                            if sink.is_none() {
                                match WasapiSink::open(
                                    output_config.device_id.as_deref(),
                                    info.sample_rate,
                                    output_config.exclusive_mode,
                                ) {
                                    Ok(s) => {
                                        dsp.set_sample_rate(s.sample_rate);
                                        sink = Some(s);
                                    }
                                    Err(err) => {
                                        paused = true;
                                        let _ = app.emit("oublier://audio-error", err);
                                    }
                                }
                            }
                            if let Some(s) = sink.as_mut() {
                                fade_in_total = ((s.sample_rate as f64) * 0.015).round() as usize;
                                fade_in_remaining = fade_in_total;
                                if let Err(err) = s.ensure_started() {
                                    paused = true;
                                    let _ = app.emit("oublier://audio-error", err);
                                }
                            }
                        }
                    }
                    emit_snapshot(
                        &app,
                        &source,
                        &source_info,
                        &sink,
                        &dsp,
                        paused,
                        last_energy,
                        volume,
                        muted,
                        speed,
                    );
                    continue;
                }
                AudioCmd::Seek(target_sec) => {
                    if let Some(src) = source.as_mut() {
                        crossfade_tail = None;
                        resampler.reset();
                        dsp.reset_state();
                        if src.seek(target_sec).is_ok() {
                            #[cfg(target_os = "windows")]
                            if let Some(s) = sink.as_ref() {
                                fade_in_total = ((s.sample_rate as f64) * 0.012).round() as usize;
                                fade_in_remaining = fade_in_total;
                            }
                        }
                    }
                    emit_snapshot(
                        &app,
                        &source,
                        &source_info,
                        &sink,
                        &dsp,
                        paused,
                        last_energy,
                        volume,
                        muted,
                        speed,
                    );
                    continue;
                }
                AudioCmd::SetVolume(v) => {
                    volume = v.clamp(0.0, 1.5);
                    emit_snapshot(
                        &app,
                        &source,
                        &source_info,
                        &sink,
                        &dsp,
                        paused,
                        last_energy,
                        volume,
                        muted,
                        speed,
                    );
                    continue;
                }
                AudioCmd::SetMute(m) => {
                    muted = m;
                    emit_snapshot(
                        &app,
                        &source,
                        &source_info,
                        &sink,
                        &dsp,
                        paused,
                        last_energy,
                        volume,
                        muted,
                        speed,
                    );
                    continue;
                }
                AudioCmd::SetSpeed(sp) => {
                    speed = sp.clamp(0.5, 2.0);
                    emit_snapshot(
                        &app,
                        &source,
                        &source_info,
                        &sink,
                        &dsp,
                        paused,
                        last_energy,
                        volume,
                        muted,
                        speed,
                    );
                    continue;
                }
                AudioCmd::UpdateDsp(next_dsp) => {
                    dsp_config = next_dsp;
                    dsp.update_config(dsp_config.clone());
                    emit_snapshot(
                        &app,
                        &source,
                        &source_info,
                        &sink,
                        &dsp,
                        paused,
                        last_energy,
                        volume,
                        muted,
                        speed,
                    );
                    continue;
                }
                AudioCmd::SetOutputConfig(next_out) => {
                    let device_or_mode_changed = output_config.device_id != next_out.device_id
                        || output_config.exclusive_mode != next_out.exclusive_mode;
                    output_config = next_out;
                    if device_or_mode_changed {
                        #[cfg(target_os = "windows")]
                        if let Some(info) = &source_info {
                            let was_playing = !paused;
                            sink = None;
                            match WasapiSink::open(
                                output_config.device_id.as_deref(),
                                info.sample_rate,
                                output_config.exclusive_mode,
                            ) {
                                Ok(mut s) => {
                                    dsp.set_sample_rate(s.sample_rate);
                                    if was_playing {
                                        fade_in_total =
                                            ((s.sample_rate as f64) * 0.015).round() as usize;
                                        fade_in_remaining = fade_in_total;
                                        let _ = s.ensure_started();
                                    }
                                    sink = Some(s);
                                }
                                Err(err) => {
                                    paused = true;
                                    let _ = app.emit("oublier://audio-error", err);
                                }
                            }
                        }
                    }
                    emit_snapshot(
                        &app,
                        &source,
                        &source_info,
                        &sink,
                        &dsp,
                        paused,
                        last_energy,
                        volume,
                        muted,
                        speed,
                    );
                    continue;
                }
            }
        }

        // Real-time WASAPI render pump
        #[cfg(target_os = "windows")]
        if !paused {
            let (Some(src), Some(active_sink)) = (source.as_mut(), sink.as_mut()) else {
                continue;
            };

            let avail = active_sink.wait_next_chunk_frames();
            if avail == 0 {
                continue;
            }

            let step = (src.sample_rate() as f64 / active_sink.sample_rate.max(1) as f64) * speed;
            let (written, eof) = resampler.pull_frames(src, &mut pcm_buf, avail, step);

            // Pad short EOF buffer with silence so WASAPI receives exact requested frame count
            if written < avail {
                pcm_buf.resize(avail * 2, 0.0);
            }

            // Blend outgoing crossfade tail if active
            if let Some(xf) = crossfade_tail.as_mut() {
                let xf_frames = avail.min(xf.frames_left);
                if xf_frames > 0 {
                    let xf_step = (xf.source.sample_rate() as f64
                        / active_sink.sample_rate.max(1) as f64)
                        * speed;
                    let (tail_got, tail_eof) =
                        xf.resampler
                            .pull_frames(&mut xf.source, &mut tail_buf, xf_frames, xf_step);
                    let denom = xf.total_frames as f32;
                    for i in 0..xf_frames {
                        let remaining_after = xf.frames_left.saturating_sub(i);
                        let out_gain = (remaining_after as f32) / denom;
                        let in_gain = 1.0 - out_gain;
                        let (tl, tr) = if i < tail_got {
                            (tail_buf[i * 2], tail_buf[i * 2 + 1])
                        } else {
                            (0.0, 0.0)
                        };
                        pcm_buf[i * 2] = pcm_buf[i * 2] * in_gain + tl * out_gain;
                        pcm_buf[i * 2 + 1] = pcm_buf[i * 2 + 1] * in_gain + tr * out_gain;
                    }
                    xf.frames_left = xf.frames_left.saturating_sub(xf_frames);
                    if xf.frames_left == 0 || tail_eof {
                        crossfade_tail = None;
                    }
                } else {
                    crossfade_tail = None;
                }
            }

            // Click-free fade-in ramp after play/resume/seek
            let (fade_start, fade_end) = if fade_in_remaining > 0 {
                let start = 1.0 - (fade_in_remaining as f32 / fade_in_total.max(1) as f32);
                fade_in_remaining = fade_in_remaining.saturating_sub(avail);
                let end = 1.0 - (fade_in_remaining as f32 / fade_in_total.max(1) as f32);
                (start, end)
            } else {
                (1.0, 1.0)
            };

            let energy = dsp.process_buffer(&mut pcm_buf, volume, muted, fade_start, fade_end);
            last_energy = energy;

            pack_stereo_samples(&pcm_buf, active_sink.wire_format, &mut wire_bytes);
            if let Err(write_err) = active_sink.write_bytes(&wire_bytes) {
                // Attempt transparent device recovery once (e.g. headphones plugged/unplugged!)
                let target_sr = source_info.as_ref().map(|i| i.sample_rate).unwrap_or(48000);
                sink = None;
                match WasapiSink::open(
                    output_config.device_id.as_deref(),
                    target_sr,
                    output_config.exclusive_mode,
                ) {
                    Ok(mut recovered) => {
                        dsp.set_sample_rate(recovered.sample_rate);
                        let _ = recovered.ensure_started();
                        sink = Some(recovered);
                    }
                    Err(_) => {
                        paused = true;
                        let _ = app.emit("oublier://audio-error", write_err);
                        continue;
                    }
                }
            }

            if eof {
                paused = true;
                last_energy = 0.0;
                if let Some(s) = sink.as_mut() {
                    s.stop();
                    if s.exclusive_active {
                        sink = None;
                    }
                }
                emit_snapshot(
                    &app,
                    &source,
                    &source_info,
                    &sink,
                    &dsp,
                    paused,
                    0.0,
                    volume,
                    muted,
                    speed,
                );
                let _ = app.emit("oublier://audio-eof", ());
                continue;
            }

            if last_emit.elapsed() >= Duration::from_millis(33) {
                emit_snapshot(
                    &app,
                    &source,
                    &source_info,
                    &sink,
                    &dsp,
                    paused,
                    last_energy,
                    volume,
                    muted,
                    speed,
                );
                last_emit = Instant::now();
            }
        }
    }
}
