# shellcheck shell=bash
# Pruebas de smoke.sh y verify-staging.sh (smoke y rollback) con stubs.

# Deja un deploy aplicado con el stub y limpia el registro de llamadas.
apply_deploy() {
  export APPLY=true
  run_script deploy-staging.sh
  assert_status 0
  : >"$STUB_LOG"
}

test_smoke_correcto_no_revierte() {
  apply_deploy
  run_script verify-staging.sh
  assert_status 0
  assert_contains "$STUB_LOG" "curl"
  assert_contains "$STUB_LOG" "https://web-prueba.stub.invalid/api/health/ready"
  assert_not_contains "$STUB_LOG" "update-traffic"
}

test_smoke_fallido_dispara_rollback_y_termina_en_rojo() {
  apply_deploy
  export STUB_HTTP_CODE=503
  run_script verify-staging.sh
  assert_failed
  local attempts
  attempts="$(grep -c '^curl ' "$STUB_LOG")"
  [[ "$attempts" == "3" ]] || fail "se esperaban 3 intentos de smoke, hubo $attempts"
  assert_contains "$STUB_LOG" "run services update-traffic api-prueba --project=proyecto-prueba --region=region-prueba --to-revisions=api-prueba-00001-old=100"
  assert_contains "$STUB_LOG" "run services update-traffic web-prueba --project=proyecto-prueba --region=region-prueba --to-revisions=web-prueba-00001-old=100"
  assert_not_contains "$STUB_LOG" "worker-pools"
  assert_contains "$WORK_DIR/stderr" "Se revirtió el tráfico"
}

test_smoke_usa_smoke_base_url_si_se_define() {
  apply_deploy
  export SMOKE_BASE_URL="https://smoke.stub.invalid/"
  run_script verify-staging.sh
  assert_status 0
  assert_contains "$STUB_LOG" "https://smoke.stub.invalid/api/health/ready"
}

test_deploy_fallido_en_la_api_revierte_solo_la_api() {
  export APPLY=true STUB_FAIL_ON="run deploy api-prueba"
  run_script deploy-staging.sh
  assert_failed
  unset STUB_FAIL_ON
  : >"$STUB_LOG"
  export DEPLOY_OUTCOME=failure
  run_script verify-staging.sh
  assert_failed
  assert_not_contains "$STUB_LOG" "curl"
  assert_contains "$STUB_LOG" "--to-revisions=api-prueba-00001-old=100"
  assert_not_contains "$STUB_LOG" "web-prueba"
}

test_deploy_fallido_antes_de_la_api_no_revierte_nada() {
  export APPLY=true STUB_FAIL_ON="worker-pools deploy"
  run_script deploy-staging.sh
  assert_failed
  unset STUB_FAIL_ON
  : >"$STUB_LOG"
  export DEPLOY_OUTCOME=failure
  run_script verify-staging.sh
  assert_failed
  assert_no_writes
}

test_rollback_fallido_pide_intervencion_manual() {
  apply_deploy
  export STUB_HTTP_CODE=500 STUB_FAIL_ON="update-traffic api-prueba"
  run_script verify-staging.sh
  assert_failed
  assert_contains "$WORK_DIR/stderr" "Intervención manual"
}

test_verificar_sin_aplicar_se_rechaza() {
  export APPLY=false
  run_script verify-staging.sh
  assert_failed
  assert_contains "$WORK_DIR/stderr" "APPLY=true"
  assert_no_writes
}

test_verificar_sin_estado_se_rechaza() {
  export APPLY=true
  run_script verify-staging.sh
  assert_failed
  assert_contains "$WORK_DIR/stderr" "No existe el estado del deploy"
}

test_smoke_rechaza_url_invalida() {
  run_script smoke.sh "ftp://algo"
  assert_failed
  assert_contains "$WORK_DIR/stderr" "Uso: smoke.sh"
}
