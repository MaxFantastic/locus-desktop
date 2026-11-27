use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{Manager, RunEvent};
use tauri_plugin_shell::process::{CommandChild, CommandEvent};
use tauri_plugin_shell::ShellExt;

#[derive(Default)]
struct BackendState {
    url: Arc<Mutex<Option<String>>>,
    child: Arc<Mutex<Option<CommandChild>>>,
}

#[tauri::command]
async fn get_backend_url(state: tauri::State<'_, BackendState>) -> Result<String, String> {
    if let Ok(env_url) = std::env::var("LOCUS_DEV_BACKEND") {
        if !env_url.trim().is_empty() {
            return Ok(env_url);
        }
    }

    let deadline = Instant::now() + Duration::from_secs(10);
    loop {
        if let Ok(guard) = state.url.lock() {
            if let Some(url) = guard.clone() {
                return Ok(url);
            }
        }
        if Instant::now() >= deadline {
            return Ok("http://127.0.0.1:18923".to_string());
        }
        std::thread::sleep(Duration::from_millis(80));
    }
}

fn spawn_sidecar(app: &tauri::AppHandle, state: &BackendState) {
    if let Ok(env_url) = std::env::var("LOCUS_DEV_BACKEND") {
        if !env_url.trim().is_empty() {
            if let Ok(mut guard) = state.url.lock() {
                *guard = Some(env_url);
            }
            return;
        }
    }

    let cmd = match app.shell().sidecar("locus-backend") {
        Ok(c) => c.args(["--port", "0"]),
        Err(err) => {
            eprintln!("Sidecar unavailable ({err}), using fallback dev port 18923");
            if let Ok(mut guard) = state.url.lock() {
                *guard = Some("http://127.0.0.1:18923".to_string());
            }
            return;
        }
    };

    match cmd.spawn() {
        Ok((mut rx, child)) => {
            if let Ok(mut guard) = state.child.lock() {
                *guard = Some(child);
            }
            let url_slot = Arc::clone(&state.url);
            tauri::async_runtime::spawn(async move {
                while let Some(event) = rx.recv().await {
                    if let CommandEvent::Stdout(line_bytes) = event {
                        let line = String::from_utf8_lossy(&line_bytes);
                        for part in line.lines() {
                            if let Some(port_str) = part.strip_prefix("LOCUS_BACKEND_READY:") {
                                let port = port_str.trim();
                                if let Ok(mut guard) = url_slot.lock() {
                                    *guard = Some(format!("http://127.0.0.1:{port}"));
                                }
                            }
                        }
                    }
                }
            });
        }
        Err(err) => {
            eprintln!("Failed to spawn locus-backend sidecar: {err}");
            if let Ok(mut guard) = state.url.lock() {
                *guard = Some("http://127.0.0.1:18923".to_string());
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
        .invoke_handler(tauri::generate_handler![get_backend_url])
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
