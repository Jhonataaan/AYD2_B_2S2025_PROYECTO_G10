# Reconocimiento Fase 2 — Javier Velásquez (SGO2-8, SGO2-9, SGO2-10, SGO2-11, SGO2-12)

> Documento de solo lectura/análisis. No reemplaza `mis-tickets-fase2.md`; lo complementa con lo que existe hoy en el repositorio (`develop`, carpeta `Fase2`) frente a lo que piden mis 5 tickets en Linear.

## 1. Resumen de la arquitectura relevante

**Stack:** NestJS (backend, monorepo con `apps/{api,worker,migrate,identity-seed}` + `libs/{contracts,database,platform,security}`), Next.js/React (frontend, App Router), PostgreSQL 17 + TypeORM (`synchronize` deshabilitado, migraciones manuales versionadas), pnpm en todo el proyecto, Docker Compose como orquestador local (`postgres`, `api`, `worker`, `web`, `nginx`, 6 simuladores NestJS independientes: `payklik`, `logiexpress`, `sat`, `erp`, `pos`, `messaging`).

**Patrón por módulo del backend (`backend/apps/api/src/<modulo>`):** `application/` (casos de uso + puertos), `domain/` (tipos), `infrastructure/persistence/` (entidades TypeORM o SQL crudo), `<modulo>.controller.ts`, `<modulo>.module.ts`, `<modulo>.service.ts`. Dos estilos de persistencia conviven hoy:
- **Catálogo:** entidades TypeORM + repositorio (`catalog.repository.ts`).
- **Carrito:** SQL crudo vía `DataSource.query()` con transacciones manuales y control optimista por columna `version` (409 `CART_VERSION_CONFLICT` si `expectedVersion` no coincide).

Esto **no está decidido de forma explícita para inventario** — es una decisión mía a tomar (ver sección 4).

**Autenticación/roles:** JWT con `JwtAuthGuard` + `RolesGuard` + decorador `@Roles(...)` (ver `support.controller.ts`). Roles existentes: `CLIENT`, `CALL_CENTER`, `INVENTORY`, `LOGISTICS`, `FINANCE`, `ADMIN`. En frontend existe `RoleGuard` (`features/auth`) con la misma semántica (`allowedRoles={['LOGISTICS','ADMIN']}`).

**Puertos y contratos compartidos (`backend/libs/contracts/src`):** ya expone `OperationContext` (`correlationId`, `idempotencyKey`, `actorId`), `Money` (`amountMinor`+`currency`), `ProductRef`, `CartSnapshot`, y **el puerto `InventoryReservationPort`** (`reserve/consume/release`) con tipos `InventoryReservation` (`status: ACTIVE|CONSUMED|RELEASED|EXPIRED`) e `InventoryReservationItem` (`skuId, quantity, locationId`).

**Migraciones:** en `backend/libs/database/src/migrations/`, registradas en `index.ts` → `MODULE_MIGRATIONS` (orden estrictamente secuencial, timestamps crecientes). El esquema `inventory` ya está **reservado** (creado vacío) en `1789002602325-create-module-schemas.ts` junto con `orders`, `payments`, `billing`, `logistics`, `integration`, `audit`. No existen tablas dentro de `inventory` todavía.

**Reglas de implementación del README que aplican a mis tickets:** cada ticket funcional entrega backend+persistencia+frontend+pruebas; la lógica de negocio vive en el módulo dueño (nunca en controladores ni simuladores); los actores externos se consumen vía `backend/libs/contracts` + adaptador concreto; un módulo no lee tablas privadas de otro; operaciones repetibles/sensibles llevan `Idempotency-Key`; errores HTTP en `application/problem+json`; nada de credenciales/secretos versionados; antes de entregar: `pnpm run lint && pnpm run test && pnpm run build` en el área tocada.

## 2. Qué ya existe y puedo reutilizar

| Elemento | Estado | Dónde |
|---|---|---|
| `ProductRef` (contrato) | **Listo y estable** (SGO2-2 lo dejó cerrado explícitamente para inventario/carrito/órdenes) | `backend/libs/contracts/src/products/product-ref.ts` |
| `InventoryReservationPort` (reserve/consume/release) | **Definido**, sin implementación ni adaptador | `backend/libs/contracts/src/inventory/inventory-reservation.port.ts` |
| Esquema `inventory` en Postgres | Creado vacío por migración base | `1789002602325-create-module-schemas.ts` |
| Patrón de migración (up/down, `MODULE_MIGRATIONS`) | Reutilizable tal cual (ver `create-cart-tables`, `create-support-tables`) | `backend/libs/database/src/migrations/` |
| Guard/roles (`JwtAuthGuard`, `RolesGuard`, `@Roles`) + `RoleGuard` en frontend | Reutilizable sin cambios | `auth/guards/*`, `frontend/app/features/auth` |
| `OperationContext`/`Money`/idempotencia (`IdempotencyKeyGuard`) | Reutilizable | `backend/libs/platform/src/idempotency/*` |
| `CartSnapshot` inmutable para checkout | Ya lo entrega SGO2-5 (Done) | `libs/contracts/src/cart/cart-snapshot.ts` |
| `WorkerService` (`apps/worker`) | Stub vacío, listo para registrar el worker de expiración de SGO2-9 | `backend/apps/worker/src/worker.service.ts` |
| POS Simulator (contenedor propio en compose, healthcheck) | Solo scaffolding NestJS "Hello World" (`pos.controller.ts`/`pos.service.ts` sin lógica) | `simulators/apps/pos/src/*`, `compose.yaml` |
| Rutas frontend ya creadas | Existen como **mockups estáticos con datos hardcodeados**, no conectadas a API real | `frontend/app/cart/availability/page.tsx`, `frontend/app/operations/inventory/page.tsx`, `frontend/app/admin/simulators/page.tsx` |
| Acción "Comprobar disponibilidad" en `/cart` → navega a `/cart/availability` | Ya integrada por SGO2-5 | frontend cart |
| Esquema `integration` reservado (probable hogar de `outbox_jobs`) | Vacío, pendiente de SGO2-3 | migración base |

## 3. Qué falta por crear, ticket por ticket

### SGO2-8 — Inventario y disponibilidad (7 pts, bloquea SGO2-9 y SGO2-11)
- Migraciones: `locations`, `inventory_balances` (SKU+ubicación, `available = physical - reserved`, nunca negativo), `inventory_movements` (entrada/salida/ajuste con motivo, actor, UTC, `correlationId`, idempotencia). Semilla `STORE-01..32` + `DC-01..02`.
- Módulo `backend/apps/api/src/inventory/` completo (aplicación/dominio/infraestructura), endpoints `GET /inventory`, `GET /inventory/:sku`, `POST /inventory/movements`, filtros/paginación, índices SKU+ubicación.
- Frontend cliente: bloque "Disponibilidad por ubicación" en `/products/:productId` (extendiendo el punto de extensión que dejó SGO2-2), y **crear `/cart/availability` reemplazando el mock actual** por datos reales de la API (estados skeleton/vacío/error/no-disponible).
- Panel interno: `/operations/inventory` (reemplazar mock), `/operations/inventory/:sku` (detalle + historial), `/operations/inventory/movements/new` (formulario). Acceso `INVENTORY/LOGISTICS/ADMIN`; clientes sin acceso a `/operations/*`.
- Pruebas: movimientos duplicados/concurrentes, 34 ubicaciones, permisos, UI conectada.

### SGO2-9 — Reservas temporales (8 pts, depende de SGO2-8, bloquea SGO2-12)
- Migraciones `reservations` y `reservation_items` (carrito/orden, estado, `expires_at`, cantidades, ubicación).
- Implementar `InventoryReservationPort` de verdad + endpoints `POST /reservations`, `GET /reservations/:id`, `POST /reservations/:id/consume`, `POST /reservations/:id/release`. Reserva atómica multi-ítem (actualización condicional/bloqueo ordenado), rollback total si un ítem no alcanza.
- Worker de expiración idempotente, intervalo configurable, registrado en `WorkerService` (hoy vacío).
- Errores explícitos `INSUFFICIENT_STOCK` y `RESERVATION_EXPIRED`.
- Frontend: nueva pantalla `/cart/reservation` (tercera tras `/cart/availability`), contador basado en `expiresAt` del servidor; vista operativa `/operations/inventory/reservations`.
- Pruebas: 100 clientes/10 unidades, multi-ítem con rollback, carrera consumir-vs-vencer, reinicio de worker con reservas vencidas.

### SGO2-10 — POS Simulator (5 pts, sin bloqueos, puede iniciar ya)
- Dar vida real a `simulators/apps/pos` (hoy vacío): `POST/GET /stores/:storeId/events`, `GET /health`, `GET/PUT /__admin/scenario`, `POST /__admin/reset`; un solo servicio parametrizado representando `STORE-01..32`; idempotencia por `eventId+storeId`; escenarios `SUCCESS/HTTP_500/TIMEOUT/OFFLINE/DUPLICATE_ACK`.
- Publicar contrato OpenAPI del simulador (para que el adaptador de SGO2-11 se construya sin tocar el simulador).
- Frontend técnico `/admin/simulators/pos` **vía proxy de SGO-Logic** (el navegador nunca llama directo al contenedor POS) — reemplaza tarjeta estática actual en `/admin/simulators`.
- Pruebas: escenarios deterministas, reset, evento repetido.

### SGO2-11 — Integración eventos POS (6 pts, depende de SGO2-8 + SGO2-10 + **SGO2-3 Outbox, hoy To Do sin avance**)
- Migración `pos_deliveries` (eventId, storeId, versión, estado, intentos, `nextAttemptAt`, ACK, error saneado).
- Adaptador HTTP hacia el POS Simulator; consumir el Outbox de SGO2-3 (aún no existe) para crear entregas; reintentos con backoff, deduplicación, aislamiento por tienda (una tienda caída no bloquea las otras 31 ni la venta).
- Frontend: `/operations/inventory/pos-deliveries` (resumen por tienda), `/operations/inventory/pos-deliveries/:storeId`, pestaña "Sincronización POS" en `/operations/inventory/:sku`. Reprocesar `DEAD_LETTER` solo `ADMIN`.
- **Bloqueado de facto** hasta que exista `enqueue()`/handlers del Outbox — ver riesgo en sección 4.

### SGO2-12 — Validar concurrencia (4 pts, cierre, depende de SGO2-9 + SGO2-11)
- No crea vistas nuevas; construye una suite reproducible (Postgres/API/worker/POS Simulator reales) que ejercita: 100 clientes por 10 unidades, expiración/consumo simultáneo, reinicio del worker, 32 tiendas con una caída, reenvío del mismo `eventId`, y verifica el resultado leyendo las pantallas ya construidas (`/operations/inventory`, `/operations/inventory/:sku`, `/operations/inventory/reservations`, `/operations/inventory/pos-deliveries`).
- Debe correr con un solo comando y salir con código no-cero si se rompe una invariante (cero sobreventa, cero duplicados lógicos POS).

## 4. Inconsistencias y riesgos detectados

1. **SGO2-3 (Outbox) sigue en "To Do" sin avance registrado.** SGO2-11 depende directamente de `enqueue()`/handlers/estados del Outbox. Si no arranca pronto, SGO2-11 queda bloqueado aunque SGO2-8 y SGO2-10 estén listos. Acción: confirmar con el dueño (asignado como "TurtleRabbi" en Linear) fecha estimada antes de planear la semana de SGO2-11.
2. **`LocationAvailabilitySlot` no existe en el código**, pese a que el README de Fase2 dice literalmente que el detalle de producto "conserva `LocationAvailabilitySlot` como extensión estable para SGO2-8". Grep confirma cero referencias reales — es solo una intención documentada. SGO2-8 debe definir ese contrato desde cero en `libs/contracts` y luego ajustar el README/DDA si el nombre final cambia.
3. **Los tres mockups de frontend que tocan mis tickets están hardcodeados**, no son un punto de partida funcional: `/cart/availability` genera stock falso con `setTimeout`, `/operations/inventory` muestra "2 Centros / 32 tiendas" como texto fijo, y la tarjeta "POS" en `/admin/simulators` es estática. Hay que tratarlos como reemplazo total de la lógica de datos, no como código a extender.
4. **Persistencia sin decisión unificada:** catálogo usa entidades TypeORM, carrito usa SQL crudo con transacciones manuales. Inventario/reservas necesitan alta concurrencia seria (bloqueos ordenados, `SKIP LOCKED`-like, saldos nunca negativos) — vale la pena decidir explícitamente el patrón antes de escribir la primera migración, en vez de heredarlo por inercia.
5. **SGO2-6 (integración catálogo-carrito) volvió a "To Do"** tras haber estado "Done", y valida `/cart/availability` como integración de solo lectura contra mi módulo. Cambios en el contrato de disponibilidad que yo defina en SGO2-8 pueden reabrir ese ticket de Daniel; conviene coordinar el shape de la respuesta antes de fijarlo.
6. **El puerto `InventoryReservationPort` ya está congelado en `libs/contracts`** con la firma `reserve(cart, ttlSeconds, context)`. SGO2-9 debe implementarlo tal cual (no renombrar métodos) porque Órdenes (otro ticket) puede depender de un fake contra esa misma interfaz sin esperar la implementación real.
7. **No hay documento de arquitectura Fase 2 (DDA/ADR) dentro de `Fase2/`** — el único DDA con ADRs está en `Fase1/docs/informe.md` (ADR-002 ya define Outbox+adaptadores; ADR-004 exige consistencia fuerte relacional para inventario y órdenes: "evitar vender dos veces la misma unidad" es un driver explícito de negocio, no solo un detalle técnico). Cualquier cambio de diseño mío en Fase 2 (p. ej. shape final de `inventory_balances` o del contrato de disponibilidad) debería registrarse como adenda/ADR nuevo, no solo en código.

## 5. Tickets relacionados de otros integrantes (contexto, no acción mía)

- **SGO2-2** (Catálogo, Daniel A., **Done**): cerró `ProductRef` y dejó explícitamente un "espacio/componente de extensión estable" en el detalle de producto para que SGO2-8 no reescriba la pantalla.
- **SGO2-5** (Carrito unificado, Daniel A., **Done**): entrega `CartSnapshot` inmutable, control optimista por `version`/409 `CART_VERSION_CONFLICT`, y el botón "Comprobar disponibilidad" que ya navega a `/cart/availability`.
- **SGO2-6** (Integración catálogo-carrito, Daniel A., **To Do**, reabierto): validará `/cart/availability` como integración de solo lectura contra mi API; Daniel explícitamente no implementa el panel de inventario.

## 6. Reconocimiento actualizado — sesión SGO2-9 (2026-09-22)

`develop` trajo bastante código nuevo desde SGO2-8/SGO2-10: Outbox completo, checkout/órdenes, pagos y catálogo/carrito. Esto es lo que verifiqué yo mismo (leyendo el código y, donde hizo falta, contra Postgres real vía Docker) antes de tocar nada de SGO2-9.

**1. Outbox (SGO2-3) — terminado, no es una dependencia de este ticket.** Vive en `backend/libs/outbox/src/` (`OutboxService.enqueue(manager, job)` transaccional, `integration.outbox_jobs`, `OutboxWorkerService` con polling en `apps/worker`). Checkout ya lo usa para encolar `orders.order-placed.v1` dentro de la misma transacción de la orden. Reservas no necesita Outbox: actúa síncrono dentro de su propia transacción.

**2. Checkout/Órdenes (SGO2-13/14) — el punto de integración ya existe y llama de verdad al puerto.** `backend/apps/api/src/checkout/application/checkout.service.ts` invoca `InventoryReservationPort.reserve()` antes de la transacción de la orden (si `dto.reservationId` no viene ya) y `consume()` después del commit (best-effort, sin reintento — hay un TODO explícito). El binding en `checkout.module.ts` apuntaba a `FakeInventoryReservationAdapter` (siempre `'DC-01'`, sin validar stock real); confirmé por grep que solo se usaba ahí (los tests mockean el puerto directamente), así que lo reemplacé sin tocar ningún test existente. El frontend de checkout (`/checkout/review`) ya leía/escribía `sessionStorage['checkout_reservation_id']` — no hubo que tocarlo.

**3. Patrón de workers — ya no es un `WorkerService` monolítico.** `backend/apps/worker/src/` se reestructuró en módulos por dominio (`outbox/`, `payments/`, `billing/`). El patrón idiomático de worker periódico configurable es `PaymentReconciliationSweeper` (`setInterval` + `ConfigService.get('X_INTERVAL_MS', default)`, guard de reentrancia, `OnApplicationBootstrap`/`OnModuleDestroy`). Repliqué ese patrón exacto en `ReservationExpirationSweeper` (`RESERVATION_EXPIRATION_SWEEP_INTERVAL_MS` / `_BATCH_SIZE`).

**4. `InventoryReservationPort` — confirmado congelado, sin implementación real previa.** `reserve(cart, ttlSeconds, context)` / `consume(reservationId, context)` / `release(reservationId, context)` sin cambios. Implementé la interfaz tal cual, sin renombrar nada.

**5. Inventario (mío, SGO2-8) — nadie lo tocó, pero confirmé un hueco de diseño real.** `inventory.inventory_balances` (`physical`, `reserved`, `CHECK physical >= reserved`) sigue igual. Confirmé leyendo `InventoryService.createMovement()` que **nunca escribe `reserved`** — esa columna era tierra de nadie hasta este ticket. Decisión de diseño (documentada en el código): reservas accede a `inventory_balances` con su propio `DataSource`/SQL crudo y locking (`FOR UPDATE` ordenado ascendente por `sku_id`), sin pasar por `InventoryService`, porque mezclar el dominio de movimientos (auditoría de `physical`) con el de reservas (`reserved`) acoplaría dos ciclos de vida distintos.

**6. Bug real encontrado y corregido en esta sesión: `customer_id` no es un concepto único.** `identity.customers` (perfil de cliente, dueño de `cart.carts.customer_id`) y `identity.users` (cuenta autenticada, dueña de `orders.orders.customer_id`) son dos tablas distintas con dos UUIDs distintos para la misma persona. Mi primer intento usó `user.customerId || user.id` (el patrón de carrito) también para `reservations.customer_id` (FK a `identity.users`), lo cual violaba la FK en cuanto `user.customerId` existía (rol CLIENT). Lo detecté corriendo la prueba de concurrencia real contra Docker (no lo habría visto con mocks). Corregido: `reservations.customer_id` = `user.id` (o `context.actorId` en el adaptador de checkout), igual que `orders.customer_id`; `user.customerId || user.id` se sigue usando *solo* para la búsqueda del carrito.

**7. Riesgo ya documentado en la sección 4, sigue sin resolver (no es de este ticket):** ninguna parte de Órdenes llama a `release()` al cancelar una orden. Con mi diseño (`consume()` deja `reserved` incrementado permanentemente), una orden cancelada después de pagar deja esas unidades reservadas para siempre. Anotado para el equipo de Órdenes/Pagos.

### Decisiones de diseño de `reserve()`/`consume()`/`release()` (no estaban especificadas en el ticket)

- Ubicación por ítem: se bloquean con `FOR UPDATE` todas las filas de `inventory_balances` de ese SKU (orden `DC` antes que `STORE`, luego `location_id` ascendente) y se elige la primera con `physical - reserved >= quantity`. Una sola ubicación por ítem, sin fraccionar.
- Orden de locking consistente en todas las rutas (`reserve`/`consume`/`release`/expiración): ascendente por `sku_id`, para que dos transacciones concurrentes con SKUs solapados nunca hagan deadlock.
- `consume()` **no** toca `physical` ni decrementa `reserved` — solo transiciona a `CONSUMED`. La unidad ya se vendió y no debe volver a aparecer disponible; el hueco de "liberar al cancelar" (punto 7) es consecuencia directa de esta decisión.
- `release()`/expiración **sí** decrementan `reserved`. Expiración perezosa: `consume()`/`release()` comparan `expires_at` contra `now()` bajo el mismo lock antes de decidir, además del worker en background — así la carrera "consumir vs. vencer" siempre resuelve a un único resultado (verificado con un test real contra Postgres, ver sección de pruebas del PR).
- Errores `INSUFFICIENT_STOCK`/`RESERVATION_EXPIRED` van como substring dentro del `message` de la excepción (`ConflictException`), igual que el repo ya hace con `INSUFFICIENT_PHYSICAL_STOCK` — confirmé que `ProblemDetailsFilter` no expone un campo `code` estructurado, solo `detail` = mensaje.
- `POST /reservations` acepta ítems explícitos (`{skuId, quantity}[]`) además del modo por defecto (deriva del carrito vigente), para poder probar concurrencia real sin tener que armar 100 carritos.

## 8. Reconocimiento actualizado — sesión SGO2-11 (2026-09-23)

Rama `feature/sgo2-eventos-pos`. Nota: el commit base de esta rama ya incluye SGO2-9 completo (commits `202307775: SGO2-9 completo...` en el log), a diferencia de lo que yo mismo indiqué en la sesión anterior ("aún en PR sin mergear"); no bloquea nada, solo lo dejo anotado porque contradice mi propio comentario previo.

**Aviso de seguridad de subagentes:** para esta sesión usé únicamente agentes `Explore` (sin herramientas de escritura) para el reconocimiento, no `fork`/`Agent` genérico como en el incidente de SGO2-9. Verifiqué `git status` limpio después de cada uno — sin incidentes esta vez.

### 8.1 Outbox (SGO2-3) — contrato confirmado, incluye el fix de allowlist

`OutboxService.enqueue(transactionManager: EntityManager, job)` exige transacción activa, hace `INSERT ... ON CONFLICT (job_type, deduplication_key) DO NOTHING` + verificación de payload si ya existía (incluso lanza si la misma dedup key se reusa con payload distinto). Un `OutboxJobHandler` (`{jobType, handle(job, {signal})}`) se registra en `onModuleInit` vía `OutboxHandlerRegistry.register(this)`, agrupado en un `*-worker.module.ts` (ver `billing-worker.module.ts`). El dispatcher (`outbox-job-dispatcher.service.ts`) reclama un lote con `FOR UPDATE SKIP LOCKED` y procesa **cada job del lote en paralelo vía `Promise.all`**, capturando éxito/fallo de forma independiente — confirmado: un job fallido (p. ej. una tienda caída) nunca bloquea ni retrasa los demás jobs del mismo lote ni de lotes siguientes. Esto es exactamente la garantía de aislamiento por tienda que pide el ticket; no necesito construir nada propio para lograrla, solo un job por (evento, tienda).

`integration.outbox_jobs` ya tiene columna `last_error_sanitized` — el dispatcher persiste ahí lo que sea que traiga el error lanzado por el handler. Como `OutboxJobError` solo permite códigos de un allowlist fijo (`OUTBOX_ERROR_CODES`) y su `message` es literalmente el código (`super(code)`, sin texto libre), **el saneamiento del error ya es automático** siempre que el handler solo lance `OutboxJobError` y nunca deje escapar una excepción cruda con texto del proveedor. No necesito mi propia columna de error en `pos_deliveries`.

Patrón de referencia elegido para el handler: **no** el de pagos (`PaymentReconciliationHandler`, más acoplado a su propio dominio) sino `InvoiceGenerationHandler` (`apps/worker/src/billing/invoice-generation.handler.ts`) + `SatHttpAdapter`: el adapter HTTP nunca lanza, siempre devuelve un resultado tipado (`CERTIFIED`/`REJECTED`/`PENDING` con `reason`), y es el *handler* quien decide `throw new OutboxJobError('PROVIDER_TIMEOUT')` solo cuando el resultado indica reintentar. Replico ese mismo estilo para el adaptador POS.

**Fix reciente del compañero (`outbox-payload-projection.ts`):** `projectOutboxPayload(jobType, payloadVersion, aggregateType, aggregateId, payload)` es una allowlist explícita — un `if` por `jobType` conocido que valida `aggregateType` y delega a un proyector privado con `hasExactKeys(...)` estricto; cualquier `jobType` no registrado devuelve `null` (nunca expone el JSON crudo). Agregar mi propio `jobType` (`pos.inventory-event.v1`, `aggregateType: 'POS_DELIVERY'`) a esta allowlist es la extensión esperada del mecanismo, no "tocar lógica de otro módulo".

### 8.2 POS Simulator (SGO2-10) — proxy admin vs. adaptador de entrega, deben ser distintos

`PosSimulatorProxyService` (`apps/api/src/admin/pos-simulator/`) es exclusivamente para el panel `/admin/pos-simulator` (rol **ADMIN** únicamente, vía `@Roles('ADMIN')` a nivel de controlador): salud, get/set de escenario, reset, listar histórico. Lanza `HttpException` directamente (no devuelve un resultado tipado) — no sirve para mi caso de uso porque necesito que el *handler* del worker decida el código `OutboxJobError`, no que el adaptador tire una excepción de Nest. Construyo un **adaptador nuevo** (`PosDeliveryHttpAdapter`, en una lib compartida `libs/pos-integration`, no en `apps/api/src/admin`) que llama `POST /stores/:storeId/events` (el endpoint de negocio del simulador, no `/__admin/*`) y devuelve un resultado tipado, igual que `SatHttpAdapter.certify()`.

Contrato confirmado del simulador (`simulators/apps/pos/src/pos-events.service.ts`): `POST /stores/:storeId/events` con `{eventId, type?, payload?}` → 200 `{eventId, storeId, type, payload, ack:true, duplicate, receivedAt}` si el escenario es `SUCCESS`/`DUPLICATE_ACK`; 503 si `OFFLINE`; 500 si `HTTP_500`; 408 si `TIMEOUT`. El simulador **ya dedupea por `eventId+storeId`** (responde lo mismo persistido sin reprocesar el escenario activo si el evento ya existía) — mi lado solo necesita evitar reenviar de más, no evitar que el simulador procese dos veces.

Variables de entorno POS existentes (`POS_BASE_URL`, `POS_SIMULATOR_REQUEST_TIMEOUT_MS`, `POS_TIMEOUT_SCENARIO_DELAY_MS`) **no tienen entrada en `environment.validation.ts`** (el schema Joi termina en `.unknown(true)`, a diferencia de `PAYKLIK_*`/`MESSAGING_*` que sí tienen bloque Joi completo) — inconsistencia preexistente, no la corrijo (fuera de alcance), pero sigo el mismo patrón sin Joi para mi variable nueva `POS_EVENT_DELIVERY_TIMEOUT_MS` (timeout del *adaptador de entrega* del worker, distinto de `POS_SIMULATOR_REQUEST_TIMEOUT_MS` que es el timeout del *proxy admin* de la API — dos clientes HTTP distintos, dos configuraciones distintas, mismo criterio que ya separa `PAYKLIK_REQUEST_TIMEOUT_MS` de otros timeouts).

### 8.3 SGO2-8 (inventario) — no publica nada todavía; es el primer origen de estos eventos

`InventoryService.createMovement()` no importa `OutboxService` ni nada de `@sgo/outbox` — confirmado, es terreno virgen. Diseño: **un evento por movimiento, no un "fan-out a las 32 tiendas"**. Cada movimiento ya ocurre en una ubicación (`location.id`); si esa ubicación es `STORE-XX` (nunca si es `DC-XX`, que no tiene terminal POS), justo antes de `commitTransaction()` (después del `INSERT` en `inventory_movements`, con el mismo `queryRunner.manager`) encolo un job Outbox y un registro en mi tabla nueva `inventory.pos_deliveries`, ambos dentro de la misma transacción del movimiento — si el commit falla, ni el job ni el registro de entrega quedan huérfanos. La frase del ticket "una tienda caída no bloquea la entrega a las otras 31" se cumple porque cada tienda tiene sus propios jobs independientes (ver 8.1), no porque yo reparta un evento a 32 tiendas a la vez.

### 8.4 Diseño de `pos_deliveries` (deliberadamente delgada)

No duplico `status`/`attempts`/`next_attempt_at`/`last_error_sanitized`: esos ya viven en `integration.outbox_jobs` y los leo con un `JOIN` sobre `outbox_job_id` al listar/consultar (una sola fuente de verdad, cero riesgo de desincronización). `pos_deliveries` solo guarda lo que el Outbox no modela: `event_id`, `store_id`, `movement_id`, `sku_id` (para la pestaña "Sincronización POS" de `/operations/inventory/:sku`), `ack`/`acked_at` (respuesta específica del simulador, no del Outbox), `payload_version`, `correlation_id`. `UNIQUE (event_id, store_id)` replica la misma unicidad que ya exige el simulador del lado receptor.

### 8.5 Reprocesar DEAD_LETTER — ya existe genérico, reutilizo en vez de construir

`POST /admin/outbox/jobs/:jobId/reprocess` (rol ADMIN, Idempotency-Key obligatoria) ya existe y es completamente genérico (`OutboxReprocessService.reprocessDeadLetter`). El frontend ya tiene el componente reutilizable `OutboxReprocessAction` (`features/outbox/components/`) con modal de confirmación accesible e idempotencia por `useRef`. No construyo nada nuevo para "reprocesar solo ADMIN, con confirmación": importo ese componente en la pantalla de detalle de entregas POS, pasándole `jobId={delivery.outboxJobId}` y `enabled={delivery.status === 'DEAD_LETTER'}`, y controlo la visibilidad del botón por rol ADMIN yo mismo alrededor de él.

### 8.6 Frontend: `/operations/inventory/:sku` no tiene sistema de tabs

Es una columna vertical de secciones fijas (balance, historial de movimientos), sin tabs reales. "Sincronización POS" se agrega como una sección más (mismo patrón `rounded-2xl border` + tabla `text-xs`), no como una pestaña nueva — no invento un sistema de tabs que no existe en el resto del código.

### 8.7 Riesgos/decisiones a confirmar con el equipo

1. Igual que con reservas, valga la pena verificar si algún otro flujo nuevo del equipo también usa `user.customerId` donde correspondía `user.id` (o viceversa) — no aplica directamente a este ticket (no hay concepto de cliente aquí), pero lo dejo como recordatorio recurrente tras el bug de la sesión anterior.
2. `POST /stores/:storeId/events` no requiere autenticación del lado del simulador (es un actor externo simulado) — confirmar que la red interna de Docker (`internal`, sin exponer el puerto del simulador al host salvo por el proxy) sigue siendo el único control de acceso, como ya es el caso para PayKlik/SAT/LogiExpress.

## 9. Reconocimiento y hallazgos — sesión SGO2-12 (2026-09-23)

Rama `feature/sgo2-validar-concurrencia`, igual a `origin/develop` (`17a04fb`), que ya trae el lote de logística/envíos (`shipments`, `shipment-origin-resolver.service.ts`) y el de incidencias/devoluciones (`incidents`). Todo lo de esta sección se verificó leyendo el código **y** reproduciéndolo contra el stack real de `docker compose` (2 réplicas de API detrás de nginx, worker, POS Simulator, Postgres 17). La evidencia está en `docs/fase2/evidencia/sgo2-12/`.

### 9.0 Prioridad de los hallazgos

| # | Hallazgo | Dueño | Severidad | Estado |
|---|---|---|---|---|
| 1 | **GAP-OUTBOUND: nadie genera el OUTBOUND al despachar** | Logística (conectar) · Javier (capacidad) | **CRÍTICO · URGENTE** | **DELIVERY conectado** (§9.5, con aprobación del equipo). **PICKUP sigue abierto** |
| 2 | D1 + D6 + D2: una devolución de 3+ ítems reingresa solo el 1.º, responde 500 y cada reintento vuelve a sumarlo | Incidencias | Crítico | Reportar, no corregido |
| 3 | D3: `process` concurrente reingresa N veces | Incidencias | Alto | Reportar, no corregido |
| 4 | D4: RETURN sobre órdenes no despachadas infla `physical` y deja `reserved` retenido | Incidencias | Alto | Reportar, no corregido |
| 5 | D5: `locationId` exige UUID (no se puede elegir dónde reingresa) | Incidencias | Medio | Reportar, no corregido |
| 6 | D7: número de incidencia no seguro en concurrencia → 500 | Incidencias | Medio | Reportar, no corregido |
| 7 | Reservas fantasma al cancelar una orden pagada (§6 punto 7, SGO2-9) | Órdenes/Pagos | Alto | Ya anotado; **por debajo** del GAP |
| 8 | H1/H2: el resolver de origen de envío lee inventario fuera de transacción y no se amarra a la ubicación de la reserva | Logística | Medio | Reportar, no corregido |
| 9 | L1: re-despachar un envío que ya tiene guía termina en DEAD_LETTER (duplicate key en `tracking_events` clasificado como `PROVIDER_TIMEOUT`) | Logística | Medio (alto para inventario, ver §9.5) | Reportar, no corregido |

El GAP va por encima de la cancelación porque afecta **cada venta exitosa**, no solo las canceladas.

### 9.1 CRÍTICO / URGENTE — GAP-OUTBOUND: ninguna venta descuenta `physical` nunca

**Decisión confirmada (H3):** `consume()` se queda como está. "Reservado" significa comprometido pero no despachado. El descuento físico real (OUTBOUND) corresponde al **despacho**, no al pago/checkout.

**El vacío:** busqué en `apps/` y `libs/` y ningún flujo convierte una reserva `CONSUMED` en OUTBOUND. `shipments.service.ts` crea el envío y `shipment-dispatch.handler.ts` emite la guía con LogiExpress, pero ninguno toca `inventory_balances`. `InventoryService.createMovement()` solo se invoca desde el panel o la API manual.

**Efecto acumulativo, medido contra el stack real** (`report-cross-module-findings.mjs`, escenario GAP):

1. Cada venta hace `reserved += q` y `physical` no cambia. Con el volumen, `reserved` crece sin límite y `physical` deja de representar lo que hay en bodega: el panel `/operations/inventory` muestra unidades que ya salieron.
2. En el caso puro, `available = physical - reserved` sigue saliendo numéricamente bien, porque ambos están inflados por la misma cantidad. **El colapso de `available` hacia cero ocurre en cuanto alguien intenta reconciliar el stock real**, que es exactamente lo que haría inventario o logística durante la demo al ver números raros:
   - **Registrar a mano el OUTBOUND del despacho** (la única herramienta disponible hoy): baja `physical` y `reserved` sigue igual, así que cada venta se descuenta **dos veces** de `available`. Medido: 10 unidades, 3 vendidas y despachadas, OUTBOUND manual de 3 → `available = 4` en vez de 7. Con suficientes ventas de prueba, `available` llega a 0 y se rechazan reservas (`INSUFFICIENT_STOCK`) aunque haya stock real.
   - **Ajustar al conteo físico real cuando se despachó todo lo vendido:** es imposible. `createMovement` rechaza con `409 INSUFFICIENT_PHYSICAL_STOCK` porque `physical < reserved` está prohibido y `reserved` nunca bajó. Medido: 4 unidades, 4 vendidas, ajuste −4 → 409.
3. Los eventos POS de SGO2-11 nunca reciben la salida física de una venta despachada desde tienda. El POS de cada tienda sigue viendo el stock previo a la venta.

**Riesgo de demo:** con decenas de ventas de prueba, `reserved` y `physical` inflados se ven en el panel. El primer "arreglo manual" hunde `available` y bloquea nuevas compras.

**Lo que hice en mi módulo (sin conectarlo a logística):**

- **Puerto nuevo** `InventoryFulfillmentPort.fulfill(reservationId, context)`, en `backend/libs/contracts/src/inventory/inventory-fulfillment.port.ts` (token `INVENTORY_FULFILLMENT_PORT`). Es separado de `InventoryReservationPort` a propósito: ese puerto está congelado para Órdenes/checkout (con fakes), y agregarle un método rompería a sus implementadores.
- **Lógica** en `ReservationsStore.fulfillReservation()` (`backend/libs/reservations/src/reservations.store.ts`), con el mismo locking que `consume`/`release`: primero `SELECT ... FOR UPDATE` de la fila de la reserva, luego `FOR UPDATE` de cada saldo en orden ascendente por `sku_id`. En una sola transacción hace `physical -= q` **y** `reserved -= q` en la ubicación que asignó la reserva, e inserta un movimiento `OUTBOUND` auditable (actor, correlationId, `physical_after`/`reserved_after`). Solo acepta reservas `CONSUMED` (`409 RESERVATION_NOT_CONSUMED` en otro caso). Es idempotente por ítem con `inventory_movements.idempotency_key = reservation-fulfill:<reservationId>:<skuId>` (UNIQUE ya existente), **sin migración nueva**. Llamarla de nuevo devuelve `alreadyFulfilled: true` sin descontar otra vez.
- **Adaptador** `InventoryFulfillmentAdapter` (`backend/apps/api/src/reservations/infrastructure/adapters/inventory-fulfillment.adapter.ts`), registrado y exportado por `ReservationsModule`. Si el ítem sale de una `STORE-XX`, encola el evento POS OUTBOUND (Outbox + `pos_deliveries`) dentro de la misma transacción, con el mismo criterio que `createMovement`.
- **Endpoint** `POST /reservations/:id/fulfill` (roles `INVENTORY`, `LOGISTICS`, `ADMIN`) para operación manual y pruebas.
- **Integración:** hecha en SGO2-12 con aprobación explícita del equipo; ver §9.5.

### 9.2 Incidencias/devoluciones — bugs de otro compañero (no tocados)

Todos se reprodujeron contra el stack real con órdenes fixture insertadas en `orders.*`. No hay datos de otros usuarios involucrados. Ninguno libera ni despacha la reserva `CONSUMED` de la orden devuelta; ese es el primo del hallazgo SGO2-9 de cancelación.

**D1 — Solo se reingresa el primer ítem de una devolución multi-ítem.**
- Dónde: `apps/api/src/incidents/application/incidents.service.ts:501-519` y `apps/api/src/inventory/application/inventory.service.ts:230-235`.
- Mecánica: el loop llama `createMovement()` por cada ítem con el **mismo** `context` y el mismo `Idempotency-Key`. `createMovement` busca primero un movimiento con esa llave; desde el segundo ítem encuentra el del primero y lo devuelve sin tocar stock.
- Reproducción (7a): devolución de 3 SKUs × 1 unidad → SKU1 5→6, SKU2 5→5, SKU3 5→5.
- Sugerencia (no aplicada): derivar una llave por ítem, por ejemplo `${key}:${orderItemId}`.

**D6 — `inventory_movement_id VARCHAR(100)` no cabe con 3+ ítems → 500 después de reingresar.**
- Dónde: `libs/database/src/migrations/1789004400000-create-incident-tables.ts:21` y `incidents.service.ts:521-523`.
- Mecánica: se guarda `movementIds.join(',')`. Tres UUID con dos comas son 110 caracteres, y `updateStatus` falla con `value too long for type character varying(100)`. Pasa también con 3 ids distintos, así que no desaparece al corregir D1.
- Reproducción (7a): `POST /incidents/:id/process` → 500. La incidencia queda `APPROVED`, con el stock del ítem 1 ya aplicado e `inventory_movement_id` NULL.

**D2 — El reingreso ocurre antes de persistir el estado; cada reintento lo repite.**
- Dónde: `incidents.service.ts:490-531` (reingreso, fuera de transacción) frente a `:538-577` (transacción que guarda status e `inventoryMovementId`).
- Mecánica: si cualquier cosa falla después de reingresar (hoy siempre D6 con 3+ ítems), el stock queda sumado y sin registrar. El operador reintenta con otra `Idempotency-Key` y se vuelve a sumar.
- Reproducción (7c): 3 intentos de `process` sobre la misma devolución → SKU1 5→6→7→8 (tres respuestas 500).
- Sugerencia (no aplicada): llave determinista por incidencia e ítem, y reingreso dentro de la misma transacción que el cambio de estado.

**D3 — Check-then-act sin lock en `processIncident` y `createIncident`.**
- Dónde: `incidents.service.ts:432-445` (estado leído con `findById` sin `FOR UPDATE`) y `:169-175` (`getReturnedQuantityForOrderItem` sin lock).
- Reproducción (7b): 5 `process` concurrentes sobre una devolución de 1 unidad → los 5 responden 200 y el stock sube **+5**. En la creación, varias devoluciones simultáneas del mismo ítem (cantidad comprada 1) pueden pasar la validación; en algunas corridas se aceptaron 2. En otras lo tapa D7, porque esas solicitudes mueren con 500.
- Sugerencia (no aplicada): `SELECT ... FOR UPDATE` de la incidencia (o `UPDATE ... WHERE status IN (...) RETURNING`) antes de compensar, y lock de la orden al validar cantidades.

**D4 — RETURN aceptado sobre órdenes no despachadas; reingreso a `DC-01` por defecto; `reserved` queda retenido.**
- Dónde: `incidents.service.ts:89-95` (`PAID`/`CONFIRMED`/`PREPARING` son elegibles para RETURN) y `:499` (`dto.locationId || 'DC-01'`).
- Reproducción (7d): venta de 2 unidades en STORE-20 (reserva `CONSUMED`) y orden `PAID` nunca despachada. El RETURN se acepta (201) y se procesa. Resultado: `physical` total 5→7 (la mercadería nunca salió), las 2 unidades aparecen en `DC-01` (otra ubicación), y `reserved` en STORE-20 sigue en 2 para siempre.
- Nota: una orden no despachada debería ir por cancelación y `release()` de su reserva, no por devolución.

**D5 — `ProcessIncidentDto.locationId` exige `@IsUUID()`, pero las ubicaciones son códigos.**
- Dónde: `libs/contracts/src/incidents/incident.contracts.ts:108`.
- Reproducción (7d): `process` con `{ locationId: 'STORE-20' }` → `400 locationId must be a UUID`. No hay forma de elegir dónde reingresa; siempre cae en `DC-01`, lo que agrava D4.

**D7 — `generateNextIncidentNumber` no es seguro en concurrencia.**
- Dónde: `apps/api/src/incidents/infrastructure/persistence/incidents.repository.ts:37-45` (`COUNT(*) + 1` fuera de la transacción del INSERT).
- Reproducción (7b): 5 creaciones simultáneas → 4 responden `500 duplicate key incidents_incident_number_key`.
- Sugerencia (no aplicada): secuencia de Postgres o reintento ante el `23505`.

### 9.3 Logística — `shipment-origin-resolver.service.ts` (no tocado)

- **H1:** `resolveOrigin()` lee `inventory_balances` con `this.dataSource.query()`, otra conexión del pool fuera de la transacción del envío (`shipment-origin-resolver.service.ts:117-122`, invocado desde `shipments.service.ts:141`). **No interfiere** con el `FOR UPDATE` de reservas/inventario: en PostgreSQL una lectura MVCC no bloquea ni espera a un `FOR UPDATE`. El riesgo es otro: decide sobre una foto que puede cambiar en el momento, sin bloquear ni comprometer nada. Dos envíos simultáneos pueden elegir el mismo origen con el mismo stock.
- **H2:** el origen elegido no se amarra a la ubicación de la reserva (`reservation_items.location_id`). Por el GAP, las unidades de la propia orden cuentan como `reserved`, así que el resolver puede elegir otra ubicación distinta de donde están comprometidas. Si logística conecta `fulfill()`, este queda como el punto a coordinar: `fulfill()` descuenta en la ubicación de la reserva, no en la que eligió el resolver.

### 9.4 Suites de validación SGO2-12

| Comando (desde `Fase2/`, con `docker compose up -d --build`) | Qué valida | Salida |
|---|---|---|
| `node scripts/validate-sgo2-domain.mjs` | Escenarios 1-6, **solo mi dominio** | `0` dominio sano · `1` invariante rota · `2` infraestructura |
| `node scripts/report-cross-module-findings.mjs` | GAP + 7a-7d (D1-D7) | `10` known issues reproducidos (esperado hoy) · `0` todos corregidos · `1` falló `fulfill()` (regresión mía) · `2` infraestructura |

Evidencia: `docs/fase2/evidencia/sgo2-12/<reporte>-<timestamp>.{json,txt}` más la copia `<reporte>-latest.{json,txt}`, lista para bitácora/DDA. Ambos scripts crean un SKU aislado por escenario (sin tocar el catálogo real) y restauran el worker y los escenarios del POS Simulator al terminar.

### 9.5 Conexión de `fulfill()` al despacho real (SGO2-12, aprobada por el equipo)

**Dónde:** `backend/apps/worker/src/logistics/shipment-dispatch.handler.ts`, rama `result.status === 'CREATED'`, **justo después** de que se confirma la transacción que pasa el envío a `PREPARING` y registra el tracking event. Es una llamada a un método privado nuevo, `fulfillDispatchedInventory(payload)`. Más allá de eso, el handler solo cambia en un parámetro del constructor (`@Inject(INVENTORY_FULFILLMENT_PORT)`). `logistics-worker.module.ts` importa `InventoryFulfillmentModule`. No se reestructuró nada más del handler.

**Por qué en proceso y no por HTTP:** el handler corre en el worker, el mismo monorepo y la misma base de datos que la API. Llamar al puerto en proceso:
- evita darle al worker credenciales o un JWT de servicio que hoy no existen;
- no añade un salto de red con sus propios timeouts;
- deja el OUTBOUND con el mismo locking y la misma transacción que cualquier otra operación de reservas.

Para que el worker pudiera usarlo, el adaptador se movió de `apps/api` a `libs/reservations` (`InventoryFulfillmentAdapter` e `InventoryFulfillmentModule`). La API lo reutiliza para `POST /reservations/:id/fulfill`.

**Actor del movimiento:** el worker no tiene usuario. La migración `1789004500000-allow-system-inventory-movements.ts` hace nullable `inventory_movements.actor_user_id`, agrega `actor_system` y un CHECK que exige uno de los dos. El OUTBOUND del despacho queda con `actor_system = 'worker:shipment-dispatch'`. Descarté crear un usuario "sistema" en `identity`, que es de otro módulo.

**Manejo de fallos (nunca rompe ni bloquea el despacho):** la guía ya se emitió cuando se llama `fulfill()`, así que un fallo de inventario no relanza ni reintenta el job. El resultado queda auditado en `logistics.shipments.metadata.inventoryFulfillment`, el mismo mecanismo `jsonb_set` que el handler ya usa para `lastDispatchError`, más un log `error`. Los valores posibles de `status` son `FULFILLED`, `ALREADY_FULFILLED`, `SKIPPED_NO_RESERVATION` y `FAILED`, este último con `error` y `reservationId`. Un `FAILED` se reprocesa a mano con `POST /reservations/:id/fulfill`.

**Idempotencia (respuesta al reintento):** `fulfillReservation()` **no** introduce un estado `FULFILLED`. `reservations.status` tiene un CHECK con `ACTIVE/CONSUMED/RELEASED/EXPIRED` y la reserva sigue en `CONSUMED`. La marca de "ya despachada" es la existencia de un movimiento con `inventory_movements.idempotency_key = 'reservation-fulfill:<reservationId>:<skuId>'`, columna con UNIQUE desde SGO2-8. Por eso no hizo falta migración para la idempotencia (la migración de §9.5 es solo por el actor de sistema). Todo corre bajo `SELECT ... FOR UPDATE` de la fila de la reserva, así que dos llamadas concurrentes se serializan y la segunda ya ve el movimiento. **Una segunda llamada es un no-op controlado, no un error:** responde 200 `alreadyFulfilled: true` con los mismos `movementId`, sin descontar de nuevo. El handler lo registra como `ALREADY_FULFILLED`.

**Lo que sigue abierto:**
- **PICKUP:** las órdenes de recogida en tienda no pasan por este handler. Pasan a `PREPARING` directo en `shipments.service.ts` y en `invoice-generation.handler.ts`, que no invocan `fulfill()`, así que siguen sin OUTBOUND. Queda para coordinar con logística y facturación.
- **L1 (logística):** si el job de despacho se re-ejecuta para un envío que ya tiene guía (por reintento tras caída o `POST /shipments/:id/retry` tras una incidencia), LogiExpress devuelve la misma guía (es idempotente). El `INSERT` de `EVT-GUIDE-<extId>` choca con `uq_tracking_events_event_id`, el `catch` general lo trata como timeout (`PROVIDER_TIMEOUT`) y tras 5 intentos queda en DEAD_LETTER con el envío en `GUIDE_PENDING`. Para inventario, el riesgo es este: si el worker cae entre el commit de la guía y `fulfill()`, el reintento nunca llega a `fulfill()`. Queda detectable (envío sin `metadata.inventoryFulfillment`) y reprocesable con `POST /reservations/:id/fulfill`.
- **H2:** `fulfill()` descuenta en la ubicación de la **reserva**, que puede no coincidir con el `origin_location_id` que eligió el resolver del envío.

**Validación:** E7 de `validate-sgo2-domain.mjs` recorre el flujo real: `POST /shipments/:id/retry` (API) → job `SHIPMENT_DISPATCH` en el Outbox → dispatcher del worker → handler → LogiExpress Simulator → `fulfill()`. Verifica que `physical` y `reserved` bajen como resultado de ese flujo, que un re-despacho no descuente dos veces y que un `fulfill()` fallido no bloquee el despacho y quede auditado. El caso L1 queda como known issue en `report-cross-module-findings.mjs`.
