#!/usr/bin/env bash
# Installs the built package on this (CI) computer, opens the app with an empty data folder and no
# usable Node.js, and checks that the page and the backend work in the system's web view.
set -euo pipefail
cd "$(dirname "$0")/.."
work="$(mktemp -d)"
if [ "${RUNNER_OS:-}" = Windows ]; then work="$(cygpath -m "$work")"; fi
export WENDAFLOW_SMOKE="$work/report.json" WENDAFLOW_USER_DATA_DIR="$work/data" WENDAFLOW_AGENT_FILE="$work/agent.json" WENDAFLOW_PRIVATE_NODE=1
# Stay open after the report, so that the window itself can be photographed (its title bar is ours).
export WENDAFLOW_SMOKE_STAY=1
case "${RUNNER_OS:-Linux}" in
  Linux)
    sudo apt-get install -y ./release/desktop/*.deb
    run=(xvfb-run -a wendaflow) ;;
  Windows)
    MSYS2_ARG_CONV_EXCL='*' ./release/desktop/*-setup.exe /S
    run=("$LOCALAPPDATA/Wendaflow/wendaflow.exe") ;;
  macOS)
    mount="$(hdiutil attach -nobrowse release/desktop/*.dmg | grep -o '/Volumes/.*' | tail -1)"
    cp -R "$mount/Wendaflow.app" /Applications/
    hdiutil detach "$mount"
    codesign --verify --deep --strict /Applications/Wendaflow.app
    lipo -archs /Applications/Wendaflow.app/Contents/MacOS/wendaflow | tee "$work/archs"
    grep -q x86_64 "$work/archs"; grep -q arm64 "$work/archs"
    run=(/Applications/Wendaflow.app/Contents/MacOS/wendaflow) ;;
esac
"${run[@]}" & pid=$!
for _ in $(seq 180); do [ -s "$WENDAFLOW_SMOKE" ] && break; sleep 1; done
mkdir -p release/shots
case "${RUNNER_OS:-Linux}" in
  macOS) screencapture -x release/shots/mac.png || true ;;
  Windows) powershell -NoProfile -Command 'Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[Windows.Forms.Screen]::PrimaryScreen.Bounds; $i=New-Object Drawing.Bitmap $b.Width,$b.Height; [Drawing.Graphics]::FromImage($i).CopyFromScreen(0,0,0,0,$i.Size); $i.Save("release/shots/windows.png")' || true ;;
esac
kill "$pid" 2>/dev/null || true
if [ "${RUNNER_OS:-}" = Windows ]; then taskkill //IM wendaflow.exe //F || true; fi
cat "$work/data/backend.log" || true
cat "$WENDAFLOW_SMOKE"
node -e '
const r = JSON.parse(require("fs").readFileSync(process.env.WENDAFLOW_SMOKE, "utf8"));
const checks = { window: !!r.window?.state && (r.window.kind === "mac" || (r.window.kind === "frameless" && r.window.buttons)), page: r.buttons > 3, backend: r.health?.body?.ok === true, canvases: Array.isArray(r.canvases?.body?.canvases), pi: r.agents?.body?.pi?.installed === true };
console.log(checks);
process.exit(Object.values(checks).every(Boolean) ? 0 : 1);
'
# On Linux the app prefers an installed Chrome; check that window too, with the data the first run left behind.
if [ "${RUNNER_OS:-Linux}" = Linux ] && command -v google-chrome-stable >/dev/null; then
  # Ending xvfb-run leaves the first app running, and a second start would only be passed on to it.
  pkill -x wendaflow || true
  for _ in $(seq 20); do pgrep -x wendaflow >/dev/null || break; sleep 0.5; done
  ! pgrep -x wendaflow
  env -u WENDAFLOW_SMOKE -u WENDAFLOW_SMOKE_STAY xvfb-run -a wendaflow & pid=$!
  opened=no
  for _ in $(seq 60); do
    port="$(cat "$HOME/.local/share/xyz.qnjyxh.wendaflow/browser/port" 2>/dev/null || true)"
    if [ -n "$port" ] && curl -s "http://127.0.0.1:$port/desktop/status" | grep -q true; then opened=yes; break; fi
    sleep 1
  done
  google-chrome-stable --version; pgrep -af "wendaflow/browser/profile" | head -2 | cut -c1-300 || true
  ls -la "$HOME/.local/share/xyz.qnjyxh.wendaflow/browser" || true
  pkill -x wendaflow || true
  kill "$pid" 2>/dev/null || true
  cat "$work/data/backend.log" || true
  echo "Chrome window opened: $opened"; [ "$opened" = yes ]
fi
