# shellcheck shell=bash
# Pruebas de deploy-staging.sh y check-vars.sh con el stub de gcloud.

test_falta_variable_da_error_claro_sin_llamar_a_gcloud() {
  unset STAGING_DB_HOST CLOUD_RUN_WORKER_POOL
  run_script deploy-staging.sh
  assert_failed
  assert_contains "$WORK_DIR/stderr" "Faltan variables obligatorias"
  assert_contains "$WORK_DIR/stderr" "CLOUD_RUN_WORKER_POOL"
  assert_contains "$WORK_DIR/stderr" "STAGING_DB_HOST"
  [[ ! -s "$STUB_LOG" ]] || fail "se llamó a gcloud antes de validar las variables"
}

test_check_vars_nombra_las_variables_ausentes() {
  unset GCP_REGION
  run_script check-vars.sh GCP_PROJECT_ID GCP_REGION
  assert_failed
  assert_contains "$WORK_DIR/stderr" "GCP_REGION"
  assert_not_contains "$WORK_DIR/stderr" "GCP_PROJECT_ID"
}

test_apply_invalido_se_rechaza() {
  export APPLY=yes
  run_script deploy-staging.sh
  assert_failed
  assert_contains "$WORK_DIR/stderr" "APPLY debe ser"
}

test_sha_invalido_se_rechaza() {
  export DEPLOY_SHA=develop
  run_script deploy-staging.sh
  assert_failed
  assert_contains "$WORK_DIR/stderr" "DEPLOY_SHA"
  assert_no_writes
}

test_modo_seco_solo_lee_e_imprime_el_plan() {
  run_script deploy-staging.sh
  assert_status 0
  assert_no_writes
  assert_contains "$STUB_LOG" "artifacts docker images describe"
  assert_contains "$WORK_DIR/stdout" "modo: seco"
  assert_contains "$WORK_DIR/stdout" "sha256:$(printf '%064d' 1)"
  assert_contains "$WORK_DIR/stdout" "revisión actual: api-prueba-00001-old"
  assert_contains "$WORK_DIR/stdout" "Simuladores: no se despliegan"
  [[ ! -e "$DEPLOY_STATE_FILE" ]] || fail "el modo seco no debe escribir estado de deploy"
}

test_modo_seco_bloquea_escrituras_aunque_se_invoquen() {
  # Segunda barrera: gcloud_write se niega sin APPLY=true. APPLY se pasa solo
  # a la llamada; no se modifica ninguna variable del shell de la prueba.
  set +e
  (
    # shellcheck source=Fase3/deploy/lib.sh
    source "$DEPLOY_DIR/lib.sh"
    APPLY=false gcloud_write run deploy algo
  ) 2>"$WORK_DIR/stderr"
  STATUS=$?
  set -e
  # die termina con 1: otro código indicaría un fallo distinto al bloqueo.
  [[ "$STATUS" == "1" ]] || fail "gcloud_write debía terminar en 1 en modo seco, terminó en $STATUS"
  assert_contains "$WORK_DIR/stderr" "Bloqueado en modo seco"
  assert_no_writes
}

test_aplicar_despliega_por_digest_y_no_por_etiqueta() {
  export APPLY=true
  run_script deploy-staging.sh
  assert_status 0
  local images
  images="$(grep -oE -- '--image=[^ ]+' "$STUB_LOG")"
  [[ -n "$images" ]] || fail "no hubo despliegues con --image"
  if grep -vqE '@sha256:[0-9a-f]{64}$' <<<"$images"; then
    fail "hay imágenes que no van por digest: $images"
  fi
  if grep -qE ':sha-|:latest' <<<"$images"; then
    fail "hay imágenes por etiqueta: $images"
  fi
  assert_contains "$STUB_LOG" "--image=region-prueba-docker.pkg.dev/proyecto-prueba/repo-prueba/backend@sha256:$(printf '%064d' 1)"
  assert_contains "$STUB_LOG" "--image=region-prueba-docker.pkg.dev/proyecto-prueba/repo-prueba/frontend@sha256:$(printf '%064d' 2)"
}

test_aplicar_respeta_el_orden_y_omite_simuladores() {
  export APPLY=true
  run_script deploy-staging.sh
  assert_status 0
  local order
  order="$(write_calls | awk '{print $1" "$2" "$3" "$4}')"
  local expected
  expected="$(printf '%s\n' \
    "run jobs deploy migrate-prueba" \
    "run jobs execute migrate-prueba" \
    "run worker-pools deploy worker-prueba" \
    "run deploy api-prueba --project=proyecto-prueba" \
    "run services update-traffic api-prueba" \
    "run deploy web-prueba --project=proyecto-prueba" \
    "run services update-traffic web-prueba")"
  [[ "$order" == "$expected" ]] || fail "orden inesperado:
$order"
  assert_not_contains "$STUB_LOG" "run deploy sim-"
  assert_not_contains "$STUB_LOG" "allow-unauthenticated"
  assert_contains "$DEPLOY_STATE_FILE" "api_previous=api-prueba-00001-old"
  assert_contains "$DEPLOY_STATE_FILE" "web_previous=web-prueba-00001-old"
}

test_frontend_recibe_la_url_de_la_api_y_secretos_por_nombre() {
  export APPLY=true
  run_script deploy-staging.sh
  assert_status 0
  assert_contains "$STUB_LOG" "API_INTERNAL_URL=https://api-prueba.stub.invalid"
  assert_contains "$STUB_LOG" "DB_PASSWORD=secreto-db-migrate:latest,JWT_SECRET=secreto-jwt:latest"
  assert_contains "$STUB_LOG" "LOGIEXPRESS_WEBHOOK_SECRET=secreto-logiexpress:latest"
}

test_digest_distinto_al_del_run_bloquea_el_deploy() {
  export APPLY=true
  EXPECTED_DIGEST_BACKEND="sha256:$(printf '%064d' 9)"
  export EXPECTED_DIGEST_BACKEND
  run_script deploy-staging.sh
  assert_failed
  assert_contains "$WORK_DIR/stderr" "no coincide"
  assert_no_writes
}

test_commit_sin_imagen_publicada_no_se_despliega() {
  export APPLY=true STUB_MISSING_IMAGE=frontend
  run_script deploy-staging.sh
  assert_failed
  assert_contains "$WORK_DIR/stderr" "No existe la imagen frontend:sha-"
  assert_no_writes
}

test_trafico_dividido_bloquea_el_deploy() {
  export APPLY=true STUB_SPLIT_TRAFFIC=true
  run_script deploy-staging.sh
  assert_failed
  assert_contains "$WORK_DIR/stderr" "100 % del tráfico"
  assert_no_writes
}

test_migracion_fallida_detiene_antes_de_la_api() {
  export APPLY=true STUB_MIGRATION_STATUS=False
  run_script deploy-staging.sh
  assert_failed
  assert_contains "$WORK_DIR/stderr" "migraciones"
  assert_not_contains "$STUB_LOG" "worker-pools deploy"
  assert_not_contains "$STUB_LOG" "run deploy api-prueba"
}

test_simuladores_exigen_su_cuenta_de_servicio() {
  export DEPLOY_SIMULATORS=true
  run_script deploy-staging.sh
  assert_failed
  assert_contains "$WORK_DIR/stderr" "GCP_RUNTIME_SA_SIMULATORS"
}

test_simuladores_se_despliegan_solo_con_el_input_y_por_digest() {
  export APPLY=true DEPLOY_SIMULATORS=true GCP_RUNTIME_SA_SIMULATORS="cuenta-simuladores"
  run_script deploy-staging.sh
  assert_status 0
  local count
  count="$(grep -cE '^run deploy sim-[a-z]+-prueba ' "$STUB_LOG")"
  [[ "$count" == "6" ]] || fail "se esperaban 6 simuladores, hubo $count"
  assert_contains "$STUB_LOG" "simulators@sha256:$(printf '%064d' 3)"
  assert_contains "$STUB_LOG" "SGO_WEBHOOK_URL=https://api-prueba.stub.invalid/shipments/webhooks/logiexpress"
  assert_contains "$STUB_LOG" "--vpc-egress=all-traffic"
  assert_contains "$STUB_LOG" "ERP_DB_HOST=db-prueba,ERP_DB_PORT=5432,ERP_DB_USER=usuario-erp,ERP_DB_NAME=base-prueba"
  assert_contains "$STUB_LOG" "ERP_DB_PASSWORD=secreto-db-erp:latest"
  assert_contains "$STUB_LOG" "run jobs execute erp-grants-prueba"
  assert_contains "$STUB_LOG" "run deploy sim-erp-prueba --project=proyecto-prueba --region=region-prueba"
  assert_contains "$STUB_LOG" "--service-account=cuenta-erp"
  assert_not_contains "$STUB_LOG" "add-iam-policy-binding"
}

test_simuladores_exigen_credenciales_erp_dedicadas() {
  export DEPLOY_SIMULATORS=true GCP_RUNTIME_SA_SIMULATORS="cuenta-simuladores"
  unset STAGING_DB_ERP_USER STAGING_SECRET_DB_ERP_PASSWORD
  run_script deploy-staging.sh
  assert_failed
  assert_contains "$WORK_DIR/stderr" "STAGING_DB_ERP_USER"
  assert_contains "$WORK_DIR/stderr" "STAGING_SECRET_DB_ERP_PASSWORD"
  assert_no_writes
}

test_simuladores_exigen_job_de_permisos_erp() {
  export DEPLOY_SIMULATORS=true GCP_RUNTIME_SA_SIMULATORS="cuenta-simuladores"
  unset CLOUD_RUN_JOB_ERP_GRANTS
  run_script deploy-staging.sh
  assert_failed
  assert_contains "$WORK_DIR/stderr" "CLOUD_RUN_JOB_ERP_GRANTS"
  assert_no_writes
}

test_intervalo_erp_opcional_llega_a_api_y_worker() {
  export APPLY=true STAGING_ERP_EXPORT_INTERVAL_MS=180000
  run_script deploy-staging.sh
  assert_status 0
  local count
  count="$(grep -c 'ERP_EXPORT_INTERVAL_MS=180000' "$STUB_LOG")"
  [[ "$count" == "2" ]] || fail "se esperaba en API y worker, apareció $count veces"
}
