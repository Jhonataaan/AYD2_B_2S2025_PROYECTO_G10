# Implementación del Outbox y del worker

## Objetivo y arquitectura

La implementación proporciona una cola durable de trabajos dentro de PostgreSQL para registrar, en la misma transacción de negocio, que una operación requiere procesamiento asíncrono. La API y el worker usan la misma base de datos. No se incorpora RabbitMQ ni otro broker externo.

La entrega es **al menos una vez**, no exactly-once. Si el proveedor externo completa una operación y el proceso falla antes de confirmar el éxito en PostgreSQL, el trabajo puede volver a ejecutarse. Por esa razón, los consumidores deben propagar una clave de idempotencia al proveedor y/o hacer idempotente su procesamiento local.

## Persistencia y enqueue

Las migraciones del módulo `@sgo/database` crean y evolucionan el esquema de `integration`:

- `outbox_jobs` conserva tipo, agregado, versión de payload, datos JSON, identidad de deduplicación, estado, fechas y metadatos de ejecución.
- `outbox_job_attempts` registra cada ejecución, su número, estado, timestamps y un código de error sanitizado.
- `outbox_job_reprocesses` guarda recibos durables de los reprocesos administrativos y sus claves de idempotencia.

La migración que transforma los eventos históricos preserva los registros e IDs existentes y traduce los estados anteriores. Se detiene si encuentra estados que no puede migrar con seguridad. El rollback es deliberadamente forward-only cuando ya hay datos nuevos: antes de revertir se requiere respaldo y una Outbox vacía.

Los módulos de negocio llaman `OutboxService.enqueue(transactionManager, job)` **dentro de su transacción activa**, pasando el `EntityManager` de esa transacción. Así, el cambio de negocio y la inserción del trabajo se confirman o revierten juntos. No se debe usar el manager global ni encolar luego del commit.

El enqueue valida los datos básicos del contrato y aplica unicidad por `(job_type, deduplication_key)`. Si se repite la misma clave con el mismo agregado, versión y payload, devuelve el ID existente; si la clave se reutiliza con contenido diferente, falla explícitamente. El payload no debe contener PAN, CVV ni otros secretos.

## Reglas para integrar nuevos flujos de negocio

Estas reglas deben revisarse antes de conectar cualquier API o módulo de negocio con el Outbox:

1. **Usar una sola tabla canónica.** Los nuevos trabajos se guardan en `integration.outbox_jobs`. No crear ni escribir en tablas paralelas o legadas como `integration.outbox_messages`; la tabla y sus cambios de esquema pertenecen a las migraciones del Outbox, no a una migración de cada flujo de negocio.
2. **Encolar dentro de la transacción del negocio.** Llamar `OutboxService.enqueue` con el `EntityManager` del `QueryRunner` que mantiene activa la transacción, antes del `commit`. No insertar directamente en SQL, no usar el `DataSource.manager` global y no encolar después del `commit`. Si falla el enqueue, se debe revertir también la operación de negocio.
3. **Definir el contrato antes de publicar.** Acordar un `jobType` estable y versionado, `payloadVersion`, agregado, forma del payload y clave de deduplicación estable. La clave identifica la misma operación lógica entre reintentos; no debe generarse aleatoriamente en cada intento. Mantener fuera del payload secretos y datos personales que el consumidor pueda recuperar con controles apropiados desde el agregado.
4. **Vincular productor y consumidor reales.** Registrar en `apps/worker` un handler para ese `jobType` y validar su contrato antes de afirmar que el flujo está completo de extremo a extremo. El worker solo reclama tipos registrados: un trabajo sin handler permanece en `PENDING`, no llega a intentarse ni se reintenta automáticamente. Si el consumidor depende de otra implementación, dejar un `TODO` explícito y documentar que ese trabajo queda pendiente; no afirmar que el Outbox/worker lo procesará.
5. **Respetar la semántica del evento.** No reutilizar un handler cuyo contrato o propósito sea distinto. Por ejemplo, crear una orden no equivale por sí solo a un cambio de estado ni a una notificación; cada efecto debe originarse en el evento de negocio correcto.
6. **Diseñar la idempotencia de lado a lado.** La entrega es al menos una vez. Cada handler debe proteger sus escrituras locales y enviar `deduplicationKey` como clave de idempotencia al proveedor externo cuando este lo permita; nunca asumir `exactly-once`.
7. **Probar los límites del flujo.** Cubrir que negocio y enqueue confirman/revierten juntos, que la deduplicación devuelve el trabajo existente, que el handler registrado procesa y reintenta de forma idempotente, y que el payload no expone información sensible. Distinguir pruebas del productor de pruebas de extremo a extremo: llamar completo al flujo solo cuando el consumidor real también esté registrado.
8. **Escribir los comentarios nuevos en español.** Esto incluye comentarios de implementación y anotaciones `TODO`.

**Situación actual de Checkout:** publica `orders.order-placed.v1` en `outbox_jobs` de forma transaccional, pero aún no hay handler registrado para ese tipo; por eso el trabajo permanece pendiente hasta implementar y registrar su consumidor. Ese evento no debe marcarse como procesado ni desviarse al handler de notificaciones de cambio de estado.

**Cobros con resultado desconocido (SGO2-20):** la API publica `payments.charge-reconciliation.v1` (agregado `PAYMENT`, versión 1, payload `{ paymentId, orderId }`) al dejar un cobro en `UNKNOWN`, dentro de la transacción del pago. `apps/worker/src/payments` registra su handler, que concilia con PayKlik usando siempre la llave `payment:<paymentId>`; un `PaymentReconciliationSweeper` encola los cobros que quedaron sin trabajo. Un resultado sin respuesta de la pasarela falla con `PROVIDER_TIMEOUT`/`PROVIDER_UNAVAILABLE` para que Outbox reintente, y una respuesta incoherente con `PROVIDER_INVALID_RESPONSE` hasta llegar a `DEAD_LETTER`, donde Finanzas lo revisa en `/finance/payment-reconciliation`.

## Estados y límites de reintento

Los estados de trabajo son:

- `PENDING`: listo para su primer procesamiento.
- `PROCESSING`: reclamado por un worker con lease vigente.
- `RETRY_SCHEDULED`: falló, pero queda presupuesto en el ciclo actual.
- `SUCCESS`: procesamiento confirmado.
- `DEAD_LETTER`: se agotó el presupuesto del ciclo; requiere inspección o reproceso administrativo.

`attempt_count` es monotónico y numera todo el historial. `attempts_in_cycle` limita los intentos de un ciclo; se reinicia al reprocesar, pero no se borra ni renumera el historial. Cada ejecución queda registrada en `outbox_job_attempts`.

## Worker asíncrono

El runtime de `apps/worker` delega en `OutboxWorkerService` y `OutboxJobDispatcher`. La librería `libs/outbox` separa contratos/registro de handlers, coordinación de aplicación y persistencia PostgreSQL. No se registra un handler de negocio ficticio: hasta que un consumidor real registre su `jobType`, el worker no reclama ese tipo de trabajo.

El ciclo funciona así:

1. El dispatcher solicita un lote acotado para los tipos de trabajo cuyos handlers están registrados.
2. `OutboxWorkerStore.claimBatch` selecciona los trabajos listos o con lease vencido y los bloquea con `FOR UPDATE SKIP LOCKED`.
3. En una transacción corta, asigna un token de lease, su vencimiento, incrementa los contadores y registra el intento. Los workers concurrentes no reclaman la misma fila.
4. El handler se ejecuta **fuera** de la transacción. Mientras siga activo, el dispatcher renueva el lease periódicamente.
5. El éxito o fallo se confirma con compare-and-set usando estado, token y vigencia del lease. Un worker cuyo lease expiró no puede sobrescribir el resultado de otro.
6. Los fallos se guardan como códigos allowlisted, nunca como mensajes o stack traces arbitrarios. Los reintentos usan backoff exponencial con jitter y un máximo configurado; al agotar el presupuesto, el trabajo pasa a `DEAD_LETTER`.
7. Al apagar el proceso, el worker deja de reclamar, espera el drenado hasta el timeout configurado y cancela los handlers pendientes con `AbortSignal`. Si no finalizan, el lease vencido permite recuperarlos después.

Las sentencias que necesitan bloqueo, cambios atómicos o fencing viven en `libs/outbox/src/infrastructure/postgres/outbox-worker.queries.ts`. Las lecturas administrativas simples usan entidades y repositorios TypeORM. El helper `extractReturnedRows` adapta el formato de TypeORM 1.1.1 para `UPDATE`/`DELETE` (`[rows, rowCount]`) y el formato directo de `SELECT`/`INSERT`; las pruebas cubren ambos.

## Entrega de notificaciones por canal

El handler de cambios de estado consulta las preferencias y procesa cada canal habilitado con una clave de idempotencia propia (`notification:<jobId>:<channel>`). Si falla un envío, registra el estado y el código sanitizado de ese canal, pero continúa intentando los demás canales habilitados. Al terminar, propaga el fallo a Outbox para que programe el reintento. En la siguiente ejecución, los canales ya marcados `SENT` se omiten y se vuelve a intentar únicamente los que siguen pendientes; así un fallo temporal en un canal no retrasa el primer intento de los otros ni duplica los ya aceptados.

Si el destinatario no tiene un dato requerido para un canal (por ejemplo, teléfono para SMS), el historial registra `RECIPIENT_UNAVAILABLE` para ese canal y el handler continúa con los demás. Una cancelación por `AbortSignal` interrumpe el procesamiento para respetar el apagado ordenado del worker.

## Panel técnico y API administrativa

Los endpoints están bajo `/admin/outbox` y requieren JWT y rol `ADMIN`:

- `GET /jobs`: listado paginado, filtros por estado/tipo/agregado y rango de fechas. `createdFrom` es inclusivo; `createdBefore`, exclusivo. Ambos requieren instantes ISO-8601 con zona horaria explícita y el inicio debe preceder al fin.
- `GET /jobs/:jobId`: detalle allowlisted con versión, estado y metadatos técnicos; no incluye el token de lease ni la clave de deduplicación.
- `GET /jobs/:jobId/attempts`: historial cronológico con estados, fechas y errores sanitizados.
- `GET /metrics`: conteos de trabajos y antigüedad del trabajo activo más antiguo.
- `POST /jobs/:jobId/reprocess`: reencola únicamente trabajos `DEAD_LETTER`; exige `Idempotency-Key` UUID v4 y crea el cambio de estado junto al recibo durable en una transacción.

Un reproceso reinicia `attempts_in_cycle`, mantiene `attempt_count`, los intentos anteriores, el payload y la identidad de deduplicación. Repetir la misma clave idempotente para el mismo trabajo devuelve el recibo original; los estados no elegibles responden con conflicto.

### Payload visible en el detalle técnico

El listado y el historial de intentos nunca incluyen `payload`. El detalle técnico solo expone una proyección allowlisted para estos contratos exactos; no devuelve el JSON almacenado directamente:

- **`notifications.order-status.v1`, versión `1`, agregado `ORDER`:** acepta exactamente `statusHistoryId`, `orderId`, `userId`, `orderNumber`, `previousStatus` y `newStatus`. La respuesta omite `userId` y muestra `statusHistoryId`, `orderId`, `orderNumber`, `previousStatus` y `newStatus`.
- **`orders.order-placed.v1`, versión `1`, agregado `ORDER`:** acepta exactamente `orderId`, `orderNumber`, `occurredAt` y `total`; `total` contiene exactamente `amountMinor` y `currency`. La respuesta proyecta únicamente esos campos validados.
- **`payments.charge-reconciliation.v1`, versión `1`, agregado `PAYMENT`:** acepta exactamente `paymentId` y `orderId`. La respuesta proyecta únicamente esos identificadores validados.

Para los contratos de orden se exige un `aggregateId` UUID igual a `payload.orderId`; para conciliación se exige que coincida con `payload.paymentId`. También se validan los formatos de UUID, número de orden y campos propios de cada contrato (estados permitidos, timestamp ISO, monto entero no negativo y moneda de tres letras mayúsculas). Cualquier clave extra, dato malformado, tipo o versión no soportados, o agregado incompatible hace que el detalle devuelva `payload: null`. Nunca se usa el payload crudo como fallback.

La proyección allowlisted **no** registra handlers ni implica que el worker procese todos los tipos visibles en el detalle. El worker tiene handlers para `notifications.order-status.v1` y `payments.charge-reconciliation.v1`; Checkout publica `orders.order-placed.v1`, pero aún no existe handler para ese tipo y sus trabajos permanecen en `PENDING` hasta que el consumidor real se implemente y registre.

## Pruebas

Desde `Fase2/backend`:

```powershell
pnpm typecheck
pnpm test
pnpm lint
```

Las pruebas de integración PostgreSQL se ejecutan desde `Fase2`:

```powershell
docker compose --profile tools run --rm --build backend-tests
```

La suite rechaza conexiones que no apunten al servicio dedicado `postgres-outbox-test`. Este servicio usa una base temporal `tmpfs`, independiente de la base y el volumen persistentes de desarrollo. Las pruebas cubren concurrencia entre workers, expiración/recuperación de lease, transacción y deduplicación del enqueue, reproceso idempotente, ausencia del payload en la respuesta y límites temporales.

## Archivos principales

- `backend/libs/database/src/migrations/`: esquema, conversión histórica y soporte de reproceso.
- `backend/libs/outbox/src/application/`: enqueue, consultas administrativas, métricas y reproceso.
- `backend/libs/outbox/src/domain/`: contratos y reglas de dominio del worker.
- `backend/libs/outbox/src/infrastructure/`: entidades TypeORM, queries PostgreSQL, store y normalización de resultados.
- `backend/apps/worker/src/outbox/`: runtime de polling y despacho de handlers.
- `backend/apps/api/src/admin/outbox/`: controladores y DTOs administrativos.
- `frontend/app/features/outbox/`: consultas, tipos y componentes del panel técnico.
