// Linux only: shows the app in the Chrome-family browser that is already installed, which moves the canvas far
// more smoothly than WebKitGTK. server.mjs opens and controls that window (src/desktop-browser.mjs). Without such
// a browser, or if it does not start, the program's own window is used as on the other systems.
use crate::{backend, Shared};
use std::fs;
use std::io::Write;
use std::net::{Ipv4Addr, TcpListener};
use std::path::{Path, PathBuf};
use std::sync::{atomic::Ordering, Arc};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};

pub struct Browser {
    pub program: PathBuf,
    /// The browser profile and what belongs to it.
    pub dir: PathBuf,
    pub port: u16,
}

const NAMES: [&str; 11] = [
    "google-chrome-stable", "google-chrome", "chromium", "chromium-browser", "ungoogled-chromium", "brave-browser", "brave",
    "microsoft-edge-stable", "microsoft-edge", "vivaldi-stable", "vivaldi",
];
const FAILED: i32 = 77;

/// None when the system web view should be used: on other systems, by choice (WENDAFLOW_WEBVIEW=1), or for want of a browser.
pub fn find(app: &AppHandle) -> Option<Browser> {
    if !cfg!(target_os = "linux") || std::env::var_os("WENDAFLOW_WEBVIEW").is_some() || std::env::var_os("WENDAFLOW_SMOKE").is_some() {
        return None;
    }
    let path = std::env::var_os("PATH")?;
    let program = NAMES.iter().flat_map(|name| std::env::split_paths(&path).map(move |dir| dir.join(name))).find(|file| usable(file))?;
    let dir = app.path().app_data_dir().ok()?.join("browser");
    fs::create_dir_all(&dir).ok()?;
    let port = fixed_port(&dir.join("port"))?;
    Some(Browser { program, dir, port })
}

/// Snap browsers cannot use a profile in a hidden folder.
fn usable(file: &Path) -> bool {
    let Ok(real) = file.canonicalize() else { return false };
    if !real.is_file() || real.starts_with("/snap") || real.ends_with("snap") { return false }
    // Ubuntu's chromium-browser is a script that starts the snap.
    fs::metadata(&real).is_ok_and(|info| info.len() > 65536) || !fs::read_to_string(&real).is_ok_and(|text| text.contains("/snap/"))
}

/// The browser stores data per address, port included, so the port must be the same every time.
fn fixed_port(file: &Path) -> Option<u16> {
    let free = |port| TcpListener::bind((Ipv4Addr::LOCALHOST, port)).and_then(|listener| listener.local_addr()).map(|address| address.port()).ok();
    if let Some(port) = fs::read_to_string(file).ok().and_then(|text| text.trim().parse().ok()) {
        return free(port);
    }
    let port = (43180..43200).find_map(free)?;
    fs::write(file, port.to_string()).ok()?;
    Some(port)
}

impl Browser {
    /// Settings and canvases of an earlier version that used the system web view are still to be brought over.
    pub fn must_import(&self) -> bool {
        let used = self.dir.parent().is_some_and(|data| data.join("localstorage").is_dir() || data.join("databases").is_dir());
        used && !self.dir.join("moved").exists()
    }
}

/// Called by export.js in the start-up window. The file is removed once the browser has read it.
#[tauri::command]
pub fn export_storage(app: AppHandle, data: String) -> Result<(), String> {
    let dir = app.path().app_data_dir().map_err(|error| error.to_string())?.join("browser");
    let mut options = fs::OpenOptions::new();
    options.write(true).create(true).truncate(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    options.open(dir.join("import.json")).and_then(|mut file| file.write_all(data.as_bytes())).map_err(|error| error.to_string())?;
    fs::write(dir.join("moved"), "").map_err(|error| error.to_string())
}

pub fn focus(shared: &Shared) {
    if let Some(stdin) = shared.child.lock().unwrap().as_mut().and_then(|child| child.stdin.as_mut()) {
        let _ = stdin.write_all(b"focus\n");
    }
}

pub fn run(app: AppHandle, browser: Browser) {
    let shared = app.state::<Arc<Shared>>().inner().clone();
    shared.in_browser.store(true, Ordering::SeqCst);
    backend::set_state(&shared, serde_json::json!({ "stage": "starting" }));
    std::thread::spawn(move || {
        let window = app.get_webview_window("main");
        // The start-up window only shows itself when there is something to wait for.
        let (watched, waiting) = (window.clone(), shared.clone());
        std::thread::spawn(move || loop {
            std::thread::sleep(Duration::from_millis(200));
            let stage = waiting.boot.lock().unwrap()["stage"].as_str().unwrap_or_default().to_owned();
            if stage == "download" || stage == "failed" {
                if let Some(window) = &watched { let _ = window.show(); }
            }
            if stage != "starting" && stage != "download" { return }
        });
        let began = Instant::now();
        while browser.must_import() && began.elapsed() < Duration::from_secs(12) {
            std::thread::sleep(Duration::from_millis(50));
        }
        if let Err(error) = backend::start(&app, &shared, browser.port, Some(&browser)) {
            backend::set_state(&shared, serde_json::json!({ "stage": "failed", "error": error }));
            shared.in_browser.store(false, Ordering::SeqCst);
            return;
        }
        let began = Instant::now();
        let mut open = false;
        loop {
            let ended = match shared.child.lock().unwrap().as_mut().map(|child| child.try_wait()) {
                Some(Ok(None)) => None,
                Some(Ok(Some(status))) => Some(status.code().unwrap_or(0)),
                _ => Some(0),
            };
            if ended == Some(FAILED) || (!open && began.elapsed() > Duration::from_secs(25)) { break }
            if ended.is_some() {
                app.exit(0);
                return;
            }
            if !open && backend::get(browser.port, "/desktop/status").is_some_and(|answer| answer.contains("true")) {
                open = true;
                backend::set_state(&shared, serde_json::json!({ "stage": "browser" }));
                if let Some(window) = &window { let _ = window.destroy(); }
            }
            std::thread::sleep(Duration::from_millis(if open { 300 } else { 60 }));
        }
        // The browser did not work out: carry on in the program's own window.
        shared.in_browser.store(false, Ordering::SeqCst);
        backend::stop(&shared);
        if let Some(window) = &window { let _ = window.show(); }
        let state = match backend::start(&app, &shared, browser.port, None) {
            Ok(()) => serde_json::json!({ "stage": "ready" }),
            Err(error) => serde_json::json!({ "stage": "failed", "error": error }),
        };
        backend::set_state(&shared, state);
    });
}
