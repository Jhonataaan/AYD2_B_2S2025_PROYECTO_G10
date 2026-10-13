#!/usr/bin/env bash
# Verificación posterior al deploy a staging: smoke y, si falla, rollback.
#
# Lee el estado que dejó deploy-staging.sh (revisiones previas y qué servicios
# se tocaron). Si DEPLOY_OUTCOME no es "success" (el deploy falló a mitad),
# revierte sin smoke. Si el smoke falla, revierte. En ambos casos termina en 1.
#
# Solo se revierten API y frontend (update-traffic a la revisión previa). No hay
# rollback de las migraciones (son hacia adelante), del Worker Pool ni de los
# simuladores (su estado en memoria no se recupera).
set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=Fase3/deploy/lib.sh
source "$SCRIPT_DIR/lib.sh"

APPLY="${APPLY:-false}"
DEPLOY_OUTCOME="${DEPLOY_OUTCOME:-success}"
STATE_FILE="${DEPLOY_STATE_FILE:-${RUNNER_TEMP:-/tmp}/sgo-deploy-staging.state}"

[[ "$APPLY" == "true" ]] || die "verify-staging.sh solo se ejecuta tras aplicar un deploy (APPLY=true)."
require_vars GCP_PROJECT_ID GCP_REGION CLOUD_RUN_SERVICE_API CLOUD_RUN_SERVICE_WEB
mask_vars GCP_PROJECT_ID SMOKE_BASE_URL
[[ -f "$STATE_FILE" ]] || die "No existe el estado del deploy ($STATE_FILE): no se puede verificar ni revertir. Revisa el paso de deploy."

rollback() {
  local failed=0 target service previous
  for target in api web; do
    [[ "$(state_get "${target}_deployed")" == "true" ]] || continue
    previous="$(state_get "${target}_previous")"
    if [[ "$target" == "api" ]]; then
      service="$CLOUD_RUN_SERVICE_API"
    else
      service="$CLOUD_RUN_SERVICE_WEB"
    fi
    if [[ -z "$previous" ]]; then
      error "No hay revisión previa registrada para $service; no se puede revertir."
      failed=1
      continue
    fi
    log "Rollback: $service -> $previous (100 % del tráfico)."
    if ! gcloud_write run services update-traffic "$service" \
      --project="$GCP_PROJECT_ID" --region="$GCP_REGION" \
      --to-revisions="$previous=100" --quiet; then
      error "Falló el rollback de $service; revierte a mano a $previous."
      failed=1
    fi
  done
  return "$failed"
}

if [[ "$DEPLOY_OUTCOME" == "success" ]]; then
  base_url="${SMOKE_BASE_URL:-}"
  if [[ -z "$base_url" ]]; then
    base_url="$(service_url "$CLOUD_RUN_SERVICE_WEB")" || exit 1
    mask_value "$base_url"
  fi
  if bash "$SCRIPT_DIR/smoke.sh" "$base_url"; then
    log "Despliegue sano: el smoke respondió 200."
    exit 0
  fi
  reason="el smoke falló"
else
  reason="el paso de deploy terminó con '$DEPLOY_OUTCOME'"
fi

if rollback; then
  die "Deploy no sano ($reason). Se revirtió el tráfico de API y frontend a sus revisiones previas. El Worker Pool y las migraciones no se revierten."
fi
die "Deploy no sano ($reason) y el rollback no se completó. Intervención manual necesaria."
