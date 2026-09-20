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
