#!/usr/bin/env bash
# Smoke de staging: GET <base>/api/health/ready a través del proxy del frontend.
# Uso: smoke.sh <url-base-del-frontend>
# Reintenta SMOKE_ATTEMPTS veces (10) cada SMOKE_INTERVAL_SECONDS (6). Termina
# en 0 solo si recibe HTTP 200; la URL no se imprime.
set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=Fase3/deploy/lib.sh
source "$SCRIPT_DIR/lib.sh"

base_url="${1:-}"
[[ "$base_url" =~ ^https?:// ]] || die "Uso: smoke.sh <url-base http(s) del frontend>."
attempts="${SMOKE_ATTEMPTS:-10}"
interval="${SMOKE_INTERVAL_SECONDS:-6}"
[[ "$attempts" =~ ^[1-9][0-9]*$ ]] || die "SMOKE_ATTEMPTS debe ser un entero positivo."
[[ "$interval" =~ ^[0-9]+$ ]] || die "SMOKE_INTERVAL_SECONDS debe ser un entero."

url="${base_url%/}/api/health/ready"
for ((attempt = 1; attempt <= attempts; attempt++)); do
  code="$("$CURL" --silent --show-error --output /dev/null --write-out '%{http_code}' \
    --max-time 10 "$url" 2>/dev/null)" || true
  if [[ "$code" == "200" ]]; then
    log "Smoke correcto: HTTP 200 en el intento $attempt/$attempts."
    exit 0
  fi
  log "Smoke intento $attempt/$attempts: HTTP ${code:-sin respuesta}."
  if ((attempt < attempts)); then
    sleep "$interval"
  fi
done

error "El smoke no recibió HTTP 200 de /api/health/ready tras $attempts intentos."
exit 1
