# Ensayo de recuperación en staging — 13/10/2026

## Reversión de tráfico

Se creó la revisión temporal `sgo-api-staging-00008-zcl` con **la misma imagen** que `sgo-api-staging-00007-g5w`; únicamente se agregó `ROLLBACK_DRILL_ID=20261013`. La revisión temporal recibió 100 % del tráfico y posteriormente se ejecutó:

```sh
gcloud run services update-traffic sgo-api-staging \
  --project=sgo-logic-f3-g10 --region=us-central1 \
  --to-revisions=sgo-api-staging-00007-g5w=100 --quiet
```

El resultado confirmó 100 % en `sgo-api-staging-00007-g5w`. El smoke `GET /api/health/ready` a través del frontend respondió HTTP 200 después de la reversión. La revisión temporal queda inactiva; no se revirtieron migraciones ni datos.

`Fase3/deploy/verify-staging.sh` automatiza esta misma reversión de tráfico para API y frontend cuando falla el smoke de un despliegue. Su cobertura con stubs está en `Fase3/deploy/test/run-tests.sh`; este ensayo real confirma el comando de Cloud Run, no simula una falla real del servicio.

## Respaldo y restauración

Cloud SQL `sgo-postgres-staging` tiene respaldos automáticos exitosos del 12 y 13/10/2026. Con autorización para el costo temporal, se creó `sgo-postgres-restore-drill-20261013` como instancia aislada `POSTGRES_17`, Enterprise `db-f1-micro`, con IP privada y sin respaldos propios. Se restauró **únicamente allí** el respaldo automático `1791860400000` del 13/10/2026; la operación `RESTORE_VOLUME` terminó en `DONE`, sin errores, entre `21:17:32` y `21:34:01` UTC (aproximadamente 16 minutos y 29 segundos). La instancia activa no recibió ninguna operación de restauración.

La lista de bases de datos coincidió entre origen y restauración: `postgres` y `sgo`. Esto verifica que Cloud SQL pudo restaurar el volumen y exponer el catálogo de bases, **no** constituye una comparación de filas ni una prueba de conexión de la aplicación. Para un ensayo más profundo, ejecutar consultas de integridad desde un cliente aislado antes de eliminar la instancia; no atribuir esa comprobación a esta corrida. La instancia temporal **se eliminó** después de la verificación; el listado final mostró únicamente `sgo-postgres-staging`.

## Alcance operativo

La reversión de revisión no deshace migraciones hacia adelante, trabajos ya procesados ni estado interno de simuladores. Ante un incidente de datos, detener escritores, conservar evidencia y seguir el procedimiento de restauración; no usar el rollback de Cloud Run como sustituto de recuperación de PostgreSQL.
