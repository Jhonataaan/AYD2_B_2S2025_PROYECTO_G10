# shellcheck shell=bash
# Utilidades de las pruebas de los scripts de deploy. Todos los valores son
# ficticios: ningún identificador real de GCP aparece aquí.

DEPLOY_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# Entorno completo y válido; cada prueba quita o cambia lo que necesita.
setup_env() {
  WORK_DIR="$(mktemp -d)"
  mkdir -p "$WORK_DIR/bin"
  cp "$DEPLOY_DIR/test/stubs/gcloud.sh" "$WORK_DIR/bin/gcloud"
  cp "$DEPLOY_DIR/test/stubs/curl.sh" "$WORK_DIR/bin/curl"
  chmod +x "$WORK_DIR/bin/gcloud" "$WORK_DIR/bin/curl"

  export GCLOUD="$WORK_DIR/bin/gcloud"
  export CURL="$WORK_DIR/bin/curl"
  export STUB_LOG="$WORK_DIR/calls.log"
  export DEPLOY_STATE_FILE="$WORK_DIR/deploy.state"
  : >"$STUB_LOG"
  unset GITHUB_ACTIONS GITHUB_STEP_SUMMARY STUB_FAIL_ON STUB_MISSING_IMAGE STUB_SPLIT_TRAFFIC \
    STUB_MIGRATION_STATUS STUB_HTTP_CODE EXPECTED_DIGEST_BACKEND EXPECTED_DIGEST_FRONTEND \
    EXPECTED_DIGEST_SIMULATORS SMOKE_BASE_URL STAGING_ERP_EXPORT_INTERVAL_MS GCP_RUNTIME_SA_SIMULATORS GCP_RUNTIME_SA_ERP

  export APPLY=false DEPLOY_SIMULATORS=false
  export DEPLOY_SHA="0123456789abcdef0123456789abcdef01234567"
  export GCP_PROJECT_ID="proyecto-prueba" GCP_REGION="region-prueba" GCP_ARTIFACT_REPOSITORY="repo-prueba"
  export CLOUD_RUN_SERVICE_API="api-prueba" CLOUD_RUN_SERVICE_WEB="web-prueba"
  export CLOUD_RUN_JOB_MIGRATE="migrate-prueba" CLOUD_RUN_WORKER_POOL="worker-prueba"
  export CLOUD_RUN_JOB_ERP_GRANTS="erp-grants-prueba"
  export CLOUD_RUN_SIMULATOR_SERVICE_TEMPLATE="sim-{simulador}-prueba"
  export GCP_RUNTIME_SA_API="cuenta-api" GCP_RUNTIME_SA_WORKER="cuenta-worker"
  export GCP_RUNTIME_SA_MIGRATE="cuenta-migrate" GCP_RUNTIME_SA_WEB="cuenta-web"
  export GCP_RUNTIME_SA_ERP="cuenta-erp"
  export GCP_VPC_NETWORK="red-prueba" GCP_VPC_SUBNET="subred-prueba"
  export STAGING_DB_HOST="db-prueba" STAGING_DB_NAME="base-prueba"
  export STAGING_DB_APP_USER="usuario-app" STAGING_DB_MIGRATE_USER="usuario-migrate"
  export STAGING_DB_ERP_USER="usuario-erp"
  export STAGING_SECRET_DB_APP_PASSWORD="secreto-db-app" STAGING_SECRET_DB_MIGRATE_PASSWORD="secreto-db-migrate"
  export STAGING_SECRET_JWT="secreto-jwt" STAGING_SECRET_PAYKLIK_API_KEY="secreto-payklik"
  export STAGING_SECRET_LOGIEXPRESS_WEBHOOK="secreto-logiexpress"
  export STAGING_SECRET_DB_ERP_PASSWORD="secreto-db-erp"
  export SMOKE_ATTEMPTS=3 SMOKE_INTERVAL_SECONDS=0
}

teardown_env() {
  rm -rf "$WORK_DIR"
}

# Ejecuta un script y guarda código de salida, stdout y stderr.
run_script() {
  local script="$1"
  shift
  set +e
  bash "$DEPLOY_DIR/$script" "$@" >"$WORK_DIR/stdout" 2>"$WORK_DIR/stderr"
  STATUS=$?
  set -e
}

fail() {
  printf '    falló: %s\n' "$*" >&2
  if [[ -s "$WORK_DIR/stderr" ]]; then
    printf '    stderr: %s\n' "$(head -n 5 "$WORK_DIR/stderr")" >&2
  fi
  exit 1
}

assert_status() {
  [[ "$STATUS" == "$1" ]] || fail "código de salida $STATUS, se esperaba $1"
}

assert_failed() {
  [[ "$STATUS" != "0" ]] || fail "terminó en 0 y debía fallar"
}

assert_contains() {
  local file="$1" text="$2"
  grep -qF -- "$text" "$file" || fail "no se encontró '$text' en $(basename "$file")"
}

assert_not_contains() {
  local file="$1" text="$2"
  if grep -qF -- "$text" "$file"; then
    fail "no debía aparecer '$text' en $(basename "$file")"
  fi
}

# Llamadas de gcloud que modifican GCP.
WRITE_PATTERN='^(run (deploy|jobs (deploy|execute)|worker-pools deploy|services (update|update-traffic|add-iam-policy-binding|delete))|artifacts docker (tags add|images delete))( |$)'

write_calls() {
  grep -E "$WRITE_PATTERN" "$STUB_LOG" || true
}

assert_no_writes() {
  local writes
  writes="$(write_calls)"
  [[ -z "$writes" ]] || fail "hubo escrituras en GCP: $(printf '%s' "$writes" | head -n 1)"
}
