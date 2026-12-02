#!/usr/bin/env bash
# RoutenDealz – inneres Installationsskript, läuft im LXC.
# Versions-Marker: ROUTENDEALZ-INNER-VERSION 3
set -Eeuo pipefail

APP_DIR="${APP_DIR:-/opt/routendealz}"
APP_USER="${APP_USER:-routendealz}"
APP_PORT="${APP_PORT:-8787}"
TZ_NAME="${TZ:-Europe/Berlin}"

msg_info() { echo -e " \033[34mℹ\033[0m $*"; }
msg_ok()   { echo -e " \033[32m✓\033[0m $*"; }
msg_error(){ echo -e " \033[31m✗\033[0m $*" >&2; }

on_error() {
  local rc=$1 line=$2
  msg_error "Fehler im Inner-Skript (Exit $rc, Zeile $line): $BASH_COMMAND"
  exit "$rc"
}
trap 'on_error $? $LINENO' ERR

msg_info "Stelle sicher, dass DNS funktioniert"
for _ in 1 2 3; do
  if getent hosts deb.debian.org >/dev/null 2>&1; then break; fi
  sleep 2
done

msg_info "Installiere Pakete (Python, Node, Build-Werkzeuge)"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq --no-install-recommends \
  python3 python3-venv python3-pip sqlite3 curl ca-certificates \
  nodejs npm build-essential >/dev/null

msg_info "Lege Nutzer $APP_USER an"
if ! id "$APP_USER" >/dev/null 2>&1; then
  useradd --system --create-home --home-dir "$APP_DIR" --shell /usr/sbin/nologin "$APP_USER"
fi

SRC_DIR="/root/routendealz-src"
[ -d "$SRC_DIR/src" ] || { msg_error "Quellcode fehlt unter $SRC_DIR"; exit 1; }

msg_info "Kopiere Anwendung nach $APP_DIR"
mkdir -p "$APP_DIR"
cp -a "$SRC_DIR/src" "$APP_DIR/"
cp -a "$SRC_DIR/systemd" "$APP_DIR/"
cp -a "$SRC_DIR/requirements.txt" "$APP_DIR/"
rm -rf "$APP_DIR/web"
cp -a "$SRC_DIR/web" "$APP_DIR/web"
rm -rf "$APP_DIR/web/node_modules" "$APP_DIR/web/dist"

msg_info "Baue das Frontend (React/Vite)"
cd "$APP_DIR/web"
# Mit Dev-Abhängigkeiten: vite und das React-Plugin liegen in devDependencies.
npm ci --no-audit --no-fund >/dev/null
npm run build >/dev/null
cd "$APP_DIR"

msg_info "Lege virtuelle Python-Umgebung an"
python3 -m venv "$APP_DIR/venv"
"$APP_DIR/venv/bin/pip" install --quiet --upgrade pip >/dev/null
"$APP_DIR/venv/bin/pip" install --quiet -r "$APP_DIR/requirements.txt"

msg_info "Prüfe, ob das Paket importierbar ist"
if ! PYTHONPATH="$APP_DIR/src" "$APP_DIR/venv/bin/python" -c "import routendealz" >/dev/null 2>&1; then
  msg_error "routendealz lässt sich nicht importieren – Abbruch vor dem Service"
  PYTHONPATH="$APP_DIR/src" "$APP_DIR/venv/bin/python" -c "import routendealz" || true
  exit 1
fi
msg_ok "Paket routendealz importierbar"

msg_info "Schreibe Konfiguration"
APP_IP="$(hostname -I 2>/dev/null | awk '{print $1}')"
[ -n "$APP_IP" ] || APP_IP="<container-ip>"
cat > "$APP_DIR/.env" <<EOF
ROUTENDEALZ_HOST=0.0.0.0
ROUTENDEALZ_PORT=$APP_PORT
ROUTENDEALZ_DB=$APP_DIR/data/routendealz.db
ROUTENDEALZ_DATA=$APP_DIR/data
ROUTENDEALZ_WEB=$APP_DIR/web/dist
ROUTENDEALZ_KA_INTERVAL=1.3
ROUTENDEALZ_KA_RADIUS=10
ROUTENDEALZ_SAMPLE_KM=12
ROUTENDEALZ_NOTIFY_INTERVAL=20
ROUTENDEALZ_BASE_URL=http://$APP_IP:$APP_PORT
ROUTENDEALZ_TELEGRAM_TOKEN=
ROUTENDEALZ_TELEGRAM_CHAT=
TZ=$TZ_NAME
EOF
mkdir -p "$APP_DIR/data"
chown -R "$APP_USER:$APP_USER" "$APP_DIR"

msg_info "Richte systemd-Service ein"
install -m 0644 "$APP_DIR/systemd/routendealz.service" /etc/systemd/system/routendealz.service
systemctl daemon-reload
systemctl enable routendealz >/dev/null 2>&1 || true
# Immer neu starten: `enable --now` ist bei bereits laufendem Service ein No-op,
# wodurch ein Update den alten Code weiterlaufen lässt.
systemctl restart routendealz

msg_info "Warte auf die API"
for _ in $(seq 1 30); do
  if curl -fsS -m 3 "http://127.0.0.1:$APP_PORT/api/health" >/dev/null 2>&1; then
    msg_ok "API antwortet auf Port $APP_PORT"
    break
  fi
  sleep 1
done

if ! curl -fsS -m 3 "http://127.0.0.1:$APP_PORT/api/health" >/dev/null 2>&1; then
  msg_error "API antwortet nicht – letzte Service-Logs:"
  journalctl -u routendealz -n 25 --no-pager || true
  exit 1
fi

msg_ok "Installation abgeschlossen"