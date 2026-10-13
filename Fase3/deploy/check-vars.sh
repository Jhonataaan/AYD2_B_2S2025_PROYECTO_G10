#!/usr/bin/env bash
# Valida que existan las variables indicadas y enmascara sus valores en los
# logs del runner. Uso: check-vars.sh VARIABLE [VARIABLE...]
set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=Fase3/deploy/lib.sh
source "$SCRIPT_DIR/lib.sh"

(($# > 0)) || die "Uso: check-vars.sh VARIABLE [VARIABLE...]"
require_vars "$@"
mask_vars "$@"
log "Variables presentes: $*"
