# Contrato de carga y perfiles LOAD-01..05 — SGO3-13

> **Estado:** contrato inicial **por aprobar**. Ningún valor de este documento es un SLO aprobado. Los umbrales con fuente se marcan "propuesto, por aprobar"; los que no tienen fuente, "a definir por el equipo". No se declara éxito de ningún perfil hasta que el equipo apruebe estos valores (puerta de cierre del ticket).

- **Ticket:** SGO3-13 — Medir cinco perfiles de carga de crédito y pago tradicional (Release 4, QA4).
- **Relacionados:** SGO3-16 (estrés, Daniel Chinchilla reutiliza este harness), SGO3-18 (entorno cloud), SGO2-30 (carga de Fase 2), SGO3-9/SGO3-15 (crédito).
- **Revisión base inspeccionada:** `fa57a32` (11 de octubre de 2026), inspección estática del código; no es una medición.
- **Herramienta aprobada:** k6 ejecutado con la imagen Docker `grafana/k6` para la carga; Node (`.mjs`) para fixtures, verificación y limpieza. Estructura en `Fase3/load/`.

## 1. Perfiles LOAD-01..05

### 1.1 Rutas de compra que se cargan

Cada usuario virtual (VU) de k6 usa **su propio cliente y su propio carrito**; ningún perfil comparte un único cliente/carrito. Las sesiones se abren en la preparación (`setup`), fuera de la medición, para que el costo de argon2id del login no contamine la latencia de compra.

| Ruta | Secuencia por iteración (prefijo `/api` por Nginx) |
| --- | --- |
| **Tradicional (PayKlik)** | `DELETE /carts/current` → `GET /products/:slug` → `POST /carts/current/items` → `POST /checkouts` (`paymentMode: PAYKLIK`, `Idempotency-Key` única) → `POST /orders/:id/payments` (`Idempotency-Key` única) → `GET /orders/:id/status` → `GET /orders/:id/payments` |
| **Crédito (30 días)** | `DELETE /carts/current` → `GET /products/:slug` → `POST /carts/current/items` → `GET /checkouts/credit-eligibility` → `POST /checkouts` (`paymentMode: CREDIT_30_DAYS`, `Idempotency-Key` única) → `GET /checkouts/orders/:id/credit-application` → `GET /orders/:id/status` |

`DELETE /carts/current` al inicio es necesario porque la limpieza del carrito después del checkout es *best-effort*. El monto de cada carrito queda muy por debajo del límite de Q50,000 que hoy aplica el fake de elegibilidad, de modo que los clientes de prueba son elegibles.

### 1.2 Parámetros por perfil

Los números de concurrencia y duración son **valores de trabajo para preparar el harness, por aprobar**. La única referencia previa es la carga base de SGO2-30 (25 clientes concurrentes; 200 como 8x). El ticket aclara que no es obligatorio repetir el 8x.

| Perfil | Objetivo (ticket) | Ruta | Executor k6 | Duración | Concurrencia / tasa | Ramp-up | Proporción crédito / tradicional |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **LOAD-01** | Baseline de la ruta tradicional | Tradicional | `constant-vus` (modelo cerrado) | 10 min (por aprobar) | 25 VUs (referencia SGO2-30, por aprobar) | 1 min | 0 % / 100 % |
| **LOAD-02** | Baseline de clientes elegibles / crédito | Crédito | `constant-vus` (modelo cerrado) | Igual que LOAD-01 | Igual que LOAD-01 | Igual que LOAD-01 | 100 % / 0 % |
| **LOAD-03** | Mezcla representativa de ambas modalidades | Ambas, elegida por iteración | `constant-vus` (modelo cerrado) | Igual que LOAD-01 | Igual que LOAD-01 | Igual que LOAD-01 | **A definir por el equipo** (el harness acepta `creditRatio`; para pruebas del propio harness se usa 0.3 como valor provisional) |
| **LOAD-04** | Carga sostenida objetivo acordada | Mezcla de LOAD-03 | `constant-arrival-rate` (modelo abierto) | **A definir por el equipo**; mayor que la vida del access token (≥ 30 min propuesto) | Tasa objetivo en iteraciones/min: **a definir por el equipo** | 2–5 min con `ramping-arrival-rate` previo | Igual que LOAD-03 |
| **LOAD-05** | Pico dentro del rango normal y retorno a baseline | Mezcla de LOAD-03 | `ramping-arrival-rate` (modelo abierto) | Base 5 min → subida 1 min → pico 5 min → bajada 1 min → base 5 min | Base = tasa de LOAD-04; pico **a definir por el equipo** (dentro del rango normal esperado, no estrés) | Definido por las etapas | Igual que LOAD-03 |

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
| Recursos | CPU y memoria por servicio (`api`, `api-2`, `worker`, `postgres`, `nginx`, `payklik`) | Local: `docker stats`. Cloud: según SGO3-18 (sección 6) |
| Base de datos | Conexiones totales y `idle in transaction` | `pg_stat_activity` |
| Pendientes | Órdenes `CREDIT_PENDING` y `PENDING_PAYMENT` del run; reservas activas del run | SQL al final y por muestreo |
| Cola / notificaciones | Jobs del outbox activos, en `DEAD_LETTER`, intentos máximos y antigüedad del más viejo; filas en `notifications.notification_history` del run | SQL + `GET /admin/outbox/metrics` |

### 1.4 Clasificación de respuestas

| Tipo | Respuestas | Tratamiento |
| --- | --- | --- |
| Éxito | 2xx esperados (`201` checkout PayKlik, `202` checkout crédito, `201` pago con `APPROVED`) | Cuenta para throughput |
| **Rechazo válido** | `409 INSUFFICIENT_STOCK`; `400` por cliente no elegible o no evaluable; pago `REJECTED` cuando el escenario de PayKlik lo provoca; repetición idempotente que devuelve el resultado original | No es error técnico, pero se reporta. En LOAD-01..05 el stock se dimensiona para que no haya `409` de stock: si aparece, se marca como hallazgo |
| **Error técnico** | 5xx; error de red; timeout del cliente k6; `401` con token vigente; `400` de validación inesperado; `409 CART_VERSION_CONFLICT` (indica carrito compartido, es decir, un defecto del harness) | Cuenta para la tasa de errores técnicos |

## 2. SLO propuestos

| Métrica | Valor propuesto | Fuente | Estado |
| --- | --- | --- | --- |
| p95 de consulta de estado (`GET /orders/:id/status`) | < 5 s | Enunciado de Fase 2: consulta de estado de la orden "en menos de 5 segundos" | **Propuesto, por aprobar** |
| p95 de operaciones de usuario (carrito, elegibilidad, checkout) | < 3 s | Enunciado de Fase 2, DoD arquitectural: "tiempo de respuesta < 3s" (lo da como **ejemplo**) | **Propuesto, por aprobar**; al ser un ejemplo, el equipo debe confirmarlo |
| p95 de consulta de pagos (`GET /orders/:id/payments`) | < 1 s | Enunciado de Fase 2: consultas de intentos de cobro "en < 1 segundo" para Finanzas | **Propuesto, por aprobar** |
| Pago con PayKlik (`POST /orders/:id/payments`) | Sin umbral propio. Condición de prueba: latencia simulada de 800 ms (`PAYKLIK_BASE_LATENCY_MS=800`) y timeout del adaptador de 5 s (`PAYKLIK_REQUEST_TIMEOUT_MS`, valor por defecto 5000) | Enunciado general: PayKlik con "latencia cercana a 800 milisegundos", hasta 5 s en alta demanda; Fase 1, RES-04 | Condición del entorno **por aprobar**; umbral de p95 **a definir por el equipo** |
| p99 de cualquier endpoint | — | Sin fuente | **A definir por el equipo** |
| Tasa máxima de errores técnicos | — | Sin fuente | **A definir por el equipo** |
| Throughput objetivo (LOAD-04) y pico (LOAD-05) | — | Sin fuente | **A definir por el equipo** |
| Proporción crédito / tradicional (LOAD-03..05) | — | Sin fuente | **A definir por el equipo** |
| Recuperación tras el pico (LOAD-05) | — | Sin fuente | **A definir por el equipo** |
| CPU, memoria, conexiones de BD, backlog del outbox | — | Sin fuente; SGO2-30 los registró como observación | **A definir por el equipo** |
| Duplicados (órdenes, cobros, solicitudes) | 0 | Ticket SGO3-13: "cero duplicados" | Criterio de corrección, no SLO de rendimiento |

Referencia, no umbral: en SGO2-30 (local, 23/09/2026) el p95 de checkout fue 1,290.7 ms con 25 clientes y 4,755.1 ms con 200. El simulador de PayKlik corría con latencia base de 0 ms, por lo que esa corrida no representa la latencia contractual.

## 3. Verificaciones de consistencia

`verify.mjs` las ejecuta por SQL al terminar cada perfil, filtrando por los datos del run (`run-id`).

| # | Verificación | Verificable hoy |
| --- | --- | --- |
| C1 | Órdenes del run por modalidad en BD = checkouts exitosos contados por k6 (ni faltantes ni sobrantes) | Sí |
| C2 | Ninguna orden tiene más de un pago `APPROVED` | Sí |
| C3 | Cada orden con pago `APPROVED` está en un estado coherente con el pago; las órdenes de crédito siguen en `CREDIT_PENDING` y sin pagos | Sí |
| C4 | Stock del SKU del run: `reserved ≤ physical`, disponible ≥ 0, y unidades consumidas/reservadas = suma de cantidades de las órdenes no canceladas del run | Sí |
| C5 | Repeticiones con la misma `Idempotency-Key` no crean una segunda orden ni un segundo cobro | Sí |
| C6 | No quedan reservas activas del run huérfanas pasado su TTL (900 s) | Sí |
| C7 | Sin transacciones `idle in transaction` al terminar | Sí |
| C8 | Un job `orders.order-placed.v1` por orden del run en el outbox; registro de `DEAD_LETTER` | Sí |
| C9 | Sin notificación visible duplicada por orden y canal | Sí, sujeto a revisar el esquema de `notifications.notification_history` al implementar |
| C10 | Cada orden de crédito tiene exactamente una solicitud de crédito | **No.** `FakeCreditApplicationAdapter` guarda las solicitudes en un `Map` en memoria de cada réplica: con `api` y `api-2` detrás de Nginx, `GET .../credit-application` puede devolver `null` si cae en la otra réplica, y todo se pierde al reiniciar. Se reportará "no verificable" y la tasa de `null` observada, como hallazgo |
| C11 | Decisión de crédito (`APPROVED`/`REJECTED`) coherente con la orden | **No.** El fake nunca decide; toda solicitud queda en `PENDING_EVALUATION` |
| C12 | Elegibilidad basada en historial real del ERP | **No.** `libs/erp-credit-history` (PR #31) existe como librería, pero ningún módulo importa `ErpCreditHistoryModule`; la elegibilidad es un fake determinista sin latencia |

## 4. Límites conocidos

- **Pool de BD:** `database.options.ts` no configura tamaño de pool; `pg` usa 10 conexiones por proceso (≈30 entre `api`, `api-2` y `worker`). Es el cuello de botella más probable y se reportará como tal si se satura.
- **Sin `/metrics`:** no hay endpoint de Prometheus. Las métricas del servidor salen de `pg_stat_activity`, `GET /admin/outbox/metrics` y `docker stats` (solo local).
- **Access token de 900 s** (`JWT_ACCESS_TTL_SECONDS`): perfiles de más de 15 min deben renovar sesión (`POST /auth/refresh` o re-login) sin contarlo como parte del flujo de compra.
- **Fakes de crédito:** elegibilidad y solicitud son fakes en memoria. LOAD-02..05 miden hoy la ruta de crédito con fakes; sus resultados no son representativos de ERP ni de la decisión de crédito. La medición final espera la integración real (puerta de cierre del ticket).
- **Login costoso y sin rate limiting:** argon2id (19 MiB, timeCost 2) en contenedores de 768 MB; el login se hace en la preparación, no dentro de la medición.
- **Simulador de PayKlik:** limitado a 0.5 CPU; puede ser el cuello de botella antes que la API. Se reportará su CPU por separado.
- **Productos de carga visibles durante la corrida:** el carrito exige `active=true` en el SKU, así que el producto de carga aparece en el catálogo mientras dura el perfil. Decisión aprobada: se desactiva al terminar con una limpieza idempotente por `run-id` ejecutada en `try/finally`, que también puede relanzarse a mano si el proceso se interrumpe.
- **Local vs. entorno representativo:** una corrida local comparte CPU entre generador y sistema, y no se compara con una corrida cloud. Los resultados se reportan con el hardware/entorno, el commit y la configuración de límites de cada corrida.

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
| Entorno cloud representativo: URL destino, tamaño de recursos y forma de medir CPU/memoria sin `docker stats` (por ejemplo, la monitorización del proveedor) | Jhonatan (SGO3-18) | Medición final en entorno representativo |
| Acceso a la BD del entorno (URL con usuario de permisos mínimos o túnel) **o** una forma acordada de crear fixtures en cloud (usuarios y SKU; hoy los SKU solo se crean por SQL) | Jhonatan (SGO3-18) | Preparación y limpieza en cloud |
| Aprobación de SLO, proporción crédito/tradicional, concurrencia/tasa de LOAD-04 y pico de LOAD-05 | Equipo / PO (D3) | Declarar éxito de cualquier perfil |
| Integración real de crédito: elegibilidad con historial ERP y solicitudes persistidas (no en memoria) | Dueños de SGO3-9 y SGO3-15 | C10–C12 y la medición final de LOAD-02..05 |
| Acuerdo sobre la interfaz de perfil y el formato del reporte | Daniel Chinchilla (SGO3-16) | Reutilización del harness en estrés |
