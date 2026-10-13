# Resultados de las corridas de carga — SGO3-13

> Corridas del 13 de octubre de 2026 con el harness de `Fase3/load/` sobre un stack local aislado (`docker compose` con proyecto propio). Contrato de perfiles, métricas y verificaciones: [`carga-contrato-y-perfiles.md`](./carga-contrato-y-perfiles.md). Uso del harness: [`../load/README.md`](../load/README.md).

**Leer antes de usar estas cifras:**

- **Los SLO no están aprobados** (contrato, sección 2): este documento presenta mediciones y **no declara éxito de ningún perfil**. Los perfiles no tienen thresholds.
- **Las muestras son cortas:** solo se ejecutaron las **versiones reducidas** (2 a 3 minutos de carga cada una, 5 a 15 VUs). Con 9 a 253 iteraciones por perfil, los p99 dependen de muy pocas peticiones. Las versiones completas no se ejecutaron (sección 6).
- **Las decisiones de crédito terminan todas `REJECTED / INSUFFICIENT_HISTORY` por el defecto del id del checkout:** la solicitud se evalúa con `identity.users.id` y el historial del ERP se registra con `identity.customers.id`. La verificación **C12b queda en FALLA** y por eso **LOAD-02 a LOAD-05 terminan con código de salida 1**. No es un fallo del harness ni de la carga.
- **C11a (una obligación por solicitud aprobada) no se ejercita:** no hubo ninguna solicitud aprobada.
- **El entorno es local** (un portátil; hardware y límites en la sección 1). k6 corre en Docker en la misma máquina que el sistema y compiten por CPU. **No es comparable con staging.**
- **El intervalo de exportación al ERP es el de compose:** `ERP_EXPORT_INTERVAL_MS=180000` (3 min).

## 1. Entorno de las corridas

| Elemento | Valor |
| --- | --- |
| CPU | AMD Ryzen 7 5700U (8 núcleos físicos, 16 lógicos) |
| RAM del equipo | 13,8 GB |
| Sistema operativo | Windows 11 Home 10.0.26300 |
| Docker | Docker Desktop 29.5.2 sobre WSL2 (kernel 6.6.87.2); asignado a Docker: 16 CPU y 6,7 GiB |
| Límites de los contenedores (valores por defecto de `Fase2/compose.yaml`) | `api` y `api-2`: 1 CPU y 768 MB; `worker`: 1 CPU y 768 MB; `postgres`: 1 CPU y 1 GB; cada simulador: 0,5 CPU y 256 MB; `web`: 1 CPU y 512 MB; `nginx`: 0,25 CPU y 128 MB |
| k6 | v0.54.0 (`grafana/k6:0.54.0`), en Docker, contra `nginx` por `host.docker.internal` |
| Node (harness) | v22.17.1 |
| Commit | `331d444` (registrado en cada resumen); ver la nota de abajo |
| Datos | Stack recién creado, migrado y con `identity-seed`; secretos aleatorios generados para la sesión y descartados después |

**Configuración efectiva** (leída del worker y de la API en cada corrida; igual en todas):

| Variable | Valor |
| --- | --- |
| `ERP_EXPORT_INTERVAL_MS` | 180000 |
| `JWT_ACCESS_TTL_SECONDS` | 900 |
| `CREDIT_POLICY_VERSION` | v1.0.0 |
| `CREDIT_MIN_ORDER_COUNT` | 2 |
| `CREDIT_ORPHAN_ORDER_SECONDS` | 120 |
| `CREDIT_RECOVERY_BATCH_SIZE` | 25 |
| `CREDIT_RECOVERY_SWEEP_INTERVAL_MS` | 60000 |
| `CREDIT_MAX_AMOUNT_MINOR` | 5000000 |

**Nota sobre el commit:** las corridas se ejecutaron con dos cambios del harness todavía sin commitear, que entran en el commit que acompaña a este documento: el registro del comando en el resumen y, solo en la repetición de LOAD-04, el reintento del renombrado del manifest (sección 4). Ninguno cambia lo que se mide.

Antes de la primera corrida se dejó el sistema 60 s en reposo tras el arranque. Las corridas se ejecutaron de una en una, sin otros procesos pesados.

## 2. Resumen

| Perfil (reducido) | Corrida | Forma | Duración total | Iteraciones (crédito / tradicional) | Descartadas | Errores técnicos / rechazos válidos / dependencia | Decisiones de crédito | verify | Código de salida | Motivo |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| LOAD-01 | `20261013072651f0a0` | Cerrado, 5 VUs, 2 min | 224 s | 121 (0 / 121) | 0 | 0 / 0 / 0 | — | Sin FALLAS | **0** | — |
| LOAD-02 | `202610130730350cab` | Cerrado, 5 VUs, think 5 s, 2 min | 372 s | 44 (44 / 0) | 0 | 0 / 0 / 0 | 44 de 44 `REJECTED` | **C12b FALLA** | **1** | C12b (defecto del id) |
| LOAD-03 | `20261013073647ebc9` | Cerrado, 10 VUs, 8 % crédito, 2 min | 364 s | 253 (18 / 235) | 0 | 0 / 0 / 0 | 18 de 18 `REJECTED` | **C12b FALLA** | **1** | C12b (defecto del id) |
| LOAD-04 (1.er intento) | `20261013074251c602` | Abierto, 60/min, 3 min | 38 s | 0 (k6 no corrió) | — | — | — | No ejecutada | **1** | `prepare` falló al renombrar el manifest (`EPERM`, sección 4) |
| LOAD-04 (repetición) | `202610130751309f9e` | Abierto, 60/min, 3 min | 441 s | 181 (14 / 167) | 0 | 0 / 0 / 0 | 14 de 14 `REJECTED` | **C12b FALLA** | **1** | C12b (defecto del id) |
| LOAD-05 | `202610130743290fbc` | Abierto, 30 → 90 → 30/min, 2,5 min | 387 s | 135 (9 / 126) | 0 | 0 / 0 / 0 | 9 de 9 `REJECTED` | **C12b FALLA** | **1** | C12b (defecto del id) |

En todas las corridas que llegaron a k6: k6 y `cleanup` terminaron en 0, los saldos de stock quedaron coherentes, el backlog global del outbox (sin `orders.order-placed.v1`) quedó vacío y no hubo renovaciones de sesión (ninguna corrida superó los 900 s del token).

## 3. Resultados por perfil (versiones reducidas)

Latencias en milisegundos, medidas por k6 por paso del flujo de compra. `session_login` son los inicios de sesión de `setup()`, fuera de la medición de compra.

### LOAD-01 reducido — ruta tradicional, modelo cerrado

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

### LOAD-02 reducido — ruta de crédito, modelo cerrado acotado al barrido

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

### LOAD-03 reducido — mezcla con crédito acotado, modelo cerrado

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

### LOAD-04 reducido — mezcla de LOAD-03, tasa de llegada fija (modelo abierto)

60 iteraciones por minuto durante 3 min, 8 a 10 VUs, 8 % crédito. Corrida `202610130751309f9e` (repetición; el primer intento falló antes de k6, sección 4).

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

### LOAD-05 reducido — pico y retorno a la base (modelo abierto)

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

## 4. Incidencia: primer intento de LOAD-04

El primer intento (`20261013074251c602`) terminó con código 1 a los 38 s, **antes de ejecutar k6**. `prepare` falló en el paso `stock:throughput` al renombrar `manifest.json.tmp` a `manifest.json` con `EPERM: operation not permitted`. El repositorio está en una carpeta sincronizada por OneDrive, que bloquea los archivos un instante mientras los sincroniza.

- Lo creado se desactivó al fallar y `cleanup` dejó los saldos coherentes.
- **Es un defecto del harness en Windows**, no del sistema. Corregido en `fixtures/lib/manifest.mjs`: el renombrado se reintenta (hasta 8 veces, con espera creciente) ante `EPERM`, `EBUSY` o `EACCES`, y cualquier otro error se sigue propagando. Tiene pruebas propias.
- La repetición con la corrección (`202610130751309f9e`) llegó a k6 sin incidencias. Para evitar el problema por completo, se puede apuntar `LOAD_RUNS_DIR` a una carpeta fuera de OneDrive.

## 5. Cómo reproducir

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

## 6. Versiones completas (no ejecutadas)

Estimaciones a partir del plan de `--dry-run` y de lo que tardaron los reducidos fuera de k6 (prepare, setup, espera, verify y cleanup):

| Perfil | Carga k6 | Fuera de k6 | Total estimado |
| --- | --- | --- | --- |
| LOAD-01 (25 VUs, 1 + 10 min) | ~11,5 min | ~1 min | **~12,5 min** |
| LOAD-03 (25 VUs, 1 + 10 min, 8 % crédito, hasta ~260 órdenes de crédito) | ~11,5 min | ~1 min más ~3 a 4 min de espera de decisiones | **~16 min** |
| LOAD-04 (30 min a 120/min) | ~30,5 min | ~1 min más ~3 min | ~35 min |
| LOAD-05 (17 min de etapas) | ~17,5 min | ~1 min más ~3 min | ~22 min |

No se ejecutan sin aprobación expresa. En este equipo, 25 VUs más k6 en la misma máquina pueden saturar la CPU asignada a Docker; si ocurre, las latencias reflejarán la contención del equipo y no solo el sistema.

## 7. Límites

- **SLO sin aprobar:** no se declara éxito; las cifras no se comparan contra umbrales.
- **Muestras cortas:** 2 a 3 minutos y pocas iteraciones; los p99 son poco estables. Las versiones completas están definidas y calibradas, pero no se ejecutaron.
- **Crédito:** todas las decisiones `REJECTED` por el defecto del id (C12b FALLA, código 1 en LOAD-02 a LOAD-05). C11a no se ejercita. El calentamiento depende del historial auto-fabricable del simulador ERP (órdenes sin pagar cuentan como compras).
- **Barrido de recuperación:** las solicitudes las crea el worker con unos 120 a 180 s de retraso y a lo sumo 25 por minuto; el crédito de los perfiles está acotado a esa capacidad.
- **Entorno local, no comparable con staging:** un portátil, k6 en la misma máquina, límites de CPU y memoria de compose y simuladores en memoria. En staging solo se pueden ejecutar perfiles tradicionales, con fixtures del Job (`--external-fixtures`) y sin verificación por SQL.
- **Intervalo del ERP:** 3 min (compose); la exportación periódica coincide con las corridas y añade trabajo al worker.
- **Recursos:** no se midió CPU ni memoria por servicio (no hay muestreo automático); la sección de recursos del contrato queda pendiente.
- **LOAD-05:** las métricas no separan base, pico y retorno; la recuperación no está medida por fase.
