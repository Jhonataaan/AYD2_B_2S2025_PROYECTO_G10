# Harness de carga compartido (SGO3-13 / SGO3-16)

Harness común para las pruebas de carga (SGO3-13, LOAD-01..05) y de estrés (SGO3-16). El contrato de perfiles, métricas y SLO está en [`Fase3/docs/carga-contrato-y-perfiles.md`](../docs/carga-contrato-y-perfiles.md).

Estado actual: fixtures con calentamiento mediante compras **pagadas**, núcleo k6 con las rutas tradicional (PayKlik) y de crédito a 30 días, `run-profile.mjs` (con `--dry-run`) y los perfiles LOAD-01 a LOAD-05, cada uno con su versión reducida. `run-profile` espera las decisiones de crédito por SQL, verifica la consistencia (C1 a C12, `verify.mjs`) y registra la configuración efectiva y el backlog del outbox. La política v1.1 exige compras y pagos registrados en ERP; el flujo E2E local, `prepare.mjs` y `cleanup.mjs` pasaron el 13/10/2026. Esto no equivale a validar los perfiles de carga ni staging.

**Pendiente (SGO3-16):** el campo `payklik` del perfil (escenario y latencia del simulador por perfil, contrato §5.2) no está implementado; los perfiles usan el simulador tal como esté configurado. Queda para los perfiles de estrés.

## Requisitos

- Node 24 (`Fase2/.nvmrc`). Solo se usan módulos integrados de Node; no hay dependencias npm.
- Docker, para el modo `compose` o para ejecutar `psql` en un contenedor.
- El stack de `Fase2/` levantado, migrado y con las cuentas semilla (`identity-seed`), o un entorno remoto equivalente.

Los comandos se ejecutan desde la raíz del repositorio.

## Estructura

```
Fase3/load/
  README.md
  .gitignore                 # ignora runs/
  run-profile.mjs            # salvaguarda → prepare → k6 en Docker → decisiones → verify → cleanup (finally) → resumen
  verify.mjs                 # verificación de consistencia C1 a C12 por SQL (lib/verify.mjs)
  lib/summary.mjs            # resumen de la corrida (summary.json y summary.md)
  lib/decisions.mjs          # espera y medición de decisiones de crédito, backlog del outbox (SQL)
  lib/runtime-config.mjs     # configuración efectiva del servidor (lista blanca, solo compose)
  test/*.test.mjs
  runs/<run-id>/             # local, no se versiona: manifest, perfil efectivo, logs y resumen
  k6/
    main.js                  # entrada única de k6
    profiles/load-01.json    # perfiles ejecutables
    lib/config.js            # perfil JSON y overrides LOAD_*
    lib/run-data.js          # datos del manifest y cuerpos de las peticiones
    lib/flows/traditional.js # ruta PayKlik
    lib/flows/credit.js      # ruta de crédito a 30 días (termina en el 202)
    lib/mix.js               # elección determinista de la ruta por iteración
    lib/http.js              # peticiones, llaves de idempotencia y métricas
    lib/classify.js          # error técnico vs. rechazo válido vs. dependencia
    lib/session.js, jwt.js   # sesiones y renovación del token
    lib/summary-text.js      # handleSummary: métricas sin setup_data
    test/*.test.mjs
  fixtures/
    prepare.mjs              # crea usuarios, SKU y stock de una corrida
    cleanup.mjs              # limpieza idempotente de una corrida
    lib/guard.mjs            # salvaguarda de destino
    lib/db.mjs               # acceso SQL (modo compose o url)
    lib/plan.mjs             # identificadores derivados del run-id
    lib/manifest.mjs         # manifest atómico, sin secretos
    lib/api.mjs              # cliente HTTP mínimo
    lib/cleanup-core.mjs     # criterios exactos y funciones de limpieza
    lib/failure.mjs          # manejo de un prepare fallido
    test/*.test.mjs          # pruebas con node:test
```

## Salvaguarda de destino

Antes de tocar datos, `prepare.mjs` y `cleanup.mjs` exigen las cuatro variables siguientes. Si falta alguna o no coincide, el proceso se detiene sin cambios y el error lista todo lo que falta.

| Variable | Obligatoria | Descripción |
| --- | --- | --- |
| `TARGET_URL` | Sí | URL http(s) de la API, incluido el prefijo `/api` (por ejemplo `http://localhost:8080/api`). No puede llevar usuario ni contraseña. |
| `LOAD_ALLOWED_HOSTS` | Sí | Hostnames permitidos, separados por comas. Coincidencia exacta, sin comodines. En modo `url`, el host de la base también debe estar en la lista. |
| `LOAD_TEST_CONFIRM` | Sí | Debe ser **exactamente** el hostname de `TARGET_URL` (por ejemplo `localhost`). `YES` no sirve. |
| `LOAD_TARGET_ENV` | Sí | Tipo de entorno. **Lista blanca: `local`, `dev`, `staging`, `test`.** Cualquier otro valor se rechaza, incluido `production`. |

## Acceso a la base de datos

Los fixtures usan SQL para crear y limpiar usuarios y SKU (la API no permite crear SKU). El modo se elige con `LOAD_DB_MODE`.

| Variable | Modo | Por defecto | Descripción |
| --- | --- | --- | --- |
| `LOAD_DB_MODE` | — | `compose` | `compose` o `url`. |
| `LOAD_COMPOSE_DIR` | compose | `Fase2/` | Carpeta del `compose.yaml`. |
| `LOAD_COMPOSE_PROJECT` | compose | (el del compose) | Nombre del proyecto (`docker compose -p`). |
| `LOAD_COMPOSE_SERVICE` | compose | `postgres` | Servicio de PostgreSQL. |
| `LOAD_COMPOSE_ENV_FILE` | compose | (`Fase2/.env`) | Archivo de variables para interpolar el compose en lugar de `Fase2/.env`. |
| `DB_USER`, `DB_NAME` | compose | `sgo`, `sgo` | Usuario y base para `psql`. |
| `DATABASE_URL` | url | — | `postgresql://<usuario>:<contraseña>@<host>:<puerto>/<base>`, con `?sslmode=` opcional. Se descompone en variables `PG*` del proceso hijo: la contraseña no aparece en la línea de comandos. |
| `LOAD_PSQL_BIN` | url | `psql` | Ruta del cliente `psql`. |
| `LOAD_PSQL_DOCKER_IMAGE` | url | — | Si se define (por ejemplo `postgres:17-alpine`), `psql` corre en un contenedor efímero que recibe las variables `PG*` por nombre. |
| `LOAD_PSQL_DOCKER_NETWORK` | url | — | Red Docker para ese contenedor (por ejemplo la red interna de un proyecto compose). |

En modo `compose` el SQL se ejecuta contra la base del stack local. Por eso todo lo que se crea queda etiquetado con el run-id.

Los parámetros SQL viajan como variables de `psql` (`:'nombre'`); los valores nunca se concatenan al SQL. Esos valores sí son visibles en los argumentos del proceso, así que nunca se pasan secretos como parámetros.

## Variables de los fixtures

| Variable | Por defecto | Descripción |
| --- | --- | --- |
| `LOAD_STOCK_PASSWORD` | — (obligatoria en `prepare`) | Contraseña del usuario que carga el stock por la API. Nunca se imprime ni se guarda. |
| `LOAD_STOCK_IDENTIFIER` | `inventario@megastore.com` | Usuario con rol INVENTORY o ADMIN que hace `POST /inventory/movements`. |
| `LOAD_USER_TEMPLATE_EMAIL` | `cliente@megastore.com` | Cliente activo con rol CLIENT cuyo hash de contraseña se copia **dentro del SQL** a los usuarios de carga. El hash nunca sale de la base. Los usuarios de carga inician sesión con la contraseña de esta cuenta. |
| `LOAD_RUNS_DIR` | `Fase3/load/runs/` | Carpeta de los manifests. |
| `LOAD_CLIENT_PASSWORD` | — | Contraseña de los clientes de carga (la de la cuenta plantilla). La usan k6 y el calentamiento de crédito para iniciar sesión; llega al contenedor de k6 por nombre (`docker run -e LOAD_CLIENT_PASSWORD`) y nunca se imprime. Obligatoria con `--credit-users`. |
| `LOAD_WARMUP_TIMEOUT_S` | `180` | Espera máxima por tipo de job, en segundos, a que ventas y pagos del calentamiento lleguen a `SUCCESS` en el outbox. |
| `DB_PASSWORD` | — | Si existe en el entorno, se trata como secreto a ocultar en salidas y manifests. |

## `prepare.mjs`

```
node Fase3/load/fixtures/prepare.mjs --users <n> --throughput-iterations <n> [opciones]
```

| Flag | Por defecto | Descripción |
| --- | --- | --- |
| `--users` | — (obligatorio) | Número de clientes, uno por VU (1 a 5000). |
| `--throughput-iterations` | — (obligatorio) | Iteraciones previstas. El stock del SKU de throughput es ⌈iteraciones × cantidad × 1.2⌉. |
| `--quantity` | `1` | Unidades por iteración (1 a 100). |
| `--contention-stock` | `10` | Stock del SKU de contención (pequeño y conocido). |
| `--price` | `100.00` | Precio de ambos SKU. Precio × cantidad debe ser menor que 50000, el límite de monto del crédito. |
| `--location` | `STORE-01` | Ubicación donde se carga el stock. |
| `--category` | `tecnologia` | Slug de la categoría existente donde se crean los productos. |
| `--run-id` | generado | 6 a 24 caracteres `[a-z0-9]`, sin guiones. |
| `--credit-users` | `0` | Clientes de crédito a calentar: los primeros N (0 a `--users`). Con N > 0 se crea el SKU de calentamiento. |
| `--print-manifest` | — | Al terminar (también si falla) imprime el manifest en una línea JSON entre `=====LOAD-MANIFEST-BEGIN=====` y `=====LOAD-MANIFEST-END=====`, sin secretos (`assertNoSecrets`). En el Job de staging el manifest local se pierde con el contenedor; así se recupera de los logs. |
| `--credit-warmup` | `2` | Compras pagadas por cliente de crédito (1 a 10). La política exige 2 compras y 2 pagos realizados. |

Qué crea, todo derivado del run-id:

- Clientes `load-<run-id>-u00001@example.com`… con rol CLIENT y perfil de cliente.
- Productos y SKU `LOAD-<RUN-ID>-THROUGHPUT` y `LOAD-<RUN-ID>-CONTENTION` (y `LOAD-<RUN-ID>-WARMUP` con clientes de crédito), con slug `load-<run-id>-<rol>` y `attributes.loadRunId = <run-id>`.
- Stock por la API real (`POST /inventory/movements`), con `Idempotency-Key` y `X-Correlation-Id` iguales a `load-<run-id>-stock-<rol>`. Reintentarlo no duplica unidades.

### Calentamiento de clientes de crédito (`--credit-users`)

La política v1.1 exige al menos 2 compras y 2 pagos realizados en el historial ERP. Por cada cliente de crédito, `prepare` (`lib/warmup.mjs`):

1. Hace `--credit-warmup` checkouts PayKlik **y paga cada orden** del SKU `LOAD-<RUN-ID>-WARMUP`, por la API pública con claves de idempotencia distintas para checkout y pago. Ese SKU es dedicado para no consumir el stock de throughput.
2. Espera **por SQL** a que los jobs `erp.customer-sale-registration.v1` y `erp.customer-payment-registration.v1` de esas órdenes lleguen a `SUCCESS` en el outbox (`LOAD_WARMUP_TIMEOUT_S`). Si alguno llega a `DEAD_LETTER`, falla.
3. Verifica con `GET /checkouts/credit-eligibility` que todos sean `ELIGIBLE`. El endpoint evalúa el carrito, así que agrega una unidad del SKU de throughput y vacía el carrito después. Si alguno no es elegible, `prepare` falla con el desglose por motivo.

El resultado queda en el manifest (`created.warmup`: órdenes, espera del ERP y elegibilidad). La elegibilidad se vuelve a verificar justo antes de medir: el historial vive **en memoria** del simulador ERP y se pierde si se reinicia.

El worker registra las ventas y los pagos en el historial ERP de forma idempotente. Si el pago llega antes de su venta, se reintenta. El historial sigue en memoria: una revisión o reinicio del simulador invalida el calentamiento y obliga a preparar otra corrida.

El manifest (`runs/<run-id>/manifest.json`) se escribe antes y después de cada paso. No contiene contraseñas, tokens ni hashes, y se revisa antes de cada escritura.

Si `prepare` falla a medias:

1. Desactiva de inmediato los SKU y productos ya creados (best-effort).
2. Deja el manifest con `status: "failed"`, el paso que falló y `failureCleanup`.
3. Termina con el error original y código 1.

Antes de crear nada comprueba que existan la cuenta plantilla, la categoría y la ubicación, y que el run-id no tenga datos previos.

## `cleanup.mjs`

```
node Fase3/load/fixtures/cleanup.mjs --run-id <id> [--manifest <ruta>]
```

| Flag | Descripción |
| --- | --- |
| `--run-id` | Obligatorio. Corrida a limpiar. |
| `--manifest` | Ruta explícita del manifest. Sin este flag se busca en `runs/<run-id>/`; si no existe, se limpia igual con los criterios del run-id. |
| `--purge` | **No implementado.** Se rechaza sin hacer cambios (ver Límites). |

Qué hace, todo con `UPDATE` (sin `DELETE`) y solo sobre datos de ese run-id:

1. Libera las reservas `ACTIVE` de los clientes de la corrida, con la misma semántica que la API: `RELEASED`, o `EXPIRED` si ya vencieron. Las reservas de clientes ajenos sobre SKU de la corrida se cuentan y se avisan, pero no se tocan.
2. Desactiva sus productos y SKU (`active = false`).
3. Desactiva sus clientes (`is_active = false`) y revoca sus sesiones de refresh (`revocation_reason = 'LOAD_CLEANUP'`).
4. Muestra los saldos de los SKU y verifica su coherencia. Si algún saldo es incoherente, termina con código 1.

Los criterios de identificación son exactos, sin `LIKE` ni comodines:

- SKU: `attributes->>'loadRunId' = <run-id>`.
- Productos: slug igual a `load-<run-id>-throughput`, `load-<run-id>-contention` o `load-<run-id>-warmup`.
- Clientes: `starts_with(email, 'load-<run-id>-u')`, dominio `@example.com`, longitud exacta y cinco dígitos.

Como el run-id no admite guiones, `abc123` no puede coincidir con `abc1234`.

Es idempotente: una segunda ejecución reporta todo como "ya estaba". Si el manifest existe, debe ser del mismo run-id y del mismo hostname; se le añade el resultado en `cleanups[]`.

## `run-profile.mjs`

```
node Fase3/load/run-profile.mjs --profile Fase3/load/k6/profiles/load-01.json [--run-id <id>]
```

1. **Salvaguarda** (`TARGET_URL`, `LOAD_ALLOWED_HOSTS`, `LOAD_TEST_CONFIRM`, `LOAD_TARGET_ENV`) y validación del perfil. Si falla, no se crea nada.
2. **`prepare.mjs`** con los clientes, la cantidad y el stock que pide el perfil (`users`, `quantity`, `stock.throughputIterations`, `stock.contentionStock`).
3. **k6 en Docker** (`grafana/k6:0.54.0`, o `LOAD_K6_IMAGE`) con `k6/` montado en solo lectura. `setup()` inicia sesión con todos los clientes fuera de la medición; cada VU usa su propio cliente y carrito.
4. **Espera de decisiones de crédito** (solo con `creditRatio > 0`), por SQL: hasta que no queden órdenes `CREDIT_PENDING` ni solicitudes `PENDING_EVALUATION` de la corrida, con tope `LOAD_DECISION_WAIT_MAX_S`. Por el defecto del id, la solicitud la crea el barrido de recuperación del worker: ~180 s de desfase y **a lo sumo 25 órdenes por minuto** (`CREDIT_RECOVERY_BATCH_SIZE` cada `CREDIT_RECOVERY_SWEEP_INTERVAL_MS`). Reporta decididas, sin decidir, la distribución por decisión y motivo, y el tiempo hasta la decisión en dos tramos (orden → solicitud y solicitud → decisión), **solo sobre las decididas** y marcado como truncado si quedan sin decidir. Ctrl+C corta la espera.
5. **Verificación de consistencia** (`lib/verify.mjs`, contrato sección 3), antes de limpiar. Cada chequeo da **OK**, **FALLA**, **NO EJERCITADO** (sin casos: por ejemplo, la obligación por solicitud aprobada cuando no hubo aprobadas) o **NO VERIFICABLE** (con su motivo). Una FALLA hace que `run-profile` termine con código 1; el cleanup corre igual. Con el código actual, **C12b falla en todo perfil con crédito**: la solicitud se evalúa con `identity.users.id` y la venta al ERP se registra con `identity.customers.id` (defecto del id del checkout). `node Fase3/load/verify.mjs --run-id <id>` la repite a mano mientras los datos sigan en la base. `verify.mjs` vive **fuera de `fixtures/`** a propósito (desviación del contrato, sección 5.1): `fixtures/` es lo que se copia a la imagen del Job de staging, y su usuario SQL no tiene acceso a los esquemas de órdenes, pagos, crédito ni outbox que `verify` lee.
6. **Configuración efectiva y outbox**, antes de limpiar: variables `ERP_EXPORT_INTERVAL_MS`, `CREDIT_*` y `JWT_ACCESS_TTL_SECONDS` del worker y de la API (lista blanca, por `docker compose exec`; en modo `url` se marca como no disponible) y backlog del outbox, global y de la corrida, sin `orders.order-placed.v1` (no tiene consumidor y siempre queda `PENDING`).
7. **`cleanup.mjs`**, siempre, en un `finally`: también si `prepare`, k6, la espera o verify fallan, o si se interrumpe con Ctrl+C.
8. **Resumen** en `runs/<run-id>/`: `summary.md` y `summary.json` (latencia p50/p95/p99/máx. por paso y clasificación de respuestas), `k6-summary.json` (métricas, sin `setup_data`), `k6.log`, `cleanup.log`, `profile.json` (perfil efectivo) y `manifest.json`.

| Variable | Por defecto | Descripción |
| --- | --- | --- |
| `LOAD_STOCK_PASSWORD`, `LOAD_CLIENT_PASSWORD` | — | Obligatorias. Solo por entorno; nunca se imprimen. |
| `LOAD_K6_TARGET_URL` | `TARGET_URL` con `localhost`/`127.0.0.1` → `host.docker.internal` | URL de la API vista desde el contenedor de k6. |
| `LOAD_K6_IMAGE` | `grafana/k6:0.54.0` | Imagen de k6. |
| `LOAD_HTTP_TIMEOUT` | `30s` | Timeout por petición. |
| `LOAD_DECISION_WAIT_MAX_S` | `900` | Tope de la espera de decisiones de crédito tras k6. |
| `LOAD_DECISION_POLL_S` | `10` | Intervalo de consulta de esa espera. |
| `LOAD_MIX_SEED` | run-id | Semilla de la mezcla crédito/tradicional. Con la misma semilla, dos corridas del mismo perfil siguen la misma secuencia de rutas por VU e iteración. |
| `LOAD_VUS`, `LOAD_DURATION`, `LOAD_RAMP_UP`, `LOAD_THINK_TIME_MS`, `LOAD_USERS`, `LOAD_THROUGHPUT_ITERATIONS`, … | — | Overrides para pruebas reducidas (`k6/lib/config.js`). Quedan registrados en el resumen. |

El código de salida es 0 solo si k6 y `cleanup` terminan en 0 y verify no tiene FALLAS. Los perfiles no tienen thresholds mientras no haya SLO aprobados: el resumen presenta cifras y no declara éxito. Las submétricas por motivo (`valid_rejections{reason:...}`) son de observación (`count>=0`) y nunca fallan.

### Perfiles

| Perfil | Ruta | Forma de carga | Comando |
| --- | --- | --- | --- |
| LOAD-01 | Tradicional (PayKlik) | Cerrado: 25 VUs, rampa 1 min + 10 min (`constant-vus` con rampa; k6 lo ejecuta como `ramping-vus`), think time 1 s | `node Fase3/load/run-profile.mjs --profile Fase3/load/k6/profiles/load-01.json` |
| LOAD-02 | Crédito a 30 días | Cerrado: **5 VUs**, think time **5 s**, rampa 1 min + 10 min (~20 órdenes de crédito por minuto) | `node Fase3/load/run-profile.mjs --profile Fase3/load/k6/profiles/load-02.json` |
| LOAD-03 | Mezcla, **8 % crédito** | Cerrado: 25 VUs, rampa 1 min + 10 min, think time 1 s (~24 órdenes de crédito por minuto) | `node Fase3/load/run-profile.mjs --profile Fase3/load/k6/profiles/load-03.json` |
| LOAD-04 | Mezcla de LOAD-03 | Abierto: `constant-arrival-rate` **120 iteraciones/min durante 30 min** (cruza la vida del token), 15–25 VUs (~10 órdenes de crédito por minuto) | `node Fase3/load/run-profile.mjs --profile Fase3/load/k6/profiles/load-04.json` |
| LOAD-05 | Mezcla de LOAD-03 | Abierto: `ramping-arrival-rate` base 120/min 5 min → subida 1 min → **pico 240/min** 5 min → bajada 1 min → base 5 min, 25–40 VUs (~19 órdenes de crédito por minuto en el pico) | `node Fase3/load/run-profile.mjs --profile Fase3/load/k6/profiles/load-05.json` |

Cada perfil tiene una versión reducida de 2 a 3 minutos con la misma ruta y forma (`k6/profiles/reducidos/load-0N.json`), para probar el harness y para medir en un equipo local.

**Crédito acotado por el barrido de recuperación.** Por el defecto del id, la solicitud de crédito la crea el barrido del worker: a lo sumo **25 órdenes por minuto** (`CREDIT_RECOVERY_BATCH_SIZE` cada `CREDIT_RECOVERY_SWEEP_INTERVAL_MS`). Los perfiles mantienen su crédito por debajo de esa tasa para que las decisiones se puedan esperar y medir dentro de `LOAD_DECISION_WAIT_MAX_S`; `test/profiles.test.mjs` lo comprueba con el plan de `--dry-run`. Con el código actual, **todas las decisiones de LOAD-02 a LOAD-05 terminan `REJECTED / INSUFFICIENT_HISTORY`**: la solicitud se evalúa con `users.id` y el historial del ERP está registrado con `customers.id`. Las cifras de crédito miden el checkout (202) y la latencia del barrido, no aprobaciones.

En los modelos abiertos (LOAD-04 y LOAD-05) el resumen reporta `dropped_iterations`: iteraciones que k6 no pudo iniciar por falta de VUs. Si no es 0, la tasa ofrecida no se sostuvo.

### Ruta de crédito y mezcla

- **Ruta de crédito** (`k6/lib/flows/credit.js`): limpiar carrito → producto → agregar → `POST /checkouts` con `CREDIT_30_DAYS`. Es correcta solo con **202 y la orden en `CREDIT_PENDING`**; un 400 de no elegible es rechazo válido (`credit_ineligible`); un 400 de evaluación no disponible es dependencia (`credit_indeterminate`); cualquier otra respuesta es error técnico. La iteración termina en el 202: la decisión **no** se consulta por la API (`GET .../credit-application` devuelve `null` por el defecto del id del checkout) y se mide por SQL.
- **Elegibilidad antes de medir:** con `creditRatio > 0`, `setup()` verifica con `GET /checkouts/credit-eligibility` que todos los clientes sigan siendo `ELIGIBLE` (agrega una unidad al carrito y lo vacía). Si alguno no lo es, k6 termina sin medir: el historial del simulador ERP vive en memoria y, si se reinició, hay que repetir `prepare`. También falla si la corrida no calentó a todos los clientes.
- **Mezcla determinista** (`k6/lib/mix.js`): la ruta de cada iteración es `FNV-1a + fmix32` de (semilla, VU, iteración), sin `Math.random`. `creditRatio` 0 y 1 son exactos; en valores intermedios la proporción converge. El resumen reporta `iterations_credit` e `iterations_traditional`.

Plan sin crear nada (usuarios, stock de cada SKU, duración aproximada y avisos):

```bash
node Fase3/load/run-profile.mjs --profile Fase3/load/k6/profiles/load-01.json --dry-run
```

El plan incluye el tiempo que necesita el barrido para decidir todo el crédito del perfil (25 por minuto, ~180 s de desfase) y avisa si la espera tras k6 supera `LOAD_DECISION_WAIT_MAX_S`. Hoy esas decisiones terminan `REJECTED` por el defecto del id (la solicitud se evalúa con `users.id` y el historial del ERP está en `customers.id`).

La cota de iteraciones es superior a propósito: en modelos cerrados cuenta solo el think time (latencia 0); en abiertos, la integral de la tasa. Toda iteración consume stock mientras dura la corrida (pagada, crédito aprobado o pendiente con reserva `CONSUMED`, crédito rechazado con reserva `ACTIVE` hasta su TTL de 900 s). Con `creditRatio > 0`, `run-profile` calienta a todos los clientes (`--credit-users = users`) con `creditWarmup` checkouts (2 por defecto).

Prueba reducida (5 VUs, 60 s):

```bash
LOAD_VUS=5 LOAD_DURATION=60s LOAD_RAMP_UP=10s LOAD_THROUGHPUT_ITERATIONS=200 \
  node Fase3/load/run-profile.mjs --profile Fase3/load/k6/profiles/load-01.json
```

## Staging con el Job de fixtures (`--external-fixtures`)

En staging la base no es accesible desde fuera de la VPC: los fixtures los prepara y limpia el Cloud Run Job de fixtures (`fixtures/Dockerfile`, `fixtures/run-cloud.sh`, `fixtures/README-cloud.md`). `run-profile` solo ejecuta k6 y el resumen, **sin SQL**:

1. **Job prepare**, con `--print-manifest`:

   ```bash
   gcloud run jobs execute <job-de-fixtures> --region=<region> --wait \
     --args='prepare,--run-id=<id>,--users=<n>,--throughput-iterations=<n>,--print-manifest'
   ```

2. **Recuperar el manifest** del log de esa ejecución (texto plano; `--manifest` encuentra el bloque aunque las líneas tengan prefijos de tiempo o vengan en orden inverso):

   ```bash
   gcloud logging read 'resource.type="cloud_run_job" AND resource.labels.job_name="<job-de-fixtures>"' \
     --freshness=1h --format='value(textPayload)' > manifest-<id>.log
   ```

3. **k6** con la salvaguarda (`TARGET_URL` de staging, `LOAD_ALLOWED_HOSTS`, `LOAD_TEST_CONFIRM`, `LOAD_TARGET_ENV=staging`) y `LOAD_CLIENT_PASSWORD` por entorno:

   ```bash
   node Fase3/load/run-profile.mjs --profile Fase3/load/k6/profiles/load-01.json \
     --external-fixtures --manifest manifest-<id>.log
   ```

   No hay prepare, cleanup, espera de decisiones, configuración efectiva ni backlog del outbox: el resumen lo marca como **no verificable por SQL**.

4. **Job cleanup**, siempre, también si k6 falla (run-profile lo recuerda al terminar):

   ```bash
   gcloud run jobs execute <job-de-fixtures> --region=<region> --wait --args='cleanup,--run-id=<id>'
   ```

**Límites actuales del Job** (según `fixtures/Dockerfile`, `run-cloud.sh` y `setup-db.sql` de develop):

- La imagen copia `Fase3/load/fixtures` del commit con que se construyó. **Para usar `--print-manifest` y el calentamiento de crédito hay que reconstruir y redesplegar el Job** con esta versión; la del commit que lo introdujo no tiene `--credit-users`, `--credit-warmup` ni `--print-manifest`.
- **Perfiles con crédito en staging no son posibles todavía:** el calentamiento necesita `LOAD_CLIENT_PASSWORD` (el Job no la recibe) y leer `integration.outbox_jobs`, y `setup-db.sql` no concede `USAGE` sobre el esquema `integration` ni `SELECT` sobre esa tabla. Hacen falta las dos cosas en el Job (SGO3-18).
- El manifest se escribe en `/app/runs` dentro del contenedor y se pierde al terminar: sin `--print-manifest` solo queda `cleanup --run-id`, que no lo necesita.

## Ejemplo de ejecución local

Con el stack de `Fase2/` levantado (`docker compose up -d`, migrado y con `identity-seed`), desde PowerShell en la raíz del repositorio:

```powershell
$env:TARGET_URL = 'http://localhost:8080/api'
$env:LOAD_ALLOWED_HOSTS = 'localhost,127.0.0.1'
$env:LOAD_TEST_CONFIRM = 'localhost'
$env:LOAD_TARGET_ENV = 'local'
$env:LOAD_DB_MODE = 'compose'
$env:LOAD_STOCK_PASSWORD = '<contraseña del usuario de inventario>'

node Fase3/load/fixtures/prepare.mjs --users 25 --throughput-iterations 500 --run-id demo0001
# ... ejecutar la carga ...
node Fase3/load/fixtures/cleanup.mjs --run-id demo0001
```

En bash:

```bash
export TARGET_URL='http://localhost:8080/api' LOAD_ALLOWED_HOSTS='localhost,127.0.0.1' \
       LOAD_TEST_CONFIRM='localhost' LOAD_TARGET_ENV='local' LOAD_DB_MODE='compose'
read -rs LOAD_STOCK_PASSWORD && export LOAD_STOCK_PASSWORD
node Fase3/load/fixtures/prepare.mjs --users 25 --throughput-iterations 500 --run-id demo0001
node Fase3/load/fixtures/cleanup.mjs --run-id demo0001
```

Para un entorno remoto, en lugar del modo compose:

```bash
export LOAD_DB_MODE=url DATABASE_URL='postgresql://<usuario>:<contraseña>@<host>:5432/<base>?sslmode=require'
# El host de TARGET_URL y el de la base deben estar en LOAD_ALLOWED_HOSTS.
```

No guardes contraseñas en el repositorio, en scripts ni en el manifest.

## Pruebas

### Sonda E2E del historial ERP y crédito (local)

`Fase2/backend/scripts/verify-erp-credit-flow.mjs` ejecuta el flujo real contra `api`, `worker`, PayKlik, ERP y PostgreSQL del compose local: crea un cliente de prueba, carga 10 unidades mediante la API de inventario, hace dos compras pagadas, espera cuatro jobs ERP en `SUCCESS` y exige `ELIGIBLE` con política v1.1. Solo observa la tabla outbox; no inserta stock por SQL. Requiere `ERP_CREDIT_E2E_CONFIRM=YES`, `DB_HOST=postgres`, `DB_NAME=sgo`, API `http://api:3000` y ERP `http://erp:3000`. Deja las órdenes y el cliente etiquetados `erp-credit-e2e-<id>` en la base local; **no ejecutarla en staging ni producción**.

Ejecutarla desde `Fase2/` con el stack local ya levantado y las cuentas semilla creadas:

```powershell
$env:ERP_CREDIT_E2E_CONFIRM = 'YES'
$env:ERP_CREDIT_E2E_STOCK_PASSWORD = Read-Host 'Contraseña local de inventario' -MaskInput
$env:DB_USER = 'sgo'
$env:DB_PASSWORD = Read-Host 'Contraseña local de PostgreSQL' -MaskInput
docker compose --profile tools run --rm --no-deps --build `
  -e DB_HOST=postgres -e DB_NAME=sgo -e DB_USER -e DB_PASSWORD `
  -e ERP_CREDIT_E2E_CONFIRM -e ERP_CREDIT_E2E_STOCK_PASSWORD `
  backend-tests pnpm test:e2e:erp-credit
Remove-Item Env:ERP_CREDIT_E2E_CONFIRM,Env:ERP_CREDIT_E2E_STOCK_PASSWORD,Env:DB_USER,Env:DB_PASSWORD
```

El 13/10/2026 pasó en compose local: **2 órdenes pagadas, 4 jobs ERP `SUCCESS`, 2 compras, 2 pagos puntuales y elegibilidad `ELIGIBLE` v1.1 en 30 s**. También pasó el `fixtures/prepare.mjs` real con `--users 1 --throughput-iterations 5 --credit-users 1 --credit-warmup 2` y el `cleanup.mjs` del mismo run: 2 ventas y 2 pagos ERP en `SUCCESS`, un cliente `ELIGIBLE` y limpieza coherente. El fixture esperó 86,3 s por las ventas y 6,2 s por los pagos; hubo reintentos por timeout/no disponibilidad y terminaron con éxito. El tiempo no es fijo ni garantiza elegibilidad en 30 s. Se usó una imagen local efímera con Node 24 y `psql` 17 porque la descarga de `psql` por Alpine falló por DNS; no se desplegó esa imagen.

```
node --test "Fase3/load/fixtures/test/*.test.mjs" "Fase3/load/k6/test/*.test.mjs" "Fase3/load/test/*.test.mjs"
```

No necesitan Docker ni base de datos: prueban la salvaguarda, el acceso SQL (argumentos y redacción), el plan, el manifest, los criterios de limpieza, el manejo de un prepare fallido con una base simulada, la configuración de perfiles, la clasificación de respuestas, los datos del run para k6 y el resumen (incluido que nunca exporte `setup_data`).

## Límites conocidos

- **Productos visibles durante la corrida.** El carrito exige SKU activos, así que los productos de carga se ven en el catálogo mientras dura la corrida. `cleanup` los desactiva (al fallar, también `prepare`), y en ese momento dejan de aparecer en el catálogo y en la búsqueda.
- **Usuarios desactivados con access token vigente.** Tras `cleanup`, los clientes no pueden iniciar sesión, renovar el token ni consultar `/auth/me`. Pero un access token ya emitido sigue siendo válido hasta su vencimiento (`JWT_ACCESS_TTL_SECONDS`, 900 s por defecto) en los endpoints que solo verifican la firma del JWT.
- **`cleanup` no borra órdenes, pagos, facturas ni solicitudes de crédito.** Es una decisión de diseño: se conservan como evidencia de la corrida, y varias tablas tienen FK `RESTRICT` o datos fiscales y de exportación ERP. `--purge` no está implementado.
- **Coherencia del stock.** Una reserva `ACTIVE` ocupa `reserved`. Al consumirse (`CONSUMED`, la orden ya existe) lo sigue ocupando hasta el despacho físico, que descuenta `physical` y `reserved`. Por eso la verificación es `reserved = ACTIVE + CONSUMED sin despacho` y `reserved ≤ physical`. Que `reserved` siga alto después de una corrida con órdenes es normal.
- **Checkout de crédito rechazado.** El checkout reserva el carrito antes de evaluar la elegibilidad. Si la rechaza (400), la reserva queda `ACTIVE` hasta que vence su TTL (900 s) y la expira el worker, o hasta que `cleanup` la libera. **En perfiles con crédito, dimensiona el stock** contando esas reservas retenidas.
- **Windows y OneDrive.** El manifest se escribe de forma atómica (archivo temporal y renombrado). Si el repositorio está en una carpeta sincronizada, el renombrado puede fallar un instante con `EPERM`; `writeManifest` lo reintenta ante `EPERM`, `EBUSY` y `EACCES`. Si aun así falla, usa `LOAD_RUNS_DIR` fuera de OneDrive.
- **Lentitud de `docker compose exec`.** En modo compose cada paso SQL tarda unos segundos por ese costo. Ocurre en la preparación y la limpieza, no durante la medición.
