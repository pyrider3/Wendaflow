#!/usr/bin/env bash
# Builds and deploys Wendaflow to the single public host wendaflow.qnjyxh.xyz.
#
#   deployment/deploy-wendaflow.sh                 build, upload, install, restart
#   ACME_EMAIL=you@example.com ACME_AGREE=1 …      also allowed to request the first HTTPS certificate
#   DEPLOY_HOST / DEPLOY_PORT                     the server, from deployment/.env.deploy or the environment
#
# Layout on the server: website /var/www/wendaflow-site/current, app /opt/wendaflow/current/public,
# data /var/lib/wendaflow (never inside a release), Node 24 in /usr/local/lib/wendaflow-node.
set -euo pipefail
# Server addresses live in deployment/.env.deploy (not committed), e.g.
#   DEPLOY_HOST=root@203.0.113.10
#   DEPLOY_PORT=22
[ -f "$(dirname "$0")/.env.deploy" ] && . "$(dirname "$0")/.env.deploy"
cd "$(dirname "$0")/.."

HOST="${DEPLOY_HOST:?set DEPLOY_HOST in deployment/.env.deploy}"
PORT="${DEPLOY_PORT:-22}"
DOMAIN="wendaflow.qnjyxh.xyz"
STAMP="$(date +%Y%m%d-%H%M%S)"
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
SSH=(ssh -p "$PORT" -o ServerAliveInterval=20 "$HOST")

echo "==> tests and translations"
npm test >/dev/null
npm run -s audit:i18n >/dev/null

echo "==> public build"
VITE_WENDAFLOW_PUBLIC=1 VITE_WENDAFLOW_PROXY_URL=/api npx vite build --outDir "$STAGE/release/public" --emptyOutDir >/dev/null

echo "==> source archive (AGPL)"
git ls-files -co --exclude-standard | grep -vE '^(promo|skills|\.claude)/|\.(mp4|mov|wdf)$' | while IFS= read -r f; do [ -e "$f" ] && printf '%s\n' "$f"; done > "$STAGE/files.txt"
tar czf "$STAGE/release/public/source.tar.gz" -T "$STAGE/files.txt"

echo "==> backend"
cp -r server.mjs canvas-storage.mjs package.json LICENSE cloud deployment src "$STAGE/release/"
mkdir -p "$STAGE/release/scripts" && cp scripts/install.sh "$STAGE/release/scripts/"
mkdir -p "$STAGE/release/notify"
cp notification-manager/server/server.mjs "$STAGE/release/notify/server.mjs"
cp notification-server/package.json notification-server/package-lock.json "$STAGE/release/notify/"
tar czf "$STAGE/release.tgz" -C "$STAGE/release" .

echo "==> upload $STAMP to $HOST"
"${SSH[@]}" "mkdir -p /opt/wendaflow/releases/$STAMP && tar xzf - -C /opt/wendaflow/releases/$STAMP" < "$STAGE/release.tgz"

echo "==> install"
"${SSH[@]}" STAMP="$STAMP" DOMAIN="$DOMAIN" ACME_EMAIL="${ACME_EMAIL:-}" ACME_AGREE="${ACME_AGREE:-}" bash -s <<'REMOTE'
set -euo pipefail
NODE_DIR=/usr/local/lib/wendaflow-node
REL=/opt/wendaflow/releases/$STAMP
export DEBIAN_FRONTEND=noninteractive

command -v nginx >/dev/null || { apt-get update -qq; apt-get install -y -qq nginx; }
command -v certbot >/dev/null || { apt-get update -qq; apt-get install -y -qq certbot; }

# Node 24 LTS (node:sqlite), checked against the official SHA-256 list.
if ! "$NODE_DIR/bin/node" -v 2>/dev/null | grep -q '^v24\.'; then
  arch=$(uname -m); case "$arch" in x86_64) arch=x64;; aarch64) arch=arm64;; esac
  tmp=$(mktemp -d); base=https://nodejs.org/dist/latest-v24.x
  curl -fsSL "$base/SHASUMS256.txt" -o "$tmp/SHASUMS256.txt"
  file=$(grep -o "node-v24[^ ]*-linux-$arch.tar.xz" "$tmp/SHASUMS256.txt" | head -1)
  curl -fsSL "$base/$file" -o "$tmp/$file"
  (cd "$tmp" && grep " $file\$" SHASUMS256.txt | sha256sum -c -)
  rm -rf "$NODE_DIR.new"; mkdir -p "$NODE_DIR.new"; tar xJf "$tmp/$file" -C "$NODE_DIR.new" --strip-components=1
  rm -rf "$NODE_DIR"; mv "$NODE_DIR.new" "$NODE_DIR"; rm -rf "$tmp"
fi
"$NODE_DIR/bin/node" -v

id wendaflow >/dev/null 2>&1 || useradd --system --home /var/lib/wendaflow --shell /usr/sbin/nologin wendaflow
install -d -o wendaflow -g wendaflow -m 0700 /var/lib/wendaflow /var/lib/wendaflow/cloud /var/lib/wendaflow/notify /var/backups/wendaflow
install -d -m 0755 /var/www/wendaflow-acme /var/www/wendaflow-site/releases
[ -e /var/www/wendaflow-site/current ] || { install -d /var/www/wendaflow-site/releases/placeholder; echo '<!doctype html><meta charset=utf-8><title>Wendaflow</title><a href="/app/">Wendaflow</a>' > /var/www/wendaflow-site/releases/placeholder/index.html; ln -sfn /var/www/wendaflow-site/releases/placeholder /var/www/wendaflow-site/current; }

# Secrets are made once on the server and never leave it in a release.
[ -f /etc/wendaflow-backup.env ] || ( umask 077; echo "WENDAFLOW_BACKUP_KEY=$(openssl rand -hex 32)" > /etc/wendaflow-backup.env; echo "NEW BACKUP KEY in /etc/wendaflow-backup.env: copy it off this server." )
[ -f /etc/wendaflow-notify.env ] || ( umask 077; echo "WENDAFLOW_ADMIN_TOKEN=$(openssl rand -hex 24)" > /etc/wendaflow-notify.env; echo "NEW notification admin token in /etc/wendaflow-notify.env" )

(cd "$REL/notify" && PATH="$NODE_DIR/bin:$PATH" npm ci --omit=dev --no-audit --no-fund --silent)
chown -R root:root "$REL"; chmod -R go-w,go+rX "$REL"
ln -sfn "$REL" /opt/wendaflow/current.new && mv -T /opt/wendaflow/current.new /opt/wendaflow/current

for unit in wendaflow-public.service wendaflow-notify.service wendaflow-cloud-backup.service wendaflow-cloud-backup.timer; do
  install -m 0644 "$REL/deployment/$unit" "/etc/systemd/system/$unit"
done
systemctl daemon-reload

# HTTPS: first a plain-HTTP block so Let's Encrypt can reach the challenge directory.
if [ ! -f "/etc/letsencrypt/live/$DOMAIN/fullchain.pem" ]; then
  # An existing Let's Encrypt account on this server is reused; a new one needs explicit agreement.
  if ls /etc/letsencrypt/accounts/acme-v02.api.letsencrypt.org/directory/*/regr.json >/dev/null 2>&1; then acme_args=();
  elif [ "$ACME_AGREE" = 1 ] && [ -n "$ACME_EMAIL" ]; then acme_args=(--agree-tos -m "$ACME_EMAIL");
  else echo "No certificate for $DOMAIN and no Let's Encrypt account. Re-run with ACME_AGREE=1 ACME_EMAIL=…"; exit 3; fi
  cat > /etc/nginx/sites-available/wendaflow <<EOF
server { listen 80; listen [::]:80; server_name $DOMAIN; location ^~ /.well-known/acme-challenge/ { root /var/www/wendaflow-acme; } location / { return 503; } }
EOF
  ln -sfn /etc/nginx/sites-available/wendaflow /etc/nginx/sites-enabled/wendaflow
  nginx -t && systemctl reload nginx
  certbot certonly --webroot -w /var/www/wendaflow-acme -d "$DOMAIN" --non-interactive "${acme_args[@]}" --deploy-hook "systemctl reload nginx"
fi
install -m 0644 "$REL/deployment/nginx.conf.example" /etc/nginx/sites-available/wendaflow
ln -sfn /etc/nginx/sites-available/wendaflow /etc/nginx/sites-enabled/wendaflow
nginx -t

systemctl enable --now wendaflow-cloud-backup.timer >/dev/null
systemctl enable wendaflow-public.service wendaflow-notify.service >/dev/null
systemctl restart wendaflow-public.service wendaflow-notify.service
systemctl reload nginx
sleep 2
curl -fsS http://127.0.0.1:4318/health; echo
curl -fsS http://127.0.0.1:8790/health; echo
# The one-line installer is served from the website: curl -fsSL https://$DOMAIN/install.sh | bash
install -m 0644 "$REL/scripts/install.sh" /var/www/wendaflow-site/current/install.sh
# Keep the five newest releases.
ls -1dt /opt/wendaflow/releases/* | tail -n +6 | xargs -r rm -rf
echo "release $STAMP is live"
REMOTE

echo "==> public checks"
curl -fsS "https://$DOMAIN/api/health"; echo
curl -fsS -o /dev/null -w "app %{http_code}\n" "https://$DOMAIN/app/"
curl -fsS -o /dev/null -w "site %{http_code}\n" "https://$DOMAIN/"
