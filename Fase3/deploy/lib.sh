# shellcheck shell=bash
# Funciones comunes de los scripts de deploy a staging (SGO3-11).
#
# gcloud, curl y python se pueden sustituir con las variables GCLOUD, CURL y
# PYTHON para probar los scripts con stubs, sin credenciales ni red.
# Ningún identificador de GCP vive en el repositorio: todo llega por variables
# de entorno (en GitHub Actions, desde vars.*).

GCLOUD="${GCLOUD:-gcloud}"
CURL="${CURL:-curl}"
PYTHON="${PYTHON:-python3}"

log() {
  printf '%s\n' "$*"
}

# Error con anotación de GitHub Actions cuando corre en un runner.
error() {
  if [[ "${GITHUB_ACTIONS:-}" == "true" ]]; then
    printf '::error::%s\n' "$*" >&2
  else
    printf 'ERROR: %s\n' "$*" >&2
  fi
}

die() {
  error "$*"
  exit 1
}

# Falla con un mensaje que nombra todas las variables ausentes a la vez.
require_vars() {
  local name
  local missing=()
  for name in "$@"; do
    if [[ -z "${!name:-}" ]]; then
      missing+=("$name")
    fi
  done
  if ((${#missing[@]} > 0)); then
    die "Faltan variables obligatorias: ${missing[*]}. Defínelas como variables de GitHub Actions (Settings > Secrets and variables > Actions > Variables); ver Fase3/docs/ci-cd-despliegue.md."
  fi
}

# Enmascara valores en los logs del runner (proyecto, cuentas, IP, URL).
mask_value() {
  if [[ "${GITHUB_ACTIONS:-}" == "true" && -n "${1:-}" ]]; then
    printf '::add-mask::%s\n' "$1"
  fi
}

mask_vars() {
  local name
  for name in "$@"; do
    mask_value "${!name:-}"
  done
}

require_bool() {
  local name="$1"
  case "${!name:-}" in
    true | false) ;;
    *) die "$name debe ser 'true' o 'false' (valor recibido: '${!name:-}')." ;;
  esac
}

# Lecturas: permitidas también en modo seco.
gcloud_read() {
  "$GCLOUD" "$@"
}

# Escrituras: bloqueadas salvo APPLY=true. Es una segunda barrera además del
# flujo del script, para que el modo seco nunca modifique GCP.
gcloud_write() {
  if [[ "${APPLY:-false}" != "true" ]]; then
    die "Bloqueado en modo seco: 'gcloud $1 $2 $3' modificaría GCP."
  fi
  "$GCLOUD" "$@"
}

registry_path() {
  printf '%s-docker.pkg.dev/%s/%s' "$GCP_REGION" "$GCP_PROJECT_ID" "$GCP_ARTIFACT_REPOSITORY"
}

# Referencia inmutable de una imagen: siempre por digest, nunca por etiqueta.
image_ref() {
  local service="$1" digest="$2"
  [[ "$digest" =~ ^sha256:[0-9a-f]{64}$ ]] || die "Digest inválido para $service: '$digest'."
  printf '%s/%s@%s' "$(registry_path)" "$service" "$digest"
}

# Digest de la imagen publicada para un commit (etiqueta sha-<commit>).
resolve_digest() {
  local service="$1" sha="$2" digest
  if ! digest="$(gcloud_read artifacts docker images describe "$(registry_path)/${service}:sha-${sha}" \
    --project="$GCP_PROJECT_ID" --format='value(image_summary.digest)')"; then
    die "No existe la imagen $service:sha-$sha en Artifact Registry. Solo se despliegan commits publicados desde develop."
  fi
  [[ "$digest" =~ ^sha256:[0-9a-f]{64}$ ]] || die "Artifact Registry devolvió un digest inválido para $service:sha-$sha."
  printf '%s' "$digest"
}

# Nombre de secreto de Secret Manager con versión; sin versión explícita usa latest.
secret_ref() {
  if [[ "$1" == *:* ]]; then
    printf '%s' "$1"
  else
    printf '%s:latest' "$1"
  fi
}

service_url() {
  local service="$1" url
  if ! url="$(gcloud_read run services describe "$service" --project="$GCP_PROJECT_ID" \
    --region="$GCP_REGION" --format='value(status.url)')" || [[ -z "$url" ]]; then
    die "No se pudo obtener la URL del servicio $service; debe existir antes del deploy."
  fi
  # Quien llama la enmascara: aquí la salida es el valor capturado.
  printf '%s' "$url"
}

# Revisión que hoy recibe el 100 % del tráfico; es el destino del rollback.
serving_revision() {
  local service="$1" json revision
  if ! json="$(gcloud_read run services describe "$service" --project="$GCP_PROJECT_ID" \
    --region="$GCP_REGION" --format=json)"; then
    die "No se pudo leer el servicio $service; debe existir antes del deploy."
  fi
  if ! revision="$(printf '%s' "$json" | "$PYTHON" -c '
import json, sys
data = json.load(sys.stdin)
traffic = (data.get("status") or {}).get("traffic") or []
full = [t["revisionName"] for t in traffic if t.get("percent") == 100 and t.get("revisionName")]
if len(full) != 1:
    sys.exit(1)
print(full[0])
')"; then
    die "El servicio $service no tiene una única revisión con el 100 % del tráfico; normaliza el tráfico antes de desplegar."
  fi
  printf '%s' "$revision"
}

# Estado entre el paso de deploy y el de verificación (clave=valor).
state_set() {
  printf '%s=%s\n' "$1" "$2" >>"$STATE_FILE"
}

state_get() {
  local value
  value="$(grep -E "^$1=" "$STATE_FILE" 2>/dev/null | tail -n 1 | cut -d= -f2-)" || true
  printf '%s' "$value"
}
