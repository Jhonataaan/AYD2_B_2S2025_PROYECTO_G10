# Persistencia del historial crediticio del simulador ERP

## Estado

Implementación por bloques en `guoztubacc/fix-erp-history-persistence`. El esquema, el repositorio y los endpoints de historial ya usan PostgreSQL **en compose local**. La identidad, el usuario SQL y el secreto de staging ya están creados, pero la migración y el Job de permisos **aún no se han ejecutado allí**. No desplegar el ERP de esta rama aisladamente.

## Problema comprobado

`Fase2/simulators/apps/erp/src/erp.service.ts` conserva el historial, las ventas y los pagos procesados en `Map` y `Set`. Un reinicio pierde el historial de clientes reales; dos réplicas pueden responder distinto. El outbox conserva la entrega, pero no reconstruye automáticamente los datos ya aceptados por el simulador. Además, el `reset()` actual borra claves de idempotencia sin borrar el historial.

## Diseño elegido para continuar

- Las migraciones del backend crean `erp_simulator.customer_sales` y `erp_simulator.customer_payments` en el PostgreSQL existente. Son datos **propios del simulador**, separados de las tablas transaccionales de tienda y de `billing.erp_exported_sales`.
- Cada orden admite una venta y un pago; la clave de idempotencia es única. El pago exige la venta de la **misma orden y cliente**. Esto mantiene el historial coherente entre reinicios y réplicas.
- `ErpHistoryStore` (`Fase2/simulators/apps/erp/src/erp-history.store.ts`) registra con `INSERT ... ON CONFLICT DO NOTHING`, compara el registro existente antes de declarar una repetición y calcula el resumen mediante SQL. No mezcla monedas ni acepta montos fuera del rango seguro de JavaScript.
- Los escenarios de fallos del panel y las importaciones CSV/XML siguen en memoria. Los fixtures fijos solo se consultan si el cliente no tiene ventas reales persistidas. `reset` conserva explícitamente el historial persistido para no romper la idempotencia.
- `/health/ready` comprueba el acceso a la tabla; `/health` y `/health/live` no dependen de PostgreSQL.

## Secuencia restante

1. **Preparado en GCP**: cuenta `sgo-erp-staging`, usuario SQL `sgo_erp_history` y secreto `sgo-erp-db-password-staging`. La identidad de ERP solo puede leer su secreto; la identidad de despliegue puede adjuntarla. El Job `sgo-erp-db-grants-staging` está creado, pero **no ejecutado** porque la migración todavía no llegó a staging. El pipeline lo ejecutará después de migrar y antes de desplegar ERP; concede `USAGE` al esquema y `SELECT`/`INSERT` de sus tablas. No se guarda la contraseña en GitHub.
2. **Validado localmente**: dos compras pagadas y elegibilidad pasaron: 2 órdenes, 4 jobs ERP `SUCCESS`, 2 compras, 2 pagos y `ELIGIBLE` v1.1 en 36 s. Reiniciar el contenedor conservó las 2 compras y 2 pagos. El probe `Fase2/simulators/scripts/verify-erp-history-replicas.mjs` pasó con dos instancias ERP contra la misma base y una venta/pago duplicados; ambos historiales coincidieron.
3. **Pendiente de staging**: integrar la rama, publicar las imágenes y ejecutar el pipeline con `deploy_simulators=true`: migración → permisos SQL → ERP y demás simuladores → API/worker/frontend. Repetir el E2E y verificar reinicio/réplicas en cloud. El historial anterior solo estaba en memoria y no puede reconstruirse; los clientes de carga deberán calentarse de nuevo.

La migración `1789005200000-create-erp-simulator-history.ts` se aplicó correctamente en PostgreSQL **local** el 13/10/2026. No se ha ejecutado en staging. El contenedor ERP local recibe `ERP_DB_*` desde `compose.yaml`; producción exige `ERP_DB_PASSWORD` al iniciar. El script manual anterior `Deploy-Simulators.ps1` bloquea `-Apply` para evitar desplegar ERP sin esta configuración.
