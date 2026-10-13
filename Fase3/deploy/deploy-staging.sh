#!/usr/bin/env bash
# Deploy a staging en Cloud Run (SGO3-11), por digest y en modo seco por defecto.
#
# Modo seco (APPLY=false): valida variables, resuelve los digests en Artifact
# Registry, lee las revisiones actuales e imprime el plan. Solo hace lecturas.
# Aplicar (APPLY=true): migraciones (Job) -> [simuladores] -> worker (Worker
# Pool) -> API -> frontend. El smoke y el rollback los hace verify-staging.sh
# con el estado que este script deja en DEPLOY_STATE_FILE.
#
# Traduce los flags de Fase2/infrastructure/gcp/scripts/Deploy-*.ps1, con dos
# diferencias deliberadas:
#   - No pasa --allow-unauthenticated / --no-allow-unauthenticated ni concede
#     run.invoker: la cuenta de deploy (run.developer) no administra IAM y la
#     política existente se conserva entre revisiones.
#   - El webhook de LogiExpress solo se fija al desplegar simuladores: actualizar
#     ese servicio crea una revisión nueva y reinicia su estado en memoria.
set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=Fase3/deploy/lib.sh
source "$SCRIPT_DIR/lib.sh"

APPLY="${APPLY:-false}"
DEPLOY_SIMULATORS="${DEPLOY_SIMULATORS:-false}"
STATE_FILE="${DEPLOY_STATE_FILE:-${RUNNER_TEMP:-/tmp}/sgo-deploy-staging.state}"
SIMULATORS=(payklik logiexpress sat erp pos messaging)

# --- 1. Validación ---------------------------------------------------------
require_bool APPLY
require_bool DEPLOY_SIMULATORS

required=(
  GCP_PROJECT_ID GCP_REGION GCP_ARTIFACT_REPOSITORY DEPLOY_SHA
  CLOUD_RUN_SERVICE_API CLOUD_RUN_SERVICE_WEB CLOUD_RUN_JOB_MIGRATE CLOUD_RUN_WORKER_POOL
  CLOUD_RUN_SIMULATOR_SERVICE_TEMPLATE
  GCP_RUNTIME_SA_API GCP_RUNTIME_SA_WORKER GCP_RUNTIME_SA_MIGRATE GCP_RUNTIME_SA_WEB
  GCP_VPC_NETWORK GCP_VPC_SUBNET
  STAGING_DB_HOST STAGING_DB_NAME STAGING_DB_APP_USER STAGING_DB_MIGRATE_USER
  STAGING_SECRET_DB_APP_PASSWORD STAGING_SECRET_DB_MIGRATE_PASSWORD STAGING_SECRET_JWT
  STAGING_SECRET_PAYKLIK_API_KEY STAGING_SECRET_LOGIEXPRESS_WEBHOOK
)
if [[ "$DEPLOY_SIMULATORS" == "true" ]]; then
  required+=(GCP_RUNTIME_SA_SIMULATORS GCP_RUNTIME_SA_ERP CLOUD_RUN_JOB_ERP_GRANTS STAGING_DB_ERP_USER STAGING_SECRET_DB_ERP_PASSWORD)
fi
require_vars "${required[@]}"
mask_vars GCP_PROJECT_ID GCP_RUNTIME_SA_API GCP_RUNTIME_SA_WORKER GCP_RUNTIME_SA_MIGRATE \
  GCP_RUNTIME_SA_WEB GCP_RUNTIME_SA_SIMULATORS GCP_RUNTIME_SA_ERP STAGING_DB_HOST

[[ "$DEPLOY_SHA" =~ ^[0-9a-f]{40}$ ]] || die "DEPLOY_SHA debe ser un SHA de commit completo (40 caracteres hexadecimales)."
[[ "$CLOUD_RUN_SIMULATOR_SERVICE_TEMPLATE" == *"{simulador}"* ]] ||
  die "CLOUD_RUN_SIMULATOR_SERVICE_TEMPLATE debe contener el marcador {simulador}."
if [[ -n "${STAGING_ERP_EXPORT_INTERVAL_MS:-}" && ! "$STAGING_ERP_EXPORT_INTERVAL_MS" =~ ^[0-9]+$ ]]; then
  die "STAGING_ERP_EXPORT_INTERVAL_MS debe ser un entero en milisegundos."
fi

simulator_service() {
  printf '%s' "${CLOUD_RUN_SIMULATOR_SERVICE_TEMPLATE//\{simulador\}/$1}"
}

# --- 2. Digests (solo lectura) ---------------------------------------------
# Si este run publicó las imágenes, el digest de Artifact Registry debe ser el
# mismo que construyó el job images: así se despliega exactamente lo probado.
check_expected_digest() {
  local service="$1" actual="$2" expected_var="$3"
  local expected="${!expected_var:-}"
  if [[ -n "$expected" && "$expected" != "$actual" ]]; then
    die "El digest de $service en Artifact Registry ($actual) no coincide con el construido en este run ($expected)."
  fi
}

backend_digest="$(resolve_digest backend "$DEPLOY_SHA")" || exit 1
check_expected_digest backend "$backend_digest" EXPECTED_DIGEST_BACKEND
frontend_digest="$(resolve_digest frontend "$DEPLOY_SHA")" || exit 1
check_expected_digest frontend "$frontend_digest" EXPECTED_DIGEST_FRONTEND
simulators_digest=""
if [[ "$DEPLOY_SIMULATORS" == "true" ]]; then
  simulators_digest="$(resolve_digest simulators "$DEPLOY_SHA")" || exit 1
  check_expected_digest simulators "$simulators_digest" EXPECTED_DIGEST_SIMULATORS
fi

backend_image="$(image_ref backend "$backend_digest")" || exit 1
frontend_image="$(image_ref frontend "$frontend_digest")" || exit 1

# --- 3. Estado actual (solo lectura) ---------------------------------------
declare -A simulator_urls
for simulator in "${SIMULATORS[@]}"; do
  simulator_urls[$simulator]="$(service_url "$(simulator_service "$simulator")")" || exit 1
  mask_value "${simulator_urls[$simulator]}"
done
api_url="$(service_url "$CLOUD_RUN_SERVICE_API")" || exit 1
mask_value "$api_url"
api_previous="$(serving_revision "$CLOUD_RUN_SERVICE_API")" || exit 1
web_previous="$(serving_revision "$CLOUD_RUN_SERVICE_WEB")" || exit 1

# --- 4. Plan ---------------------------------------------------------------
mode="seco (sin cambios en GCP)"
[[ "$APPLY" == "true" ]] && mode="aplicar"
{
  log "Plan de despliegue a staging — modo: $mode"
  log "Commit: $DEPLOY_SHA"
  log "Imágenes (por digest):"
  log "  backend    $backend_digest"
  log "  frontend   $frontend_digest"
  [[ -n "$simulators_digest" ]] && log "  simulators $simulators_digest"
  log "Pasos:"
  log "  1. Migraciones: Job $CLOUD_RUN_JOB_MIGRATE (una ejecución, sin reintentos)."
  if [[ "$DEPLOY_SIMULATORS" == "true" ]]; then
    log "  2. Simuladores: ${SIMULATORS[*]} (se reinicia su estado en memoria)."
  else
    log "  2. Simuladores: no se despliegan."
  fi
  log "  3. Worker Pool $CLOUD_RUN_WORKER_POOL (sin rollback automático)."
  log "  4. API $CLOUD_RUN_SERVICE_API; revisión actual: $api_previous."
  log "  5. Frontend $CLOUD_RUN_SERVICE_WEB; revisión actual: $web_previous."
  log "  6. Smoke /api/health/ready; si falla, rollback de API y frontend."
}

if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
  {
    echo "### Deploy a staging — modo: $mode"
    echo ""
    echo "- Commit: \`$DEPLOY_SHA\`"
    echo "- backend: \`$backend_digest\`"
    echo "- frontend: \`$frontend_digest\`"
    [[ -n "$simulators_digest" ]] && echo "- simulators: \`$simulators_digest\`"
    echo "- Simuladores: $DEPLOY_SIMULATORS"
  } >>"$GITHUB_STEP_SUMMARY"
fi

if [[ "$APPLY" != "true" ]]; then
  log "Modo seco: no se escribió nada en GCP. Lanza el workflow manualmente con apply=true para desplegar."
  exit 0
fi

# --- 5. Aplicar ------------------------------------------------------------
: >"$STATE_FILE"
state_set api_previous "$api_previous"
state_set web_previous "$web_previous"
state_set deploy_sha "$DEPLOY_SHA"

common=(--project="$GCP_PROJECT_ID" --region="$GCP_REGION")

backend_env="NODE_ENV=production,LOG_LEVEL=info,CLOUD_RUN_SIMULATOR_IAM=true"
backend_env+=",DB_HOST=$STAGING_DB_HOST,DB_PORT=5432,DB_USER=$STAGING_DB_APP_USER,DB_NAME=$STAGING_DB_NAME"
backend_env+=",DB_SSL=false,DB_LOGGING=false"
backend_env+=",PAYKLIK_BASE_URL=${simulator_urls[payklik]},LOGIEXPRESS_BASE_URL=${simulator_urls[logiexpress]}"
backend_env+=",SAT_BASE_URL=${simulator_urls[sat]},ERP_BASE_URL=${simulator_urls[erp]}"
backend_env+=",POS_BASE_URL=${simulator_urls[pos]},MESSAGING_BASE_URL=${simulator_urls[messaging]}"
if [[ -n "${STAGING_ERP_EXPORT_INTERVAL_MS:-}" ]]; then
  backend_env+=",ERP_EXPORT_INTERVAL_MS=$STAGING_ERP_EXPORT_INTERVAL_MS"
fi

db_app_secret="$(secret_ref "$STAGING_SECRET_DB_APP_PASSWORD")"
jwt_secret="$(secret_ref "$STAGING_SECRET_JWT")"
payklik_secret="$(secret_ref "$STAGING_SECRET_PAYKLIK_API_KEY")"
logiexpress_secret="$(secret_ref "$STAGING_SECRET_LOGIEXPRESS_WEBHOOK")"

log "1/5 Migraciones"
gcloud_write run jobs deploy "$CLOUD_RUN_JOB_MIGRATE" "${common[@]}" \
  --image="$backend_image" --command=node --args=dist/apps/migrate/main.js \
  --service-account="$GCP_RUNTIME_SA_MIGRATE" \
  --network="$GCP_VPC_NETWORK" --subnet="$GCP_VPC_SUBNET" --vpc-egress=private-ranges-only \
  --set-env-vars="NODE_ENV=production,DB_HOST=$STAGING_DB_HOST,DB_PORT=5432,DB_USER=$STAGING_DB_MIGRATE_USER,DB_NAME=$STAGING_DB_NAME,DB_SSL=false,DB_LOGGING=false,LOG_LEVEL=info" \
  --set-secrets="DB_PASSWORD=$(secret_ref "$STAGING_SECRET_DB_MIGRATE_PASSWORD"),JWT_SECRET=$jwt_secret" \
  --tasks=1 --max-retries=0 --task-timeout=10m --cpu=1 --memory=512Mi --quiet
gcloud_write run jobs execute "$CLOUD_RUN_JOB_MIGRATE" "${common[@]}" --wait --quiet
migration_status="$(gcloud_read run jobs executions list --job="$CLOUD_RUN_JOB_MIGRATE" "${common[@]}" \
  --limit=1 --sort-by=~metadata.creationTimestamp --format='value(status.conditions[0].status)')" ||
  die "No se pudo leer el resultado de la ejecución de migraciones."
[[ "$migration_status" == "True" ]] || die "La última ejecución de migraciones no terminó correctamente ($migration_status)."

if [[ "$DEPLOY_SIMULATORS" == "true" ]]; then
  # El Job preconfigurado concede solo USAGE/SELECT/INSERT al rol del ERP.
  # Se ejecuta después de migrar, incluso si el esquema se creó en un deploy previo.
  log "Permisos SQL del ERP"
  gcloud_write run jobs execute "$CLOUD_RUN_JOB_ERP_GRANTS" "${common[@]}" --wait --quiet
  grants_status="$(gcloud_read run jobs executions list --job="$CLOUD_RUN_JOB_ERP_GRANTS" "${common[@]}" \
    --limit=1 --sort-by=~metadata.creationTimestamp --format='value(status.conditions[0].status)')" ||
    die "No se pudo leer el resultado de los permisos SQL del ERP."
  [[ "$grants_status" == "True" ]] || die "Los permisos SQL del ERP no se aplicaron ($grants_status)."
fi

log "2/5 Simuladores"
if [[ "$DEPLOY_SIMULATORS" == "true" ]]; then
  simulators_image="$(image_ref simulators "$simulators_digest")" || exit 1
  declare -A display_names=(
    [payklik]=PayKlik [logiexpress]=LogiExpress [sat]=SAT [erp]=ERP-Core [pos]=POS [messaging]=Messaging
  )
  for simulator in "${SIMULATORS[@]}"; do
    simulator_env="NODE_ENV=production,SIMULATOR_NAME=${display_names[$simulator]}"
    simulator_sa="$GCP_RUNTIME_SA_SIMULATORS"
    simulator_egress=private-ranges-only
    extra=()
    case "$simulator" in
      logiexpress)
        # --set-env-vars reemplaza el conjunto anterior: se conserva el webhook hacia la API.
        simulator_env+=",SGO_WEBHOOK_URL=$api_url/shipments/webhooks/logiexpress"
        # La API de Cloud Run tiene ingress interno: el webhook debe salir por la VPC.
        simulator_egress=all-traffic
        extra=(--set-secrets="LOGIEXPRESS_WEBHOOK_SECRET=$logiexpress_secret")
        ;;
      payklik)
        extra=(--set-secrets="PAYKLIK_API_KEY=$payklik_secret")
        ;;
      erp)
        simulator_sa="$GCP_RUNTIME_SA_ERP"
        simulator_env+=",ERP_DB_HOST=$STAGING_DB_HOST,ERP_DB_PORT=5432,ERP_DB_USER=$STAGING_DB_ERP_USER,ERP_DB_NAME=$STAGING_DB_NAME"
        extra=(--set-secrets="ERP_DB_PASSWORD=$(secret_ref "$STAGING_SECRET_DB_ERP_PASSWORD")")
        ;;
    esac
    gcloud_write run deploy "$(simulator_service "$simulator")" "${common[@]}" \
      --image="$simulators_image" --command=node --args="dist/apps/$simulator/main.js" \
      --service-account="$simulator_sa" \
      --network="$GCP_VPC_NETWORK" --subnet="$GCP_VPC_SUBNET" --vpc-egress="$simulator_egress" \
      --ingress=internal --port=8080 --min=0 --max=1 --cpu=1 --memory=512Mi \
      --timeout=300 --concurrency=40 --set-env-vars="$simulator_env" "${extra[@]}" --quiet
  done
else
  log "   Omitidos (DEPLOY_SIMULATORS=false)."
fi

log "3/5 Worker Pool"
gcloud_write run worker-pools deploy "$CLOUD_RUN_WORKER_POOL" "${common[@]}" \
  --image="$backend_image" --command=node --args=dist/apps/worker/main.js \
  --service-account="$GCP_RUNTIME_SA_WORKER" \
  --network="$GCP_VPC_NETWORK" --subnet="$GCP_VPC_SUBNET" --vpc-egress=all-traffic \
  --instances=1 --cpu=1 --memory=768Mi \
  --set-env-vars="$backend_env" \
  --set-secrets="DB_PASSWORD=$db_app_secret,JWT_SECRET=$jwt_secret,PAYKLIK_API_KEY=$payklik_secret" \
  --quiet

log "4/5 API"
# Se marca antes de desplegar: un fallo a mitad también debe revertirse.
state_set api_deployed true
gcloud_write run deploy "$CLOUD_RUN_SERVICE_API" "${common[@]}" \
  --image="$backend_image" --command=node --args=dist/apps/api/main.js \
  --service-account="$GCP_RUNTIME_SA_API" \
  --network="$GCP_VPC_NETWORK" --subnet="$GCP_VPC_SUBNET" --vpc-egress=all-traffic \
  --execution-environment=gen2 --ingress=all \
  --port=8080 --min=2 --max=2 --cpu=1 --memory=768Mi --timeout=300 --concurrency=40 \
  --set-env-vars="$backend_env" \
  --set-secrets="DB_PASSWORD=$db_app_secret,JWT_SECRET=$jwt_secret,PAYKLIK_API_KEY=$payklik_secret,LOGIEXPRESS_WEBHOOK_SECRET=$logiexpress_secret" \
  --quiet
# Un rollback anterior deja el tráfico fijado a una revisión: se devuelve a la última.
gcloud_write run services update-traffic "$CLOUD_RUN_SERVICE_API" "${common[@]}" --to-latest --quiet

log "5/5 Frontend"
state_set web_deployed true
gcloud_write run deploy "$CLOUD_RUN_SERVICE_WEB" "${common[@]}" \
  --image="$frontend_image" --service-account="$GCP_RUNTIME_SA_WEB" \
  --ingress=all --port=3000 --min=0 --max=2 --cpu=1 --memory=512Mi \
  --timeout=300 --concurrency=40 \
  --set-env-vars="NODE_ENV=production,API_INTERNAL_URL=$api_url" --quiet
gcloud_write run services update-traffic "$CLOUD_RUN_SERVICE_WEB" "${common[@]}" --to-latest --quiet

log "Despliegue aplicado. Falta el smoke (verify-staging.sh)."
