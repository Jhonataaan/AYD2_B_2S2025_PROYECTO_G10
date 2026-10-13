#!/bin/sh
set -eu

# La contraseña llega desde Secret Manager; no se imprime ni se pasa por argv.
: "${DB_HOST:?Falta DB_HOST}"
: "${DB_USER:?Falta DB_USER}"
: "${DB_PASSWORD:?Falta DB_PASSWORD}"
: "${DB_NAME:?Falta DB_NAME}"

case "${1:-}" in
  setup)
    : "${LOAD_DB_PASSWORD:?Falta LOAD_DB_PASSWORD}"
    export PGHOST="$DB_HOST" PGPORT="${DB_PORT:-5432}" PGUSER="$DB_USER" \
      PGPASSWORD="$DB_PASSWORD" PGDATABASE="$DB_NAME"
    psql -X -v ON_ERROR_STOP=1 -v "role_password=$LOAD_DB_PASSWORD" \
      -f /app/fixtures/setup-db.sql
    ;;
  prepare|cleanup)
    mode="$1"
    shift
    case "$DB_PASSWORD" in
      *[!A-Za-z0-9_-]*)
        echo 'DB_PASSWORD debe usar solo letras, números, guion o guion bajo.' >&2
        exit 2
        ;;
    esac
    # DATABASE_URL solo vive en el entorno; no aparece en argv ni en los logs.
    export DATABASE_URL="postgresql://${DB_USER}:${DB_PASSWORD}@${DB_HOST}:${DB_PORT:-5432}/${DB_NAME}"
    exec node "/app/fixtures/${mode}.mjs" "$@"
    ;;
  *)
    echo 'Uso: run-cloud.sh setup|prepare|cleanup [opciones]' >&2
    exit 2
    ;;
esac
