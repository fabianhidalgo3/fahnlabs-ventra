#!/usr/bin/env bash
# Publica Ventra en el servidor (host SSH "tcgserver") bajo https://ventra.fahnlabs.cl.
# En el servidor /opt/ventra es un clon de git: se actualiza a origin/$BRANCH (por defecto main) y se reconstruye.
# La API aplica las migraciones de Prisma al arrancar (prisma migrate deploy).
# Uso:
#   bash scripts/deploy.sh                 # despliega origin/main
#   BRANCH=otra-rama bash scripts/deploy.sh
#   CHECK=1 bash scripts/deploy.sh         # solo muestra los commits que se desplegarían
set -euo pipefail

HOST=${HOST:-tcgserver}
REMOTE=/opt/ventra
BRANCH=${BRANCH:-main}
CHECK=${CHECK:-0}
CADDYFILE=/opt/emob/deploy/Caddyfile
CADDY=emob-caddy-1
DOMAIN=ventra.fahnlabs.cl
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

SSH_OPTS=(-o ControlMaster=auto -o ControlPath="$HOME/.ssh/cm-%C" -o ControlPersist=120 -o ServerAliveInterval=15)
trap 'ssh "${SSH_OPTS[@]}" -O exit "$HOST" 2>/dev/null || true' EXIT

cd "$ROOT"
git fetch -q origin "$BRANCH"
if [ "$(git rev-parse HEAD)" != "$(git rev-parse "origin/$BRANCH")" ] && [ "$(git branch --show-current)" = "$BRANCH" ]; then
  echo "!! Tu $BRANCH local no coincide con origin/$BRANCH: se despliega lo que está en GitHub ($(git rev-parse --short "origin/$BRANCH"))."
fi

ssh "${SSH_OPTS[@]}" "$HOST" "REMOTE=$REMOTE BRANCH=$BRANCH CHECK=$CHECK CADDYFILE=$CADDYFILE CADDY=$CADDY DOMAIN=$DOMAIN bash -s" <<'EOF'
set -euo pipefail
cd "$REMOTE"
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "Hay cambios locales en $REMOTE; revísalos antes de desplegar:"; git status --short; exit 1
fi
git fetch -q origin "$BRANCH"
echo "==> Servidor: $(git log -1 --format='%h %s') → origin/$BRANCH: $(git log -1 --format='%h %s' "origin/$BRANCH")"
git log --oneline HEAD.."origin/$BRANCH" | sed 's/^/   + /'
[ "$CHECK" = 1 ] && exit 0

PREV=$(git rev-parse HEAD)
git checkout -q "$BRANCH" && git merge -q --ff-only "origin/$BRANCH"
C="docker compose -f docker-compose.yml -f docker-compose.server.yml"
$C up -d --build --quiet-pull 2>&1 | grep -vE '^ *#|^ *=>' || true
$C ps --format '{{.Name}} {{.Status}}'

if ! grep -q "^$DOMAIN {" "$CADDYFILE" && [ -f deploy/Caddyfile.ventra ]; then
  cp "$CADDYFILE" "$CADDYFILE.bak-$(date +%Y%m%d-%H%M%S)"
  cat "$CADDYFILE" deploy/Caddyfile.ventra > /tmp/Caddyfile.candidate
  docker cp /tmp/Caddyfile.candidate "$CADDY":/tmp/Caddyfile.candidate
  docker exec "$CADDY" caddy validate --adapter caddyfile --config /tmp/Caddyfile.candidate
  cat deploy/Caddyfile.ventra >> "$CADDYFILE"
  docker exec "$CADDY" caddy reload --adapter caddyfile --config /etc/caddy/Caddyfile
  echo "Caddy: bloque $DOMAIN agregado y recargado"
fi

sleep 5
docker exec "$CADDY" wget -qO- -T 10 http://ventra-web/ | grep -o '<title>[^<]*</title>' \
  || { echo "!! ventra-web no responde. Para volver atrás: git -C $REMOTE reset --hard $PREV && $C up -d --build"; exit 1; }
EOF
echo "==> Listo: https://$DOMAIN"
