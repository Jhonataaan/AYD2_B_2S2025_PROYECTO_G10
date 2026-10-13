#!/usr/bin/env bash
# Stub de gcloud para las pruebas: registra cada llamada en STUB_LOG y responde
# datos falsos. No usa credenciales ni red.
#   STUB_FAIL_ON:          subcadena; si la llamada la contiene, termina en 1.
#   STUB_MISSING_IMAGE:    servicio (backend, frontend, simulators) sin imagen.
#   STUB_SPLIT_TRAFFIC:    "true" para simular tráfico dividido 50/50.
#   STUB_MIGRATION_STATUS: resultado de la última ejecución de migraciones (True).
set -u
printf '%s\n' "$*" >>"${STUB_LOG:?STUB_LOG no definido}"
args="$*"

if [[ -n "${STUB_FAIL_ON:-}" && "$args" == *"$STUB_FAIL_ON"* ]]; then
  echo "stub: fallo simulado en: $args" >&2
  exit 1
fi

case "$args" in
  "artifacts docker images describe "*)
    image="$5"
    service="${image##*/}"
    service="${service%%:*}"
    if [[ "$service" == "${STUB_MISSING_IMAGE:-}" ]]; then
      echo "stub: NOT_FOUND $service" >&2
      exit 1
    fi
    case "$service" in
      backend) printf 'sha256:%064d\n' 1 ;;
      frontend) printf 'sha256:%064d\n' 2 ;;
      simulators) printf 'sha256:%064d\n' 3 ;;
      *) exit 1 ;;
    esac
    ;;
  "run services describe "*"--format=json"*)
    if [[ "${STUB_SPLIT_TRAFFIC:-false}" == "true" ]]; then
      printf '{"status":{"traffic":[{"revisionName":"%s-00001-old","percent":50},{"revisionName":"%s-00002-new","percent":50}]}}\n' "$4" "$4"
    else
      printf '{"status":{"traffic":[{"revisionName":"%s-00001-old","percent":100,"latestRevision":true}]}}\n' "$4"
    fi
    ;;
  "run services describe "*"--format=value(status.url)"*)
    printf 'https://%s.stub.invalid\n' "$4"
    ;;
  "run jobs executions list "*)
    printf '%s\n' "${STUB_MIGRATION_STATUS:-True}"
    ;;
  *)
    # Escrituras (deploy, execute, update-traffic): éxito sin salida.
    ;;
esac
exit 0
