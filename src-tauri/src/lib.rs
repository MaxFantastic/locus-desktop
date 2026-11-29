use serde::Serialize;
use std::io::{Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{Manager, RunEvent};
use tauri_plugin_shell::process::{CommandChild, CommandEvent};
use tauri_plugin_shell::ShellExt;

#[derive(Default)]
struct BackendState {
    port: Arc<Mutex<Option<u16>>>,
    dev_url: Arc<Mutex<Option<String>>>,
    exited: Arc<Mutex<bool>>,
    stderr_tail: Arc<Mutex<Vec<String>>>,
    child: Arc<Mutex<Option<CommandChild>>>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct BackendHttpResponse {
    status: u16,
    body: String,
}

fn push_stderr_line(slot: &Arc<Mutex<Vec<String>>>, line: String) {
    let trimmed = line.trim();
    if trimmed.is_empty() {
        return;
    }
    if let Ok(mut lines) = slot.lock() {
        lines.push(trimmed.to_string());
        if lines.len() > 12 {
            let drain_count = lines.len() - 12;
            lines.drain(0..drain_count);
        }
    }
}

fn parse_port_from_url(raw: &str) -> Option<u16> {
    let without_scheme = raw
        .trim()
        .trim_start_matches("http://")
        .trim_start_matches("https://");
    let host_port = without_scheme.split('/').next()?;
    let port_str = host_port.rsplit(':').next()?;
    port_str.parse::<u16>().ok()
}

fn format_backend_error(prefix: &str, state: &BackendState) -> String {
    let tail = state
        .stderr_tail
        .lock()
        .map(|lines| lines.join(" | "))
        .unwrap_or_default();
    if tail.is_empty() {
        prefix.to_string()
    } else {
        format!("{prefix}（详情：{tail}）")
    }
}

fn wait_for_backend_port(state: &BackendState, timeout: Duration) -> Result<u16, String> {
    if let Ok(guard) = state.dev_url.lock() {
        if let Some(url) = guard.as_deref() {
            if let Some(port) = parse_port_from_url(url) {
                return Ok(port);
            }
        }
    }

    let deadline = Instant::now() + timeout;
    loop {
        if let Ok(guard) = state.port.lock() {
            if let Some(port) = *guard {
                return Ok(port);
            }
        }
        if let Ok(guard) = state.exited.lock() {
            if *guard {
                return Err(format_backend_error(
                    "内置定位后端启动失败或意外退出，请检查是否被安全软件拦截",
                    state,
                ));
            }
        }
        if Instant::now() >= deadline {
            return Err(format_backend_error(
                "内置定位后端启动超时（45秒内未就绪），请尝试关闭后重新打开或检查杀毒拦截",
                state,
            ));
        }
        std::thread::sleep(Duration::from_millis(80));
    }
}

fn decode_chunked_body(raw: &str) -> String {
    let mut out = String::new();
    let mut rest = raw;
    while !rest.is_empty() {
        let Some(crlf_pos) = rest.find("\r\n") else {
            out.push_str(rest);
            break;
        };
        let size_hex = rest[..crlf_pos].split(';').next().unwrap_or("").trim();
        let Ok(chunk_size) = usize::from_str_radix(size_hex, 16) else {
            out.push_str(rest);
            break;
        };
        rest = &rest[crlf_pos + 2..];
        if chunk_size == 0 {
            break;
        }
        if rest.len() < chunk_size {
            out.push_str(rest);
            break;
        }
        out.push_str(&rest[..chunk_size]);
        rest = &rest[chunk_size..];
        if let Some(after_crlf) = rest.strip_prefix("\r\n") {
            rest = after_crlf;
        }
    }
    out
}

fn perform_loopback_http(
    port: u16,
    method: &str,
    path: &str,
    body: Option<&str>,
) -> Result<BackendHttpResponse, String> {
    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    let mut stream = TcpStream::connect_timeout(&addr, Duration::from_secs(5))
        .map_err(|err| format!("连接本地后端端口 {port} 失败：{err}"))?;
    let _ = stream.set_read_timeout(Some(Duration::from_secs(60)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(10)));

    let clean_method = if method.trim().is_empty() {
        "GET"
    } else {
        method.trim()
    };
    let normalized_path = if path.starts_with('/') {
        path.to_string()
    } else {
        format!("/{path}")
    };

    let mut req = format!(
        "{clean_method} {normalized_path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\nAccept: application/json\r\n"
    );
    if let Some(payload) = body {
        let bytes = payload.as_bytes();
        req.push_str("Content-Type: application/json\r\n");
        req.push_str(&format!("Content-Length: {}\r\n\r\n", bytes.len()));
        stream
            .write_all(req.as_bytes())
            .and_then(|_| stream.write_all(bytes))
            .map_err(|err| format!("发送本地请求失败：{err}"))?;
    } else {
        req.push_str("\r\n");
        stream
            .write_all(req.as_bytes())
            .map_err(|err| format!("发送本地请求失败：{err}"))?;
    }

    let mut raw_bytes = Vec::new();
    stream
        .read_to_end(&mut raw_bytes)
        .map_err(|err| format!("读取本地后端响应失败：{err}"))?;

    let raw_text = String::from_utf8_lossy(&raw_bytes);
    let Some((header_block, raw_body)) = raw_text.split_once("\r\n\r\n") else {
        return Err("本地后端返回了无效的 HTTP 响应".to_string());
    };

    let status = header_block
        .lines()
        .next()
        .and_then(|line| line.split_whitespace().nth(1))
        .and_then(|code| code.parse::<u16>().ok())
        .unwrap_or(500);

    let is_chunked = header_block.lines().any(|line| {
        let lower = line.to_ascii_lowercase();
        lower.starts_with("transfer-encoding:") && lower.contains("chunked")
    });

    let decoded_body = if is_chunked {
        decode_chunked_body(raw_body)
    } else {
        raw_body.to_string()
    };

    Ok(BackendHttpResponse {
        status,
        body: decoded_body,
    })
}

#[tauri::command]
async fn get_backend_url(state: tauri::State<'_, BackendState>) -> Result<String, String> {
    if let Ok(guard) = state.dev_url.lock() {
        if let Some(url) = guard.clone() {
            return Ok(url);
        }
    }

    let state_clone = BackendState {
        port: Arc::clone(&state.port),
        dev_url: Arc::clone(&state.dev_url),
        exited: Arc::clone(&state.exited),
        stderr_tail: Arc::clone(&state.stderr_tail),
        child: Arc::clone(&state.child),
    };

    let port = tauri::async_runtime::spawn_blocking(move || {
        wait_for_backend_port(&state_clone, Duration::from_secs(45))
    })
    .await
    .map_err(|err| format!("等待后端线程异常：{err}"))??;

    Ok(format!("http://127.0.0.1:{port}"))
}

#[tauri::command]
async fn backend_request(
    state: tauri::State<'_, BackendState>,
    method: String,
    path: String,
    body: Option<String>,
) -> Result<BackendHttpResponse, String> {
    let state_clone = BackendState {
        port: Arc::clone(&state.port),
        dev_url: Arc::clone(&state.dev_url),
        exited: Arc::clone(&state.exited),
        stderr_tail: Arc::clone(&state.stderr_tail),
        child: Arc::clone(&state.child),
    };

    tauri::async_runtime::spawn_blocking(move || {
        let port = wait_for_backend_port(&state_clone, Duration::from_secs(45))?;
        perform_loopback_http(port, &method, &path, body.as_deref())
    })
    .await
    .map_err(|err| format!("本地接口调用线程异常：{err}"))?
}

fn spawn_sidecar(app: &tauri::AppHandle, state: &BackendState) {
    if let Ok(env_url) = std::env::var("LOCUS_DEV_BACKEND") {
        let trimmed = env_url.trim().to_string();
        if !trimmed.is_empty() {
            if let Some(p) = parse_port_from_url(&trimmed) {
                if let Ok(mut guard) = state.port.lock() {
                    *guard = Some(p);
                }
            }
            if let Ok(mut guard) = state.dev_url.lock() {
                *guard = Some(trimmed);
            }
            return;
        }
    }

    let cmd = match app.shell().sidecar("locus-backend") {
        Ok(c) => c.args(["--port", "0"]),
        Err(err) => {
            push_stderr_line(&state.stderr_tail, format!("Sidecar unavailable: {err}"));
            if let Ok(mut guard) = state.exited.lock() {
                *guard = true;
            }
            return;
        }
    };

    match cmd.spawn() {
        Ok((mut rx, child)) => {
            if let Ok(mut guard) = state.child.lock() {
                *guard = Some(child);
            }
            let port_slot = Arc::clone(&state.port);
            let exited_slot = Arc::clone(&state.exited);
            let stderr_slot = Arc::clone(&state.stderr_tail);
            tauri::async_runtime::spawn(async move {
                while let Some(event) = rx.recv().await {
                    match event {
                        CommandEvent::Stdout(line_bytes) => {
                            let line = String::from_utf8_lossy(&line_bytes);
                            for part in line.lines() {
                                if let Some(port_str) = part.strip_prefix("LOCUS_BACKEND_READY:") {
                                    if let Ok(port) = port_str.trim().parse::<u16>() {
                                        if let Ok(mut guard) = port_slot.lock() {
                                            *guard = Some(port);
                                        }
                                    }
                                }
                            }
                        }
                        CommandEvent::Stderr(line_bytes) => {
                            let line = String::from_utf8_lossy(&line_bytes);
                            for part in line.lines() {
                                push_stderr_line(&stderr_slot, part.to_string());
                            }
                        }
                        CommandEvent::Error(err) => {
                            push_stderr_line(&stderr_slot, err);
                            if let Ok(mut guard) = exited_slot.lock() {
                                *guard = true;
                            }
                        }
                        CommandEvent::Terminated(payload) => {
                            push_stderr_line(
                                &stderr_slot,
                                format!("进程已退出 (code={:?}, signal={:?})", payload.code, payload.signal),
                            );
                            if let Ok(mut guard) = exited_slot.lock() {
                                *guard = true;
                            }
                        }
                        _ => {}
                    }
                }
            });
        }
        Err(err) => {
            push_stderr_line(&state.stderr_tail, format!("启动 locus-backend 失败: {err}"));
            if let Ok(mut guard) = state.exited.lock() {
                *guard = true;
            }
        }
    }
}

#[cfg(target_os = "windows")]
fn kill_process_tree(pid: u32) {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let _ = std::process::Command::new("taskkill")
        .args(["/F", "/T", "/PID", &pid.to_string()])
        .creation_flags(CREATE_NO_WINDOW)
        .status();
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .manage(BackendState::default())
        .setup(|app| {
            let state = app.state::<BackendState>();
            spawn_sidecar(app.handle(), &state);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![get_backend_url, backend_request])
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|app_handle, event| {
        if matches!(event, RunEvent::Exit | RunEvent::ExitRequested { .. }) {
            let state = app_handle.state::<BackendState>();
            let child_opt = state.child.lock().ok().and_then(|mut g| g.take());
            if let Some(child) = child_opt {
                #[cfg(target_os = "windows")]
                kill_process_tree(child.pid());
                let _ = child.kill();
            }
        }
    });
}
