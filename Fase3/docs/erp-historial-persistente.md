# Persistencia del historial crediticio del simulador ERP

## Estado

El historial ERP ya usa PostgreSQL en compose local y Cloud SQL en staging. La migración, los permisos SQL y el despliegue de staging se aplicaron el 13/10/2026; el pipeline CI y su smoke terminaron correctamente. No se ha promovido a producción.

## Problema comprobado

Antes del cambio, `Fase2/simulators/apps/erp/src/erp.service.ts` conservaba el historial, las ventas y los pagos procesados en `Map` y `Set`. Un reinicio perdía el historial de clientes reales; dos réplicas podían responder distinto. El outbox conserva la entrega, pero no reconstruye automáticamente los datos ya aceptados por el simulador.

## Diseño elegido para continuar

- Las migraciones del backend crean `erp_simulator.customer_sales` y `erp_simulator.customer_payments` en el PostgreSQL existente. Son datos **propios del simulador**, separados de las tablas transaccionales de tienda y de `billing.erp_exported_sales`.
- Cada orden admite una venta y un pago; la clave de idempotencia es única. El pago exige la venta de la **misma orden y cliente**. Esto mantiene el historial coherente entre reinicios y réplicas.
- `ErpHistoryStore` (`Fase2/simulators/apps/erp/src/erp-history.store.ts`) registra con `INSERT ... ON CONFLICT DO NOTHING`, compara el registro existente antes de declarar una repetición y calcula el resumen mediante SQL. No mezcla monedas ni acepta montos fuera del rango seguro de JavaScript.
- Los escenarios de fallos del panel y las importaciones CSV/XML siguen en memoria. Los fixtures fijos solo se consultan si el cliente no tiene ventas reales persistidas. `reset` conserva explícitamente el historial persistido para no romper la idempotencia.
- `/health/ready` comprueba el acceso a la tabla; `/health` y `/health/live` no dependen de PostgreSQL.

## Verificación y alcance

1. **Staging**: cuenta `sgo-erp-staging`, usuario SQL `sgo_erp_history` y secreto `sgo-erp-db-password-staging`. La identidad de ERP solo puede leer su secreto; la identidad de despliegue puede adjuntarla. El Job `sgo-erp-db-grants-staging` terminó en `True` después de la migración y antes del despliegue. Concede `USAGE` al esquema y `SELECT`/`INSERT` de sus tablas. No se guarda la contraseña en GitHub.
2. **Validado localmente**: dos compras pagadas y elegibilidad pasaron: 2 órdenes, 4 jobs ERP `SUCCESS`, 2 compras, 2 pagos y `ELIGIBLE` v1.1 en 36 s. Reiniciar el contenedor conservó las 2 compras y 2 pagos. El probe `Fase2/simulators/scripts/verify-erp-history-replicas.mjs` pasó con dos instancias ERP contra la misma base y una venta/pago duplicados; ambos historiales coincidieron.
3. **Sonda ERP en staging**: una ejecución temporal dentro de Cloud Run con identidad autorizada obtuvo token OIDC, consultó `/health/ready`, registró una venta y un pago, repitió ambas solicitudes con la misma clave y leyó el historial. Terminó `True` con `ERP_STAGING_PROBE_PASS`; el Job temporal se eliminó. No prueba dos réplicas en cloud.
4. **Recorrido cliente en staging**: se creó un cliente de prueba con identificador único, se realizaron dos checkouts con PayKlik y ambos pagos respondieron `APPROVED`. Luego `/checkouts/credit-eligibility` respondió `ELIGIBLE` con política `v1.1.0` (`STAGING_CREDIT_E2E_PASS`). Así se comprobó el flujo integrado hasta crédito; no se registró en esta sonda el estado individual de cada job del outbox. El historial anterior solo estaba en memoria y no puede reconstruirse; los clientes de carga deberán calentarse de nuevo.
5. **Red interna**: Cloud Run con ingress interno requiere que las llamadas desde otros recursos Cloud Run recorran la VPC. Se habilitó DNS privado `run.app` hacia `private.googleapis.com` en `sgo-vpc` (subred con Private Google Access); API y worker ya usaban `all-traffic`. El webhook saliente de LogiExpress también debe usar `all-traffic`. Se mantiene IAM/OIDC; no se abrió el ERP al público.

La migración `1789005200000-create-erp-simulator-history.ts` se aplicó en PostgreSQL local y en staging el 13/10/2026. El contenedor ERP local recibe `ERP_DB_*` desde `compose.yaml`; producción exige `ERP_DB_PASSWORD` al iniciar. El script manual anterior `Deploy-Simulators.ps1` bloquea `-Apply` para evitar desplegar ERP sin esta configuración.
