# Outbox de trabajos

La librería ofrece la base reutilizable de Outbox en PostgreSQL para la API y el worker. No introduce un broker: conserva la intención de trabajo en la misma base transaccional.

La migración histórica `1789003400000-create-outbox-events` se conserva sin cambios; `1789003500000-upgrade-outbox-events-to-jobs` la evoluciona preservando los IDs/filas existentes y mapeando sus estados. Para registros antiguos, la clave de deduplicación se inicializa con el UUID del evento. El upgrade se detiene si detecta reclamos activos o errores legados no sanitizados. El rollback es deliberadamente _forward-only_ una vez que hay trabajos/intentos; si se requiere revertir, primero hace falta exportar/respaldar la información y dejar la Outbox vacía, ya que la migración no crea un archivo automático.

## Enqueue transaccional

Los productores deben llamar `OutboxService.enqueue(transactionManager, job)` con el `EntityManager` recibido dentro de la transacción de negocio. No se debe usar el `DataSource.manager` global ni llamar a `enqueue` después del commit.

Cada trabajo requiere:

- `jobType`: nombre estable del handler.
- `aggregateType` y `aggregateId`: agregado de negocio relacionado.
- `payloadVersion`: versión positiva del contrato del payload.
- `payload`: objeto JSON, sin PAN, CVV ni otros secretos.
- `deduplicationKey`: identidad estable de la operación dentro de `jobType`.

La clave de deduplicación es única por tipo de trabajo. Repetir la misma clave con el mismo agregado, versión y payload devuelve el ID ya creado; reutilizarla con otro contenido falla explícitamente en vez de descartar datos silenciosamente. Este flujo de inserción y consulta usa el aislamiento PostgreSQL por defecto (`READ COMMITTED`); si el productor eleva el aislamiento y ocurre un conflicto concurrente no visible en su snapshot, debe reintentar la transacción completa.

## Estados y trazabilidad

El contrato de SGO2-3 usa `PENDING`, `PROCESSING`, `RETRY_SCHEDULED`, `SUCCESS` y `DEAD_LETTER`. Estos nombres conservan la semántica de ADR-002: `SUCCESS` corresponde a `DONE`, `RETRY_SCHEDULED` a `RETRY` y `DEAD_LETTER` a `DEAD`. La referencia de diseño es `Fase1/docs/informe.md`, ADR-002 (Transactional Outbox, reclamos seguros, backoff, idempotencia externa, inspección y reproceso). No se incorpora RabbitMQ.

`outbox_job_attempts` mantiene el historial por intento. Solo se persisten códigos de una allowlist (`OutboxJobError.code`) o `UNEXPECTED_HANDLER_ERROR`; nunca se guardan mensajes ni stack traces arbitrarios. El worker debe validar el token de lease y que siga vigente al completar un trabajo para impedir que un propietario vencido sobrescriba el resultado de un reclamo posterior.

## Reclamo y transiciones del worker

`OutboxWorkerStore.claimBatch` reclama trabajos vencidos/listos en una transacción corta con `FOR UPDATE SKIP LOCKED`, asigna un token aleatorio y un lease con expiración, incrementa el contador histórico `attempt_count` y el presupuesto del ciclo `attempts_in_cycle`, y registra su historial antes del commit. Solo toma los `jobType` registrados en ese proceso, para no consumir ni dead-letterear inadvertidamente trabajos que aún no tengan handler desplegado. Si recupera un lease expirado, cierra su intento anterior; un lease expirado que ya alcanzó el máximo de intentos del ciclo pasa a `DEAD_LETTER`. Trabajos listos que ya están en el máximo también se dead-letterean en lotes acotados para no quedar varados.

El handler debe ejecutarse **fuera** de la transacción de reclamo. El dispatcher procesa como máximo un lote configurado por ciclo, renueva cada lease periódicamente mientras el handler sigue activo y usa el token como fencing al guardar resultado. `markSucceeded` y `markFailed` aceptan únicamente el token dueño mientras el lease siga vigente; actualizan el trabajo y su intento en la misma transacción. Un token ajeno o expirado no cambia el estado. `markFailed` aplica backoff exponencial con jitter acotado y mueve al último intento a `DEAD_LETTER`. Durante apagado el runtime deja de tomar lotes, drena hasta el timeout configurado y luego envía un `AbortSignal` al handler para que el trabajo incompleto se recupere al expirar su lease.

Las sentencias PostgreSQL concurrentes están aisladas en `infrastructure/postgres/outbox-worker.queries.ts`; el store conserva la coordinación transaccional en `infrastructure/postgres/outbox-worker.store.ts`. En particular, `claimBatch` debe seleccionar, bloquear con `SKIP LOCKED`, asignar el lease e incrementar el intento como operación atómica. Dividirlo en un `.find()` seguido de `.save()` permitiría que dos workers observaran/reclamaran la misma fila. Las transiciones usan compare-and-set con estado, token y vigencia del lease en la misma sentencia. Esta excepción al ORM se limita a primitivas concurrentes y de deduplicación; las lecturas administrativas simples usan TypeORM/repositorios.

La lectura del panel usa `OutboxJobEntity` y `Repository.findAndCount` mediante `OutboxQueryService`. `GET /admin/outbox/jobs` está protegido por JWT + rol `ADMIN`; acepta paginación (`page`, `pageSize`, máximo 100; offset máximo 100,000), filtros exactos (`status`, `jobType`, `aggregateId`) y rango de creación (`createdFrom` inclusivo, `createdBefore` exclusivo). Las dos fechas deben ser instantes ISO-8601 con `Z` u offset explícito; `createdFrom` debe ser anterior a `createdBefore`. La UI presenta días de calendario locales y los convierte a instantes con offset antes de consultar. La migración forward crea índices de soporte para estado/tipo/aggregateId y orden temporal; deben verificarse con `EXPLAIN` frente a volúmenes reales antes de añadir filtros adicionales. Devuelve un resumen allowlisted, no incluye `payload`, `deduplicationKey` ni los campos de lease.

`GET /admin/outbox/jobs/:jobId/attempts` requiere UUID y los mismos guards ADMIN. Comprueba la existencia del trabajo, devuelve 404 si no existe y una lista vacía si existe pero aún no fue reclamado. El repositorio de intentos selecciona explícitamente solo número, estado, timestamps y error sanitizado en orden ascendente; no retorna el ID del intento, payload ni estado del lease. La lectura es ORM/TypeORM porque no requiere primitivas atómicas ni coordinación concurrente.

`GET /admin/outbox/jobs/:jobId` devuelve un detalle allowlisted (incluido `payloadVersion`, vencimiento del lease, timestamps y último error) sin `leaseToken` ni `deduplicationKey`. El cuerpo `payload` se deja fuera deliberadamente: la columna acepta JSON arbitrario y la librería aún no tiene esquemas seguros por `jobType` y versión; una redacción genérica basada en nombres de campo no garantiza anonimizar datos anidados o con nombres desconocidos.

> TODO (SGO2-20 / primer consumidor): cuando PayKlik u otro consumidor registre el contrato real de su evento Outbox, añadir un proyector allowlisted y validado por `(jobType, payloadVersion)`, con pruebas de campos sensibles, campos desconocidos y versiones no soportadas. Hasta entonces el detalle debe seguir omitiendo el cuerpo; nunca sustituir este TODO por exposición del JSON crudo.

`GET /admin/outbox/metrics` entrega en una consulta agregada TypeORM contadores de `PENDING`, `RETRY_SCHEDULED` y `DEAD_LETTER`, `oldestActiveJobCreatedAt` y `asOf`. El job activo más antiguo se determina entre `PENDING`, `PROCESSING` y `RETRY_SCHEDULED`; los estados terminales no inflan la edad del backlog. La UI calcula la edad usando ambos timestamps devueltos.

## Reproceso administrativo

`POST /admin/outbox/jobs/:jobId/reprocess` requiere UUID de job, JWT + rol `ADMIN` y un header `Idempotency-Key` UUID v4. Solo acepta `DEAD_LETTER`: la transición a `PENDING` y la creación del recibo durable en `outbox_job_reprocesses` se confirman en una transacción PostgreSQL. Una repetición de la misma clave para el mismo trabajo devuelve el recibo original; otra clave concurrente no reencola un trabajo ya reabierto. Los estados no elegibles producen 409 y un job inexistente 404.

El reproceso reinicia `attempts_in_cycle` a cero para otorgar un nuevo ciclo limitado por `maxAttempts`; no altera `attempt_count`, que conserva su monotonía y sigue siendo el número usado por el histórico único `outbox_job_attempts.attempt_number`. Tampoco cambia payload, `deduplication_key` ni correlación. El recibo persiste actor UUID y hora. Esta política mantiene trazabilidad de intentos y respeta entrega al menos una vez: todos los consumidores siguen obligados a ser idempotentes. El frontend reutiliza la misma clave UUID ante fallos de red y, tras éxito, invalida detalle, intentos, listado y métricas.

Como la entrega es al menos una vez, cada handler debe pasar la `deduplicationKey` como clave de idempotencia al efecto externo cuando el proveedor lo permita y garantizar idempotencia local con el `id` del trabajo. Un worker puede volver a ejecutar un trabajo si el efecto externo terminó pero el proceso perdió el lease o no alcanzó a confirmar `SUCCESS`; no se promete exactly-once. El worker se ejecuta en `apps/worker/src/outbox`; los contratos y registro quedan en `application/` de la librería, separados del loop de polling y de la persistencia PostgreSQL. Actualmente no se registra ningún handler de negocio: el worker arranca y espera sin reclamar trabajos; el registro de PayKlik u otro consumidor corresponde al módulo dueño de ese flujo, no a un handler ficticio para probar infraestructura. La política de retención/purga no está definida; actualmente el FK usa `ON DELETE CASCADE` y todavía no se contempla un endpoint para borrar trabajos. Definiremos la retención antes de añadir esa operación para no perder trazabilidad de forma accidental.

> Estado de implementación: migración, enqueue, primitivas de lease/transición, worker PostgreSQL genérico, listado paginado con rango temporal, detalle técnico, historial de intentos, contadores del panel y reproceso administrativo idempotente de `DEAD_LETTER` están implementados. El worker todavía no registra consumidores de negocio. La allowlist del cuerpo queda como TODO dependiente de contratos de consumidores. Las pruebas PostgreSQL reproducibles se ejecutan con `docker compose --profile tools run --rm --build backend-tests`; el servicio `postgres-outbox-test` usa una base temporal aislada en `tmpfs`.
