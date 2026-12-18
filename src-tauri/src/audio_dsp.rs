//! Real-time studio-grade stereo DSP pipeline for Oublier's Rust Hi-Fi audio engine:
//! - 10-band RBJ Audio EQ Cookbook Peaking Biquad Equalizer (32 Hz .. 16 kHz)
//! - Preamp gain (-12 dB .. +12 dB) + transparent soft-clip limiter
//! - Constant-power stereo balance (-1.0 .. +1.0) & mono downmix
//! - Zero-overhead bit-perfect bypass when flat & unprocessed
//! - Multi-format WASAPI PCM packer (32f / 32i / 24i / 16i)

#![allow(dead_code)]

use serde::{Deserialize, Serialize};
use std::f64::consts::PI;

pub const EQ_BAND_COUNT: usize = 10;
pub const EQ_BAND_FREQS: [f64; EQ_BAND_COUNT] = [
    32.0, 64.0, 125.0, 250.0, 500.0, 1000.0, 2000.0, 4000.0, 8000.0, 16000.0,
];

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioDspConfig {
    pub eq_enabled: bool,
    pub bands_db: [f32; EQ_BAND_COUNT],
    pub preamp_db: f32,
    pub balance: f32,
    pub mono: bool,
    pub limiter: bool,
}

impl Default for AudioDspConfig {
    fn default() -> Self {
        Self {
            eq_enabled: false,
            bands_db: [0.0; EQ_BAND_COUNT],
            preamp_db: 0.0,
            balance: 0.0,
            mono: false,
            limiter: true,
        }
    }
}

impl AudioDspConfig {
    /// Returns true if no tonal/panning alterations are active (eligible for bit-perfect pass-through).
    pub fn is_transparent(&self) -> bool {
        let eq_flat = !self.eq_enabled || self.bands_db.iter().all(|g| g.abs() < 0.05);
        eq_flat && self.preamp_db.abs() < 0.05 && self.balance.abs() < 0.01 && !self.mono
    }
}

#[derive(Debug, Clone, Copy)]
struct StereoBiquad {
    b0: f64,
    b1: f64,
    b2: f64,
    a1: f64,
    a2: f64,
    z1_l: f64,
    z2_l: f64,
    z1_r: f64,
    z2_r: f64,
    bypass: bool,
}

impl Default for StereoBiquad {
    fn default() -> Self {
        Self {
            b0: 1.0,
            b1: 0.0,
            b2: 0.0,
            a1: 0.0,
            a2: 0.0,
            z1_l: 0.0,
            z2_l: 0.0,
            z1_r: 0.0,
            z2_r: 0.0,
            bypass: true,
        }
    }
}

impl StereoBiquad {
    /// Compute Robert Bristow-Johnson (RBJ) Peaking EQ coefficients.
    fn configure_peaking(&mut self, sample_rate: f64, freq_hz: f64, gain_db: f64, q: f64) {
        if gain_db.abs() < 0.05 || freq_hz >= sample_rate * 0.46 || sample_rate <= 0.0 {
            self.b0 = 1.0;
            self.b1 = 0.0;
            self.b2 = 0.0;
            self.a1 = 0.0;
            self.a2 = 0.0;
            self.bypass = true;
            return;
        }

        let a = 10.0_f64.powf(gain_db / 40.0);
        let w0 = 2.0 * PI * freq_hz / sample_rate;
        let cos_w0 = w0.cos();
        let sin_w0 = w0.sin();
        let alpha = sin_w0 / (2.0 * q);

        let b0 = 1.0 + alpha * a;
        let b1 = -2.0 * cos_w0;
        let b2 = 1.0 - alpha * a;
        let a0 = 1.0 + alpha / a;
        let a1 = -2.0 * cos_w0;
        let a2 = 1.0 - alpha / a;

        self.b0 = b0 / a0;
        self.b1 = b1 / a0;
        self.b2 = b2 / a0;
        self.a1 = a1 / a0;
        self.a2 = a2 / a0;
        self.bypass = false;
    }

    fn reset_state(&mut self) {
        self.z1_l = 0.0;
        self.z2_l = 0.0;
        self.z1_r = 0.0;
        self.z2_r = 0.0;
    }

    #[inline(always)]
    fn process_stereo(&mut self, l: f64, r: f64) -> (f64, f64) {
        if self.bypass {
            return (l, r);
        }
        // Direct Form II Transposed — numerically superior at low frequencies (32/64 Hz)
        let out_l = self.b0 * l + self.z1_l;
        self.z1_l = self.b1 * l - self.a1 * out_l + self.z2_l;
        self.z2_l = self.b2 * l - self.a2 * out_l;

        let out_r = self.b0 * r + self.z1_r;
        self.z1_r = self.b1 * r - self.a1 * out_r + self.z2_r;
        self.z2_r = self.b2 * r - self.a2 * out_r;

        (out_l, out_r)
    }
}

pub struct AudioDspChain {
    sample_rate: f64,
    config: AudioDspConfig,
    filters: [StereoBiquad; EQ_BAND_COUNT],
    preamp_linear: f64,
    gain_l: f64,
    gain_r: f64,
    any_band_active: bool,
}

impl AudioDspChain {
    pub fn new(sample_rate: u32, config: AudioDspConfig) -> Self {
        let mut chain = Self {
            sample_rate: sample_rate.max(8000) as f64,
            config: AudioDspConfig::default(),
            filters: [StereoBiquad::default(); EQ_BAND_COUNT],
            preamp_linear: 1.0,
            gain_l: 1.0,
            gain_r: 1.0,
            any_band_active: false,
        };
        chain.update_config(config);
        chain
    }

    pub fn set_sample_rate(&mut self, sample_rate: u32) {
        let sr = sample_rate.max(8000) as f64;
        if (sr - self.sample_rate).abs() > 1.0 {
            self.sample_rate = sr;
            for f in &mut self.filters {
                f.reset_state();
            }
            self.rebuild_coefficients();
        }
    }

    pub fn reset_state(&mut self) {
        for f in &mut self.filters {
            f.reset_state();
        }
    }

    pub fn update_config(&mut self, config: AudioDspConfig) {
        self.config = config;
        self.rebuild_coefficients();
    }

    fn rebuild_coefficients(&mut self) {
        self.preamp_linear = db_to_linear(self.config.preamp_db.clamp(-12.0, 12.0) as f64);

        let bal = self.config.balance.clamp(-1.0, 1.0) as f64;
        // Constant-power balance without boosting center above 1.0
        self.gain_l = if bal > 0.0 { 1.0 - bal } else { 1.0 };
        self.gain_r = if bal < 0.0 { 1.0 + bal } else { 1.0 };

        let mut any = false;
        for i in 0..EQ_BAND_COUNT {
            let db = if self.config.eq_enabled {
                self.config.bands_db[i].clamp(-12.0, 12.0) as f64
            } else {
                0.0
            };
            self.filters[i].configure_peaking(self.sample_rate, EQ_BAND_FREQS[i], db, 1.414);
            if !self.filters[i].bypass {
                any = true;
            }
        }
        self.any_band_active = any;
    }

    pub fn is_bit_perfect(&self, volume: f32, muted: bool, speed: f64) -> bool {
        !muted
            && (volume - 1.0).abs() < 0.005
            && (speed - 1.0).abs() < 0.001
            && self.config.is_transparent()
    }

    /// Process interleaved stereo `f32` buffer in-place and return RMS energy `[0.0, 1.0]`.
    pub fn process_buffer(
        &mut self,
        interleaved: &mut [f32],
        volume: f32,
        muted: bool,
        fade_start: f32,
        fade_end: f32,
    ) -> f32 {
        let frames = interleaved.len() / 2;
        if frames == 0 {
            return 0.0;
        }

        let master = if muted { 0.0 } else { volume.clamp(0.0, 1.5) as f64 };
        let use_eq = self.any_band_active;
        let use_mono = self.config.mono;
        let use_limiter = self.config.limiter;
        let gain_l = self.preamp_linear * self.gain_l * master;
        let gain_r = self.preamp_linear * self.gain_r * master;
        let inv_frames = 1.0 / (frames as f64);

        let mut sq_sum = 0.0_f64;

        for frame_idx in 0..frames {
            let ramp = fade_start as f64
                + ((fade_end as f64) - (fade_start as f64)) * (frame_idx as f64) * inv_frames;

            let i = frame_idx * 2;
            let mut l = interleaved[i] as f64;
            let mut r = interleaved[i + 1] as f64;

            if use_mono {
                let mid = (l + r) * 0.5;
                l = mid;
                r = mid;
            }

            if use_eq {
                for filter in &mut self.filters {
                    let (nl, nr) = filter.process_stereo(l, r);
                    l = nl;
                    r = nr;
                }
            }

            l *= gain_l * ramp;
            r *= gain_r * ramp;

            if use_limiter {
                l = soft_limit(l);
                r = soft_limit(r);
            } else {
                l = l.clamp(-1.0, 1.0);
                r = r.clamp(-1.0, 1.0);
            }

            interleaved[i] = l as f32;
            interleaved[i + 1] = r as f32;
            sq_sum += 0.5 * (l * l + r * r);
        }

        let rms = (sq_sum * inv_frames).sqrt();
        // Perceptually scaled energy for smooth vinyl halo visuals
        ((rms * 2.4).min(1.0)) as f32
    }
}

#[inline(always)]
fn db_to_linear(db: f64) -> f64 {
    10.0_f64.powf(db / 20.0)
}

/// Transparent knee limiter: linear below 0.92, gentle `tanh` saturation approaching ±1.0.
#[inline(always)]
fn soft_limit(x: f64) -> f64 {
    const KNEE: f64 = 0.92;
    let ax = x.abs();
    if ax <= KNEE {
        x
    } else {
        let excess = (ax - KNEE) / (1.0 - KNEE);
        let shaped = KNEE + (1.0 - KNEE) * excess.tanh();
        x.signum() * shaped.min(0.999_969)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PcmWireFormat {
    F32,
    I32,
    I24Packed,
    I16,
}

impl PcmWireFormat {
    /// Exact byte size of one interleaved stereo (2-channel) PCM frame.
    pub const fn bytes_per_stereo_frame(self) -> usize {
        match self {
            Self::F32 | Self::I32 => 8,
            Self::I24Packed => 6,
            Self::I16 => 4,
        }
    }
}

/// Pack interleaved stereo `f32` samples into target WASAPI byte stream.
pub fn pack_stereo_samples(samples: &[f32], fmt: PcmWireFormat, out: &mut Vec<u8>) {
    out.clear();
    match fmt {
        PcmWireFormat::F32 => {
            out.reserve(samples.len() * 4);
            for &s in samples {
                out.extend_from_slice(&s.to_le_bytes());
            }
        }
        PcmWireFormat::I32 => {
            out.reserve(samples.len() * 4);
            for &s in samples {
                let v = (s.clamp(-1.0, 1.0) as f64 * 2_147_483_647.0).round() as i32;
                out.extend_from_slice(&v.to_le_bytes());
            }
        }
        PcmWireFormat::I24Packed => {
            out.reserve(samples.len() * 3);
            for &s in samples {
                let v = (s.clamp(-1.0, 1.0) as f64 * 8_388_607.0).round() as i32;
                let b = v.to_le_bytes();
                out.extend_from_slice(&b[0..3]);
            }
        }
        PcmWireFormat::I16 => {
            out.reserve(samples.len() * 2);
            for &s in samples {
                let v = (s.clamp(-1.0, 1.0) as f64 * 32_767.0).round() as i16;
                out.extend_from_slice(&v.to_le_bytes());
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn transparent_dsp_preserves_signal_bit_perfect() {
        let mut chain = AudioDspChain::new(48000, AudioDspConfig::default());
        assert!(chain.is_bit_perfect(1.0, false, 1.0));
        let mut buf = vec![0.25_f32, -0.5, 0.75, -0.125];
        let orig = buf.clone();
        let energy = chain.process_buffer(&mut buf, 1.0, false, 1.0, 1.0);
        assert!(energy > 0.2);
        for (a, b) in buf.iter().zip(orig.iter()) {
            assert!((a - b).abs() < 1e-6);
        }
    }

    #[test]
    fn peaking_eq_boosts_target_band() {
        let mut cfg = AudioDspConfig::default();
        cfg.eq_enabled = true;
        cfg.bands_db[5] = 9.0; // +9 dB at 1 kHz
        let mut chain = AudioDspChain::new(48000, cfg);
        assert!(!chain.is_bit_perfect(1.0, false, 1.0));

        // Feed 1 kHz sine wave at 0.1 amplitude
        let frames = 2048;
        let mut buf = Vec::with_capacity(frames * 2);
        for n in 0..frames {
            let s = (2.0 * PI * 1000.0 * (n as f64) / 48000.0).sin() as f32 * 0.1;
            buf.push(s);
            buf.push(s);
        }
        chain.process_buffer(&mut buf, 1.0, false, 1.0, 1.0);
        // Steady-state tail peak should exceed original 0.1 significantly (~0.28)
        let tail_peak = buf[frames..]
            .iter()
            .fold(0.0_f32, |m, &v| m.max(v.abs()));
        assert!(tail_peak > 0.22, "expected boosted 1kHz peak, got {tail_peak}");
    }

    #[test]
    fn packs_all_pcm_wire_formats() {
        let samples = [0.5_f32, -0.5];
        let mut out = Vec::new();
        pack_stereo_samples(&samples, PcmWireFormat::F32, &mut out);
        assert_eq!(out.len(), PcmWireFormat::F32.bytes_per_stereo_frame());
        pack_stereo_samples(&samples, PcmWireFormat::I32, &mut out);
        assert_eq!(out.len(), PcmWireFormat::I32.bytes_per_stereo_frame());
        pack_stereo_samples(&samples, PcmWireFormat::I24Packed, &mut out);
        assert_eq!(out.len(), PcmWireFormat::I24Packed.bytes_per_stereo_frame());
        pack_stereo_samples(&samples, PcmWireFormat::I16, &mut out);
        assert_eq!(out.len(), PcmWireFormat::I16.bytes_per_stereo_frame());
    }
}
