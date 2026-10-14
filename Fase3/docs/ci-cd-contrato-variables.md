# Contrato de variables y secretos del pipeline CI/CD — SGO3-11

## Propósito y alcance

Este documento define qué variables de configuración y qué secretos necesita el pipeline de GitHub Actions (build, test y deploy) de SGO-Logic, y quién debe proveer cada valor. Se comparte temprano con SGO3-18 (infraestructura cloud, Jhonatan) para no bloquear la etapa de deploy.

- Responsable: Javier (202307775), ticket SGO3-11. Trazabilidad: OPS1, OPS2.
- SGO3-11 automatiza; SGO3-18 provisiona recursos cloud y define sus valores (`Fase3/docs/DDA-ampliacion-credito.md`, sección 9).
- Este documento **no contiene valores secretos**. Los valores por defecto que aparecen son los ya publicados en el código o en `compose.yaml`, y se citan solo para señalar riesgos.

Fuentes revisadas el 8 de octubre de 2026, rutas relativas a la raíz del repositorio:

| Fuente | Qué aporta |
| --- | --- |
| `Fase2/backend/libs/platform/src/config/environment.validation.ts` | Esquema Joi de `api`, `worker` y `migrate`: tipos, mínimos, valores por defecto y obligatorias. |
| `Fase2/compose.yaml` | Variables que realmente llegan a cada contenedor y sus valores por defecto. |
| `Fase2/.env.example` | Único `.env.example` del repositorio. |
| Código de `backend`, `simulators` y `frontend` | Variables leídas fuera del esquema Joi (`configService.get` o `process.env`). |

Convenciones de la columna "Dónde se define":

- **compose**: se pasa en `Fase2/compose.yaml`, normalmente con interpolación desde `Fase2/.env`.
- **código**: solo existe el valor por defecto del código; compose no la pasa.
- **GH Env var**: variable de un GitHub Environment (`vars.*`). Es una propuesta de este contrato.
- **Por confirmar**: depende de la topología cloud que defina SGO3-18 (VM con compose o Cloud Run).

## a) Variables de configuración (no secretas)

### Backend: `api`, `worker` y `migrate`

`api`, `worker` y `migrate` validan con Joi al arrancar. `identity-seed` no usa este esquema.

| Variable | Servicio | Valor por defecto | ¿Obligatoria? | Dónde se define |
| --- | --- | --- | --- | --- |
| `NODE_ENV` | api, worker, migrate | Joi: `development`; compose: `production` (`test` en `backend-tests`) | No | compose |
| `PORT` | api | `3000` | No | Dockerfile (`ENV PORT=3000`) |
| `LOG_LEVEL` | api | `info` | No | compose |
| `DB_HOST` | api, worker, migrate | Joi: `localhost`; compose: `postgres` | Sí en cloud | compose |
| `DB_PORT` | api, worker, migrate | `5432` | No | compose |
| `DB_USER` | api, worker, migrate | `sgo` | Sí en cloud | compose |
| `DB_NAME` | api, worker, migrate | `sgo` | Sí en cloud | compose |
| `DB_SSL` | api, worker, migrate | `false` | No; en cloud, por confirmar | compose |
| `DB_SSL_REJECT_UNAUTHORIZED` | api, worker, migrate | `true` | No | código (Joi) |
| `DB_LOGGING` | api, worker, migrate | `false` | No | compose |
| `JWT_ACCESS_TTL_SECONDS` | api | `900` (rango 60–3600) | No | compose |
| `AUTH_REFRESH_TTL_DAYS` | api | `7` (rango 1–30) | No | compose |
| `OUTBOX_WORKER_POLL_INTERVAL_MS` | worker | `1000` | No | código (Joi) |
| `OUTBOX_WORKER_SHUTDOWN_TIMEOUT_MS` | worker | `30000` | No | código (Joi) |
| `OUTBOX_WORKER_BATCH_SIZE` | worker | `10` | No | código (Joi) |
| `OUTBOX_WORKER_LEASE_DURATION_MS` | worker | `60000` | No | código (Joi) |
| `OUTBOX_WORKER_MAX_ATTEMPTS` | worker | `5` | No | código (Joi); aparece en `.env.example`, pero compose no la pasa |
| `OUTBOX_WORKER_RETRY_BASE_DELAY_MS` | worker | `30000` | No | igual que la anterior |
| `OUTBOX_WORKER_RETRY_MAX_DELAY_MS` | worker | `60000` (≥ base) | No | igual que la anterior |
| `PAYKLIK_BASE_URL` | api, worker | `http://payklik:3000` | Sí en cloud | compose |
| `PAYKLIK_REQUEST_TIMEOUT_MS` | api, worker | `5000` | No | compose |
| `PAYMENT_PENDING_STALE_SECONDS` | worker | `120` | No | compose |
| `PAYMENT_RECONCILIATION_SWEEP_INTERVAL_MS` | worker | `30000` | No | compose |
| `PAYMENT_RECONCILIATION_SWEEP_BATCH_SIZE` | worker | `50` | No | compose |
| `RESERVATION_EXPIRATION_SWEEP_INTERVAL_MS` | worker | `15000` | No | código (Joi); aparece en `.env.example`, pero compose no la pasa |
| `RESERVATION_EXPIRATION_SWEEP_BATCH_SIZE` | worker | `100` | No | igual que la anterior |
| `MESSAGING_BASE_URL` | api, worker | `http://messaging:3000` | Sí en cloud | compose |
| `MESSAGING_REQUEST_TIMEOUT_MS` | api, worker | `10000` | No | compose |
| `LOGIEXPRESS_BASE_URL` | api | `http://logiexpress:3000` | Sí en cloud | compose |
| `LOGIEXPRESS_TIMEOUT_MS` | api | `5000` | No | código (Joi); compose no la pasa |
| `SAT_BASE_URL` | api | `http://sat:3000` (fuera del esquema Joi) | Sí en cloud | compose |
| `ERP_BASE_URL` | api | `http://erp:3000` (fuera del esquema Joi) | Sí en cloud | compose |
| `POS_BASE_URL` | api, worker | `http://pos:3000` (fuera del esquema Joi) | Sí en cloud | compose |
| `POS_SIMULATOR_REQUEST_TIMEOUT_MS` | api | `5000` (fuera del esquema Joi) | No | compose |
| `POS_EVENT_DELIVERY_TIMEOUT_MS` | worker | `5000` (fuera del esquema Joi) | No | compose |
| `ERP_EXPORT_INTERVAL_MS` | api, worker | `1800000` (fuera del esquema Joi) | No | código |
| `ERP_EXPORT_FORMAT` | worker | `CSV` (`CSV` o `XML`) | No | código |

Los valores por defecto de las URL (`http://<servicio>:3000`) solo funcionan dentro de la red interna de Docker. En cloud, cada `*_BASE_URL` depende de dónde se ejecuten los simuladores. Eso está por confirmar con SGO3-18.

### Simuladores

| Variable | Servicio | Valor por defecto | ¿Obligatoria? | Dónde se define |
| --- | --- | --- | --- | --- |
| `NODE_ENV` | los 6 simuladores | `production` | No | compose y Dockerfile |
| `PORT` | los 6 simuladores | `3000` | No | compose y Dockerfile |
| `SIMULATOR_NAME` | los 6 simuladores | nombre del módulo | No | compose |
| `PAYKLIK_TIMEOUT_SCENARIO_DELAY_MS` | payklik | `6000` (compose) | No | compose |
| `PAYKLIK_BASE_LATENCY_MS` | payklik | `0` | No | compose |
| `POS_TIMEOUT_SCENARIO_DELAY_MS` | pos | `5000` (compose) | No | compose |
| `MESSAGING_TIMEOUT_SCENARIO_DELAY_MS` | messaging | `5000` (compose) | No | compose |
| `SGO_WEBHOOK_URL` / `LOGIEXPRESS_WEBHOOK_URL` | logiexpress | `http://api:3000/shipments/webhooks/logiexpress` | Sí en cloud si la API no se llama `api` | código; compose no la pasa |
| `ERP_DB_HOST` / `ERP_DB_PORT` / `ERP_DB_NAME` | erp | sin valor de cloud | Sí | compose local; pipeline de staging usa la IP privada de Cloud SQL |
| `ERP_CREDIT_TERM_DAYS` | erp | `30` (código del simulador) | No | Días hasta el vencimiento de una venta: solo una venta vencida y sin pago cuenta como impaga (H-21). Por defecto, el plazo del crédito propio (`CREDIT_REPAYMENT_PERIOD_DAYS`, 30). Un valor no entero o menor que 1 detiene el arranque |
| `ERP_DB_USER` | erp | sin valor | Sí | usuario exclusivo `sgo_erp_history` en staging |
| `ERP_DB_PASSWORD` | erp | sin valor | Sí | Secret Manager `sgo-erp-db-password-staging`; no guardar en GitHub |

El ERP usa PostgreSQL para el historial crediticio compartido entre réplicas. Su cuenta de runtime es distinta de la de los demás simuladores y solo lee su secreto. El Job `sgo-erp-db-grants-staging` aplica `USAGE` del esquema y `SELECT`/`INSERT` de sus tablas después de la migración. `/health/ready` comprueba acceso a la tabla; `/health/live` no depende de la base.

### Frontend (`web`)

| Variable | Servicio | Valor por defecto | ¿Obligatoria? | Dónde se define |
| --- | --- | --- | --- | --- |
| `API_INTERNAL_URL` | web (`next.config.ts`, rewrites de `/api/*`) | `http://127.0.0.1:3001` | Sí | compose (`http://api:3000`) |
| `NEXT_PUBLIC_API_URL` | web (`invoice-card.tsx`) | `/api` | No | código |
| `PORT` / `HOSTNAME` | web | `3000` / `0.0.0.0` | No | Dockerfile |

Por confirmar: `rewrites()` de Next.js con `output: 'standalone'` puede fijar `API_INTERNAL_URL` en tiempo de build en lugar de leerla al arrancar. Si ocurre, la imagen del frontend no sería la misma entre entornos. Debe verificarse antes de promover una misma imagen a varios entornos.

### Infraestructura local (solo compose)

`HTTP_PORT` (`8080`), `DB_EXPOSE_PORT` (`5432`) y los límites `BACKEND_*`, `SIMULATOR_*`, `POSTGRES_*`, `WEB_*` y `NGINX_*` (`_CPU_LIMIT` / `_MEMORY_LIMIT`). Solo aplican a `docker compose`.

## b) Secretos

Ningún secreto debe estar en el repositorio, en las imágenes ni en el YAML de los workflows.

| Secreto | Servicio | Dónde debe vivir | Requisitos verificados | Quién lo provee |
| --- | --- | --- | --- | --- |
| `JWT_SECRET` | api (firma de JWT). Compose lo exige en todo el anchor de backend | Deploy: Secret Manager. CI: generado al vuelo en cada ejecución (propuesta) | Obligatorio; mínimo 64 caracteres; Joi rechaza el marcador `replace-this-with-...` | Jhonatan (SGO3-18) para cloud; el pipeline para CI |
| `DB_PASSWORD` | api, worker, migrate, identity-seed, postgres | Secret Manager | Mínimo 8 caracteres (Joi). Tiene un valor por defecto inseguro en el código | Jhonatan (SGO3-18) |
| `DATABASE_URL` | api, worker, migrate (opcional; si existe, reemplaza a `DB_*`) | Secret Manager, solo si se usa | URI válida; incluye la contraseña | Jhonatan (SGO3-18), si se elige esta forma |
| `AUTH_SEED_PASSWORD` | identity-seed, inventory-seed | Secret Manager, o secreto del environment si el seed corre desde el pipeline | Obligatorio para el seed (`getOrThrow`); entre 6 y 128 caracteres | Jhonatan (SGO3-18) |
| `PAYKLIK_API_KEY` | api, worker, simulador payklik | Secret Manager | Mínimo 8 caracteres; mismo valor en API y simulador | Jhonatan (SGO3-18) |
| `LOGIEXPRESS_WEBHOOK_SECRET` | api (verifica el HMAC), simulador logiexpress (firma) | Secret Manager | Mínimo 8 caracteres; mismo valor en API y simulador | Jhonatan (SGO3-18) |

Para el pipeline se propone **autenticarse con OIDC / Workload Identity Federation** y no guardar llaves JSON de cuentas de servicio en GitHub Secrets. Si se adopta, GitHub no necesita ningún secreto de GCP; solo los identificadores de la sección c), que no son secretos.

En la ejecución de pruebas de CI, las credenciales de la base de pruebas (`sgo_test` y su contraseña de fixture en `compose.yaml`, servicio `postgres-outbox-test`) son de una base desechable en tmpfs. No se tratan como secreto.

## c) Variables propias del pipeline

Las cinco variables `GCP_*` para staging que consume el smoke de WIF ya están configuradas a nivel de repositorio. Las variables específicas del deploy que siguen pendientes se pueden ajustar según el pipeline.

| Variable (propuesta) | Tipo | Uso en el pipeline | Estado |
| --- | --- | --- | --- |
| `GCP_PROJECT_ID` | GitHub repository variable | Proyecto de destino | Configurada en GitHub para staging (12/10/2026) |
| `GCP_REGION` | GitHub repository variable | Región de Artifact Registry y de los servicios | Configurada en GitHub para staging (12/10/2026) |
| `GCP_ARTIFACT_REPOSITORY` | GitHub repository variable | Repositorio de Artifact Registry donde se publican las imágenes | Configurada en GitHub para staging (12/10/2026) |
| `GCP_WORKLOAD_IDENTITY_PROVIDER` | GitHub repository variable | Recurso completo del proveedor del pool de Workload Identity | Configurada en GitHub para staging (12/10/2026) |
| `GCP_DEPLOY_SERVICE_ACCOUNT` | GitHub repository variable | Cuenta de servicio que el pipeline suplanta para desplegar | Configurada en GitHub para staging (12/10/2026) |
| `DEPLOY_TARGET` | GH Env var | Topología: VM con compose o Cloud Run | Pendiente de SGO3-18 (Jhonatan) |
| Nombres de servicios o VM (p. ej. `CLOUD_RUN_SERVICE_API`, `CLOUD_RUN_SERVICE_WEB`, o `GCE_INSTANCE_NAME` y `GCE_ZONE`) | GH Env var | Destino concreto del deploy, según `DEPLOY_TARGET` | Pendiente de SGO3-18 (Jhonatan) |
| `CLOUD_SQL_CONNECTION_NAME` | GH Env var | Solo si se usa Cloud SQL | Pendiente de SGO3-18 (Jhonatan) |
| `SMOKE_BASE_URL` | GH Env var | URL pública para el smoke test (`<url>/api/health/ready`) | Pendiente de SGO3-18 (Jhonatan) |

Si falta alguna variable obligatoria, la etapa de deploy debe fallar al inicio con un mensaje que nombre la variable ausente, sin intentar desplegar.

## d) CI (pruebas) frente a deploy

| Aspecto | CI por rama (pruebas) | Deploy (promoción a entorno) |
| --- | --- | --- |
| Disparadores (propuesta) | push a `feature/*` y a ramas de ticket, y PR hacia `develop` / `main` | push a `develop` o `main`, o tag de release, con GitHub Environment y aprobación |
| GitHub Environment | ninguno | `staging` y/o `production`; cuántos haya lo decide SGO3-18 según el costo |
| `NODE_ENV` | `test` (como el servicio `backend-tests` de compose) | `production` |
| Base de datos | `postgres-outbox-test` desechable. Las suites e2e abortan si `DB_HOST`, `DB_NAME` y `DB_USER` no son `postgres-outbox-test`, `sgo_outbox_test` y `sgo_test` | Base del entorno (`DB_*` o `DATABASE_URL`), definida por SGO3-18 |
| Flags de pruebas | `RUN_OUTBOX_POSTGRES_E2E`, `RUN_PAYKLIK_CONTRACT_E2E`, `RUN_RESERVATIONS_POSTGRES_E2E` y `RUN_MESSAGING_INTEGRATION_E2E` en `true`. Sin ellos, las suites e2e se saltan en silencio | No aplican |
| `JWT_SECRET` | Aleatorio por ejecución; nunca se reutiliza | Secret Manager |
| Credenciales cloud | ninguna | OIDC con las variables `GCP_*` de la sección c) |
| Destino de URL | red interna de compose (`http://payklik:3000`, etc.) | URL del entorno; por confirmar según la topología |

## e) Qué necesito de Jhonatan (SGO3-18)

1. **Topología elegida**: VM con `docker compose` o Cloud Run con Cloud SQL. También cómo corren en cloud el worker, las migraciones (`migrate`) y los simuladores. ADR-006 (Fase 1) apunta a Cloud Run, mientras que el DDA de Fase 3 mantiene `api`, `api-2`, Nginx y el worker de compose.
2. `GCP_PROJECT_ID`, región y repositorio de Artifact Registry (o confirmación de usar GHCR mientras tanto).
3. **Workload Identity Federation**:
   - Pool y proveedor.
   - Cuenta de servicio de deploy con permisos mínimos: publicar en Artifact Registry, desplegar y actuar como la cuenta de servicio de runtime.
   - Restringida a este repositorio y a las ramas o environments acordados.
4. Nombres de los secretos en Secret Manager (`JWT_SECRET`, `DB_PASSWORD`, `AUTH_SEED_PASSWORD`, `PAYKLIK_API_KEY`, `LOGIEXPRESS_WEBHOOK_SECRET`), con un **`JWT_SECRET` nuevo**: el actual del ejemplo ya es público.
5. Nombres de los servicios o de la VM, el connection name de Cloud SQL (si aplica) y la URL pública para el smoke test.
6. Environments a usar (`staging` y `production`, o solo uno), quién aprueba la promoción y la aprobación del presupuesto (tope de USD 1,200 al mes, RES-07).
7. Como dueño del repositorio en GitHub:
   - Protección de ramas en `develop` y `main` que exija el check de CI.
   - Creación de los GitHub Environments.
    - Carga de las variables de la sección c): completada para las cinco variables `GCP_*` del smoke de staging; faltan las variables específicas del deploy.

### Respuesta verificada de SGO3-18 (12/10/2026)

- **Topología:** Cloud Run para frontend, API y simuladores; Cloud SQL para
  PostgreSQL; migraciones como Cloud Run Job y worker del Outbox como Worker Pool.
- **Staging:** proyecto `sgo-logic-f3-g10`, número `705169245793`, región
  `us-central1`, Artifact Registry `sgo-containers`.
- **WIF para staging:** pool `gha-staging-g10`, proveedor `github-g10`, con
  confianza limitada al repositorio `Jhonataaan/AYD2_B_2S2025_PROYECTO_G10` y a
  `refs/heads/develop`. La configuración completa del proveedor es
  `projects/705169245793/locations/global/workloadIdentityPools/gha-staging-g10/providers/github-g10`.
- **Variables no secretas para GitHub Actions:**

  ```text
  GCP_PROJECT_ID=sgo-logic-f3-g10
  GCP_PROJECT_NUMBER=705169245793
  GCP_REGION=us-central1
  GCP_ARTIFACT_REGISTRY_HOST=us-central1-docker.pkg.dev
  GCP_ARTIFACT_REPOSITORY=sgo-containers
  GCP_WORKLOAD_IDENTITY_PROVIDER=projects/705169245793/locations/global/workloadIdentityPools/gha-staging-g10/providers/github-g10
  GCP_DEPLOY_SERVICE_ACCOUNT=sgo-github-deploy-staging@sgo-logic-f3-g10.iam.gserviceaccount.com
  GCP_SQL_CONNECTION_NAME=sgo-logic-f3-g10:us-central1:sgo-postgres-staging
  ```
- **Cuenta de despliegue:**
  `sgo-github-deploy-staging@sgo-logic-f3-g10.iam.gserviceaccount.com`.
  Tiene `roles/artifactregistry.writer` solo en `sgo-containers`,
  `roles/run.developer` en el proyecto de staging y
  `roles/iam.serviceAccountUser` solo en las cuentas runtime de staging.
  No se generó ni compartió una clave JSON.
- **Cloud SQL:** instancia `sgo-postgres-staging`, connection name
  `sgo-logic-f3-g10:us-central1:sgo-postgres-staging`.
- **Servicios staging:** `sgo-api-staging`, `sgo-frontend-staging`,
  `sgo-erp-staging`, `sgo-logiexpress-staging`, `sgo-messaging-staging`,
  `sgo-payklik-staging`, `sgo-pos-staging` y `sgo-sat-staging`; Worker Pool
  `sgo-worker-staging` está `Ready`.
- **Smoke público:** frontend `sgo-frontend-staging`,
  `https://sgo-frontend-staging-jihizlji4q-uc.a.run.app`.
- **Secret Manager:** nombres staging: `sgo-db-app-password-staging`,
  `sgo-db-migrate-password-staging`, `sgo-jwt-secret-staging`,
  `sgo-payklik-api-key-staging` y `sgo-logiexpress-webhook-secret-staging`.
  No publicar valores. `AUTH_SEED_PASSWORD` no está entre esos cinco secretos;
  el código lo requiere para ejecutar los jobs explícitos de seed, no para cada
  despliegue. No agregarlo al workflow de despliegue; si se automatiza un seed,
  deberá tener un paso/identidad separado y acceso temporal.

**WIF de staging validado (12/10/2026):** el smoke de GitHub Actions autenticó
con la cuenta federada y consultó Artifact Registry y Cloud Run sin hacer cambios.
[Ejecución #38](https://github.com/Jhonataaan/AYD2_B_2S2025_PROYECTO_G10/actions/runs/38295495171).
Esto valida WIF y los permisos de lectura del smoke, pero no un despliegue ni una
compra completa. El workflow de CI actual publica imágenes en GHCR y aún no
despliega a GCP; CI/CD debe alinear publicación/lectura de imágenes con
`sgo-containers` y desplegar usando el digest probado. La identidad creada solo
autoriza `develop`; producción requiere identidad y permisos separados.

Los smoke tests anteriores que obtuvieron tokens OIDC desde Cloud Run validan la
invocación interna de simuladores, no la federación GitHub Actions → GCP.

## f) Pendientes de seguridad detectados

No se corrigen en este documento. La corrección se coordina con Jhonatan (SGO3-18) y se relaciona con SGO3-14 (controles de seguridad transversales).

1. **`JWT_SECRET` real en `Fase2/.env.example`.**
   - El ejemplo contiene un secreto aleatorio de 64 caracteres que pasa la validación Joi, y está en el historial de Git.
   - El README de Fase 2 intenta reemplazar el marcador `replace-this-with-...`, pero ese marcador ya no existe en el ejemplo, así que el reemplazo no hace nada.
   - Hay que considerarlo público. Ningún entorno cloud debe usarlo, y el ejemplo debería volver a usar el marcador.
2. **`LOGIEXPRESS_WEBHOOK_SECRET` no se pasa en compose.**
   - Ni la API ni el simulador `logiexpress` lo reciben, así que ambos usan el valor por defecto del código, que es público en el repositorio.
   - Cualquiera que conozca ese valor puede firmar webhooks de envío válidos.
3. **Valores por defecto inseguros** que permiten arrancar sin una configuración segura:
   - `DB_PASSWORD`, con un valor por defecto en el código (`database.options.ts`, esquema Joi) y en `compose.yaml`.
   - `PAYKLIK_API_KEY` y `LOGIEXPRESS_WEBHOOK_SECRET`, con valores por defecto en el esquema Joi y en los simuladores.
   - `AUTH_SEED_PASSWORD`, con un valor de demostración en `.env.example`.
   - En cloud, el deploy debe exigir todos estos secretos explícitamente y no depender de los valores por defecto.
4. `.env.example` declara `OUTBOX_WORKER_*` y `RESERVATION_EXPIRATION_*`, pero compose no las pasa a los contenedores. Hoy coinciden con los valores por defecto del código, pero cambiar el ejemplo no tiene efecto. No es un riesgo de seguridad, pero sí un error de configuración.
