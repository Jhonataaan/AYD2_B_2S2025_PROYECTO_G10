# Contrato de carga y perfiles LOAD-01..05 — SGO3-13

> **Estado:** contrato **aprobado en parte** el 13/10/2026: solo los tres umbrales de la sección 2 que tenían valor (consulta de estado, operaciones de usuario y consulta de pagos); el resto sigue sin valor definido. Los umbrales con fuente se marcan "propuesto, por aprobar"; los que no tienen fuente, "a definir por el equipo". Sobre los tres umbrales aprobados se puede afirmar si cada perfil reducido **cumple en su muestra local** ([`carga-resultados.md`](./carga-resultados.md), sección 2.3); los SLO sin valor definido no se evalúan.

> **Actualización 14/10/2026 (tras las correcciones de SGO3-14).** El defecto del id del crédito (H-02, [ADR-028](../adrs/ADR-028-id-canonico-cliente-credito.md)) y el cálculo de impagas del ERP (H-21) están corregidos. Ahora la solicitud de crédito nace en el checkout y el worker la decide en segundos. `GET .../credit-application` devuelve la solicitud a su dueño. El historial del simulador ERP vive en PostgreSQL. C11a se ejercita y C12b se redefinió (sección 3). Los resultados están en [`carga-resultados.md`](./carga-resultados.md). Las menciones al defecto que siguen en este documento se conservan como contexto de las corridas del 13/10 y quedan marcadas como corregidas.

- **Ticket:** SGO3-13 — Medir cinco perfiles de carga de crédito y pago tradicional (Release 4, QA4).
- **Relacionados:** SGO3-16 (estrés, Daniel Chinchilla reutiliza este harness), SGO3-18 (entorno cloud; no medido: el entorno representativo aceptado es el stack local, sección 1.5), SGO2-30 (carga de Fase 2), SGO3-9/SGO3-15 (crédito).
- **Revisión base inspeccionada:** `fa57a32` (11 de octubre de 2026) para la versión inicial; actualizado el 12 de octubre de 2026 con develop integrado (`736a670`: crédito real, historial ERP y `record-sale`). Inspección del código más una sonda en un proyecto compose aislado; no es una medición de rendimiento.
- **Herramienta aprobada:** k6 ejecutado con la imagen Docker `grafana/k6` para la carga; Node (`.mjs`) para fixtures, verificación y limpieza. Estructura en `Fase3/load/`.

## 1. Perfiles LOAD-01..05

### 1.1 Rutas de compra que se cargan

Cada usuario virtual (VU) de k6 usa **su propio cliente y su propio carrito**; ningún perfil comparte un único cliente/carrito. Las sesiones se abren en la preparación (`setup`), fuera de la medición, para que el costo de argon2id del login no contamine la latencia de compra.

| Ruta | Secuencia por iteración (prefijo `/api` por Nginx) |
| --- | --- |
| **Tradicional (PayKlik)** | `DELETE /carts/current` → `GET /products/:slug` → `POST /carts/current/items` → `POST /checkouts` (`paymentMode: PAYKLIK`, `Idempotency-Key` única) → `POST /orders/:id/payments` (`Idempotency-Key` única) → `GET /orders/:id/status` → `GET /orders/:id/payments` |
| **Crédito (30 días)** | `DELETE /carts/current` → `GET /products/:slug` → `POST /carts/current/items` → `GET /checkouts/credit-eligibility` → `POST /checkouts` (`paymentMode: CREDIT_30_DAYS`, `Idempotency-Key` única) → `GET /orders/:id/status` |

`DELETE /carts/current` al inicio es necesario porque la limpieza del carrito después del checkout es *best-effort*. El monto de cada carrito queda muy por debajo del límite de monto de la política real (`CREDIT_MAX_AMOUNT_MINOR`, Q50,000; `credit-policy.ts:45`).

El flujo k6 de crédito **no consulta la decisión por la API**: la decisión de cada orden se verifica por SQL al terminar la corrida (C10–C12) y su tiempo se mide por SQL (sección 1.3). Hasta el 13/10, `GET /checkouts/orders/:id/credit-application` respondía `null` a los clientes con perfil (defecto del id, sección 4); desde las correcciones del 14/10 devuelve la solicitud a su dueño.

### 1.1.1 Clientes elegibles para crédito (calentamiento)

La política v1.1 exige al menos 2 compras **y 2 pagos realizados** en el historial del ERP (`CREDIT_MIN_ORDER_COUNT=2`). Un cliente nuevo de `prepare.mjs` empieza sin historial y es `INELIGIBLE / INSUFFICIENT_HISTORY`. `record-sale` suma compras y `record-payment` suma pagos confirmados. Por eso:

- **Calentamiento actualizado:** 2 checkouts PayKlik **pagados** por cliente, durante `prepare` y fuera de la medición. Se esperan los jobs ERP de venta y pago antes de consultar elegibilidad. El 13/10/2026 pasaron tanto la sonda del flujo completo (2 órdenes, 4 jobs `SUCCESS`, 2 compras/2 pagos, `ELIGIBLE` v1.1, 30 s local) como la ejecución exacta de `prepare.mjs --credit-users 1 --credit-warmup 2`; esta última esperó 86,3 s por las ventas y 6,2 s por los pagos, y su `cleanup.mjs` terminó correctamente. El tiempo varía con los reintentos.
- **SKU dedicado al calentamiento** (`LOAD-<RUN-ID>-WARMUP`), con stock `clientes de crédito × 2 × cantidad` más margen. Las compras pagadas no consumen el stock de throughput.
- **Verificación de elegibilidad** al terminar `prepare` y otra vez justo antes de medir. Desde el 13/10 el historial del simulador ERP vive en PostgreSQL (`erp_simulator`) y ya no se pierde si el contenedor `erp` se reinicia; la doble verificación se conserva como salvaguarda.
- **Iteraciones por VU:** el módulo de crédito no tiene límites por cliente (ni de solicitudes abiertas, ni de obligaciones vigentes, ni de monto acumulado). La unicidad es solo por orden y por llave de idempotencia (`1789005000000-create-credit-tables.ts:30-32,66-67`), y el monto se evalúa por orden (`credit-eligibility.service.ts:59,81`). Un cliente calentado puede iterar el flujo de crédito muchas veces: cada checkout vuelve a sumar historial y genera su propia solicitud y, si se aprueba, su obligación.

La propuesta de implementarlo como `prepare.mjs --credit-users <n> --credit-warmup <k>` está pendiente de aprobación.

### 1.2 Parámetros por perfil

Los números de concurrencia y duración son **valores de trabajo para preparar el harness, por aprobar**. La única referencia previa es la carga base de SGO2-30 (25 clientes concurrentes; 200 como 8x). El ticket aclara que no es obligatorio repetir el 8x.

| Perfil | Objetivo (ticket) | Ruta | Executor k6 | Duración | Concurrencia / tasa | Ramp-up | Proporción crédito / tradicional |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **LOAD-01** | Baseline de la ruta tradicional | Tradicional | `constant-vus` (modelo cerrado) | 10 min (por aprobar) | 25 VUs (referencia SGO2-30, por aprobar) | 1 min | 0 % / 100 % |
| **LOAD-02** | Baseline de clientes elegibles / crédito | Crédito | `constant-vus` (modelo cerrado) | Igual que LOAD-01 | Igual que LOAD-01 | Igual que LOAD-01 | 100 % / 0 % |
| **LOAD-03** | Mezcla representativa de ambas modalidades | Ambas, elegida por iteración | `constant-vus` (modelo cerrado) | Igual que LOAD-01 | Igual que LOAD-01 | Igual que LOAD-01 | **A definir por el equipo** (el harness acepta `creditRatio`; para pruebas del propio harness se usa 0.3 como valor provisional) |
| **LOAD-04** | Carga sostenida objetivo acordada | Mezcla de LOAD-03 | `constant-arrival-rate` (modelo abierto) | **A definir por el equipo**; mayor que la vida del access token (≥ 30 min propuesto) | Tasa objetivo en iteraciones/min: **a definir por el equipo** | 2–5 min con `ramping-arrival-rate` previo | Igual que LOAD-03 |
| **LOAD-05** | Pico dentro del rango normal y retorno a baseline | Mezcla de LOAD-03 | `ramping-arrival-rate` (modelo abierto) | Base 5 min → subida 1 min → pico 5 min → bajada 1 min → base 5 min | Base = tasa de LOAD-04; pico **a definir por el equipo** (dentro del rango normal esperado, no estrés) | Definido por las etapas | Igual que LOAD-03 |

**Valores implementados (13/10/2026, por aprobar).** Los perfiles ejecutables están en `Fase3/load/k6/profiles/` y difieren de la tabla en lo que impone la capacidad del barrido de recuperación de crédito (a lo sumo 25 órdenes por minuto, ver sección 4):

| Perfil | Implementado | Diferencia con la tabla y motivo |
| --- | --- | --- |
| LOAD-01 | 25 VUs, rampa 1 min + 10 min, think time 1 s | Ninguna |
| LOAD-02 | **5 VUs**, think time **5 s**, rampa 1 min + 10 min | Con 25 VUs al 100 % de crédito serían ~5250 órdenes y ~3,5 h de espera de decisiones; acotado a ~20 por minuto |
| LOAD-03 | 25 VUs, rampa 1 min + 10 min, think time 1 s, **8 % crédito** | El 30 % provisional daría ~100 órdenes de crédito por minuto; 8 % da ~24 |
| LOAD-04 | `constant-arrival-rate` **120 iteraciones/min, 30 min**, 15–25 VUs, 8 % crédito | Tasa y duración eran "a definir"; sin rampa previa (el executor no la admite) |
| LOAD-05 | `ramping-arrival-rate` base 120/min, pico **240/min** (2x), etapas 5-1-5-1-5 min, 25–40 VUs, 8 % crédito | Pico era "a definir"; 2x la base, crédito en el pico ~19 por minuto |

Cada uno tiene una versión reducida de 2 a 3 minutos en `k6/profiles/reducidos/`. Hasta el 13/10, las decisiones de crédito de LOAD-02 a LOAD-05 terminaban `REJECTED / INSUFFICIENT_HISTORY` por el defecto del id (sección 4). Tras las correcciones del 14/10, los clientes calentados quedan `APPROVED` (78 de 78 en las corridas reducidas). Cada resumen registra la configuración efectiva del servidor (`ERP_EXPORT_INTERVAL_MS`, `CREDIT_*`, `JWT_ACCESS_TTL_SECONDS`) y el commit.

Por qué difieren:

- **LOAD-01 vs. LOAD-02:** misma forma de carga, **ruta distinta**. Permite comparar el costo de cada modalidad sobre la misma base.
- **LOAD-03:** misma forma, **rutas mezcladas**; mide la interferencia entre modalidades (stock, pool de BD, outbox).
- **LOAD-04:** **forma distinta**: modelo abierto sostenido. Con tasa fija de llegada, si el sistema se degrada la carga ofrecida no baja, a diferencia de `constant-vus`. Cruza el vencimiento del token de 900 s, por lo que el harness renueva sesión.
- **LOAD-05:** **forma distinta**: escalón con retorno. Lo que se evalúa es la recuperación: si al volver a la base las latencias, el backlog del outbox y las reservas vivas regresan a valores de baseline.

Tiempo de espera entre pasos (*think time*): **a definir por el equipo**; valor provisional de 1 s para el desarrollo del harness.

### 1.3 Métricas por perfil

Todos los perfiles reportan las mismas métricas para que sean comparables:

| Grupo | Métrica | Fuente |
| --- | --- | --- |
| Latencia | p50, p95, p99 y máximo por endpoint (tag `endpoint`) y por modalidad (tag `mode`) | k6 `http_req_duration` |
| Throughput | Iteraciones/s, órdenes/min por modalidad, peticiones/s | k6 + contadores propios |
| Errores | **Errores técnicos** separados de **rechazos válidos** (tabla 1.4) | Contadores propios de k6 |
| Recursos | CPU y memoria por servicio (`api`, `api-2`, `worker`, `postgres`, `nginx`, `payklik`, `erp`, `sat`, `logiexpress`). `erp` cuenta en **todos** los perfiles: cada checkout le envía dos `record-sale`; `sat` y `logiexpress` intervienen cuando un crédito aprobado se factura y se despacha | Local: `docker stats`. Cloud: según SGO3-18 (sección 6) |
| Base de datos | Conexiones totales y `idle in transaction` | `pg_stat_activity` |
| Pendientes | Órdenes `CREDIT_PENDING` y `PENDING_PAYMENT` del run; reservas `ACTIVE` del run; stock reservado (`ACTIVE` + `CONSUMED` sin despacho) por SKU | SQL al final y por muestreo |
| Crédito | Solicitudes `PENDING_EVALUATION`; órdenes `CREDIT_PENDING` aún sin solicitud; jobs de evaluación de crédito en el outbox; decisiones `APPROVED`/`REJECTED` y sus códigos públicos; **tiempo hasta la decisión** | SQL al final y por muestreo |
| Cola / notificaciones | Jobs del outbox activos, en `DEAD_LETTER`, intentos máximos y antigüedad del más viejo; filas en `notifications.notification_history` del run | SQL + `GET /admin/outbox/metrics` |

**Tiempo hasta la decisión de crédito.** Se mide por SQL en dos tramos: de `orders.created_at` a `credit_applications.created_at` (espera hasta tener solicitud) y de ahí a `credit_applications.decided_at` (evaluación). Desde las correcciones del 14/10, la solicitud nace en el checkout y el primer tramo es de 0 a 0,1 s; la evaluación tarda de 0,3 a 1 s (p50 0,3 a 0,6 s). Hasta el 13/10, por el defecto del id, la solicitud la creaba el barrido de recuperación y el total incluía `CREDIT_ORPHAN_ORDER_SECONDS` (120 s) más el intervalo del barrido (60 s): de 140 a 180 s.

**Configuración que se registra en cada reporte**, además del commit y el hardware:
- `ERP_EXPORT_INTERVAL_MS`: fijado explícitamente; compose usa 180000 (3 min) por defecto (`compose.yaml:37`) y el código 1800000 (30 min). La exportación periódica genera picos de trabajo en el worker durante la corrida.
- `CREDIT_*` (política y barridos).
- `PAYKLIK_BASE_LATENCY_MS` y `PAYKLIK_REQUEST_TIMEOUT_MS`.
- `JWT_ACCESS_TTL_SECONDS`.

### 1.4 Clasificación de respuestas

| Tipo | Respuestas | Tratamiento |
| --- | --- | --- |
| Éxito | 2xx esperados (`201` checkout PayKlik, `202` checkout crédito, `201` pago con `APPROVED`) | Cuenta para throughput |
| **Rechazo válido** | `409 INSUFFICIENT_STOCK`; `400` por cliente no elegible (`INELIGIBLE`); pago `REJECTED` cuando el escenario de PayKlik lo provoca; repetición idempotente que devuelve el resultado original | No es error técnico, pero se reporta. En LOAD-01..05 el stock se dimensiona para que no haya `409` de stock: si aparece, se marca como hallazgo. Un `400 INDETERMINATE / HISTORY_UNAVAILABLE` (ERP no disponible) se cuenta aparte, como indisponibilidad de dependencia |
| **Error técnico** | 5xx; error de red; timeout del cliente k6; `401` con token vigente; `400` de validación inesperado; `409 CART_VERSION_CONFLICT` (indica carrito compartido, es decir, un defecto del harness) | Cuenta para la tasa de errores técnicos |

### 1.5 Entorno representativo

**Aceptación:** el 14/10/2026 el equipo aceptó que el entorno representativo de SGO3-13 sea el **stack local de Docker Compose** (la topología on-premises de la Fase 1). Aceptó: todo el equipo. Fuente: comunicado por Javier, sin acta.

**Límites aceptados:**

1. **Corridas reducidas:** 2 a 3 minutos de carga por perfil.
2. **Hardware de un portátil:** k6 corre en la misma máquina que el sistema y compiten por CPU.
3. **Staging (Cloud Run) no medido:** no se ejecutó ninguna corrida de carga contra staging.
4. **Resultados no comparables con staging:** las cifras valen para este stack y este hardware, no para Cloud Run.

**El stack, según `Fase2/compose.yaml`** (límites por defecto; las corridas los usaron sin cambios):

| Servicio | Función | Instancias | CPU | Memoria | Red |
| --- | --- | --- | --- | --- | --- |
| `nginx` (`nginx:1.27-alpine`) | Entrada única; publica el puerto 8080 (`HTTP_PORT`) y reparte `/api` entre `api` y `api-2` (`Fase2/infrastructure/nginx/nginx.conf:13-16`) | 1 | 0,25 | 128 MB | `edge` e `internal` |
| `api` y `api-2` | API del backend | 2 réplicas | 1 cada una | 768 MB cada una | `internal` |
| `worker` | Worker del outbox y barridos | 1 | 1 | 768 MB | `internal` |
| `web` | Frontend | 1 | 1 | 512 MB | `edge` e `internal` |
| `postgres` (`postgres:17-alpine`) | Base de datos, con volumen `postgres_data`; puerto publicado solo en `127.0.0.1` | 1 | 1 | 1 GB | `internal` |
| `payklik`, `logiexpress`, `sat`, `erp`, `pos`, `messaging` | Simuladores externos | 1 cada uno | 0,5 cada uno | 256 MB cada uno | `internal` |
| `migrate` | Migraciones; termina al aplicarlas (`restart: no`) | — | 1 | 768 MB | `internal` |

- **Red `internal`:** está declarada `internal: true`. Desde fuera del stack solo se llega por `nginx` (y a `postgres` desde `127.0.0.1`).
- **Límites configurables:** `BACKEND_CPU_LIMIT`, `BACKEND_MEMORY_LIMIT`, `SIMULATOR_*`, `POSTGRES_*`, `WEB_*` y `NGINX_*`.
- **Servicios del perfil `tools`:** `identity-seed` (cuentas semilla), `backend-tests` y `postgres-outbox-test` no forman parte del stack medido.

Hardware, versiones de herramientas y configuración efectiva de cada corrida: [`carga-resultados.md`](./carga-resultados.md), sección 1.

## 2. SLO propuestos

| Métrica | Valor propuesto | Fuente | Estado | Estado de aprobación | Fecha | Aprobó |
| --- | --- | --- | --- | --- | --- | --- |
| p95 de consulta de estado (`GET /orders/:id/status`) | < 5 s | Enunciado de Fase 2: consulta de estado de la orden "en menos de 5 segundos" | Propuesto y **aprobado** | Aprobado | 13/10/2026, 20:00 (hora de Guatemala) | Todo el equipo (comunicado por Javier, sin acta) |
| p95 de operaciones de usuario (carrito, elegibilidad, checkout) | < 3 s | Enunciado de Fase 2, DoD arquitectural: "tiempo de respuesta < 3s" (lo da como **ejemplo**) | Propuesto y **aprobado**; al ser un ejemplo, el equipo debe confirmarlo | Aprobado | 13/10/2026, 20:00 (hora de Guatemala) | Todo el equipo (comunicado por Javier, sin acta) |
| p95 de consulta de pagos (`GET /orders/:id/payments`) | < 1 s | Enunciado de Fase 2: consultas de intentos de cobro "en < 1 segundo" para Finanzas | Propuesto y **aprobado** | Aprobado | 13/10/2026, 20:00 (hora de Guatemala) | Todo el equipo (comunicado por Javier, sin acta) |
| Pago con PayKlik (`POST /orders/:id/payments`) | Sin umbral propio. Condición de prueba: latencia simulada de 800 ms (`PAYKLIK_BASE_LATENCY_MS=800`) y timeout del adaptador de 5 s (`PAYKLIK_REQUEST_TIMEOUT_MS`, valor por defecto 5000) | Enunciado general: PayKlik con "latencia cercana a 800 milisegundos", hasta 5 s en alta demanda; Fase 1, RES-04 | Condición del entorno **por aprobar**; umbral de p95 **a definir por el equipo** | Pendiente (sin valor definido) |  |  |
| p99 de cualquier endpoint | — | Sin fuente | **A definir por el equipo** | Pendiente (sin valor definido) |  |  |
| Tasa máxima de errores técnicos | — | Sin fuente | **A definir por el equipo** | Pendiente (sin valor definido) |  |  |
| Throughput objetivo (LOAD-04) y pico (LOAD-05) | — | Sin fuente | **A definir por el equipo** | Pendiente (sin valor definido) |  |  |
| Proporción crédito / tradicional (LOAD-03..05) | — | Sin fuente | **A definir por el equipo** | Pendiente (sin valor definido) |  |  |
| Recuperación tras el pico (LOAD-05) | — | Sin fuente | **A definir por el equipo** | Pendiente (sin valor definido) |  |  |
| Tiempo hasta la decisión de crédito | — | Medido el 14/10 en las corridas reducidas: orden → decisión, menos de 1,1 s (sección 1.3; [`carga-resultados.md`](./carga-resultados.md)) | **A definir por el equipo** | Pendiente (sin valor definido) |  |  |
| CPU, memoria, conexiones de BD, backlog del outbox | — | Sin fuente; SGO2-30 los registró como observación | **A definir por el equipo** | Pendiente (sin valor definido) |  |  |
| Duplicados (órdenes, cobros, solicitudes) | 0 | Ticket SGO3-13: "cero duplicados" | Criterio de corrección, no SLO de rendimiento | No aplica: criterio de corrección, no SLO. Lo comprueban C2 y C5 de `verify` (y C10 para las solicitudes de crédito) |  |  |

**Aprobación del 13/10/2026, 20:00 (hora de Guatemala):** aprobó todo el equipo. Fuente: comunicado por Javier, **sin acta**. Se aprobaron solo los tres umbrales que ya tenían valor (consulta de estado < 5 s, operaciones de usuario < 3 s y consulta de pagos < 1 s), cada uno con su fuente. Las filas "a definir por el equipo" no tienen valor y siguen **Pendiente (sin valor definido)**: no se evalúan. La comparación de las corridas con los tres umbrales aprobados está en [`carga-resultados.md`](./carga-resultados.md). Los perfiles siguen sin thresholds en k6.

Referencia, no umbral: en SGO2-30 (local, 23/09/2026) el p95 de checkout fue 1,290.7 ms con 25 clientes y 4,755.1 ms con 200. El simulador de PayKlik corría con latencia base de 0 ms, por lo que esa corrida no representa la latencia contractual.

## 3. Verificaciones de consistencia

`verify.mjs` las ejecuta por SQL al terminar cada perfil, filtrando por los datos del run (`run-id`).

| # | Verificación | Verificable hoy |
| --- | --- | --- |
| C1 | Órdenes del run por modalidad en BD = checkouts exitosos contados por k6 (ni faltantes ni sobrantes) | Sí |
| C2 | Ninguna orden tiene más de un pago `APPROVED` | Sí |
| C3 | Cada orden con pago `APPROVED` está en un estado coherente con el pago; las órdenes de crédito no tienen pagos PayKlik y su estado corresponde a la decisión (C11) | Sí |
| C4 | Stock del SKU del run: `reserved ≤ physical`, disponible ≥ 0 y `reserved = ACTIVE + CONSUMED sin despacho` (la regla de `cleanup.mjs`, igual que `ReservationsStore`) | Sí |
| C5 | Repeticiones con la misma `Idempotency-Key` no crean una segunda orden ni un segundo cobro | Sí |
| C6 | No quedan reservas activas del run huérfanas pasado su TTL (900 s). Incluye las de checkouts de crédito rechazados, que quedan `ACTIVE` hasta el TTL (sección 4) | Sí |
| C7 | Sin transacciones `idle in transaction` al terminar | Sí |
| C8 | Un job `orders.order-placed.v1` por orden del run en el outbox; registro de `DEAD_LETTER` | Sí |
| C9 | Sin notificación visible duplicada por orden y canal | Sí, sujeto a revisar el esquema de `notifications.notification_history` al implementar |
| C10 | Cada orden de crédito tiene exactamente una solicitud de crédito (`credit.credit_applications`, única por orden) | **Por SQL, al terminar la corrida.** Desde el 14/10 la solicitud nace en el checkout; hasta el 13/10 la creaba el barrido de recuperación (defecto del id, sección 4). Las órdenes `CREDIT_PENDING` aún sin solicitud se reportan aparte |
| C11 | Una obligación por solicitud `APPROVED` y ninguna por `REJECTED`; la orden es coherente con la decisión: `APPROVED` → `PENDING_FISCAL` o posterior (`CONFIRMED` tras la factura); `REJECTED` → `PENDING_PAYMENT` | **Sí, por SQL** (`credit_obligations` única por solicitud y por orden) |
| C12 | La decisión se tomó con el historial real del ERP | **Sí, por SQL** (`policy_version`, `public_reason_codes` y `decision_checks` de la solicitud) **y contra el simulador ERP** (historial del cliente desde la red interna). Depende de tener clientes elegibles, es decir, del calentamiento (1.1.1) |
| C12b (redefinida el 14/10) | La venta al ERP de cada orden decidida está bajo la **clave ERP del dueño de la solicitud**: su `customers.id`, o su `users.id` si no tiene perfil (ADR-028). Antes exigía el mismo id en la solicitud y en la venta, y fallaba por diseño | Por SQL (`lib/verify.mjs`) |

## 4. Límites conocidos

- **Pool de BD:** `database.options.ts` no configura tamaño de pool; `pg` usa 10 conexiones por proceso (≈30 entre `api`, `api-2` y `worker`). Es el cuello de botella más probable y se reportará como tal si se satura.
- **Sin `/metrics`:** no hay endpoint de Prometheus. Las métricas del servidor salen de `pg_stat_activity`, `GET /admin/outbox/metrics` y `docker stats` (solo local).
- **Access token de 900 s** (`JWT_ACCESS_TTL_SECONDS`): perfiles de más de 15 min deben renovar sesión (`POST /auth/refresh` o re-login) sin contarlo como parte del flujo de compra.
- **Crédito real con defectos conocidos.** Desde develop `736a670` la elegibilidad usa la política v1 y el historial del simulador ERP, y las solicitudes y obligaciones se persisten en PostgreSQL; ya no hay fakes. Límites observados en el código y en la sonda del 12/10/2026:
  - **Defecto del id (corregido el 14/10, ADR-028).** El checkout calculaba `customerId = user.customerId || user.id`, es decir `identity.customers.id` (`checkout.service.ts:112`), pero guarda la orden con `users.id` (`:218`). `createApplication` recibe `customers.id` (`:373-375`) y la FK de `credit_applications.customer_id` apunta a `identity.users`, así que el `INSERT` falla y el `catch {}` vacío lo oculta (`:382`). Por eso la solicitud la crea más tarde el barrido de recuperación, con `users.id`. Además, `GET .../credit-application` compara con `customers.id` (`:455`) y devuelve `null` siempre para clientes con perfil.
  - **Reserva retenida en créditos rechazados.** El checkout reserva el carrito (`:131`) antes de evaluar la elegibilidad (`:166-186`). Un `400` por elegibilidad deja la reserva `ACTIVE` hasta su TTL (900 s), así que en perfiles con crédito hay que dimensionar el stock con ese margen.
  - **Historial del ERP en memoria (resuelto el 13/10).** El simulador lo guardaba en un `Map` del proceso; desde `e373b6f` vive en PostgreSQL (`erp_simulator`) y sobrevive a los reinicios. Desde el 14/10 cuenta como impaga solo la venta vencida (`ERP_CREDIT_TERM_DAYS`, 30 días; H-21).
- **Calentamiento de crédito adaptado a política v1.1.** Ya no basta con dos checkouts sin pagar: el fixture paga las órdenes y espera tanto ventas como pagos en ERP. Pasaron E2E local el flujo equivalente y el ejecutable `prepare.mjs` con un cliente de crédito; también pasó `cleanup.mjs`.
  - **Órdenes sin pagar retienen stock sin barrido.** Una orden `PENDING_PAYMENT` no expira: no hay barrido de órdenes en el worker. Su reserva queda `CONSUMED` y retiene `reserved` indefinidamente; solo baja lo disponible, no `physical`.
  - **Un crédito aprobado genera trabajo adicional:** pasa a `PENDING_FISCAL`, se factura (simulador SAT), queda `CONFIRMED` (`invoice-generation.handler.ts:115-119`), se despacha (en la sonda, `physical` bajó una unidad) y entra en la exportación periódica al ERP. Todo eso suma carga de worker, `sat`, `logiexpress` y `erp` en los perfiles de crédito.
- **`record-sale` sin timeout.** Cada checkout hace dos `fetch` al ERP que no se esperan y no tienen timeout (`checkout.service.ts:348-367`). En la sonda no añadieron latencia medible a la respuesta, pero con el ERP lento o detenido quedan peticiones pendientes en `api`. Con el ERP detenido, la elegibilidad responde `INDETERMINATE` y el crédito se rechaza con `400`.
- **Login costoso y sin rate limiting:** argon2id (19 MiB, timeCost 2) en contenedores de 768 MB; el login se hace en la preparación, no dentro de la medición.
- **Simulador de PayKlik:** limitado a 0.5 CPU; puede ser el cuello de botella antes que la API. Se reportará su CPU por separado.
- **Productos de carga visibles durante la corrida:** el carrito exige `active=true` en el SKU, así que el producto de carga aparece en el catálogo mientras dura el perfil. Decisión aprobada: se desactiva al terminar con una limpieza idempotente por `run-id` ejecutada en `try/finally`, que también puede relanzarse a mano si el proceso se interrumpe.
- **Entorno representativo = stack local (aceptado el 14/10/2026, sección 1.5):** una corrida local comparte CPU entre generador y sistema, y no se compara con staging, que no se midió. Los resultados se reportan con el hardware/entorno, el commit y la configuración de límites de cada corrida.

## 5. Diseño del harness compartido (SGO3-13 y SGO3-16)

Un solo runner para carga y estrés: el ticket prohíbe otro runner equivalente. SGO3-16 agrega perfiles, no otro harness.

### 5.1 Estructura

```
Fase3/load/
  README.md                    # uso, variables, salvaguardas
  run-profile.mjs              # orquesta: prepare → k6 → verify → cleanup (try/finally) → reporte
  k6/
    main.js                    # entrada única; PROFILE elige el perfil
    lib/config.js              # lee el perfil JSON y las variables de entorno
    lib/http.js                # peticiones con tags, Idempotency-Key y X-Correlation-Id
    lib/classify.js            # error técnico vs. rechazo válido
    lib/session.js             # renovación del token
    lib/flows/traditional.js   # ruta PayKlik
    lib/flows/credit.js        # ruta crédito
    profiles/load-01.json … load-05.json
  fixtures/
    lib/db.mjs                 # SQL por `docker compose exec` (local) o por URL de BD (cloud)
    prepare.mjs                # usuarios, SKU, precio y stock del run → manifest
    verify.mjs                 # verificaciones C1..C12
    cleanup.mjs                # --run-id, idempotente
    sample-resources.mjs       # pg_stat_activity, outbox; docker stats solo en local
```

**Desviación implementada (13/10/2026):** `verify.mjs` vive en `Fase3/load/verify.mjs` (con su lógica en `Fase3/load/lib/verify.mjs`), **fuera de `fixtures/`**. `fixtures/` es el paquete que se copia a la imagen del Cloud Run Job de fixtures de staging, y el usuario SQL de ese Job (`sgo_load_fixture`, `fixtures/setup-db.sql`) solo tiene permisos sobre las tablas de identidad, catálogo e inventario que usan `prepare` y `cleanup`. `verify` lee además órdenes, pagos, crédito, outbox y notificaciones, así que en staging no se ejecuta (modo `--external-fixtures`, sin SQL). Tampoco existe `sample-resources.mjs`: el backlog del outbox y la configuración efectiva los registra `run-profile` (`lib/decisions.mjs`, `lib/runtime-config.mjs`); el muestreo de CPU y memoria queda pendiente.

### 5.2 Parámetros de un perfil (JSON)

| Campo | Uso |
| --- | --- |
| `id`, `objective` | Identificador (`load-01`, `stress-01`…) y objetivo que aparece en el reporte |
| `executor`, `stages` / `vus` / `rate`, `duration` | Forma de carga de k6 |
| `creditRatio` | Proporción de iteraciones de crédito (0..1) |
| `thinkTimeMs` | Espera entre pasos |
| `users` | Número de clientes de prueba (≥ VUs máximos) |
| `stock` | Unidades del SKU del run (dimensionadas para no agotar, o limitadas a propósito) |
| `payklik` | Escenario y latencia del simulador para el perfil |
| `thresholds` | Umbrales k6; vacíos mientras los SLO no estén aprobados |

La URL destino **no** va en el perfil: se pasa por variable de entorno (`TARGET_URL`).

### 5.3 Salvaguardas de destino

- `TARGET_URL` obligatoria; su host debe estar en `LOAD_ALLOWED_HOSTS`.
- `LOAD_TEST_CONFIRM` debe ser igual al hostname destino (no basta `YES`).
- Rechazo explícito de cualquier destino marcado como producción.
- En CI, solo `workflow_dispatch` con un environment de GitHub; nunca en pull requests.
- Todo dato creado lleva el `run-id` (emails, código y slug del SKU, `reason` de movimientos, `X-Correlation-Id`). La limpieza solo toca datos con ese `run-id`; no modifica datos ajenos.
- k6 corre en Docker: contra un stack local en Windows el destino es `host.docker.internal:8080`; en Linux, `--network host`.

### 5.4 Qué agrega Daniel (SGO3-16)

- Perfiles `stress-*.json` por encima del rango normal (por ejemplo, rampas hasta el punto de quiebre con `ramping-arrival-rate`).
- Inyección de fallas reutilizando los ganchos del harness: escenarios de PayKlik y ERP por sus endpoints de administración, y detención de una réplica (solo local).
- Métricas de recuperación propias del estrés.
- Cambios en `k6/lib/` o `fixtures/` se revisan por ambos para no romper los perfiles del otro.

## 6. Dependencias de otros

| Necesidad | De quién | Bloquea |
| --- | --- | --- |
| Entorno cloud representativo: URL destino, tamaño de recursos y forma de medir CPU/memoria sin `docker stats` (por ejemplo, la monitorización del proveedor) | Jhonatan (SGO3-18) | **Ya no bloquea:** el 14/10/2026 el equipo aceptó el stack local como entorno representativo (sección 1.5); staging no se midió |
| Acceso a la BD del entorno (URL con usuario de permisos mínimos o túnel) **o** una forma acordada de crear fixtures en cloud (usuarios y SKU; hoy los SKU solo se crean por SQL) | Jhonatan (SGO3-18) | Solo para medir en staging; no requerido por la decisión del 14/10/2026 |
| Aprobación de SLO (hecha en parte el 13/10/2026: los tres umbrales con valor), proporción crédito/tradicional, concurrencia/tasa de LOAD-04 y pico de LOAD-05 | Equipo / PO (D3) | Evaluar los SLO que siguen sin valor definido |
| Corrección del defecto del id en el checkout de crédito (**hecha el 14/10**, ADR-028) y de la reserva retenida en créditos rechazados (pendiente) | Daniel Estuardo Salvatierra (SGO3-9) y Edison Garcia (SGO3-3) | Que el "tiempo hasta la decisión" mida la evaluación y no el barrido; C10 en el checkout; consulta de la decisión por la API |
| Decisión sobre `ERP_EXPORT_INTERVAL_MS` (3 o 30 min), registrada en un ADR | Equipo | Comparabilidad entre corridas |
| Acuerdo sobre la interfaz de perfil y el formato del reporte | Daniel Chinchilla (SGO3-16) | Reutilización del harness en estrés |
