use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, RwLock};
use std::time::{SystemTime, UNIX_EPOCH};

use tokio::fs::File;
use tokio::io::{AsyncBufReadExt, AsyncReadExt, AsyncSeekExt, AsyncWriteExt, BufReader, SeekFrom};
use tokio::net::{TcpListener, TcpStream};

const STREAM_CHUNK_SIZE: usize = 64 * 1024;

#[derive(Debug, Clone)]
pub struct RegisteredMedia {
    pub path: PathBuf,
    pub mime_type: String,
}

#[derive(Clone)]
pub struct MediaRegistry {
    port: u16,
    session_token: String,
    counter: Arc<AtomicU64>,
    entries: Arc<RwLock<HashMap<String, RegisteredMedia>>>,
    path_index: Arc<RwLock<HashMap<PathBuf, String>>>,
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
            entries: Arc::new(RwLock::new(HashMap::new())),
            path_index: Arc::new(RwLock::new(HashMap::new())),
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

    pub fn register(&self, path: PathBuf, mime_type: String) -> Result<(String, String), String> {
        if let Ok(index_guard) = self.path_index.read() {
            if let Some(existing_id) = index_guard.get(&path) {
                let url = format!(
                    "http://127.0.0.1:{}/media/{}/{}",
                    self.port, self.session_token, existing_id
                );
                return Ok((existing_id.clone(), url));
            }
        }

        let id_num = self.counter.fetch_add(1, Ordering::Relaxed);
        let id = format!("m{id_num}");
        let entry = RegisteredMedia {
            path: path.clone(),
            mime_type,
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

        let url = format!(
            "http://127.0.0.1:{}/media/{}/{}",
            self.port, self.session_token, id
        );
        Ok((id, url))
    }

    fn resolve(&self, token: &str, id: &str) -> Option<RegisteredMedia> {
        if token != self.session_token {
            return None;
        }
        let guard = self.entries.read().ok()?;
        guard.get(id).cloned()
    }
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
    let target_path = raw_target.split('?').next().unwrap_or("");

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
    if segments.len() != 3 || segments[0] != "media" {
        send_status(&mut stream, "404 Not Found").await?;
        return Ok(());
    }

    let Some(entry) = registry.resolve(segments[1], segments[2]) else {
        send_status(&mut stream, "404 Not Found").await?;
        return Ok(());
    };

    let mut file = match File::open(&entry.path).await {
        Ok(f) => f,
        Err(_) => {
            send_status(&mut stream, "404 Not Found").await?;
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
