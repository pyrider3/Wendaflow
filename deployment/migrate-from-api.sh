#!/usr/bin/env bash
# One-time move from the old host (api.qnjyxh.xyz and the old website) to wendaflow.qnjyxh.xyz.
# OLD_HOST, DEPLOY_HOST and DEPLOY_PORT come from deployment/.env.deploy (not committed) or the environment.
# Copies the live website (app links rewritten to /app/) and a consistent snapshot of the personal
# cloud database. Nothing on the old host is changed or stopped.
set -euo pipefail
[ -f "$(dirname "$0")/.env.deploy" ] && . "$(dirname "$0")/.env.deploy"
OLD="${OLD_HOST:?set OLD_HOST}"
NEW="${DEPLOY_HOST:?set DEPLOY_HOST}"
NEW_PORT="${DEPLOY_PORT:-22}"
OLD_NODE="${OLD_NODE:-/usr/local/lib/elite/node}"
STAMP="$(date +%Y%m%d-%H%M%S)"
SNAP="$(mktemp)"
trap 'rm -f "$SNAP"' EXIT

echo "==> website"
ssh "$OLD" 'tar czf - -C "$(readlink -f /var/www/wendaflow-site/current)" .' \
  | ssh -p "$NEW_PORT" "$NEW" "set -e; d=/var/www/wendaflow-site/releases/$STAMP; mkdir -p \$d; tar xzf - -C \$d
    grep -rl 'https://api.qnjyxh.xyz' \$d --include='*.html' --include='*.js' | xargs -r sed -i 's#https://api.qnjyxh.xyz/\\?#/app/#g'
    chown -R root:root \$d; ln -sfn \$d /var/www/wendaflow-site/current.new && mv -T /var/www/wendaflow-site/current.new /var/www/wendaflow-site/current
    grep -c '/app/' \$d/index.html | sed 's/^/app links: /'"

echo "==> personal cloud database (online snapshot, old service keeps running)"
ssh "$OLD" "set -e; rm -f /tmp/wendaflow-cloud-move.sqlite; sudo -u wendaflow $OLD_NODE -e '
  const {DatabaseSync,backup}=require(\"node:sqlite\");
  const db=new DatabaseSync(\"/var/lib/wendaflow/cloud/personal.sqlite\",{readOnly:true});
  backup(db,\"/tmp/wendaflow-cloud-move.sqlite\").then(()=>console.error(\"snapshot ok\"));'
  cat /tmp/wendaflow-cloud-move.sqlite; rm -f /tmp/wendaflow-cloud-move.sqlite" > "$SNAP"
# The snapshot travels through this machine; keep it private and remove it afterwards.
chmod 600 "$SNAP"
[ "$(head -c 15 "$SNAP")" = "SQLite format 3" ] || { echo "snapshot is not a SQLite file"; rm -f "$SNAP"; exit 1; }
ssh -p "$NEW_PORT" "$NEW" "set -e
  systemctl stop wendaflow-public.service 2>/dev/null || true
  d=/var/lib/wendaflow/cloud; install -d -o wendaflow -g wendaflow -m 0700 \$d
  if [ -f \$d/personal.sqlite ]; then mkdir -p /var/lib/wendaflow/cloud-before-move-$STAMP; mv \$d/personal.sqlite* /var/lib/wendaflow/cloud-before-move-$STAMP/; fi
  cat > \$d/personal.sqlite; chown wendaflow:wendaflow \$d/personal.sqlite; chmod 600 \$d/personal.sqlite
  systemctl start wendaflow-public.service 2>/dev/null || true" < "$SNAP"
rm -f "$SNAP"
echo "moved; old host untouched"
