// The Wendaflow desktop app: a window on the system's own web view plus the Node.js backend (server.mjs).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod backend;
mod browser;

use std::sync::{atomic::{AtomicBool, Ordering}, Arc, Mutex};
use std::time::Duration;
use tauri::{ipc, AppHandle, Manager, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons};
use tauri_plugin_opener::OpenerExt;

#[derive(Default)]
pub struct Shared {
    pub boot: Mutex<serde_json::Value>,
    pub child: Mutex<Option<std::process::Child>>,
    starting: AtomicBool,
    close_answered: AtomicBool,
    /// The window is a Chrome window, so the program has none of its own to keep it running.
    pub in_browser: AtomicBool,
}
type Shell<'a> = State<'a, Arc<Shared>>;

struct Port(u16);

#[tauri::command]
fn boot_state(shared: Shell) -> serde_json::Value {
    shared.boot.lock().unwrap().clone()
}

#[tauri::command]
fn start(app: AppHandle) {
    let shared = app.state::<Arc<Shared>>().inner().clone();
    if shared.starting.swap(true, Ordering::SeqCst) {
        return;
    }
    backend::set_state(&shared, serde_json::json!({ "stage": "starting" }));
    std::thread::spawn(move || {
        let port = app.state::<Port>().0;
        let state = match backend::start(&app, &shared, port, None) {
            Ok(()) => serde_json::json!({ "stage": "ready" }),
            Err(error) => serde_json::json!({ "stage": "failed", "error": error }),
        };
        if std::env::var_os("WENDAFLOW_SMOKE").is_some() {
            eprintln!("boot: {state}");
        }
        backend::set_state(&shared, state);
        shared.starting.store(false, Ordering::SeqCst);
    });
}

#[tauri::command]
fn open_external(app: AppHandle, url: String) -> Result<(), String> {
    let lower = url.to_ascii_lowercase();
    if !["http://", "https://", "mailto:"].iter().any(|scheme| lower.starts_with(scheme)) {
        return Err("Only web and mail links can be opened".into());
    }
    app.opener().open_url(url, None::<&str>).map_err(|error| error.to_string())
}

#[tauri::command]
async fn save_file(app: AppHandle, request: ipc::Request<'_>) -> Result<bool, String> {
    let ipc::InvokeBody::Raw(bytes) = request.body() else { return Err("Expected file contents".into()) };
    let name = request.headers().get("x-name").and_then(|value| value.to_str().ok()).unwrap_or("wendaflow");
    let name = percent_encoding::percent_decode_str(name).decode_utf8_lossy().replace(['/', '\\', ':', '*', '?', '"', '<', '>', '|'], "_");
    let Some(target) = app.dialog().file().set_file_name(name).blocking_save_file() else { return Ok(false) };
    let target = target.into_path().map_err(|error| error.to_string())?;
    std::fs::write(target, bytes).map_err(|error| error.to_string())?;
    Ok(true)
}

#[tauri::command]
fn close_answer(app: AppHandle, shared: Shell, unsaved: bool) {
    shared.close_answered.store(true, Ordering::SeqCst);
    if !unsaved {
        app.exit(0);
        return;
    }
    let handle = app.clone();
    app.dialog()
        .message("有画布还没有保存，确定要关闭吗？\nSome canvases are not saved. Close anyway?")
        .title("Wendaflow")
        .buttons(MessageDialogButtons::OkCancelCustom("关闭 · Close".into(), "取消 · Cancel".into()))
        .show(move |close| if close { handle.exit(0) });
}

#[tauri::command]
fn window_action(window: WebviewWindow, action: String) -> tauri::Result<()> {
    match action.as_str() {
        "drag" => window.start_dragging(),
        "minimize" => window.minimize(),
        "zoom" if window.is_maximized()? => window.unmaximize(),
        "zoom" => window.maximize(),
        // Goes through CloseRequested, which asks about unsaved canvases.
        "close" => window.close(),
        _ => Ok(()),
    }
}

#[tauri::command]
fn window_state(window: WebviewWindow) -> tauri::Result<&'static str> {
    Ok(if window.is_fullscreen()? { "fullscreen" } else if window.is_maximized()? { "maximized" } else { "normal" })
}

#[tauri::command]
fn smoke_report(app: AppHandle, report: String) {
    if let Some(file) = std::env::var_os("WENDAFLOW_SMOKE") {
        let _ = std::fs::write(file, report);
        if std::env::var_os("WENDAFLOW_SMOKE_STAY").is_none() {
            app.exit(0);
        }
    }
}

fn main() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if app.state::<Arc<Shared>>().in_browser.load(Ordering::SeqCst) {
                browser::focus(app.state::<Arc<Shared>>().inner());
            } else if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(Arc::new(Shared::default()))
        .invoke_handler(tauri::generate_handler![boot_state, start, open_external, save_file, close_answer, window_action, window_state, browser::export_storage, smoke_report])
        .setup(|app| {
            let browser = browser::find(app.handle());
            let port = match &browser { Some(browser) => browser.port, None => backend::free_port()? };
            app.manage(Port(port));
            let mut script = format!("window.__WENDAFLOW_PROXY__ = 'http://127.0.0.1:{port}';\n{}", include_str!("page.js"));
            if std::env::var_os("WENDAFLOW_SMOKE").is_some() {
                script.push_str(include_str!("smoke.js"));
            }
            if let Some(browser) = &browser {
                if browser.must_import() {
                    script.push_str(include_str!("export.js"));
                }
            } else {
                start(app.handle().clone());
            }
            // The window buttons are part of the page, so the window must not open larger than the screen.
            let (width, height) = app.primary_monitor().ok().flatten().map_or((1440.0, 920.0), |monitor| {
                let free = monitor.work_area().size.to_logical::<f64>(monitor.scale_factor());
                ((free.width * 0.94).clamp(760.0, 1440.0), (free.height * 0.92).clamp(560.0, 920.0))
            });
            let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("boot.html".into()))
                .title("Wendaflow")
                .visible(browser.is_none())
                .inner_size(width, height)
                .min_inner_size(760.0, 560.0)
                .center()
                // Files dropped on the canvas are handled by the page itself.
                .disable_drag_drop_handler()
                .initialization_script(script);
            // No system title bar (see page.js). macOS keeps its own three buttons, centred on the app's top bar.
            #[cfg(target_os = "macos")]
            let window = window
                .title_bar_style(tauri::TitleBarStyle::Overlay)
                .hidden_title(true)
                .traffic_light_position(tauri::LogicalPosition::new(20.0, 35.0));
            #[cfg(not(target_os = "macos"))]
            let window = window.decorations(false).shadow(true);
            let window = window.build()?;
            if let Some(browser) = browser {
                browser::run(app.handle().clone(), browser);
            }
            let handle = app.handle().clone();
            window.on_window_event(move |event| {
                let WindowEvent::CloseRequested { api, .. } = event else { return };
                api.prevent_close();
                let shared = handle.state::<Arc<Shared>>().inner().clone();
                shared.close_answered.store(false, Ordering::SeqCst);
                let asked = handle
                    .get_webview_window("main")
                    .is_some_and(|window| window.eval("window.__WENDAFLOW_CLOSING__()").is_ok());
                let app = handle.clone();
                std::thread::spawn(move || {
                    // A page that no longer answers must not keep the window open.
                    std::thread::sleep(Duration::from_millis(if asked { 2000 } else { 0 }));
                    if !shared.close_answered.load(Ordering::SeqCst) {
                        app.exit(0);
                    }
                });
            });
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Wendaflow could not start");
    app.run(|app, event| match event {
        // Closing the program's own (start-up) window does not end it while the Chrome window is open.
        tauri::RunEvent::ExitRequested { code: None, api, .. } if app.state::<Arc<Shared>>().in_browser.load(Ordering::SeqCst) => api.prevent_exit(),
        tauri::RunEvent::Exit => backend::stop(app.state::<Arc<Shared>>().inner()),
        _ => {}
    });
}
