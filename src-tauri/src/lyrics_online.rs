use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashSet;
use std::path::PathBuf;

use crate::audio_meta::{parse_lyrics_text, LyricLine};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OnlineLyricCandidate {
    pub id: String,
    pub provider: String,
    pub title: String,
    pub artist: String,
    pub album: Option<String>,
    pub duration: Option<f64>,
    pub synced: bool,
    pub bilingual: bool,
    pub preview: String,
    pub raw_lrc: String,
    #[serde(skip_serializing)]
    score: i32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OnlineLyricsResult {
    pub lines: Vec<LyricLine>,
    pub synced: bool,
    pub source: String,
    pub matched_title: String,
    pub matched_artist: String,
    pub raw_lrc: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CachedLyricsRecord {
    raw_lrc: String,
    source: String,
    matched_title: String,
    matched_artist: String,
}

fn lyrics_cache_dir() -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    {
        std::env::var_os("LOCALAPPDATA")
            .map(PathBuf::from)
            .map(|d| d.join("Oublier").join("lyrics-cache"))
    }
    #[cfg(not(target_os = "windows"))]
    {
        std::env::var_os("HOME")
            .map(PathBuf::from)
            .map(|d| d.join(".local").join("share").join("oublier").join("lyrics-cache"))
    }
}

fn fnv1a_64_hex(input: &str) -> String {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in input.as_bytes() {
        hash ^= *byte as u64;
        hash = hash.wrapping_mul(0x0000_0100_0000_01b3);
    }
    format!("{hash:016x}")
}

fn cache_file_for_media(media_path: &str) -> Option<PathBuf> {
    let normalized = media_path.trim().to_ascii_lowercase();
    if normalized.is_empty() {
        return None;
    }
    Some(lyrics_cache_dir()?.join(format!("{}.json", fnv1a_64_hex(&normalized))))
}

pub fn load_cached_online_lyrics(media_path: &str) -> Option<OnlineLyricsResult> {
    let file = cache_file_for_media(media_path)?;
    let raw = std::fs::read_to_string(file).ok()?;
    let rec: CachedLyricsRecord = serde_json::from_str(&raw).ok()?;
    let (lines, synced) = parse_lyrics_text(&rec.raw_lrc);
    if lines.is_empty() {
        return None;
    }
    Some(OnlineLyricsResult {
        lines,
        synced,
        source: rec.source,
        matched_title: rec.matched_title,
        matched_artist: rec.matched_artist,
        raw_lrc: rec.raw_lrc,
    })
}

pub fn save_cached_online_lyrics(
    media_path: &str,
    raw_lrc: &str,
    source: &str,
    matched_title: &str,
    matched_artist: &str,
) -> Result<OnlineLyricsResult, String> {
    let (lines, synced) = parse_lyrics_text(raw_lrc);
    if lines.is_empty() {
        return Err("所选歌词内容为空".to_string());
    }

    if let Some(file) = cache_file_for_media(media_path) {
        if let Some(parent) = file.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        let rec = CachedLyricsRecord {
            raw_lrc: raw_lrc.to_string(),
            source: source.to_string(),
            matched_title: matched_title.to_string(),
            matched_artist: matched_artist.to_string(),
        };
        if let Ok(json) = serde_json::to_string(&rec) {
            let _ = std::fs::write(file, json);
        }
    }

    Ok(OnlineLyricsResult {
        lines,
        synced,
        source: source.to_string(),
        matched_title: matched_title.to_string(),
        matched_artist: matched_artist.to_string(),
        raw_lrc: raw_lrc.to_string(),
    })
}

/// Automatically resolves online synced/plain lyrics for a track without local/embedded lyrics.
pub fn auto_fetch_online_lyrics(
    media_path: &str,
    raw_title: &str,
    artist: Option<&str>,
    _album: Option<&str>,
    duration_sec: Option<f64>,
) -> Result<Option<OnlineLyricsResult>, String> {
    if let Some(cached) = load_cached_online_lyrics(media_path) {
        return Ok(Some(cached));
    }

    let (clean_title, inferred_artist) = extract_clean_song_query(raw_title, artist);
    if clean_title.is_empty() {
        return Ok(None);
    }

    let query = match inferred_artist.as_deref() {
        Some(ar) if !ar.is_empty() => format!("{clean_title} {ar}"),
        _ => clean_title.clone(),
    };

    let candidates = search_dual_providers(
        &query,
        Some(&clean_title),
        inferred_artist.as_deref(),
        duration_sec,
    );

    let Some(best) = candidates.into_iter().find(|c| c.score >= 16) else {
        return Ok(None);
    };

    let source = format!("online-{}", best.provider);
    let saved = save_cached_online_lyrics(
        media_path,
        &best.raw_lrc,
        &source,
        &best.title,
        &best.artist,
    )?;
    Ok(Some(saved))
}

/// Interactive online lyrics search returning ranked candidates for user selection.
pub fn search_online_lyrics_candidates(
    query: &str,
    duration_sec: Option<f64>,
) -> Vec<OnlineLyricCandidate> {
    let trimmed = query.trim();
    if trimmed.is_empty() {
        return Vec::new();
    }
    let (clean_title, inferred_artist) = extract_clean_song_query(trimmed, None);
    let mut results = search_dual_providers(
        trimmed,
        Some(&clean_title),
        inferred_artist.as_deref(),
        duration_sec,
    );
    results.truncate(10);
    results
}

fn search_dual_providers(
    query: &str,
    expected_title: Option<&str>,
    expected_artist: Option<&str>,
    duration_sec: Option<f64>,
) -> Vec<OnlineLyricCandidate> {
    let q_netease = query.to_string();
    let q_lrclib = query.to_string();

    let (netease_res, lrclib_res) = std::thread::scope(|s| {
        let h1 = s.spawn(move || search_netease(&q_netease));
        let h2 = s.spawn(move || search_lrclib(&q_lrclib));
        (
            h1.join().unwrap_or_default(),
            h2.join().unwrap_or_default(),
        )
    });

    let mut combined: Vec<OnlineLyricCandidate> = Vec::new();
    combined.extend(netease_res);
    combined.extend(lrclib_res);

    let norm_title = expected_title.map(normalize_match_text).unwrap_or_default();
    let norm_artist = expected_artist.map(normalize_match_text).unwrap_or_default();

    for item in &mut combined {
        item.score = score_candidate(item, &norm_title, &norm_artist, duration_sec);
    }

    combined.sort_by(|a, b| {
        b.score
            .cmp(&a.score)
            .then_with(|| b.synced.cmp(&a.synced))
            .then_with(|| b.bilingual.cmp(&a.bilingual))
    });

    // Deduplicate near-identical candidates from the same provider
    let mut seen: HashSet<String> = HashSet::new();
    combined
        .into_iter()
        .filter(|c| {
            let key = format!(
                "{}:{}:{}:{}",
                c.provider,
                normalize_match_text(&c.title),
                normalize_match_text(&c.artist),
                c.synced
            );
            seen.insert(key)
        })
        .collect()
}

fn score_candidate(
    c: &OnlineLyricCandidate,
    expected_title: &str,
    expected_artist: &str,
    expected_duration: Option<f64>,
) -> i32 {
    let mut score = 0i32;
    if c.synced {
        score += 36;
    } else {
        score += 8;
    }
    if c.bilingual {
        score += 6;
    }

    let ct = normalize_match_text(&c.title);
    let ca = normalize_match_text(&c.artist);

    if !expected_title.is_empty() && !ct.is_empty() {
        if ct == expected_title {
            score += 38;
        } else if ct.contains(expected_title) || expected_title.contains(&ct) {
            score += 24;
        }
    }

    if !expected_artist.is_empty() && !ca.is_empty() {
        if ca == expected_artist {
            score += 24;
        } else if ca.contains(expected_artist) || expected_artist.contains(&ca) {
            score += 15;
        }
    } else if !expected_title.is_empty()
        && !ca.is_empty()
        && (expected_title.contains(&ca) || ca.contains(expected_title))
    {
        // Sometimes filename puts artist & title swapped
        score += 10;
    }

    if let (Some(want), Some(got)) = (expected_duration, c.duration) {
        if want > 15.0 && got > 15.0 {
            let diff = (want - got).abs();
            if diff <= 2.5 {
                score += 20;
            } else if diff <= 6.0 {
                score += 12;
            } else if diff <= 15.0 {
                score += 4;
            } else if diff > 35.0 {
                score -= 18;
            }
        }
    }

    score
}

/// Cleans typical local audio filenames like `01. 周杰伦 - 晴天 [FLAC]` into `(title, artist)`.
pub fn extract_clean_song_query(raw_title: &str, embedded_artist: Option<&str>) -> (String, Option<String>) {
    let mut cleaned = strip_leading_track_number(raw_title.trim());
    cleaned = strip_bracket_noise(&cleaned);

    let emb_artist = embedded_artist
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string());

    if emb_artist.is_some() {
        return (cleaned, emb_artist);
    }

    // Try splitting common `Artist - Title` separator
    for sep in [" - ", " — ", " – ", "－"] {
        if let Some((left, right)) = cleaned.split_once(sep) {
            let l = left.trim();
            let r = right.trim();
            if !l.is_empty() && !r.is_empty() {
                return (r.to_string(), Some(l.to_string()));
            }
        }
    }

    (cleaned, None)
}

fn strip_leading_track_number(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut i = 0;
    while i < bytes.len() && bytes[i].is_ascii_digit() {
        i += 1;
    }
    if i > 0 && i <= 3 && i < bytes.len() {
        let rest = &s[i..];
        if let Some(after) = rest
            .strip_prefix(". ")
            .or_else(|| rest.strip_prefix(" - "))
            .or_else(|| rest.strip_prefix('-'))
            .or_else(|| rest.strip_prefix('.'))
            .or_else(|| rest.strip_prefix('_'))
            .or_else(|| rest.strip_prefix(' '))
        {
            let trimmed = after.trim();
            if !trimmed.is_empty() {
                return trimmed.to_string();
            }
        }
    }
    s.to_string()
}

fn strip_bracket_noise(s: &str) -> String {
    let noise_tags = [
        "flac", "mp3", "wav", "hi-res", "hires", "320k", "320kbps", "lossless", "hq", "sq",
        "official", "video", "audio", "mv", "lyrics", "lyric", "remastered", "remaster",
        "24bit", "16bit", "48khz", "96khz",
    ];
    let mut out = s.to_string();
    for (open, close) in [('[', ']'), ('(', ')'), ('【', '】'), ('（', '）')] {
        loop {
            let Some(start) = out.rfind(open) else { break };
            let Some(rel_end) = out[start..].find(close) else {
                break;
            };
            let end = start + rel_end + close.len_utf8();
            let inner = out[start + open.len_utf8()..start + rel_end]
                .trim()
                .to_ascii_lowercase();
            let is_noise = noise_tags.iter().any(|tag| inner.contains(tag));
            if is_noise {
                let mut next = String::with_capacity(out.len());
                next.push_str(out[..start].trim_end());
                let tail = out[end..].trim_start();
                if !next.is_empty() && !tail.is_empty() {
                    next.push(' ');
                }
                next.push_str(tail);
                out = next;
            } else {
                break;
            }
        }
    }
    out.trim().to_string()
}

fn normalize_match_text(s: &str) -> String {
    s.chars()
        .filter(|c| !c.is_whitespace() && !c.is_ascii_punctuation() && !"·—–（）【】《》「」".contains(*c))
        .flat_map(|c| c.to_lowercase())
        .collect()
}

fn percent_encode(input: &str) -> String {
    let mut out = String::with_capacity(input.len() * 3);
    for b in input.as_bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(*b as char);
            }
            b' ' => out.push_str("%20"),
            _ => {
                out.push_str(&format!("%{:02X}", b));
            }
        }
    }
    out
}

fn build_preview(lines: &[LyricLine]) -> String {
    lines
        .iter()
        .map(|l| l.text.trim())
        .filter(|t| !t.is_empty() && !t.contains("作词") && !t.contains("作曲") && !t.contains("编曲"))
        .take(2)
        .collect::<Vec<_>>()
        .join(" / ")
}

fn is_pure_music_placeholder(lines: &[LyricLine]) -> bool {
    if lines.is_empty() {
        return true;
    }
    if lines.len() <= 2 {
        let joined = lines
            .iter()
            .map(|l| l.text.as_str())
            .collect::<Vec<_>>()
            .join(" ");
        if joined.contains("纯音乐") || joined.contains("暂无歌词") {
            return true;
        }
    }
    false
}

/// Queries LRCLIB (`https://lrclib.net/api/search`) for synced/plain lyrics.
fn search_lrclib(query: &str) -> Vec<OnlineLyricCandidate> {
    let path = format!("/api/search?q={}", percent_encode(query));
    let Ok(body) = https_get(
        "lrclib.net",
        &path,
        &[("Accept", "application/json")],
    ) else {
        return Vec::new();
    };

    let Ok(Value::Array(items)) = serde_json::from_slice::<Value>(&body) else {
        return Vec::new();
    };

    let mut out = Vec::new();
    for item in items.into_iter().take(6) {
        let synced_raw = item
            .get("syncedLyrics")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty());
        let plain_raw = item
            .get("plainLyrics")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty());

        let Some(raw_lrc) = synced_raw.or(plain_raw) else {
            continue;
        };
        let (lines, synced) = parse_lyrics_text(raw_lrc);
        if is_pure_music_placeholder(&lines) {
            continue;
        }

        let id = item
            .get("id")
            .and_then(Value::as_i64)
            .map(|n| format!("lrclib-{n}"))
            .unwrap_or_else(|| format!("lrclib-{}", out.len()));
        let title = item
            .get("trackName")
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim()
            .to_string();
        let artist = item
            .get("artistName")
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim()
            .to_string();
        let album = item
            .get("albumName")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(ToString::to_string);
        let duration = item.get("duration").and_then(Value::as_f64);
        let bilingual = lines.iter().any(|l| l.sub_text.is_some());
        let preview = build_preview(&lines);

        out.push(OnlineLyricCandidate {
            id,
            provider: "lrclib".to_string(),
            title,
            artist,
            album,
            duration,
            synced,
            bilingual,
            preview,
            raw_lrc: raw_lrc.to_string(),
            score: 0,
        });
    }
    out
}

/// Queries NetEase Cloud Music public search + lyric API (excellent CJK/ACG/bilingual coverage).
fn search_netease(query: &str) -> Vec<OnlineLyricCandidate> {
    let search_path = format!(
        "/api/search/get/web?s={}&type=1&offset=0&limit=5",
        percent_encode(query)
    );
    let headers = [
        ("Referer", "https://music.163.com/"),
        ("Accept", "application/json"),
    ];
    let Ok(body) = https_get("music.163.com", &search_path, &headers) else {
        return Vec::new();
    };

    let Ok(parsed) = serde_json::from_slice::<Value>(&body) else {
        return Vec::new();
    };
    let Some(songs) = parsed
        .pointer("/result/songs")
        .and_then(Value::as_array)
    else {
        return Vec::new();
    };

    let mut out = Vec::new();
    for song in songs.iter().take(4) {
        let Some(song_id) = song.get("id").and_then(Value::as_i64) else {
            continue;
        };
        let title = song
            .get("name")
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim()
            .to_string();
        let artist = song
            .get("artists")
            .and_then(Value::as_array)
            .map(|arr| {
                arr.iter()
                    .filter_map(|a| a.get("name").and_then(Value::as_str))
                    .collect::<Vec<_>>()
                    .join(" / ")
            })
            .unwrap_or_default();
        let album = song
            .pointer("/album/name")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(ToString::to_string);
        let duration = song
            .get("duration")
            .and_then(Value::as_f64)
            .map(|ms| ms / 1000.0);

        let lyric_path = format!("/api/song/lyric?id={song_id}&lv=1&tv=1");
        let Ok(lrc_body) = https_get("music.163.com", &lyric_path, &headers) else {
            continue;
        };
        let Ok(lrc_json) = serde_json::from_slice::<Value>(&lrc_body) else {
            continue;
        };

        let main_lrc = lrc_json
            .pointer("/lrc/lyric")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty());
        let Some(main_lrc) = main_lrc else {
            continue;
        };

        let trans_lrc = lrc_json
            .pointer("/tlyric/lyric")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty());

        let combined_raw = match trans_lrc {
            Some(t) => format!("{main_lrc}\n{t}"),
            None => main_lrc.to_string(),
        };

        let (lines, synced) = parse_lyrics_text(&combined_raw);
        if is_pure_music_placeholder(&lines) {
            continue;
        }

        let bilingual = lines.iter().any(|l| l.sub_text.is_some());
        let preview = build_preview(&lines);

        out.push(OnlineLyricCandidate {
            id: format!("netease-{song_id}"),
            provider: "netease".to_string(),
            title,
            artist,
            album,
            duration,
            synced,
            bilingual,
            preview,
            raw_lrc: combined_raw,
            score: 0,
        });
    }

    out
}

/// Zero-dependency native Windows WinHTTP HTTPS GET (auto-inherits system proxy, zero shell spawn).
#[cfg(target_os = "windows")]
fn https_get(host: &str, path_and_query: &str, extra_headers: &[(&str, &str)]) -> Result<Vec<u8>, String> {
    use std::ffi::c_void;

    type HInternet = *mut c_void;

    const WINHTTP_ACCESS_TYPE_DEFAULT_PROXY: u32 = 0;
    const WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY: u32 = 4;
    const INTERNET_DEFAULT_HTTPS_PORT: u16 = 443;
    const WINHTTP_FLAG_SECURE: u32 = 0x0080_0000;
    const WINHTTP_ADDREQ_FLAG_ADD: u32 = 0x2000_0000;
    const WINHTTP_ADDREQ_FLAG_REPLACE: u32 = 0x8000_0000;
    const WINHTTP_QUERY_STATUS_CODE: u32 = 19;
    const WINHTTP_QUERY_FLAG_NUMBER: u32 = 0x2000_0000;
    const MAX_RESPONSE_BYTES: usize = 2 * 1024 * 1024;

    #[link(name = "winhttp")]
    extern "system" {
        fn WinHttpOpen(
            psz_agent_w: *const u16,
            dw_access_type: u32,
            psz_proxy_w: *const u16,
            psz_proxy_bypass_w: *const u16,
            dw_flags: u32,
        ) -> HInternet;
        fn WinHttpSetTimeouts(
            h_internet: HInternet,
            n_resolve_timeout: i32,
            n_connect_timeout: i32,
            n_send_timeout: i32,
            n_receive_timeout: i32,
        ) -> i32;
        fn WinHttpConnect(
            h_session: HInternet,
            pswz_server_name: *const u16,
            n_server_port: u16,
            dw_reserved: u32,
        ) -> HInternet;
        fn WinHttpOpenRequest(
            h_connect: HInternet,
            pwsz_verb: *const u16,
            pwsz_object_name: *const u16,
            pwsz_version: *const u16,
            pwsz_referrer: *const u16,
            ppwsz_accept_types: *const *const u16,
            dw_flags: u32,
        ) -> HInternet;
        fn WinHttpAddRequestHeaders(
            h_request: HInternet,
            lpsz_headers: *const u16,
            dw_headers_length: u32,
            dw_modifiers: u32,
        ) -> i32;
        fn WinHttpSendRequest(
            h_request: HInternet,
            lpsz_headers: *const u16,
            dw_headers_length: u32,
            lp_optional: *const c_void,
            dw_optional_length: u32,
            dw_total_length: u32,
            dw_context: usize,
        ) -> i32;
        fn WinHttpReceiveResponse(h_request: HInternet, lp_reserved: *mut c_void) -> i32;
        fn WinHttpQueryHeaders(
            h_request: HInternet,
            dw_info_level: u32,
            pwsz_name: *const u16,
            lp_buffer: *mut c_void,
            lpdw_buffer_length: *mut u32,
            lpdw_index: *mut u32,
        ) -> i32;
        fn WinHttpQueryDataAvailable(
            h_request: HInternet,
            lpdw_number_of_bytes_available: *mut u32,
        ) -> i32;
        fn WinHttpReadData(
            h_request: HInternet,
            lp_buffer: *mut c_void,
            dw_number_of_bytes_to_read: u32,
            lpdw_number_of_bytes_read: *mut u32,
        ) -> i32;
        fn WinHttpCloseHandle(h_internet: HInternet) -> i32;
    }

    struct HandleGuard(HInternet);
    impl Drop for HandleGuard {
        fn drop(&mut self) {
            if !self.0.is_null() {
                unsafe {
                    let _ = WinHttpCloseHandle(self.0);
                }
            }
        }
    }

    fn to_wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    unsafe {
        let agent = to_wide("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Oublier/0.2");
        let mut session = WinHttpOpen(
            agent.as_ptr(),
            WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY,
            std::ptr::null(),
            std::ptr::null(),
            0,
        );
        if session.is_null() {
            session = WinHttpOpen(
                agent.as_ptr(),
                WINHTTP_ACCESS_TYPE_DEFAULT_PROXY,
                std::ptr::null(),
                std::ptr::null(),
                0,
            );
        }
        if session.is_null() {
            return Err("WinHttpOpen failed".to_string());
        }
        let session = HandleGuard(session);
        let _ = WinHttpSetTimeouts(session.0, 4000, 4000, 5000, 6500);

        let host_w = to_wide(host);
        let connect = WinHttpConnect(session.0, host_w.as_ptr(), INTERNET_DEFAULT_HTTPS_PORT, 0);
        if connect.is_null() {
            return Err("WinHttpConnect failed".to_string());
        }
        let connect = HandleGuard(connect);

        let verb_w = to_wide("GET");
        let path_w = to_wide(path_and_query);
        let request = WinHttpOpenRequest(
            connect.0,
            verb_w.as_ptr(),
            path_w.as_ptr(),
            std::ptr::null(),
            std::ptr::null(),
            std::ptr::null(),
            WINHTTP_FLAG_SECURE,
        );
        if request.is_null() {
            return Err("WinHttpOpenRequest failed".to_string());
        }
        let request = HandleGuard(request);

        for (k, v) in extra_headers {
            let hdr_w = to_wide(&format!("{k}: {v}\r\n"));
            let _ = WinHttpAddRequestHeaders(
                request.0,
                hdr_w.as_ptr(),
                u32::MAX,
                WINHTTP_ADDREQ_FLAG_ADD | WINHTTP_ADDREQ_FLAG_REPLACE,
            );
        }

        if WinHttpSendRequest(
            request.0,
            std::ptr::null(),
            0,
            std::ptr::null(),
            0,
            0,
            0,
        ) == 0
        {
            return Err("WinHttpSendRequest failed".to_string());
        }

        if WinHttpReceiveResponse(request.0, std::ptr::null_mut()) == 0 {
            return Err("WinHttpReceiveResponse failed".to_string());
        }

        let mut status_code: u32 = 0;
        let mut status_size = std::mem::size_of::<u32>() as u32;
        if WinHttpQueryHeaders(
            request.0,
            WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
            std::ptr::null(),
            (&mut status_code as *mut u32).cast::<c_void>(),
            &mut status_size,
            std::ptr::null_mut(),
        ) != 0
            && !(200..300).contains(&status_code)
        {
            return Err(format!("HTTP {status_code}"));
        }

        let mut body = Vec::new();
        loop {
            let mut available: u32 = 0;
            if WinHttpQueryDataAvailable(request.0, &mut available) == 0 || available == 0 {
                break;
            }
            let remaining = MAX_RESPONSE_BYTES.saturating_sub(body.len());
            if remaining == 0 {
                break;
            }
            let to_read = (available as usize).min(remaining).min(64 * 1024);
            let mut chunk = vec![0u8; to_read];
            let mut read: u32 = 0;
            if WinHttpReadData(
                request.0,
                chunk.as_mut_ptr().cast::<c_void>(),
                to_read as u32,
                &mut read,
            ) == 0
                || read == 0
            {
                break;
            }
            body.extend_from_slice(&chunk[..read as usize]);
        }

        Ok(body)
    }
}

#[cfg(not(target_os = "windows"))]
fn https_get(host: &str, path_and_query: &str, extra_headers: &[(&str, &str)]) -> Result<Vec<u8>, String> {
    let url = format!("https://{host}{path_and_query}");
    let mut cmd = std::process::Command::new("curl");
    cmd.args(["-fsSL", "--max-time", "7"]);
    for (k, v) in extra_headers {
        cmd.arg("-H").arg(format!("{k}: {v}"));
    }
    cmd.arg(&url);
    let out = cmd.output().map_err(|e| format!("curl error: {e}"))?;
    if !out.status.success() {
        return Err("HTTP request failed".to_string());
    }
    Ok(out.stdout)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cleans_filename_track_numbers_and_tags() {
        let (title, artist) = extract_clean_song_query("03. 周杰伦 - 晴天 [FLAC] (Hi-Res)", None);
        assert_eq!(title, "晴天");
        assert_eq!(artist.as_deref(), Some("周杰伦"));

        let (t2, a2) = extract_clean_song_query("01 - Yellow (Remastered)", Some("Coldplay"));
        assert_eq!(t2, "Yellow");
        assert_eq!(a2.as_deref(), Some("Coldplay"));
    }

    #[test]
    fn percent_encodes_utf8_cjk() {
        assert_eq!(percent_encode("晴天 a"), "%E6%99%B4%E5%A4%A9%20a");
    }
}
