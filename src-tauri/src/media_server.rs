use std::collections::HashMap;
use std::io::Read;
use std::path::PathBuf;
use std::process::Child;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex, RwLock};
use std::time::{SystemTime, UNIX_EPOCH};

use tokio::fs::File;
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncSeekExt, AsyncWriteExt, BufReader, SeekFrom};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::{mpsc, Semaphore};

use crate::audio_meta::{
    discover_external_lrc, extract_audio_cover, extract_embedded_audio_meta, load_external_lrc,
    parse_lyrics_text, AudioMetadataPayload,
};
use crate::media::MediaKind;
use crate::subtitles::{
    build_embedded_track, discover_external_subtitles, extract_embedded_subtitle_cues,
    load_external_subtitle_cues, SubtitleCue, SubtitleSource, SubtitleTrack,
};
use crate::transcoder::{
    decide_playback_mode, find_ffmpeg_binary, probe_media, spawn_ffmpeg_stream, MediaProbeInfo,
    PlaybackMode, PlaybackPlan,
};

const STREAM_CHUNK_SIZE: usize = 64 * 1024;
const TRANSCODE_CHUNK_SIZE: usize = 32 * 1024;

#[derive(Debug, Clone)]
pub struct RegisteredMedia {
    pub path: PathBuf,
    pub mime_type: String,
    pub kind: MediaKind,
    pub extension: String,
}

type ChildSlot = Arc<Mutex<Option<Child>>>;

struct ActiveTranscode {
    seq: u64,
    child: ChildSlot,
}

fn kill_child_slot(slot: &ChildSlot) {
    let maybe_child = slot.lock().ok().and_then(|mut guard| guard.take());
    if let Some(mut child) = maybe_child {
        let _ = child.kill();
        let _ = child.wait();
    }
}

struct TranscodeGuard {
    registry: MediaRegistry,
    seq: u64,
    child: ChildSlot,
}

impl Drop for TranscodeGuard {
    fn drop(&mut self) {
        kill_child_slot(&self.child);
        self.registry.clear_transcode_if_matches(self.seq);
    }
}

#[derive(Clone)]
pub struct MediaRegistry {
    port: u16,
    session_token: String,
    counter: Arc<AtomicU64>,
    transcode_seq: Arc<AtomicU64>,
    entries: Arc<RwLock<HashMap<String, RegisteredMedia>>>,
    path_index: Arc<RwLock<HashMap<PathBuf, String>>>,
    probe_cache: Arc<RwLock<HashMap<String, MediaProbeInfo>>>,
    subtitle_cache: Arc<RwLock<HashMap<String, Vec<SubtitleCue>>>>,
    cover_cache: Arc<RwLock<HashMap<String, Option<(Vec<u8>, &'static str)>>>>,
    thumb_cache: Arc<RwLock<HashMap<String, Option<Vec<u8>>>>>,
    thumb_sem: Arc<Semaphore>,
    audio_meta_cache: Arc<RwLock<HashMap<String, AudioMetadataPayload>>>,
    active_transcode: Arc<Mutex<Option<ActiveTranscode>>>,
}

impl MediaRegistry {
    pub fn start() -> Result<Self, String> {
        let std_listener = std::net::TcpListener::bind("127.0.0.1:0")
            .map_err(|e| format!("Failed to bind local media server: {e}"))?;
        std_listener
            .set_nonblocking(true)
            .map_err(|e| format!("Failed to configure media server socket: {e}"))?;

        let port = std_listener
            .local_addr()
            .map_err(|e| format!("Failed to read media server port: {e}"))?
            .port();

        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let session_token = format!("{:x}-{:x}", std::process::id(), nanos);

        let registry = Self {
            port,
            session_token,
            counter: Arc::new(AtomicU64::new(1)),
            transcode_seq: Arc::new(AtomicU64::new(1)),
            entries: Arc::new(RwLock::new(HashMap::new())),
            path_index: Arc::new(RwLock::new(HashMap::new())),
            probe_cache: Arc::new(RwLock::new(HashMap::new())),
            subtitle_cache: Arc::new(RwLock::new(HashMap::new())),
            cover_cache: Arc::new(RwLock::new(HashMap::new())),
            thumb_cache: Arc::new(RwLock::new(HashMap::new())),
            thumb_sem: Arc::new(Semaphore::new(3)),
            audio_meta_cache: Arc::new(RwLock::new(HashMap::new())),
            active_transcode: Arc::new(Mutex::new(None)),
        };

        let server_registry = registry.clone();
        std::thread::Builder::new()
            .name("oublier-media-server".to_string())
            .spawn(move || {
                let rt = match tokio::runtime::Builder::new_current_thread()
                    .enable_all()
                    .build()
                {
                    Ok(rt) => rt,
                    Err(e) => {
                        eprintln!("Failed to start Tokio runtime for media server: {e}");
                        return;
                    }
                };

                rt.block_on(async move {
                    let listener = match TcpListener::from_std(std_listener) {
                        Ok(l) => l,
                        Err(e) => {
                            eprintln!("Failed to convert media listener: {e}");
                            return;
                        }
                    };

                    loop {
                        match listener.accept().await {
                            Ok((stream, _)) => {
                                let reg = server_registry.clone();
                                tokio::spawn(async move {
                                    let _ = handle_connection(stream, reg).await;
                                });
                            }
                            Err(e) => {
                                eprintln!("Media server accept error: {e}");
                            }
                        }
                    }
                });
            })
            .map_err(|e| format!("Failed to spawn media server thread: {e}"))?;

        Ok(registry)
    }

    pub fn register(
        &self,
        path: PathBuf,
        mime_type: String,
        kind: MediaKind,
        extension: String,
    ) -> Result<(String, String), String> {
        if let Ok(index_guard) = self.path_index.read() {
            if let Some(existing_id) = index_guard.get(&path) {
                return Ok((existing_id.clone(), self.direct_url(existing_id)));
            }
        }

        let id_num = self.counter.fetch_add(1, Ordering::Relaxed);
        let id = format!("m{id_num}");
        let entry = RegisteredMedia {
            path: path.clone(),
            mime_type,
            kind,
            extension,
        };

        {
            let mut guard = self
                .entries
                .write()
                .map_err(|_| "Media registry lock poisoned".to_string())?;
            guard.insert(id.clone(), entry);
        }
        if let Ok(mut index_guard) = self.path_index.write() {
            index_guard.insert(path, id.clone());
        }

        Ok((id.clone(), self.direct_url(&id)))
    }

    fn direct_url(&self, id: &str) -> String {
        format!(
            "http://127.0.0.1:{}/media/{}/{}",
            self.port, self.session_token, id
        )
    }

    fn cover_url(&self, id: &str) -> String {
        format!(
            "http://127.0.0.1:{}/cover/{}/{}",
            self.port, self.session_token, id
        )
    }

    pub fn cover_url_for(&self, id: &str) -> String {
        self.cover_url(id)
    }

    pub fn thumb_url_for(&self, id: &str) -> String {
        format!(
            "http://127.0.0.1:{}/thumb/{}/{}",
            self.port, self.session_token, id
        )
    }

    fn transcode_base_url(&self, id: &str, mode: PlaybackMode) -> String {
        format!(
            "http://127.0.0.1:{}/transcode/{}/{}?mode={}",
            self.port,
            self.session_token,
            id,
            mode.as_query_str()
        )
    }

    fn resolve(&self, token: &str, id: &str) -> Option<RegisteredMedia> {
        if token != self.session_token {
            return None;
        }
        let guard = self.entries.read().ok()?;
        guard.get(id).cloned()
    }

    fn resolve_by_id(&self, id: &str) -> Option<RegisteredMedia> {
        let guard = self.entries.read().ok()?;
        guard.get(id).cloned()
    }

    pub fn clear_probe_cache(&self) {
        if let Ok(mut guard) = self.probe_cache.write() {
            guard.clear();
        }
        if let Ok(mut guard) = self.audio_meta_cache.write() {
            guard.clear();
        }
        if let Ok(mut guard) = self.cover_cache.write() {
            guard.clear();
        }
        if let Ok(mut guard) = self.thumb_cache.write() {
            guard.clear();
        }
    }

    pub fn stop_transcode(&self) {
        let prev = self
            .active_transcode
            .lock()
            .ok()
            .and_then(|mut guard| guard.take());
        if let Some(active) = prev {
            kill_child_slot(&active.child);
        }
    }

    fn register_active_transcode(&self, child: ChildSlot) -> u64 {
        let seq = self.transcode_seq.fetch_add(1, Ordering::Relaxed);
        let prev = self.active_transcode.lock().ok().and_then(|mut guard| {
            guard.replace(ActiveTranscode {
                seq,
                child: child.clone(),
            })
        });
        if let Some(old) = prev {
            kill_child_slot(&old.child);
        }
        seq
    }

    fn clear_transcode_if_matches(&self, seq: u64) {
        if let Ok(mut guard) = self.active_transcode.lock() {
            if guard.as_ref().map_or(false, |active| active.seq == seq) {
                guard.take();
            }
        }
    }

    pub fn prepare_playback(&self, id: &str) -> Result<PlaybackPlan, String> {
        let entry = self
            .resolve_by_id(id)
            .ok_or_else(|| "找不到已注册的媒体文件".to_string())?;

        let ffmpeg_bin = find_ffmpeg_binary();
        let ffmpeg_available = ffmpeg_bin.is_some();

        let probe = if let Some(bin) = ffmpeg_bin.as_deref() {
            if let Ok(cache) = self.probe_cache.read() {
                if let Some(cached) = cache.get(id) {
                    cached.clone()
                } else {
                    drop(cache);
                    let fresh = probe_media(bin, &entry.path);
                    if let Ok(mut cache_w) = self.probe_cache.write() {
                        cache_w.insert(id.to_string(), fresh.clone());
                    }
                    fresh
                }
            } else {
                probe_media(bin, &entry.path)
            }
        } else {
            MediaProbeInfo::default()
        };

        let mode = decide_playback_mode(entry.kind, &entry.extension, &probe, ffmpeg_available);
        let universal_fallback_mode = match entry.kind {
            MediaKind::Audio => PlaybackMode::AudioTranscode,
            MediaKind::Video => PlaybackMode::Transcode,
        };

        let (stream_url, stream_base_url, fallback_base_url) = if mode == PlaybackMode::Direct {
            let fallback = if ffmpeg_available {
                Some(self.transcode_base_url(id, universal_fallback_mode))
            } else {
                None
            };
            (self.direct_url(id), None, fallback)
        } else {
            let base = self.transcode_base_url(id, mode);
            let fallback = if matches!(mode, PlaybackMode::RemuxCopy | PlaybackMode::RemuxAudio) {
                Some(self.transcode_base_url(id, PlaybackMode::Transcode))
            } else {
                None
            };
            (base.clone(), Some(base), fallback)
        };

        let mut subtitle_tracks: Vec<SubtitleTrack> = Vec::new();
        let mut default_subtitle_id: Option<String> = None;

        if entry.kind == MediaKind::Video {
            let external_subs = discover_external_subtitles(&entry.path);
            let embedded_subs: Vec<SubtitleTrack> = probe
                .subtitles
                .iter()
                .map(build_embedded_track)
                .collect();

            subtitle_tracks.extend(external_subs);
            subtitle_tracks.extend(embedded_subs);
            default_subtitle_id = pick_default_subtitle_id(&subtitle_tracks);
        }

        Ok(PlaybackPlan {
            mode,
            is_streamed: mode.is_streamed(),
            stream_url,
            stream_base_url,
            fallback_base_url,
            duration_hint: probe.duration_secs,
            ffmpeg_available,
            video_codec: probe.video_codec,
            audio_codec: probe.audio_codec,
            subtitle_tracks,
            default_subtitle_id,
        })
    }

    pub fn load_subtitle_cues(
        &self,
        media_id: &str,
        stream_index: Option<usize>,
        file_path: Option<&str>,
    ) -> Result<Vec<SubtitleCue>, String> {
        if let Some(raw_path) = file_path {
            let cache_key = format!("ext:{raw_path}");
            if let Ok(cache) = self.subtitle_cache.read() {
                if let Some(cached) = cache.get(&cache_key) {
                    return Ok(cached.clone());
                }
            }
            let cues = load_external_subtitle_cues(std::path::Path::new(raw_path))?;
            if let Ok(mut cache_w) = self.subtitle_cache.write() {
                cache_w.insert(cache_key, cues.clone());
            }
            return Ok(cues);
        }

        let Some(sub_idx) = stream_index else {
            return Err("未指定有效的字幕轨道".to_string());
        };

        let cache_key = format!("emb:{media_id}:{sub_idx}");
        if let Ok(cache) = self.subtitle_cache.read() {
            if let Some(cached) = cache.get(&cache_key) {
                return Ok(cached.clone());
            }
        }

        let entry = self
            .resolve_by_id(media_id)
            .ok_or_else(|| "找不到对应的媒体文件".to_string())?;
        let ffmpeg_bin = find_ffmpeg_binary()
            .ok_or_else(|| "提取内封字幕需要 FFmpeg 解码组件".to_string())?;

        let cues = extract_embedded_subtitle_cues(&ffmpeg_bin, &entry.path, sub_idx)?;
        if let Ok(mut cache_w) = self.subtitle_cache.write() {
            cache_w.insert(cache_key, cues.clone());
        }
        Ok(cues)
    }

    pub fn bitmap_subtitle_stream_base(&self, id: &str, sub_stream_index: usize) -> Result<String, String> {
        if self.resolve_by_id(id).is_none() {
            return Err("找不到对应的媒体文件".to_string());
        }
        Ok(format!(
            "{}&burn_sub={sub_stream_index}",
            self.transcode_base_url(id, PlaybackMode::Transcode)
        ))
    }

    pub fn get_audio_metadata(&self, id: &str) -> Result<AudioMetadataPayload, String> {
        if let Ok(cache) = self.audio_meta_cache.read() {
            if let Some(cached) = cache.get(id) {
                return Ok(cached.clone());
            }
        }

        let entry = self
            .resolve_by_id(id)
            .ok_or_else(|| "找不到对应的音频文件".to_string())?;

        let ffmpeg_bin = find_ffmpeg_binary();

        // 1. Extract artist / album / embedded lyrics via FFmpeg metadata
        let extracted = ffmpeg_bin
            .as_deref()
            .map(|bin| extract_embedded_audio_meta(bin, &entry.path))
            .unwrap_or_default();

        // 2. Discover external matching .lrc first, else fall back to embedded lyrics
        let (lyrics, lyrics_synced, lyrics_source) =
            if let Some(lrc_path) = discover_external_lrc(&entry.path) {
                match load_external_lrc(&lrc_path) {
                    Ok((lines, synced)) => (lines, synced, Some("lrc".to_string())),
                    Err(_) => {
                        if let Some(raw_emb) = extracted.embedded_lyrics.as_deref() {
                            let (lines, synced) = parse_lyrics_text(raw_emb);
                            let src = if lines.is_empty() {
                                None
                            } else {
                                Some("embedded".to_string())
                            };
                            (lines, synced, src)
                        } else {
                            (Vec::new(), false, None)
                        }
                    }
                }
            } else if let Some(raw_emb) = extracted.embedded_lyrics.as_deref() {
                let (lines, synced) = parse_lyrics_text(raw_emb);
                let src = if lines.is_empty() {
                    None
                } else {
                    Some("embedded".to_string())
                };
                (lines, synced, src)
            } else {
                (Vec::new(), false, None)
            };

        // 3. Extract & cache album cover art
        let cover_opt = extract_audio_cover(ffmpeg_bin.as_deref(), &entry.path);
        let has_cover = cover_opt.is_some();
        if let Ok(mut cover_w) = self.cover_cache.write() {
            cover_w.insert(id.to_string(), cover_opt);
        }

        let payload = AudioMetadataPayload {
            artist: extracted.artist,
            album: extracted.album,
            cover_url: if has_cover {
                Some(self.cover_url(id))
            } else {
                None
            },
            lyrics,
            lyrics_synced,
            lyrics_source,
        };

        if let Ok(mut cache_w) = self.audio_meta_cache.write() {
            cache_w.insert(id.to_string(), payload.clone());
        }

        Ok(payload)
    }

    async fn resolve_cover_lazy(&self, token: &str, id: &str) -> Option<(Vec<u8>, &'static str)> {
        if token != self.session_token {
            return None;
        }
        if let Ok(guard) = self.cover_cache.read() {
            if let Some(cached) = guard.get(id) {
                return cached.clone();
            }
        }
        let entry = self.resolve_by_id(id)?;
        if entry.kind != MediaKind::Audio {
            return None;
        }
        let _permit = self.thumb_sem.acquire().await.ok()?;
        // Double-check after acquiring permit
        if let Ok(guard) = self.cover_cache.read() {
            if let Some(cached) = guard.get(id) {
                return cached.clone();
            }
        }
        let path = entry.path.clone();
        let extracted = tokio::task::spawn_blocking(move || {
            let ffmpeg_bin = find_ffmpeg_binary();
            extract_audio_cover(ffmpeg_bin.as_deref(), &path)
        })
        .await
        .ok()
        .flatten();
        if let Ok(mut guard) = self.cover_cache.write() {
            if guard.len() > 400 {
                guard.clear();
            }
            guard.insert(id.to_string(), extracted.clone());
        }
        extracted
    }
}

fn is_chinese_hint(track: &SubtitleTrack) -> bool {
    let haystack = format!(
        "{} {}",
        track.label.to_ascii_lowercase(),
        track.language.as_deref().unwrap_or("").to_ascii_lowercase()
    );
    haystack.contains("简")
        || haystack.contains("繁")
        || haystack.contains("中")
        || haystack.contains("chi")
        || haystack.contains("zho")
        || haystack.contains("chs")
        || haystack.contains("cht")
        || haystack.contains("zh")
        || haystack.contains("hans")
        || haystack.contains("hant")
}

fn pick_default_subtitle_id(tracks: &[SubtitleTrack]) -> Option<String> {
    // 1. Prefer Chinese external text subtitle
    if let Some(t) = tracks
        .iter()
        .find(|t| t.source == SubtitleSource::External && t.is_text && is_chinese_hint(t))
    {
        return Some(t.id.clone());
    }
    // 2. Any matched external text subtitle
    if let Some(t) = tracks
        .iter()
        .find(|t| t.source == SubtitleSource::External && t.is_text)
    {
        return Some(t.id.clone());
    }
    // 3. Embedded text subtitle marked default
    if let Some(t) = tracks
        .iter()
        .find(|t| t.source == SubtitleSource::Embedded && t.is_text && t.is_default)
    {
        return Some(t.id.clone());
    }
    // 4. Chinese embedded text subtitle
    if let Some(t) = tracks
        .iter()
        .find(|t| t.source == SubtitleSource::Embedded && t.is_text && is_chinese_hint(t))
    {
        return Some(t.id.clone());
    }
    // 5. First available embedded text subtitle
    tracks
        .iter()
        .find(|t| t.source == SubtitleSource::Embedded && t.is_text)
        .map(|t| t.id.clone())
}

async fn handle_connection(
    mut stream: TcpStream,
    registry: MediaRegistry,
) -> std::io::Result<()> {
    let mut reader = BufReader::new(&mut stream);
    let mut request_line = String::new();
    if reader.read_line(&mut request_line).await? == 0 {
        return Ok(());
    }

    let mut parts = request_line.split_whitespace();
    let method = parts.next().unwrap_or("").to_string();
    let raw_target = parts.next().unwrap_or("").to_string();
    let (target_path, query_string) = match raw_target.split_once('?') {
        Some((p, q)) => (p, q),
        None => (raw_target.as_str(), ""),
    };

    let mut range_header: Option<String> = None;
    loop {
        let mut line = String::new();
        let bytes = reader.read_line(&mut line).await?;
        if bytes == 0 || line == "\r\n" || line == "\n" {
            break;
        }
        if let Some((name, value)) = line.split_once(':') {
            if name.trim().eq_ignore_ascii_case("range") {
                range_header = Some(value.trim().to_string());
            }
        }
    }

    drop(reader);

    if method.eq_ignore_ascii_case("OPTIONS") {
        let resp = "HTTP/1.1 204 No Content\r\n\
Access-Control-Allow-Origin: *\r\n\
Access-Control-Allow-Methods: GET, HEAD, OPTIONS\r\n\
Access-Control-Allow-Headers: Range\r\n\
Connection: close\r\n\r\n";
        stream.write_all(resp.as_bytes()).await?;
        return Ok(());
    }

    let is_head = method.eq_ignore_ascii_case("HEAD");
    if !is_head && !method.eq_ignore_ascii_case("GET") {
        send_status(&mut stream, "405 Method Not Allowed").await?;
        return Ok(());
    }

    let segments: Vec<&str> = target_path.trim_start_matches('/').split('/').collect();
    if segments.len() != 3 {
        send_status(&mut stream, "404 Not Found").await?;
        return Ok(());
    }

    match segments[0] {
        "media" => {
            let Some(entry) = registry.resolve(segments[1], segments[2]) else {
                send_status(&mut stream, "404 Not Found").await?;
                return Ok(());
            };
            serve_direct_file(&mut stream, &entry, range_header, is_head).await
        }
        "transcode" => {
            let Some(entry) = registry.resolve(segments[1], segments[2]) else {
                send_status(&mut stream, "404 Not Found").await?;
                return Ok(());
            };
            serve_transcoded_stream(&mut stream, &registry, &entry, query_string, is_head).await
        }
        "cover" => {
            let Some((bytes, mime)) = registry.resolve_cover_lazy(segments[1], segments[2]).await else {
                send_status(&mut stream, "404 Not Found").await?;
                return Ok(());
            };
            let headers = format!(
                "HTTP/1.1 200 OK\r\n\
Content-Type: {mime}\r\n\
Content-Length: {}\r\n\
Access-Control-Allow-Origin: *\r\n\
Vary: Origin\r\n\
Cache-Control: max-age=3600\r\n\
Connection: close\r\n\r\n",
                bytes.len()
            );
            stream.write_all(headers.as_bytes()).await?;
            if !is_head {
                stream.write_all(&bytes).await?;
            }
            stream.flush().await?;
            Ok(())
        }
        "thumb" => {
            let Some(entry) = registry.resolve(segments[1], segments[2]) else {
                send_status(&mut stream, "404 Not Found").await?;
                return Ok(());
            };
            serve_video_thumbnail(&mut stream, &registry, segments[2], &entry, query_string, is_head).await
        }
        _ => {
            send_status(&mut stream, "404 Not Found").await?;
            Ok(())
        }
    }
}

async fn serve_direct_file(
    stream: &mut TcpStream,
    entry: &RegisteredMedia,
    range_header: Option<String>,
    is_head: bool,
) -> std::io::Result<()> {
    let mut file = match File::open(&entry.path).await {
        Ok(f) => f,
        Err(_) => {
            send_status(stream, "404 Not Found").await?;
            return Ok(());
        }
    };

    let file_size = file.metadata().await?.len();
    if file_size == 0 {
        let headers = format!(
            "HTTP/1.1 200 OK\r\n\
Content-Type: {}\r\n\
Content-Length: 0\r\n\
Accept-Ranges: bytes\r\n\
Access-Control-Allow-Origin: *\r\n\
Cache-Control: no-store\r\n\
Connection: close\r\n\r\n",
            entry.mime_type
        );
        stream.write_all(headers.as_bytes()).await?;
        return Ok(());
    }

    let (status_line, start, end) = if let Some(raw_range) = range_header {
        match parse_byte_range(&raw_range, file_size) {
            Some((s, e)) => ("206 Partial Content", s, e),
            None => {
                let resp = format!(
                    "HTTP/1.1 416 Range Not Satisfiable\r\n\
Content-Range: bytes */{file_size}\r\n\
Access-Control-Allow-Origin: *\r\n\
Connection: close\r\n\r\n"
                );
                stream.write_all(resp.as_bytes()).await?;
                return Ok(());
            }
        }
    } else {
        ("200 OK", 0, file_size - 1)
    };

    let content_length = end - start + 1;
    let mut headers = format!(
        "HTTP/1.1 {status_line}\r\n\
Content-Type: {}\r\n\
Content-Length: {content_length}\r\n\
Accept-Ranges: bytes\r\n\
Access-Control-Allow-Origin: *\r\n\
Cache-Control: no-store\r\n",
        entry.mime_type
    );
    if status_line.starts_with("206") {
        headers.push_str(&format!(
            "Content-Range: bytes {start}-{end}/{file_size}\r\n"
        ));
    }
    headers.push_str("Connection: close\r\n\r\n");
    stream.write_all(headers.as_bytes()).await?;

    if is_head {
        return Ok(());
    }

    file.seek(SeekFrom::Start(start)).await?;
    let mut remaining = content_length;
    let mut buf = vec![0u8; STREAM_CHUNK_SIZE];

    while remaining > 0 {
        let to_read = (remaining as usize).min(buf.len());
        let read_n = file.read(&mut buf[..to_read]).await?;
        if read_n == 0 {
            break;
        }
        stream.write_all(&buf[..read_n]).await?;
        remaining -= read_n as u64;
    }

    stream.flush().await?;
    Ok(())
}

async fn serve_transcoded_stream(
    stream: &mut TcpStream,
    registry: &MediaRegistry,
    entry: &RegisteredMedia,
    query_string: &str,
    is_head: bool,
) -> std::io::Result<()> {
    let Some(ffmpeg_bin) = find_ffmpeg_binary() else {
        send_status(stream, "503 Service Unavailable").await?;
        return Ok(());
    };

    let mut mode = match entry.kind {
        MediaKind::Audio => PlaybackMode::AudioTranscode,
        MediaKind::Video => PlaybackMode::Transcode,
    };
    let mut start_secs: f64 = 0.0;
    let mut burn_sub_index: Option<usize> = None;

    for pair in query_string.split('&') {
        if let Some((k, v)) = pair.split_once('=') {
            match k {
                "mode" => {
                    if let Some(parsed) = PlaybackMode::from_query_str(v) {
                        mode = parsed;
                    }
                }
                "t" => {
                    if let Ok(secs) = v.parse::<f64>() {
                        if secs.is_finite() && secs >= 0.0 {
                            start_secs = secs;
                        }
                    }
                }
                "burn_sub" => {
                    if let Ok(idx) = v.parse::<usize>() {
                        burn_sub_index = Some(idx);
                    }
                }
                _ => {}
            }
        }
    }

    let content_type = if mode == PlaybackMode::AudioTranscode || entry.kind == MediaKind::Audio {
        "audio/mp4"
    } else {
        "video/mp4"
    };

    if is_head {
        let headers = format!(
            "HTTP/1.1 200 OK\r\n\
Content-Type: {content_type}\r\n\
Accept-Ranges: none\r\n\
Access-Control-Allow-Origin: *\r\n\
Cache-Control: no-store\r\n\
Connection: close\r\n\r\n"
        );
        stream.write_all(headers.as_bytes()).await?;
        return Ok(());
    }

    let mut child = match spawn_ffmpeg_stream(&ffmpeg_bin, &entry.path, mode, start_secs, burn_sub_index) {
        Ok(c) => c,
        Err(_) => {
            send_status(stream, "500 Internal Server Error").await?;
            return Ok(());
        }
    };

    let Some(mut stdout) = child.stdout.take() else {
        let _ = child.kill();
        let _ = child.wait();
        send_status(stream, "500 Internal Server Error").await?;
        return Ok(());
    };

    let child_slot: ChildSlot = Arc::new(Mutex::new(Some(child)));
    let seq = registry.register_active_transcode(child_slot.clone());
    let _guard = TranscodeGuard {
        registry: registry.clone(),
        seq,
        child: child_slot.clone(),
    };

    // Bounded channel provides automatic backpressure: when the user pauses playback,
    // FFmpeg naturally blocks on stdout and idles at ~0% CPU until resumed.
    let (tx, mut rx) = mpsc::channel::<Vec<u8>>(16);
    std::thread::Builder::new()
        .name(format!("oublier-ffmpeg-pipe-{seq}"))
        .spawn(move || {
            let mut buf = vec![0u8; TRANSCODE_CHUNK_SIZE];
            loop {
                match stdout.read(&mut buf) {
                    Ok(0) => break,
                    Ok(n) => {
                        if tx.blocking_send(buf[..n].to_vec()).is_err() {
                            break;
                        }
                    }
                    Err(_) => break,
                }
            }
        })
        .ok();

    let headers = format!(
        "HTTP/1.1 200 OK\r\n\
Content-Type: {content_type}\r\n\
Transfer-Encoding: chunked\r\n\
Accept-Ranges: none\r\n\
Access-Control-Allow-Origin: *\r\n\
Cache-Control: no-store\r\n\
Connection: close\r\n\r\n"
    );
    stream.write_all(headers.as_bytes()).await?;

    while let Some(chunk) = rx.recv().await {
        let size_line = format!("{:x}\r\n", chunk.len());
        if stream.write_all(size_line.as_bytes()).await.is_err() {
            return Ok(());
        }
        if stream.write_all(&chunk).await.is_err() {
            return Ok(());
        }
        if stream.write_all(b"\r\n").await.is_err() {
            return Ok(());
        }
    }

    let _ = stream.write_all(b"0\r\n\r\n").await;
    let _ = stream.flush().await;
    Ok(())
}

async fn serve_video_thumbnail(
    stream: &mut TcpStream,
    registry: &MediaRegistry,
    media_id: &str,
    entry: &RegisteredMedia,
    query_string: &str,
    is_head: bool,
) -> std::io::Result<()> {
    let mut target_sec: f64 = 0.0;
    let mut target_width: u32 = 260;
    for pair in query_string.split('&') {
        if let Some((k, v)) = pair.split_once('=') {
            if k == "t" {
                if let Ok(parsed) = v.parse::<f64>() {
                    if parsed.is_finite() && parsed >= 0.0 {
                        target_sec = parsed;
                    }
                }
            } else if k == "w" {
                if let Ok(parsed) = v.parse::<u32>() {
                    target_width = parsed.clamp(160, 960);
                }
            }
        }
    }

    let cache_key = format!("{media_id}:{}:{target_width}", target_sec.round() as u64);
    let cached_lookup = registry
        .thumb_cache
        .read()
        .ok()
        .and_then(|guard| guard.get(&cache_key).cloned());
    if let Some(cached_opt) = cached_lookup {
        if let Some(bytes) = cached_opt {
            let headers = format!(
                "HTTP/1.1 200 OK\r\n\
Content-Type: image/jpeg\r\n\
Content-Length: {}\r\n\
Access-Control-Allow-Origin: *\r\n\
Vary: Origin\r\n\
Cache-Control: public, max-age=3600\r\n\
Connection: close\r\n\r\n",
                bytes.len()
            );
            stream.write_all(headers.as_bytes()).await?;
            if !is_head {
                stream.write_all(&bytes).await?;
            }
            stream.flush().await?;
            return Ok(());
        } else {
            send_status(stream, "404 Not Found").await?;
            return Ok(());
        }
    }

    let Some(ffmpeg) = find_ffmpeg_binary() else {
        send_status(stream, "404 Not Found").await?;
        return Ok(());
    };

    let Ok(_permit) = registry.thumb_sem.acquire().await else {
        send_status(stream, "503 Service Unavailable").await?;
        return Ok(());
    };

    let path = entry.path.clone();
    let scale_filter = format!("scale={target_width}:-2:flags=fast_bilinear");
    let jpeg_bytes = tokio::task::spawn_blocking(move || {
        #[cfg(target_os = "windows")]
        use std::os::windows::process::CommandExt;

        let extract_at = |sec: f64| -> Option<Vec<u8>> {
            let mut cmd = std::process::Command::new(&ffmpeg);
            cmd.args([
                "-hide_banner",
                "-loglevel",
                "error",
                "-ss",
                &format!("{sec:.2}"),
                "-i",
                &path.to_string_lossy(),
                "-frames:v",
                "1",
                "-vf",
                &scale_filter,
                "-q:v",
                "4",
                "-f",
                "image2pipe",
                "-vcodec",
                "mjpeg",
                "pipe:1",
            ]);
            #[cfg(target_os = "windows")]
            cmd.creation_flags(0x0800_0000);

            let output = cmd.output().ok()?;
            if !output.status.success() || output.stdout.is_empty() {
                return None;
            }
            Some(output.stdout)
        };

        extract_at(target_sec).or_else(|| {
            if target_sec > 0.1 {
                extract_at(0.0)
            } else {
                None
            }
        })
    })
    .await
    .ok()
    .flatten();

    if let Ok(mut guard) = registry.thumb_cache.write() {
        if guard.len() > 320 {
            guard.clear();
        }
        guard.insert(cache_key, jpeg_bytes.clone());
    }

    let Some(bytes) = jpeg_bytes else {
        send_status(stream, "404 Not Found").await?;
        return Ok(());
    };

    let headers = format!(
        "HTTP/1.1 200 OK\r\n\
Content-Type: image/jpeg\r\n\
Content-Length: {}\r\n\
Access-Control-Allow-Origin: *\r\n\
Vary: Origin\r\n\
Cache-Control: public, max-age=3600\r\n\
Connection: close\r\n\r\n",
        bytes.len()
    );
    stream.write_all(headers.as_bytes()).await?;
    if !is_head {
        stream.write_all(&bytes).await?;
    }
    stream.flush().await?;
    Ok(())
}

async fn send_status(stream: &mut TcpStream, status: &str) -> std::io::Result<()> {
    let resp = format!(
        "HTTP/1.1 {status}\r\n\
Content-Length: 0\r\n\
Access-Control-Allow-Origin: *\r\n\
Connection: close\r\n\r\n"
    );
    stream.write_all(resp.as_bytes()).await
}

fn parse_byte_range(header: &str, file_size: u64) -> Option<(u64, u64)> {
    let spec = header.strip_prefix("bytes=")?;
    let first_range = spec.split(',').next()?.trim();
    let (start_str, end_str) = first_range.split_once('-')?;

    if start_str.is_empty() {
        let suffix: u64 = end_str.trim().parse().ok()?;
        if suffix == 0 {
            return None;
        }
        let start = file_size.saturating_sub(suffix);
        return Some((start, file_size - 1));
    }

    let start: u64 = start_str.trim().parse().ok()?;
    if start >= file_size {
        return None;
    }

    let end = if end_str.trim().is_empty() {
        file_size - 1
    } else {
        let parsed_end: u64 = end_str.trim().parse().ok()?;
        parsed_end.min(file_size - 1)
    };

    if end < start {
        return None;
    }

    Some((start, end))
}
