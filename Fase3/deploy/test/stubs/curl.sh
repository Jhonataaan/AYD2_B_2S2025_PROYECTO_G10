#!/usr/bin/env bash
# Stub de curl para las pruebas del smoke: registra la llamada en STUB_LOG e
# imprime STUB_HTTP_CODE (200 por defecto) como si fuera --write-out.
set -u
printf 'curl %s\n' "$*" >>"${STUB_LOG:?STUB_LOG no definido}"
printf '%s' "${STUB_HTTP_CODE:-200}"
