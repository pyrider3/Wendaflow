// Finds or downloads Node.js, then runs server.mjs with it.
use crate::Shared;
use sha2::{Digest, Sha256};
use std::fs;
use std::io::{Read, Write};
use std::net::{Ipv4Addr, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};

const RUNTIME: &str = include_str!("../../node-runtime.json");
const SOURCES: [&str; 2] = ["https://nodejs.org/dist", "https://cdn.npmmirror.com/binaries/node"];

pub fn set_state(shared: &Shared, state: serde_json::Value) {
    *shared.boot.lock().unwrap() = state;
}

/// 4318 as in the web version, or any free port when that one is taken (for example by `npm run app`).
pub fn free_port() -> std::io::Result<u16> {
    let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 4318)).or_else(|_| TcpListener::bind((Ipv4Addr::LOCALHOST, 0)))?;
    Ok(listener.local_addr()?.port())
}

fn command(program: impl AsRef<std::ffi::OsStr>) -> Command {
    #[allow(unused_mut)]
    let mut command = Command::new(program);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    command
}

/// Runs a short command and returns its output, or None if it fails or takes too long.
fn output(command: &mut Command, limit: Duration) -> Option<String> {
    let mut child = command.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn().ok()?;
    let mut stdout = child.stdout.take()?;
    let (send, receive) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let mut text = String::new();
        let _ = stdout.read_to_string(&mut text);
        let _ = send.send(text);
    });
    let text = receive.recv_timeout(limit).ok();
    if text.is_none() {
        let _ = child.kill();
    }
    let _ = child.wait();
    text
}

/// Apps opened from Finder or a launcher do not get the PATH set in shell profiles, so agents such as
/// Codex or Claude Code would look uninstalled. Ask the user's shell for it.
pub fn search_path() -> String {
    let current = std::env::var("PATH").unwrap_or_default();
    #[cfg(unix)]
    if let Ok(shell) = std::env::var("SHELL") {
        let script = "printf '\\n__WF__%s__WF__\\n' \"$(printenv PATH)\"";
        if let Some(text) = output(command(shell).args(["-ilc", script]), Duration::from_secs(5)) {
            if let Some(found) = text.split("__WF__").nth(1).filter(|path| !path.is_empty()) {
                return format!("{found}:{current}");
            }
        }
    }
    current
}

fn node_version_ok(node: &Path) -> bool {
    let Some(text) = output(command(node).arg("--version"), Duration::from_secs(10)) else { return false };
    let mut parts = text.trim().trim_start_matches('v').split('.').map(|part| part.parse::<u32>().unwrap_or(0));
    let (major, minor) = (parts.next().unwrap_or(0), parts.next().unwrap_or(0));
    major > 22 || (major == 22 && minor >= 19)
}

fn installed_node(path: &str) -> Option<PathBuf> {
    let name = if cfg!(windows) { "node.exe" } else { "node" };
    std::env::split_paths(path).map(|dir| dir.join(name)).filter(|node| node.is_file()).find(|node| node_version_ok(node))
}

/// The private copy in the data folder, downloaded once from nodejs.org (or its npmmirror copy) and
/// checked against the SHA-256 built into this program.
fn private_node(data: &Path, shared: &Shared) -> Result<PathBuf, String> {
    let runtime: serde_json::Value = serde_json::from_str(RUNTIME).unwrap();
    let version = runtime["version"].as_str().unwrap();
    let (os, extension) = if cfg!(windows) { ("win", "zip") } else if cfg!(target_os = "macos") { ("darwin", "tar.xz") } else { ("linux", "tar.xz") };
    let arch = if cfg!(target_arch = "aarch64") { "arm64" } else { "x64" };
    let home = data.join("node").join(format!("v{version}-{arch}"));
    let node = if cfg!(windows) { home.join("node.exe") } else { home.join("bin").join("node") };
    if node.is_file() && node_version_ok(&node) {
        return Ok(node);
    }

    let file = format!("node-v{version}-{os}-{arch}.{extension}");
    let expected = runtime["sha256"][format!("{os}-{arch}.{extension}")].as_str().ok_or("No Node.js build for this computer")?;
    let work = data.join("node").join("download");
    let _ = fs::remove_dir_all(&work);
    fs::create_dir_all(&work).map_err(|error| error.to_string())?;
    let archive = work.join(&file);
    let mut problem = String::new();
    let mut verified = false;
    for source in SOURCES {
        match download(&format!("{source}/v{version}/{file}"), &archive, shared) {
            Ok(()) if sha256(&archive).as_deref() == Ok(expected) => { verified = true; break }
            Ok(()) => problem = "校验失败 · checksum mismatch".into(),
            Err(error) => problem = error,
        }
    }
    if !verified {
        return Err(format!("Node.js 下载失败，请检查网络后重试。\nCould not download Node.js. ({problem})"));
    }

    set_state(shared, serde_json::json!({ "stage": "starting" }));
    let unpacked = work.join("unpacked");
    fs::create_dir_all(&unpacked).map_err(|error| error.to_string())?;
    // Windows ships bsdtar as tar.exe, which also reads zip; name it in full so that a GNU tar on PATH is not used.
    let tar = if cfg!(windows) { PathBuf::from(std::env::var("SystemRoot").unwrap_or("C:\\Windows".into())).join("System32").join("tar.exe") } else { "tar".into() };
    let status = command(tar).arg("-xf").arg(&archive).arg("-C").arg(&unpacked).args(["--strip-components", "1"]).status().map_err(|error| format!("tar: {error}"))?;
    if !status.success() {
        return Err("Node.js 解压失败 · could not unpack Node.js".into());
    }
    let _ = fs::remove_dir_all(&home);
    fs::rename(&unpacked, &home).map_err(|error| error.to_string())?;
    let _ = fs::remove_dir_all(&work);
    if node_version_ok(&node) { Ok(node) } else { Err("下载的 Node.js 无法运行 · the downloaded Node.js does not run".into()) }
}

fn download(url: &str, target: &Path, shared: &Shared) -> Result<(), String> {
    // Every supported system includes curl; it gives up on a stalled connection so the mirror gets its turn.
    let mut child = command("curl")
        .args(["-fL", "--silent", "--show-error", "--connect-timeout", "10", "--speed-limit", "20000", "--speed-time", "15", "-o"])
        .arg(target).arg(url).stdin(Stdio::null()).stderr(Stdio::piped()).spawn().map_err(|error| format!("curl: {error}"))?;
    let status = loop {
        let done = fs::metadata(target).map(|data| data.len()).unwrap_or(0);
        set_state(shared, serde_json::json!({ "stage": "download", "done": done, "total": 33_000_000u64.max(done) }));
        if let Some(status) = child.try_wait().map_err(|error| error.to_string())? { break status }
        std::thread::sleep(Duration::from_millis(150));
    };
    if status.success() { return Ok(()) }
    let mut message = String::new();
    if let Some(mut stderr) = child.stderr.take() { let _ = stderr.read_to_string(&mut message); }
    Err(message.trim().to_string())
}

fn sha256(file: &Path) -> Result<String, String> {
    let mut hash = Sha256::new();
    std::io::copy(&mut fs::File::open(file).map_err(|error| error.to_string())?, &mut hash).map_err(|error| error.to_string())?;
    Ok(hash.finalize().iter().map(|byte| format!("{byte:02x}")).collect())
}

fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    if let Some(dir) = std::env::var_os("WENDAFLOW_USER_DATA_DIR") {
        return Ok(dir.into());
    }
    // Canvases of the earlier desktop version live in Documents/Wonderful; keep using them there.
    if let Ok(earlier) = app.path().document_dir().map(|dir| dir.join("Wonderful")) {
        if earlier.join("data").join("canvases").is_dir() {
            return Ok(earlier);
        }
    }
    if cfg!(target_os = "linux") { app.path().app_data_dir() } else { app.path().data_dir().map(|dir| dir.join("Wendaflow")) }.map_err(|error| error.to_string())
}

/// The backend files: next to the program's lib folder (deb, rpm, the portable archive), else Tauri's own place.
fn app_files(app: &AppHandle) -> Result<PathBuf, String> {
    let mut places = Vec::new();
    if cfg!(target_os = "linux") {
        if let Some(prefix) = std::env::current_exe().ok().and_then(|exe| exe.canonicalize().ok()).and_then(|exe| Some(exe.parent()?.parent()?.to_path_buf())) {
            places.push(prefix.join("lib").join("Wendaflow").join("app"));
        }
    }
    if let Ok(dir) = app.path().resource_dir() { places.push(dir.join("app")) }
    let found = places.into_iter().find(|dir| dir.join("server.mjs").is_file()).ok_or("安装不完整，请重新安装 · files are missing, please reinstall")?;
    // Windows hands out \\?\ paths, which Node.js cannot run a script from.
    Ok(found.to_str().and_then(|path| path.strip_prefix(r"\\?\")).map(PathBuf::from).unwrap_or(found))
}

pub fn start(app: &AppHandle, shared: &Shared, port: u16, browser: Option<&crate::browser::Browser>) -> Result<(), String> {
    stop(shared);
    let data = data_dir(app)?;
    fs::create_dir_all(&data).map_err(|error| error.to_string())?;
    let files = app_files(app)?;
    let mut path = search_path();
    let system_node = if std::env::var_os("WENDAFLOW_PRIVATE_NODE").is_some() { None } else { installed_node(&path) };
    let node = match system_node {
        Some(node) => node,
        None => {
            let node = private_node(&data, shared)?;
            // Last on PATH: npm is there for Pi packages, and the user's own tools still win.
            path = format!("{path}{}{}", if cfg!(windows) { ";" } else { ":" }, node.parent().unwrap().display());
            node
        }
    };
    let log_file = data.join("backend.log");
    let log = fs::File::create(&log_file).map_err(|error| error.to_string())?;
    let mut server = command(&node);
    if let Some(browser) = browser {
        server
            .env("WENDAFLOW_BROWSER", &browser.program)
            .env("WENDAFLOW_BROWSER_DIR", &browser.dir)
            .env("WENDAFLOW_UI", files.with_file_name("ui"));
    }
    let child = server
        .arg(files.join("server.mjs"))
        .current_dir(&data)
        .env("PATH", path)
        .env("WENDAFLOW_DESKTOP", "1")
        .env("WONDERFUL_PORT", port.to_string())
        .env("WONDERFUL_DATA_DIR", &data)
        .stdin(Stdio::piped())
        .stdout(log.try_clone().map_err(|error| error.to_string())?)
        .stderr(log)
        .spawn()
        .map_err(|error| format!("Node.js: {error}"))?;
    *shared.child.lock().unwrap() = Some(child);

    let began = Instant::now();
    loop {
        let ended = !matches!(shared.child.lock().unwrap().as_mut().map(|child| child.try_wait()), Some(Ok(None)));
        if ended || began.elapsed() > Duration::from_secs(40) {
            stop(shared);
            let text = fs::read_to_string(&log_file).unwrap_or_default();
            let lines: Vec<_> = text.lines().filter(|line| !line.trim().is_empty()).collect();
            return Err(format!("本地服务没有启动 · the local service did not start\n{}", lines[lines.len().saturating_sub(6)..].join("\n")));
        }
        if healthy(port) { return Ok(()) }
        std::thread::sleep(Duration::from_millis(80));
    }
}

fn healthy(port: u16) -> bool {
    get(port, "/health").is_some()
}

/// The answer to a GET request to the backend, or None if it did not succeed.
pub fn get(port: u16, path: &str) -> Option<String> {
    let mut stream = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).ok()?;
    let _ = stream.set_read_timeout(Some(Duration::from_secs(2)));
    let request = format!("GET {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n");
    let mut answer = String::new();
    let done = stream.write_all(request.as_bytes()).is_ok() && stream.read_to_string(&mut answer).is_ok() && answer.starts_with("HTTP/1.1 200");
    done.then_some(answer)
}

pub fn stop(shared: &Shared) {
    let Some(mut child) = shared.child.lock().unwrap().take() else { return };
    drop(child.stdin.take()); // server.mjs cleans up and ends when this closes
    let began = Instant::now();
    while began.elapsed() < Duration::from_secs(2) {
        if !matches!(child.try_wait(), Ok(None)) { return }
        std::thread::sleep(Duration::from_millis(40));
    }
    let _ = child.kill();
    let _ = child.wait();
}
