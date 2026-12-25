#!/usr/bin/env bash
# Wendaflow one-line installer for macOS and Linux:
#
#   curl -fsSL https://wendaflow.qnjyxh.xyz/install.sh | bash
#
# What it does, all inside your home folder (no sudo):
#   1. uses your Node.js if it is 22.19 or newer, otherwise downloads the official
#      Node.js 24 LTS build (checked against nodejs.org's SHA-256 list) for Wendaflow only;
#   2. downloads Wendaflow from GitHub (git clone, or the source archive when git is missing),
#      or updates an existing install;
#   3. installs dependencies with npm ci and adds the `wendaflow-app` command;
#   4. starts Wendaflow at http://localhost:5173/ (skip with WENDAFLOW_NO_START=1).
#
# Options (environment variables):
#   WENDAFLOW_DIR       where to install          (default: ~/Wendaflow)
#   WENDAFLOW_BIN_DIR   where wendaflow-app goes   (default: ~/.local/bin)
#   WENDAFLOW_NO_START  set to 1 to install without starting
set -euo pipefail

# Everything runs inside main, which is called on the last line, so a partly downloaded
# script never runs and nothing below can read the rest of the script from the pipe.
main() {
  REPO="https://github.com/pyrider3/Wendaflow.git"
  ARCHIVE="https://codeload.github.com/pyrider3/Wendaflow/tar.gz/refs/heads/main"
  DIR="${WENDAFLOW_DIR:-$HOME/Wendaflow}"
  BIN_DIR="${WENDAFLOW_BIN_DIR:-$HOME/.local/bin}"
  NODE_HOME="${XDG_DATA_HOME:-$HOME/.local/share}/wendaflow/node"

  say "安装 Wendaflow 到 $DIR"
  need curl
  need tar

  setup_node
  fetch_source
  say "安装依赖（npm ci，第一次大约需要一两分钟）"
  (cd "$DIR" && npm ci --no-audit --no-fund --update-notifier=false --loglevel=error </dev/null)
  write_launcher

  printf '\n\033[1m装好了。\033[0m\n'
  printf '  以后启动：  %s\n' "$LAUNCH_HINT"
  printf '  然后打开：  http://localhost:5173/\n'
  printf '  更新：      重新运行这一行安装命令\n\n'

  if [ "${WENDAFLOW_NO_START:-}" = 1 ]; then return; fi
  say "正在启动（按 Ctrl+C 停止）"
  cd "$DIR"
  exec npm run app </dev/null
}

say() { printf '\033[36m==>\033[0m %s\n' "$*"; }
die() { printf '\033[31m错误：\033[0m%s\n' "$*" >&2; exit 1; }
need() { command -v "$1" >/dev/null 2>&1 || die "需要先安装 $1。"; }

node_ok() {
  # Wendaflow needs Node.js 22.19 or newer.
  "$1" -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=19)?0:1)' >/dev/null 2>&1
}

setup_node() {
  if command -v node >/dev/null 2>&1 && command -v npm >/dev/null 2>&1 && node_ok node; then
    say "使用本机 Node.js $(node -v)"
    NODE_BIN=""
    return
  fi
  if [ -x "$NODE_HOME/bin/node" ] && node_ok "$NODE_HOME/bin/node"; then
    say "使用 Wendaflow 自带的 Node.js $("$NODE_HOME/bin/node" -v)"
  else
    local os arch base tmp file
    case "$(uname -s)" in
      Linux) os=linux ;;
      Darwin) os=darwin ;;
      *) die "不支持的系统 $(uname -s)。Windows 请用 PowerShell 安装命令。" ;;
    esac
    case "$(uname -m)" in
      x86_64 | amd64) arch=x64 ;;
      aarch64 | arm64) arch=arm64 ;;
      *) die "不支持的处理器 $(uname -m)。请先自行安装 Node.js 22.19 或更新版本。" ;;
    esac
    say "没有找到 Node.js 22.19+，下载官方 Node.js 24 LTS（只给 Wendaflow 用）"
    base="https://nodejs.org/dist/latest-v24.x"
    tmp="$(mktemp -d)"
    curl -fsSL "$base/SHASUMS256.txt" -o "$tmp/SHASUMS256.txt"
    file="$(grep -o "node-v24[^ ]*-$os-$arch\.tar\.gz" "$tmp/SHASUMS256.txt" | head -1)"
    [ -n "$file" ] || die "nodejs.org 上没有 $os-$arch 的 Node.js 24。"
    curl -fSL --progress-bar "$base/$file" -o "$tmp/$file"
    (cd "$tmp" && grep " $file\$" SHASUMS256.txt | check_sha256) || die "Node.js 下载校验失败，已停止。"
    rm -rf "$NODE_HOME.new"
    mkdir -p "$NODE_HOME.new"
    tar xzf "$tmp/$file" -C "$NODE_HOME.new" --strip-components=1
    rm -rf "$NODE_HOME"
    mv "$NODE_HOME.new" "$NODE_HOME"
    rm -rf "$tmp"
  fi
  NODE_BIN="$NODE_HOME/bin"
  export PATH="$NODE_BIN:$PATH"
}

check_sha256() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum -c - >/dev/null
  else shasum -a 256 -c - >/dev/null
  fi
}

has_git() { git --version >/dev/null 2>&1; }

fetch_source() {
  if [ -d "$DIR/.git" ]; then
    has_git || die "$DIR 是 git 仓库，但找不到 git。"
    git -C "$DIR" remote get-url origin 2>/dev/null | grep -qi 'pyrider3/Wendaflow' \
      || die "$DIR 已经存在，但不是 Wendaflow。请换一个目录：WENDAFLOW_DIR=其他路径。"
    if [ -n "$(git -C "$DIR" status --porcelain --untracked-files=no)" ]; then
      die "$DIR 里有未提交的修改，为了不覆盖它们已停止。请先提交或撤销这些修改。"
    fi
    say "更新已有的安装"
    git -C "$DIR" pull --ff-only --quiet
  elif [ -f "$DIR/.wendaflow-install" ]; then
    say "更新已有的安装（源码包）"
    download_archive
  elif [ -e "$DIR" ] && [ -n "$(ls -A "$DIR" 2>/dev/null)" ]; then
    die "$DIR 已经存在而且不是空的。请换一个目录：WENDAFLOW_DIR=其他路径。"
  elif has_git; then
    say "从 GitHub 下载源码"
    git clone --depth 1 --quiet "$REPO" "$DIR"
  else
    say "没有 git，改为下载 GitHub 源码包"
    download_archive
  fi
}

download_archive() {
  local tmp
  tmp="$(mktemp -d)"
  curl -fsSL "$ARCHIVE" -o "$tmp/src.tar.gz"
  mkdir -p "$tmp/src"
  tar xzf "$tmp/src.tar.gz" -C "$tmp/src" --strip-components=1
  mkdir -p "$DIR"
  # Copy the new source over the old one without deleting anything: saved canvases live in
  # $DIR/data by default, and node_modules keeps updates fast.
  (cd "$tmp/src" && tar cf - .) | (cd "$DIR" && tar xf -)
  : > "$DIR/.wendaflow-install"
  rm -rf "$tmp"
}

write_launcher() {
  mkdir -p "$BIN_DIR"
  local launcher="$BIN_DIR/wendaflow-app"
  {
    echo '#!/usr/bin/env bash'
    echo '# Starts Wendaflow (front end on http://localhost:5173/, local backend on port 4318).'
    [ -n "$NODE_BIN" ] && printf 'export PATH=%q:"$PATH"\n' "$NODE_BIN"
    printf 'cd %q\n' "$DIR"
    echo 'exec npm run app'
  } > "$launcher"
  chmod 755 "$launcher"
  case ":$PATH:" in
    *":$BIN_DIR:"*) LAUNCH_HINT="wendaflow-app" ;;
    *) LAUNCH_HINT="$launcher" ;;
  esac
}

main "$@"
