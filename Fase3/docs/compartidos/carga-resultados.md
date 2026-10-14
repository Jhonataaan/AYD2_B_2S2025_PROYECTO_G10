# Resultados de las corridas de carga — SGO3-13

> Corridas con el harness de `Fase3/load/` sobre un stack local aislado (`docker compose` con proyecto propio). Contrato de perfiles, métricas y verificaciones: [`carga-contrato-y-perfiles.md`](./carga-contrato-y-perfiles.md). Uso del harness: [`../load/README.md`](../../load/README.md).
>
> Hay dos juegos de corridas:
> - **Tras las correcciones (14/10/2026, commit `909d94e`)**, sección 3. Ya incluyen H-02 (id canónico del crédito, [ADR-028](../adrs/ADR-028-id-canonico-cliente-credito.md)) y H-21 (en el ERP solo cuenta como impaga la venta vencida). El detalle está en [`seguridad-credito-informe.md`](./seguridad-credito-informe.md).
> - **Antes de las correcciones (13/10/2026, commit `331d444`)**, sección 4. Se conservan para mostrar el contraste: en ellas todo el crédito terminaba rechazado.

**Leer antes de usar estas cifras:**

- **SLO aprobados el 13/10/2026 (en parte):** solo tres umbrales. El p95 de consulta de estado (`GET /orders/:id/status`) < 5 s, el p95 de las operaciones de usuario (carrito, elegibilidad, checkout) < 3 s y el p95 de consulta de pagos (`GET /orders/:id/payments`) < 1 s. Lo que se puede afirmar es si cada perfil reducido **cumple en esta muestra local** esos tres umbrales (sección 2.3). Los demás SLO no tienen valor definido y no se evalúan. Los perfiles no tienen thresholds en k6.
- **Las muestras son cortas:** solo se ejecutaron las **versiones reducidas** (2 a 3 minutos de carga cada una, 5 a 15 VUs). Con 44 a 252 iteraciones por perfil, los p99 dependen de muy pocas peticiones. Las versiones completas no se ejecutaron (sección 7).
- **El entorno es el stack local de Docker Compose, aceptado el 14/10/2026 como entorno representativo** (sección 1.1). Un portátil, con k6 en Docker en la misma máquina que el sistema, compitiendo por CPU. **No es comparable con staging.**
- **El intervalo de exportación al ERP es el de compose:** `ERP_EXPORT_INTERVAL_MS=180000` (3 min).

## 1. Entorno de las corridas

| Elemento | Valor |
| --- | --- |
| CPU | AMD Ryzen 7 5700U (8 núcleos físicos, 16 lógicos) |
| RAM del equipo | 13,8 GB |
| Sistema operativo | Windows 11 Home 10.0.26300 |
| Docker | Docker Desktop 29.5.2 sobre WSL2; asignado a Docker: 16 CPU y 6,7 GiB |
| Límites de los contenedores (valores por defecto de `Fase2/compose.yaml`) | `api` y `api-2`: 1 CPU y 768 MB; `worker`: 1 CPU y 768 MB; `postgres`: 1 CPU y 1 GB; cada simulador: 0,5 CPU y 256 MB; `web`: 1 CPU y 512 MB; `nginx`: 0,25 CPU y 128 MB |
| k6 | v0.54.0 (`grafana/k6:0.54.0`), en Docker, contra `nginx` por `host.docker.internal` |
| Commit | Tras las correcciones: `909d94e` (árbol limpio, registrado en cada resumen). Antes: `331d444` (sección 4) |
| Datos | Stack recién creado (`down -v`), migrado y con `identity-seed`; secretos aleatorios generados para la sesión y descartados después. Las corridas se ejecutaron de una en una, sin otros procesos pesados |

**Configuración efectiva** (leída del worker y de la API en cada corrida; igual en todas, salvo la versión de la política):

| Variable | Tras las correcciones | Antes |
| --- | --- | --- |
| `ERP_EXPORT_INTERVAL_MS` | 180000 | 180000 |
| `JWT_ACCESS_TTL_SECONDS` | 900 | 900 |
| `CREDIT_POLICY_VERSION` | v1.1.0 (exige 2 pagos realizados) | v1.0.0 |
| `CREDIT_MIN_ORDER_COUNT` / `CREDIT_MAX_UNPAID_COUNT` / `CREDIT_MAX_INCIDENT_COUNT` | 2 / 0 / 2 | 2 / 0 / 2 |
| `CREDIT_ORPHAN_ORDER_SECONDS` | 120 | 120 |
| `CREDIT_RECOVERY_BATCH_SIZE` / `CREDIT_RECOVERY_SWEEP_INTERVAL_MS` | 25 / 60000 | 25 / 60000 |
| `CREDIT_MAX_AMOUNT_MINOR` | 5000000 | 5000000 |
| `ERP_CREDIT_TERM_DAYS` (simulador ERP) | 30 (por defecto) | — (no existía) |

### 1.1 Entorno representativo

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

Hardware, sistema operativo, Docker, k6 y la configuración efectiva de las corridas: tablas de arriba.

## 2. Resumen

### 2.1 Tras las correcciones (14/10/2026, commit `909d94e`)

| Perfil (reducido) | Corrida | Forma | Duración total | `prepare` | Iteraciones (crédito / tradicional) | Descartadas | Errores técnicos / rechazos válidos / dependencia | Decisiones de crédito | Orden → decisión | verify | Código de salida |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| LOAD-02 | `202610140648424367` | Cerrado, 5 VUs, think 5 s, 2 min | 280 s | 56,3 s | 44 (44 / 0) | 0 | 0 / 0 / 0 | **44 de 44 `APPROVED`** | p50 0,6 s, máx. 1,1 s | Sin FALLAS | **0** |
| LOAD-03 | `20261014063350abeb` | Cerrado, 10 VUs, 8 % crédito, 2 min | 270 s | 55,4 s | 252 (20 / 232) | 0 | 0 / 0 / 0 | **20 de 20 `APPROVED`** | p50 0,5 s, máx. 1,1 s | Sin FALLAS | **0** |
| LOAD-04 | `20261014064319af7f` | Abierto, 60/min, 3 min | 323 s | 58,9 s | 180 (6 / 174) | 0 | 0 / 0 / 0 | **6 de 6 `APPROVED`** | p50 0,4 s, máx. 1,0 s | Sin FALLAS | **0** |
| LOAD-05 | `202610140638208785` | Abierto, 30 → 90 → 30/min, 2,5 min | 298 s | 61,2 s | 135 (8 / 127) | 0 | 0 / 0 / 0 | **8 de 8 `APPROVED`** | p50 0,3 s, máx. 0,9 s | Sin FALLAS | **0** |
| LOAD-01 | — | — | — | — | — | — | — | — | — | — | No se repitió: no usa crédito y las correcciones no lo afectan. Vale la corrida `20261013072651f0a0` del commit `331d444` (sección 4) |

La columna "Orden → decisión" suma los dos tramos que mide el harness (el máximo es una cota superior): de la orden a la solicitud (p50 0 s, máx. 0,1 s) y de la solicitud a la decisión.

En las cuatro corridas:

- k6 y `cleanup` terminaron en 0, los saldos de stock quedaron coherentes y no hubo renovaciones de sesión.
- El backlog global del outbox (sin `orders.order-placed.v1`) quedó vacío.
- Todas las órdenes de crédito y tradicionales llegaron a `CONFIRMED`, con su factura `CERTIFIED`, su envío en `PREPARING` y su venta exportada al ERP (`ACCEPTED`). Lo consultado a las 07:23 UTC, tras la última exportación periódica, se detalla por perfil en la sección 3.

**Contraste con las corridas anteriores** (sección 4): antes, el 100 % de las decisiones terminaba `REJECTED / INSUFFICIENT_HISTORY`, C12b fallaba y LOAD-02 a LOAD-05 salían con código 1. Además, la solicitud la creaba el barrido de recuperación entre 140 y 180 s después de la orden. Ahora la solicitud nace en el checkout y la decisión llega en menos de 1,1 s.

### 2.2 `prepare` con el calentamiento que paga

Con la política v1.1, cada cliente de crédito hace 2 compras PayKlik **pagadas** antes de medir, y `prepare` espera a que los jobs de venta y de pago al ERP lleguen a `SUCCESS`:

| Clientes de crédito | `prepare` total | Calentamiento | Espera de ventas al ERP | Espera de pagos al ERP |
| --- | --- | --- | --- | --- |
| 5 (LOAD-02) | 56,3 s | 34,0 s | 3,4 s | 29,9 s |
| 10 (LOAD-03) | 55,4 s | 29,8 s | 3,4 s | 24,8 s |
| 10 (LOAD-04) | 58,9 s | 34,7 s | 3,4 s | 30,1 s |
| 15 (LOAD-05) | 61,2 s | 35,3 s | 3,5 s | 30,1 s |

- El tiempo apenas crece con el número de clientes: lo domina la espera de los **pagos al ERP**, unos 25 a 30 s.
- Probablemente se debe al reintento del job de pago cuando llega antes que su venta (el ERP responde `404` y el outbox lo reprograma). No se midió el reintento por separado.
- La medición anterior de 202300503 (86,3 s por las ventas con 1 cliente) se hizo antes de que el historial del ERP pasara a PostgreSQL; hoy las ventas tardan unos 3,4 s.

### 2.3 Comparación con los SLO aprobados

Umbrales aprobados el 13/10/2026, 20:00 (hora de Guatemala) por todo el equipo. Fuente: comunicado por Javier, sin acta ([contrato, sección 2](./carga-contrato-y-perfiles.md)).

**Alcance:** "cumple en esta muestra local" significa que el p95 medido en esa corrida reducida (2 a 3 minutos, 5 a 15 VUs, un portátil con k6 en la misma máquina) quedó por debajo del umbral. **No significa que el sistema cumpla** en producción, con otra carga o en staging. Las corridas son de una sola repetición por perfil. Se usa la corrida más reciente de cada perfil: las del 14/10/2026 (commit `909d94e`) para LOAD-02 a LOAD-05 y la del 13/10/2026 (commit `331d444`) para LOAD-01, que no usa crédito.

Valores en milisegundos.

| SLO aprobado | Cómo se mide | LOAD-01 | LOAD-02 | LOAD-03 | LOAD-04 | LOAD-05 |
| --- | --- | --- | --- | --- | --- | --- |
| p95 de consulta de estado (`GET /orders/:id/status`) < 5000 ms | p95 del paso `order_status` | 21,6: **cumple en esta muestra local** | Sin dato (la ruta de crédito no consulta el estado): no se evalúa | 16,1: **cumple en esta muestra local** | 11,5: **cumple en esta muestra local** | 17,1: **cumple en esta muestra local** |
| p95 de operaciones de usuario (carrito, elegibilidad, checkout) < 3000 ms | Mayor p95 entre los pasos de carrito (`cart_clear`, `cart_add`) y de checkout (`checkout_payklik`, `checkout_credit`). La elegibilidad va incluida en `checkout_credit` | 107,5 (`checkout_payklik`): **cumple en esta muestra local** | 125,7 (`checkout_credit`): **cumple en esta muestra local** | 93,9 (`checkout_credit`): **cumple en esta muestra local** | 55,2 (`checkout_credit`): **cumple en esta muestra local** | 101,3 (`checkout_payklik`): **cumple en esta muestra local** |
| p95 de consulta de pagos (`GET /orders/:id/payments`) < 1000 ms | p95 del paso `order_payments` | 27,6: **cumple en esta muestra local** | Sin dato (la ruta de crédito no consulta pagos): no se evalúa | 19,0: **cumple en esta muestra local** | 17,3: **cumple en esta muestra local** | 21,1: **cumple en esta muestra local** |

**Lo que no se evalúa:**

- **Elegibilidad:** por decisión del equipo, el umbral de operaciones de usuario se evalúa sin medir la elegibilidad por separado. El checkout de crédito la evalúa internamente antes de crear la orden (`checkout.service.ts:220`), así que su tiempo ya está dentro del paso `checkout_credit`. **Lo que queda sin medir es el endpoint `GET /checkouts/credit-eligibility` en sí**: el harness solo lo llama en `setup()`, fuera de la medición. Tampoco se incluyen el catálogo (`product`) ni el pago (`payment`), que no figuran en esa fila.
- **Duplicados = 0:** es un criterio de corrección, no un SLO, y no se compara aquí. Lo comprueban C2 y C5 de `verify` (y C10 para las solicitudes de crédito). Tras las correcciones, C5 y C10 quedaron en OK en las cuatro corridas, y C2 en OK en las tres con pagos PayKlik; en LOAD-02, que no tiene pagos, C2 queda NO EJERCITADO.
- **SLO sin valor definido:** p99, tasa máxima de errores técnicos, throughput y pico, proporción de crédito, recuperación tras el pico, tiempo hasta la decisión de crédito, recursos y el umbral del pago con PayKlik. Siguen "Pendiente (sin valor definido)" en el contrato.
- **Perfiles sin dato:** LOAD-02 para la consulta de estado y la de pagos.

## 3. Tras las correcciones: resultados por perfil (versiones reducidas)

Latencias en milisegundos, medidas por k6 por paso del flujo de compra. `session_login` son los inicios de sesión de `setup()`, fuera de la medición de compra. Comando de cada corrida: `node Fase3/load/run-profile.mjs --profile Fase3/load/k6/profiles/reducidos/load-0<N>.json`, con el commit `909d94e` y la configuración efectiva de la sección 1.

### LOAD-02 reducido — ruta de crédito, modelo cerrado

5 VUs, rampa de 10 s y meseta de 2 min, think time 5 s, 100 % crédito. Corrida `202610140648424367`.

| Paso | Peticiones | p50 | p95 | p99 | Máx. |
| --- | --- | --- | --- | --- | --- |
| session_login (setup) | 5 | 57,6 | 59,8 | 59,9 | 59,9 |
| product | 44 | 8,2 | 12,1 | 12,6 | 12,6 |
| cart_clear | 44 | 11,3 | 18,0 | 33,6 | 36,1 |
| cart_add | 44 | 16,0 | 23,3 | 31,1 | 33,8 |
| checkout_credit | 44 | 51,4 | 125,7 | 174,7 | 207,5 |

- 44 iteraciones (0,3/s), 201 peticiones HTTP, 0 descartadas. Errores técnicos 0; rechazos válidos 0; dependencia no disponible 0.
- Decisiones: **44 de 44 `APPROVED`**, sin motivos de rechazo, decididas 3 s después de terminar k6. Orden → solicitud: p50 0 s, p95 0,1 s. Solicitud → decisión: p50 0,6 s, p95 1,0 s.
- Consumo posterior: 44 obligaciones, 44 órdenes `CONFIRMED`, 44 facturas `CERTIFIED`, 44 envíos `PREPARING` y 44 ventas exportadas al ERP (`ACCEPTED`).
- verify: C1, C3 a C10, **C11a** (44 aprobadas con su obligación), C11c, C12a y **C12b** **OK**; C2 y C11b **NO EJERCITADO** (sin pagos PayKlik ni rechazos); C12c **NO VERIFICABLE**. Código de salida 0.
- Las tres corridas del FIX 4 (`20261014060140f4ac`, `202610140606173b93` y `20261014061057de91`) dieron lo mismo: 44 de 44 `APPROVED`, sin FALLAS. No se usan como evidencia principal porque se hicieron con los cambios del FIX 4 todavía sin commitear (su resumen registra `162215e`); el código medido equivale a `ec4da3d`.

### LOAD-03 reducido — mezcla con crédito acotado, modelo cerrado

10 VUs, rampa de 10 s y meseta de 2 min, think time 1 s, 8 % crédito. Corrida `20261014063350abeb`.

| Paso | Peticiones | p50 | p95 | p99 | Máx. |
| --- | --- | --- | --- | --- | --- |
| session_login (setup) | 10 | 59,6 | 73,6 | 80,0 | 81,6 |
| product | 252 | 8,4 | 14,5 | 65,7 | 84,5 |
| cart_clear | 252 | 13,2 | 24,4 | 42,1 | 92,7 |
| cart_add | 252 | 16,4 | 36,6 | 66,8 | 163,4 |
| checkout_payklik | 232 | 42,9 | 82,3 | 150,2 | 268,8 |
| checkout_credit | 20 | 57,7 | 93,9 | 94,5 | 94,7 |
| payment | 232 | 42,0 | 86,3 | 151,6 | 247,5 |
| order_status | 232 | 8,1 | 16,1 | 25,2 | 49,6 |
| order_payments | 232 | 9,9 | 19,0 | 25,8 | 69,7 |

- 252 iteraciones (1,9/s), 1754 peticiones HTTP, 0 descartadas. Errores técnicos 0; rechazos válidos 0; dependencia no disponible 0. Crédito en 20 de 252 iteraciones (7,9 %).
- Decisiones: **20 de 20 `APPROVED`**, decididas 4 s después de terminar k6. Orden → solicitud: p50 0 s, máx. 0,1 s. Solicitud → decisión: p50 0,5 s, p95 0,8 s.
- Consumo posterior: 20 obligaciones; 252 órdenes `CONFIRMED`; 252 facturas `CERTIFIED`; 252 envíos `PREPARING`; 252 ventas exportadas al ERP (`ACCEPTED`). Jobs del run en `SUCCESS`: 272 ventas al ERP y 252 pagos al ERP (incluyen las 20 compras del calentamiento) y 252 notificaciones de estado.
- verify: C1 a C10, **C11a**, C11c, C12a y **C12b** **OK**; C11b **NO EJERCITADO** (sin rechazos); C12c **NO VERIFICABLE**. Código de salida 0.

### LOAD-04 reducido — mezcla de LOAD-03, tasa de llegada fija (modelo abierto)

60 iteraciones por minuto durante 3 min, hasta 10 VUs, 8 % crédito. Corrida `20261014064319af7f`.

| Paso | Peticiones | p50 | p95 | p99 | Máx. |
| --- | --- | --- | --- | --- | --- |
| session_login (setup) | 10 | 56,6 | 72,6 | 75,2 | 75,9 |
| product | 180 | 7,4 | 10,4 | 14,3 | 22,7 |
| cart_clear | 180 | 13,4 | 18,4 | 57,6 | 152,2 |
| cart_add | 180 | 13,5 | 19,4 | 26,8 | 30,3 |
| checkout_payklik | 174 | 37,5 | 54,1 | 104,3 | 115,9 |
| checkout_credit | 6 | 49,8 | 55,2 | 55,4 | 55,5 |
| payment | 174 | 36,9 | 59,9 | 113,7 | 158,6 |
| order_status | 174 | 7,4 | 11,5 | 47,8 | 55,0 |
| order_payments | 174 | 8,7 | 17,3 | 60,0 | 61,9 |

- 180 iteraciones (1/s; la tasa planificada era 180), 1292 peticiones HTTP, **0 descartadas**: la tasa ofrecida se sostuvo. Errores técnicos 0; rechazos válidos 0; dependencia no disponible 0.
- Decisiones: **6 de 6 `APPROVED`**, decididas 3 s después de terminar k6. Solicitud → decisión: p50 0,4 s, p95 0,9 s.
- Consumo posterior: 6 obligaciones; 180 órdenes `CONFIRMED`; 180 facturas `CERTIFIED`; 180 envíos `PREPARING`; 180 ventas exportadas al ERP (`ACCEPTED`).
- verify: C1 a C10, **C11a**, C11c, C12a y **C12b** **OK**; C11b **NO EJERCITADO**; C12c **NO VERIFICABLE**. Código de salida 0.

### LOAD-05 reducido — pico y retorno a la base (modelo abierto)

Base 30/min durante 30 s, subida en 15 s, pico 90/min durante 45 s, bajada en 15 s y base durante 45 s; hasta 15 VUs; 8 % crédito. Corrida `202610140638208785`.

| Paso | Peticiones | p50 | p95 | p99 | Máx. |
| --- | --- | --- | --- | --- | --- |
| session_login (setup) | 15 | 56,8 | 70,2 | 76,8 | 78,5 |
| product | 135 | 8,7 | 14,0 | 20,5 | 38,7 |
| cart_clear | 135 | 15,0 | 28,8 | 37,8 | 58,5 |
| cart_add | 135 | 16,7 | 31,9 | 35,0 | 105,0 |
| checkout_payklik | 127 | 49,1 | 101,3 | 241,4 | 259,3 |
| checkout_credit | 8 | 63,2 | 95,5 | 101,4 | 102,9 |
| payment | 127 | 50,0 | 100,9 | 272,1 | 416,2 |
| order_status | 127 | 8,6 | 17,1 | 47,1 | 75,0 |
| order_payments | 127 | 10,5 | 21,1 | 66,9 | 87,2 |

- 135 iteraciones (0,9/s; la cota planificada era 135), 996 peticiones HTTP, **0 descartadas**. Errores técnicos 0; rechazos válidos 0; dependencia no disponible 0.
- Decisiones: **8 de 8 `APPROVED`**, decididas 4 s después de terminar k6. Solicitud → decisión: p50 0,3 s, p95 0,8 s.
- Consumo posterior: 8 obligaciones; 135 órdenes `CONFIRMED`; 135 facturas `CERTIFIED`; 135 envíos `PREPARING`; 135 ventas exportadas al ERP (`ACCEPTED`).
- verify: C1 a C10, **C11a**, C11c, C12a y **C12b** **OK**; C11b **NO EJERCITADO**; C12c **NO VERIFICABLE**. Código de salida 0.
- Los p95 a p99 de `checkout_payklik` y `payment` son los más altos de las cuatro corridas (p99 241 y 272 ms). Las métricas no separan base, pico y retorno, así que no se puede atribuir esa cola al pico. Con muestras de este tamaño tampoco se puede distinguir de la variación propia.

### Qué cambió en las verificaciones

- **C11a (una obligación por solicitud `APPROVED`)** se ejercita por primera vez, con 78 aprobadas entre las cuatro corridas, y queda en OK. **C11b** (ninguna obligación por solicitud `REJECTED`) queda **NO EJERCITADO**, porque no hubo rechazos.
- **C12b se redefinió** con el ADR-028. Antes exigía que la solicitud y la venta al ERP usaran el **mismo** id, y por eso fallaba por diseño (`users.id` frente a `customers.id`). Ahora comprueba que la venta al ERP esté bajo la **clave ERP del dueño de la solicitud**: su `customers.id`, o su `users.id` si no tiene perfil. Por sí sola no demuestra que la decisión use esa clave; eso lo demuestran la prueba unitaria de la decisión y la reproducción `Fase3/security/repro/h02-credit-decision.mjs`.

## 4. Antes de las correcciones (13/10/2026, commit `331d444`)

Se conservan para el contraste. En estas corridas:

- **Las decisiones de crédito terminaban todas `REJECTED / INSUFFICIENT_HISTORY` por el defecto del id del checkout** (H-02): la solicitud se evaluaba con `identity.users.id` y el historial del ERP se registraba con `identity.customers.id`. La verificación **C12b quedaba en FALLA**, con su definición anterior, y por eso **LOAD-02 a LOAD-05 terminaban con código de salida 1**.
- **C11a no se ejercitaba:** no hubo ninguna solicitud aprobada.
- **La solicitud la creaba el barrido de recuperación**, 140 a 180 s después de la orden y a lo sumo 25 por minuto.
- **El calentamiento usaba checkouts sin pagar**, válidos con la política v1.0.0.

Corridas con el commit `331d444`, más dos cambios del harness entonces sin commitear: el registro del comando en el resumen y el reintento del renombrado del manifest (sección 5). Ninguno cambia lo que se mide. Antes de la primera corrida se dejó el sistema 60 s en reposo tras el arranque.

| Perfil (reducido) | Corrida | Forma | Duración total | Iteraciones (crédito / tradicional) | Descartadas | Errores técnicos / rechazos válidos / dependencia | Decisiones de crédito | verify | Código de salida | Motivo |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| LOAD-01 | `20261013072651f0a0` | Cerrado, 5 VUs, 2 min | 224 s | 121 (0 / 121) | 0 | 0 / 0 / 0 | — | Sin FALLAS | **0** | — |
| LOAD-02 | `202610130730350cab` | Cerrado, 5 VUs, think 5 s, 2 min | 372 s | 44 (44 / 0) | 0 | 0 / 0 / 0 | 44 de 44 `REJECTED` | **C12b FALLA** | **1** | C12b (defecto del id) |
| LOAD-03 | `20261013073647ebc9` | Cerrado, 10 VUs, 8 % crédito, 2 min | 364 s | 253 (18 / 235) | 0 | 0 / 0 / 0 | 18 de 18 `REJECTED` | **C12b FALLA** | **1** | C12b (defecto del id) |
| LOAD-04 (1.er intento) | `20261013074251c602` | Abierto, 60/min, 3 min | 38 s | 0 (k6 no corrió) | — | — | — | No ejecutada | **1** | `prepare` falló al renombrar el manifest (`EPERM`, sección 5) |
| LOAD-04 (repetición) | `202610130751309f9e` | Abierto, 60/min, 3 min | 441 s | 181 (14 / 167) | 0 | 0 / 0 / 0 | 14 de 14 `REJECTED` | **C12b FALLA** | **1** | C12b (defecto del id) |
| LOAD-05 | `202610130743290fbc` | Abierto, 30 → 90 → 30/min, 2,5 min | 387 s | 135 (9 / 126) | 0 | 0 / 0 / 0 | 9 de 9 `REJECTED` | **C12b FALLA** | **1** | C12b (defecto del id) |

En todas las corridas que llegaron a k6: k6 y `cleanup` terminaron en 0, los saldos de stock quedaron coherentes, el backlog global del outbox (sin `orders.order-placed.v1`) quedó vacío y no hubo renovaciones de sesión (ninguna corrida superó los 900 s del token).

### Detalle por perfil (antes)

Latencias en milisegundos, medidas por k6 por paso del flujo de compra. `session_login` son los inicios de sesión de `setup()`, fuera de la medición de compra.

### LOAD-01 reducido (antes) — ruta tradicional, modelo cerrado

5 VUs, rampa de 10 s y meseta de 2 min, think time 1 s. Corrida `20261013072651f0a0`.

| Paso | Peticiones | p50 | p95 | p99 | Máx. |
| --- | --- | --- | --- | --- | --- |
| session_login (setup) | 5 | 76,8 | 198,7 | 221,4 | 227,1 |
| product | 121 | 10,9 | 18,7 | 23,3 | 24,4 |
| cart_clear | 121 | 18,6 | 41,5 | 109,0 | 170,9 |
| cart_add | 121 | 23,1 | 44,0 | 61,8 | 82,0 |
| checkout_payklik | 121 | 63,8 | 107,5 | 183,4 | 283,4 |
| payment | 121 | 57,3 | 111,1 | 158,8 | 197,5 |
| order_status | 121 | 10,6 | 21,6 | 34,6 | 45,6 |
| order_payments | 121 | 13,7 | 27,6 | 46,1 | 59,1 |

- Errores técnicos 0; rechazos válidos 0; dependencia no disponible 0; 847 pasos de compra correctos.
- verify: C1 a C9 **OK** (C4b: 121 unidades pedidas = 121 despachadas); C10 a C12b **NO EJERCITADO** (sin crédito); C12c **NO VERIFICABLE**.
- Fue la primera corrida tras el arranque: sus latencias de checkout y pago son más altas que las de los mismos pasos en los demás perfiles (p50 del checkout 64 ms frente a 39–44 ms; del pago 57 ms frente a 37–41 ms). Con una muestra de 2 minutos no se puede separar el efecto de arranque en frío de la variación propia.

### LOAD-02 reducido (antes) — ruta de crédito, modelo cerrado acotado al barrido

5 VUs, rampa de 10 s y meseta de 2 min, think time 5 s, 100 % crédito. Corrida `202610130730350cab`.

| Paso | Peticiones | p50 | p95 | p99 | Máx. |
| --- | --- | --- | --- | --- | --- |
| session_login (setup) | 5 | 83,7 | 90,3 | 90,4 | 90,4 |
| product | 44 | 9,7 | 15,6 | 22,6 | 27,4 |
| cart_clear | 44 | 13,5 | 30,1 | 37,3 | 37,6 |
| cart_add | 44 | 19,7 | 55,4 | 85,2 | 103,0 |
| checkout_credit | 44 | 70,7 | 123,9 | 184,6 | 187,2 |

- Errores técnicos 0; rechazos válidos 0; dependencia no disponible 0. Los 44 checkouts respondieron 202 con la orden en `CREDIT_PENDING`.
- Decisiones: 44 de 44 decididas tras 124 s de espera; las 44 `REJECTED / INSUFFICIENT_HISTORY`. Orden → solicitud: p50 142,3 s, p95 172,1 s, máx. 179,9 s (desfase del barrido de recuperación). Solicitud → decisión: p50 0,3 s, p95 0,6 s.
- verify: C1, C3 a C10, C11b, C11c y C12a **OK**; C2 y C11a **NO EJERCITADO**; **C12b FALLA** (44 de 44 evaluadas con `identity.users.id`); C12c **NO VERIFICABLE**.

### LOAD-03 reducido (antes) — mezcla con crédito acotado, modelo cerrado

10 VUs, rampa de 10 s y meseta de 2 min, think time 1 s, 8 % crédito. Corrida `20261013073647ebc9`.

| Paso | Peticiones | p50 | p95 | p99 | Máx. |
| --- | --- | --- | --- | --- | --- |
| session_login (setup) | 10 | 94,3 | 109,1 | 109,5 | 109,6 |
| product | 253 | 8,4 | 14,4 | 29,8 | 83,6 |
| cart_clear | 253 | 13,4 | 37,9 | 75,2 | 147,0 |
| cart_add | 253 | 16,5 | 32,5 | 43,5 | 190,1 |
| checkout_payklik | 235 | 43,6 | 79,0 | 195,5 | 257,2 |
| checkout_credit | 18 | 56,3 | 114,4 | 117,8 | 118,6 |
| payment | 235 | 41,4 | 84,8 | 145,3 | 249,9 |
| order_status | 235 | 8,0 | 13,7 | 19,6 | 71,8 |
| order_payments | 235 | 10,1 | 19,3 | 32,4 | 37,7 |

- Errores técnicos 0; rechazos válidos 0; dependencia no disponible 0. Crédito en 18 de 253 iteraciones (7,1 %; la mezcla es determinista y converge al 8 % con muestras grandes).
- Decisiones: 18 de 18 tras 124 s, todas `REJECTED / INSUFFICIENT_HISTORY`. Orden → solicitud: p50 139,6 s, p95 170,1 s. Solicitud → decisión: p50 0,1 s, p95 1,0 s.
- verify: C1 a C10, C11b, C11c y C12a **OK**; C11a **NO EJERCITADO**; **C12b FALLA** (18 de 18); C12c **NO VERIFICABLE**.

### LOAD-04 reducido (antes) — mezcla de LOAD-03, tasa de llegada fija (modelo abierto)

60 iteraciones por minuto durante 3 min, 8 a 10 VUs, 8 % crédito. Corrida `202610130751309f9e` (repetición; el primer intento falló antes de k6, sección 5).

| Paso | Peticiones | p50 | p95 | p99 | Máx. |
| --- | --- | --- | --- | --- | --- |
| session_login (setup) | 10 | 61,2 | 73,3 | 74,6 | 74,9 |
| product | 181 | 7,5 | 12,0 | 13,6 | 15,6 |
| cart_clear | 181 | 13,8 | 24,6 | 51,7 | 57,1 |
| cart_add | 181 | 13,8 | 27,5 | 50,7 | 94,5 |
| checkout_payklik | 167 | 38,7 | 68,8 | 81,2 | 85,2 |
| checkout_credit | 14 | 47,0 | 106,1 | 111,1 | 112,4 |
| payment | 167 | 36,8 | 75,6 | 117,3 | 124,9 |
| order_status | 167 | 7,6 | 12,8 | 19,8 | 30,6 |
| order_payments | 167 | 9,0 | 19,8 | 54,3 | 79,4 |

- 181 iteraciones (la tasa planificada era 180); **0 descartadas**: la tasa ofrecida se sostuvo. Errores técnicos 0; rechazos válidos 0; dependencia no disponible 0.
- Decisiones: 14 de 14 tras 151 s, todas `REJECTED / INSUFFICIENT_HISTORY`. Orden → solicitud: p50 144,5 s, p95 177,7 s. Solicitud → decisión: p50 0,5 s, p95 0,6 s.
- verify: C1 a C10, C11b, C11c y C12a **OK**; C11a **NO EJERCITADO**; **C12b FALLA** (14 de 14); C12c **NO VERIFICABLE**.

### LOAD-05 reducido (antes) — pico y retorno a la base (modelo abierto)

Base 30/min durante 30 s, subida en 15 s, pico 90/min durante 45 s, bajada en 15 s y base durante 45 s; 10 a 15 VUs; 8 % crédito. Corrida `202610130743290fbc`.

| Paso | Peticiones | p50 | p95 | p99 | Máx. |
| --- | --- | --- | --- | --- | --- |
| session_login (setup) | 15 | 64,0 | 73,4 | 75,7 | 76,2 |
| product | 135 | 8,0 | 11,9 | 15,3 | 39,0 |
| cart_clear | 135 | 13,4 | 26,6 | 40,8 | 44,0 |
| cart_add | 135 | 15,2 | 28,8 | 39,8 | 42,3 |
| checkout_payklik | 126 | 40,3 | 68,5 | 98,5 | 128,1 |
| checkout_credit | 9 | 55,6 | 72,6 | 73,9 | 74,2 |
| payment | 126 | 38,6 | 57,6 | 88,5 | 212,9 |
| order_status | 126 | 7,8 | 11,6 | 14,2 | 18,5 |
| order_payments | 126 | 9,1 | 16,0 | 25,1 | 102,9 |

- 135 iteraciones (la cota planificada era 135); **0 descartadas**. Errores técnicos 0; rechazos válidos 0; dependencia no disponible 0.
- Decisiones: 9 de 9 tras 124 s, todas `REJECTED / INSUFFICIENT_HISTORY`. Orden → solicitud: p50 151,8 s, p95 172,5 s. Solicitud → decisión: p50 0,2 s, p95 0,4 s.
- verify: C1 a C10, C11b, C11c y C12a **OK**; C11a **NO EJERCITADO**; **C12b FALLA** (9 de 9); C12c **NO VERIFICABLE**.
- Las métricas son de toda la corrida: no separan la base, el pico y el retorno, que es lo que LOAD-05 pretende evaluar. Con el pico de 45 s de la versión reducida y estas latencias no se observa degradación, pero la recuperación no está medida por fase.

## 5. Incidencia: primer intento de LOAD-04 (13/10)

El primer intento (`20261013074251c602`) terminó con código 1 a los 38 s, **antes de ejecutar k6**. `prepare` falló en el paso `stock:throughput` al renombrar `manifest.json.tmp` a `manifest.json` con `EPERM: operation not permitted`. El repositorio está en una carpeta sincronizada por OneDrive, que bloquea los archivos un instante mientras los sincroniza.

- Lo creado se desactivó al fallar y `cleanup` dejó los saldos coherentes.
- **Es un defecto del harness en Windows**, no del sistema. Corregido en `fixtures/lib/manifest.mjs`: el renombrado se reintenta (hasta 8 veces, con espera creciente) ante `EPERM`, `EBUSY` o `EACCES`, y cualquier otro error se sigue propagando. Tiene pruebas propias.
- La repetición con la corrección (`202610130751309f9e`) llegó a k6 sin incidencias. Para evitar el problema por completo, se puede apuntar `LOAD_RUNS_DIR` a una carpeta fuera de OneDrive.

## 6. Cómo reproducir

Con el stack de `Fase2/` levantado, migrado y con `identity-seed`, desde la raíz del repositorio, en bash:

```bash
export TARGET_URL='http://localhost:<puerto>/api' LOAD_ALLOWED_HOSTS='localhost' \
       LOAD_TEST_CONFIRM='localhost' LOAD_TARGET_ENV='local' LOAD_DB_MODE='compose' \
       LOAD_COMPOSE_PROJECT='<proyecto-compose>'
read -rs LOAD_CLIENT_PASSWORD && export LOAD_CLIENT_PASSWORD   # contraseña de la cuenta plantilla
read -rs LOAD_STOCK_PASSWORD && export LOAD_STOCK_PASSWORD     # contraseña de la cuenta de inventario

# Plan sin crear nada
node Fase3/load/run-profile.mjs --profile Fase3/load/k6/profiles/reducidos/load-0<N>.json --dry-run

# Corrida reducida (N = 1..5)
node Fase3/load/run-profile.mjs --profile Fase3/load/k6/profiles/reducidos/load-0<N>.json
```

Cada corrida deja su resumen en `Fase3/load/runs/<run-id>/summary.md` (no se versiona), con comando, commit, configuración efectiva, latencias por paso, errores por categoría, decisiones de crédito y tabla de verify.

## 7. Versiones completas (no ejecutadas)

Estimaciones a partir del plan de `--dry-run` y de lo que tardaron los reducidos del 14/10 fuera de k6. Con crédito, `prepare` tarda alrededor de 1 min por el calentamiento que paga; la espera de decisiones ya es de segundos (sección 2.2).

| Perfil | Carga k6 | Fuera de k6 | Total estimado |
| --- | --- | --- | --- |
| LOAD-01 (25 VUs, 1 + 10 min) | ~11,5 min | ~1 min | **~12,5 min** |
| LOAD-03 (25 VUs, 1 + 10 min, 8 % crédito, hasta ~260 órdenes de crédito) | ~11,5 min | ~2 min (calentamiento de 25 clientes, verify y cleanup) | **~13,5 min** |
| LOAD-04 (30 min a 120/min) | ~30,5 min | ~2 min | ~32,5 min |
| LOAD-05 (17 min de etapas) | ~17,5 min | ~2 min | ~19,5 min |

Antes de las correcciones, los perfiles con crédito sumaban además 3 a 4 min de espera del barrido de recuperación.

No se ejecutan sin aprobación expresa. En este equipo, 25 VUs más k6 en la misma máquina pueden saturar la CPU asignada a Docker; si ocurre, las latencias reflejarán la contención del equipo y no solo el sistema.

## 8. Límites

- **SLO:** solo se comparan los tres umbrales aprobados el 13/10/2026, y solo como "cumple en esta muestra local" (sección 2.3). Los SLO sin valor definido (p99, tasa de errores, throughput, proporción de crédito, recuperación tras el pico, tiempo hasta la decisión y recursos) no se evalúan.
- **Muestras cortas:** 2 a 3 minutos y pocas iteraciones; los p99 son poco estables. Las versiones completas están definidas y calibradas, pero no se ejecutaron. Cada perfil se corrió una vez tras las correcciones (LOAD-02, cuatro veces contando las del FIX 4).
- **Crédito:** tras las correcciones, todas las decisiones de las corridas fueron `APPROVED`. Los clientes calentados cumplen la política, así que las corridas no ejercitan rechazos (C11b queda NO EJERCITADO). Los rechazos por política se comprobaron aparte: un cliente con 3 incidencias y otro con una venta vencida sin pago siguen rechazados (`Fase3/security/repro/h02-credit-decision.mjs` y `h21-moroso-fixture.mjs`).
- **Barrido de recuperación:** ya no limita las decisiones, porque la solicitud nace en el checkout y el worker la decide en segundos. El barrido (25 órdenes por minuto, tras 120 s) solo atiende órdenes de crédito huérfanas, por ejemplo si falla el registro de la solicitud. La estimación de espera de `stock-plan.mjs` sigue usando su ritmo como **cota conservadora**, y los perfiles con crédito siguen acotados a ese ritmo; con la decisión en segundos se podría subir la proporción de crédito, pero no se recalibraron.
- **Entorno local, no comparable con staging:** un portátil, k6 en la misma máquina, límites de CPU y memoria de compose. El historial del simulador ERP ya vive en PostgreSQL; los escenarios de los simuladores siguen en memoria. En staging solo se pueden ejecutar perfiles tradicionales, con fixtures del Job (`--external-fixtures`) y sin verificación por SQL.
- **Intervalo del ERP:** 3 min (compose); la exportación periódica coincide con las corridas y añade trabajo al worker.
- **Recursos:** no se midió CPU ni memoria por servicio (no hay muestreo automático); la sección de recursos del contrato queda pendiente.
- **LOAD-05:** las métricas no separan base, pico y retorno; la recuperación no está medida por fase.
