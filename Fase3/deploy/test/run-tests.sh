#!/usr/bin/env bash
# Ejecuta las pruebas de los scripts de deploy (Fase3/deploy/test/*.test.sh).
# Cada función test_* corre en un subshell aislado, con stubs de gcloud y curl:
# no necesita credenciales, red ni gcloud instalado.
# Uso: bash Fase3/deploy/test/run-tests.sh [filtro]
set -Eeuo pipefail

TEST_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
filter="${1:-}"
passed=0
failed=0
failures=()

for test_file in "$TEST_DIR"/*.test.sh; do
  printf '%s\n' "$(basename "$test_file")"
  tests="$(bash -c "source '$TEST_DIR/helpers.sh'; source '$test_file'; declare -F" |
    awk '{print $3}' | grep -E '^test_' || true)"
  for test_name in $tests; do
    if [[ -n "$filter" && "$test_name" != *"$filter"* ]]; then
      continue
    fi
    if (
      set -Eeuo pipefail
      # shellcheck source=Fase3/deploy/test/helpers.sh
      source "$TEST_DIR/helpers.sh"
      # shellcheck disable=SC1090
      source "$test_file"
      setup_env
      trap teardown_env EXIT
      "$test_name"
    ); then
      printf '  ok    %s\n' "$test_name"
      passed=$((passed + 1))
    else
      printf '  FALLA %s\n' "$test_name"
      failed=$((failed + 1))
      failures+=("$test_name")
    fi
  done
done

printf '\n%d pruebas correctas, %d fallidas\n' "$passed" "$failed"
if ((failed > 0)); then
  printf 'Fallidas: %s\n' "${failures[*]}" >&2
  exit 1
fi
if ((passed == 0)); then
  echo "No se ejecutó ninguna prueba." >&2
  exit 1
fi
