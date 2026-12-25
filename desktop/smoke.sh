#!/usr/bin/env bash
# Installs the built package on this (CI) computer, opens the app with an empty data folder and no
# usable Node.js, and checks that the page and the backend work in the system's web view.
set -euo pipefail
cd "$(dirname "$0")/.."
work="$(mktemp -d)"
if [ "${RUNNER_OS:-}" = Windows ]; then work="$(cygpath -m "$work")"; fi
export WENDAFLOW_SMOKE="$work/report.json" WENDAFLOW_USER_DATA_DIR="$work/data" WENDAFLOW_AGENT_FILE="$work/agent.json" WENDAFLOW_PRIVATE_NODE=1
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
kill "$pid" 2>/dev/null || true
cat "$work/data/backend.log" || true
cat "$WENDAFLOW_SMOKE"
node -e '
const r = JSON.parse(require("fs").readFileSync(process.env.WENDAFLOW_SMOKE, "utf8"));
const checks = { page: r.buttons > 3, backend: r.health?.body?.ok === true, canvases: Array.isArray(r.canvases?.body?.canvases), pi: r.agents?.body?.pi?.installed === true };
console.log(checks);
process.exit(Object.values(checks).every(Boolean) ? 0 : 1);
'
