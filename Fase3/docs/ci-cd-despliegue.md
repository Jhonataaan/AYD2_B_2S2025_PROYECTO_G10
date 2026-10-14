# Despliegue a staging desde GitHub Actions — SGO3-11

> Responsable: Javier (202307775), ticket SGO3-11. Infraestructura y valores del entorno: Jhonatan (SGO3-18).
> Workflow: `.github/workflows/ci.yml` (jobs `images`, `deploy-scripts`, `deploy-staging` y `deploy-staging-omitido`). Lógica: `Fase3/deploy/*.sh`.
> Este documento **no contiene identificadores de GCP**: proyecto, cuentas, IP, URL y rutas de WIF viven solo en variables de GitHub (`vars.*`).

## 1. Flujo

| Evento | `images` | `deploy-staging` |
| --- | --- | --- |
| `pull_request` hacia `develop` o `main` | Construye sin publicar | No corre |
| `push` a `develop` | Publica el **mismo build** en GHCR y en Artifact Registry (etiqueta `sha-<commit>`, mismo digest) | Con `STAGING_DEPLOY_ENABLED=true`: **modo seco** (valida variables, resuelve digests, lee las revisiones actuales y publica el plan; no escribe en GCP). Sin el interruptor: **omitido**, y `deploy-staging-omitido` lo explica en el resumen del run |
| `push` de tag `v*` | Publica solo en GHCR (WIF no confía en tags) | No corre |
| `workflow_dispatch` sobre `develop` | Construye sin publicar | Corre siempre, con o sin interruptor: modo seco, o **despliega** con `apply=true`. Si faltan variables, falla nombrándolas |
| `workflow_dispatch` sobre otra rama | Construye sin publicar | No corre |

`deploy-staging` depende de `build-test`, `integration`, `images` y `deploy-scripts`: si falla cualquier prueba, no se despliega.

### Pasos al aplicar

1. **Migraciones**: Cloud Run Job con la imagen `backend@sha256:…`, una ejecución con `--wait` y sin reintentos. Si la ejecución no termina en `True`, el deploy se detiene antes de tocar worker, API o frontend.
2. **Simuladores**: solo con el input `deploy_simulators=true`. El Job de permisos SQL del ERP se ejecuta después de migrar y antes de desplegarlos. Las revisiones nuevas borran los escenarios en memoria, pero el historial crediticio ERP ya reside en PostgreSQL.
3. **Worker Pool**: imagen `backend@sha256:…`, una instancia.
4. **API**: imagen `backend@sha256:…`; después `update-traffic --to-latest` para que reciba el 100 % aunque un rollback anterior haya fijado el tráfico.
5. **Frontend**: imagen `frontend@sha256:…`, con `API_INTERNAL_URL` igual a la URL de la API (el proxy `/api` la lee en tiempo de ejecución); también `--to-latest`.
6. **Smoke**: `GET <frontend>/api/health/ready` con reintentos (10 × 6 s por defecto). Solo HTTP 200 se considera sano.
7. **Rollback**: si el smoke falla, o si el deploy falló después de empezar a tocar la API, se mueve el 100 % del tráfico de API y frontend a la revisión que lo tenía antes del deploy, y el job termina en rojo.

### Lo que no tiene rollback automático

- **Migraciones**: son hacia adelante. Una API revertida corre contra el esquema nuevo; las migraciones deben ser compatibles con la versión anterior.
- **Worker Pool**: no hay traslado de tráfico; volver atrás es desplegar el commit anterior con `sha=<commit>`.
- **Simuladores**: su estado en memoria no se recupera.

### Desplegar un commit anterior (release)

`workflow_dispatch` sobre `develop` con `apply=true` y `sha=<commit completo>`. El commit debe tener imágenes en Artifact Registry, y solo se publican desde `develop`, así que no se puede desplegar un commit que no pasó por `develop`. El smoke y el rollback aplican igual.

## 2. Cómo se garantiza que se despliega lo probado

- Un solo build por servicio con dos destinos: el digest es idéntico en GHCR y en Artifact Registry.
- `images` expone `digest_backend`, `digest_frontend` y `digest_simulators` como salidas del job.
- `deploy-staging` resuelve el digest de `sha-<commit>` en Artifact Registry y, en `push`, exige que coincida con la salida de `images`.
- Toda referencia `--image` es `…/<servicio>@sha256:<digest>`; nunca una etiqueta. Las pruebas lo verifican.

## 3. Diferencias con `Fase2/infrastructure/gcp/scripts/Deploy-*.ps1`

Los flags (CPU, memoria, instancias, concurrencia, ingress, VPC, variables de entorno y secretos) son los mismos, salvo:

| Diferencia | Motivo |
| --- | --- |
| Imagen por digest, no por etiqueta | Inmutabilidad: lo desplegado es exactamente lo probado |
| Sin `--allow-unauthenticated` / `--no-allow-unauthenticated` ni `add-iam-policy-binding` | La cuenta de deploy (`run.developer`) no administra IAM; la política de cada servicio se conserva entre revisiones. Los bindings los mantiene SGO3-18 |
| No se crea la cuenta del frontend | Las identidades las crea SGO3-18; el pipeline solo las usa |
| El webhook de LogiExpress solo se fija al desplegar simuladores | Actualizar el simulador crea una revisión y reinicia su estado; la URL de la API no cambia entre revisiones |
| IP de la base por variable (`STAGING_DB_HOST`) en lugar de `gcloud sql instances describe` | La cuenta de deploy no tiene permisos sobre Cloud SQL |
| `ERP_EXPORT_INTERVAL_MS` opcional | Permite alinear staging con las corridas de carga; sin la variable rige el valor por defecto del código |

## 4. Variables de GitHub Actions

Todas son **variables de repositorio** (`Settings > Secrets and variables > Actions > Variables`). Ninguna es un secreto: los secretos viven en Secret Manager y aquí solo van sus **nombres**. Si falta una obligatoria, el job falla al inicio con un mensaje que nombra todas las ausentes, sin llamar a `gcloud`.

### Interruptor `STAGING_DEPLOY_ENABLED`

| Valor | Push a `develop` | `workflow_dispatch` sobre `develop` |
| --- | --- | --- |
| Ausente o distinto de `true` | `deploy-staging` queda **omitido** (gris, no rojo); el job `deploy-staging-omitido` deja un aviso y una nota en el resumen del run con el motivo | Corre igual |
| `true` | `deploy-staging` corre en modo seco en cada push | Corre igual |

- **Quién lo activa:** quien administre las variables del repositorio (dueño del repositorio, con Jhonatan, SGO3-18). Lo confirma Javier (SGO3-11).
- **Cuándo:** cuando estén cargadas todas las variables obligatorias de esta sección y un `workflow_dispatch` en modo seco sobre `develop` termine en verde. Antes de eso, activarlo pondría en rojo cada push a `develop`.
- **Cómo desactivarlo:** borrar la variable o darle otro valor. Un `workflow_dispatch` sigue funcionando para desplegar o probar el plan.
- No reemplaza la aprobación de un environment: con o sin interruptor, `apply=true` solo se aplica por `workflow_dispatch` (ver sección 6, punto 5).

### Ya configuradas (smoke de WIF, 12/10/2026)

| Variable | Uso |
| --- | --- |
| `GCP_PROJECT_ID` | Proyecto de staging |
| `GCP_REGION` | Región de Artifact Registry y Cloud Run |
| `GCP_ARTIFACT_REPOSITORY` | Repositorio de Artifact Registry |
| `GCP_WORKLOAD_IDENTITY_PROVIDER` | Proveedor de WIF |
| `GCP_DEPLOY_SERVICE_ACCOUNT` | Cuenta que suplanta el pipeline |

### Nuevas, obligatorias para `deploy-staging`

| Variable | Uso | Equivalente en `Deploy-*.ps1` |
| --- | --- | --- |
| `CLOUD_RUN_SERVICE_API` | Servicio Cloud Run de la API | nombre del servicio API |
| `CLOUD_RUN_SERVICE_WEB` | Servicio Cloud Run del frontend | nombre del servicio frontend |
| `CLOUD_RUN_JOB_MIGRATE` | Cloud Run Job de migraciones | `$JobName` |
| `CLOUD_RUN_WORKER_POOL` | Worker Pool del Outbox | nombre del Worker Pool |
| `CLOUD_RUN_SIMULATOR_SERVICE_TEMPLATE` | Nombre de los simuladores con el marcador `{simulador}` (payklik, logiexpress, sat, erp, pos, messaging) | patrón de nombres de los simuladores |
| `GCP_RUNTIME_SA_API` | Cuenta de runtime de la API (email completo) | `--service-account` de la API |
| `GCP_RUNTIME_SA_WORKER` | Cuenta de runtime del worker | ídem |
| `GCP_RUNTIME_SA_MIGRATE` | Cuenta de runtime de migraciones | ídem |
| `GCP_RUNTIME_SA_WEB` | Cuenta de runtime del frontend | ídem |
| `GCP_VPC_NETWORK` | Red para Direct VPC egress | `$NetworkName` |
| `GCP_VPC_SUBNET` | Subred para Direct VPC egress | `$SubnetName` |
| `STAGING_DB_HOST` | IP privada de Cloud SQL | `ipAddresses[0].ipAddress` |
| `STAGING_DB_NAME` | Base de datos | `$DatabaseName` |
| `STAGING_DB_APP_USER` | Usuario de API y worker | `DB_USER` de API/worker |
| `STAGING_DB_MIGRATE_USER` | Usuario de migraciones | `$DatabaseUser` |
| `STAGING_SECRET_DB_APP_PASSWORD` | Nombre del secreto con la contraseña de la app | `--set-secrets DB_PASSWORD=…` |
| `STAGING_SECRET_DB_MIGRATE_PASSWORD` | Nombre del secreto con la contraseña de migraciones | ídem en migraciones |
| `STAGING_SECRET_JWT` | Nombre del secreto `JWT_SECRET` | ídem |
| `STAGING_SECRET_PAYKLIK_API_KEY` | Nombre del secreto `PAYKLIK_API_KEY` | ídem |
| `STAGING_SECRET_LOGIEXPRESS_WEBHOOK` | Nombre del secreto `LOGIEXPRESS_WEBHOOK_SECRET` | ídem |

Los nombres de secreto sin versión usan `:latest`, como los scripts actuales. Para fijar una versión, el valor puede ser `nombre:3`.

### Opcionales

| Variable | Uso | Por defecto |
| --- | --- | --- |
| `GCP_RUNTIME_SA_SIMULATORS` | Cuenta de runtime de los simuladores; obligatoria solo con `deploy_simulators=true` | — |
| `GCP_RUNTIME_SA_ERP` | Cuenta exclusiva del ERP; obligatoria con `deploy_simulators=true` | — |
| `CLOUD_RUN_JOB_ERP_GRANTS` | Job que concede permisos SQL mínimos al ERP tras la migración; obligatorio con `deploy_simulators=true` | — |
| `STAGING_DB_ERP_USER` | Usuario SQL exclusivo del ERP; obligatorio con `deploy_simulators=true` | — |
| `STAGING_SECRET_DB_ERP_PASSWORD` | Secreto de su contraseña; obligatorio con `deploy_simulators=true` | — |
| `STAGING_ERP_EXPORT_INTERVAL_MS` | `ERP_EXPORT_INTERVAL_MS` de API y worker | sin definir: valor del código |
| `SMOKE_BASE_URL` | Base del smoke | URL del servicio frontend |
| `SMOKE_ATTEMPTS` / `SMOKE_INTERVAL_SECONDS` | Reintentos del smoke | `10` / `6` |

Los valores de proyecto, cuentas, IP de la base y URL se enmascaran en los logs del runner (`::add-mask::`).

Las invocaciones a simuladores con ingress interno usan IAM/OIDC y deben salir por la VPC. La zona DNS privada `sgo-run-private` resuelve `*.run.app` a las VIP de `private.googleapis.com`; la subred `sgo-run-us-central1` tiene Private Google Access. API y worker usan `all-traffic`; LogiExpress también lo usa para enviar su webhook a la API. Sin esa ruta, Cloud Run puede responder 404 antes de llegar al servicio. [Referencia de Cloud Run](https://docs.cloud.google.com/run/docs/securing/private-networking#receive-requests-from-other-cloud-run-resources-or-app-engine).

## 5. Pruebas de la automatización

`bash Fase3/deploy/test/run-tests.sh` (job `deploy-scripts`, también en PR). Usa stubs de `gcloud` y `curl` (`Fase3/deploy/test/stubs/`), sin credenciales ni red; los scripts aceptan `GCLOUD`, `CURL` y `PYTHON` para sustituirlos. Cubre, entre otros:

- Una variable ausente da un error que la nombra, sin llamar a `gcloud`.
- El modo seco solo hace lecturas, y `gcloud_write` se niega a escribir sin `APPLY=true`.
- Toda imagen se despliega por `@sha256:`, nunca por etiqueta.
- Orden migraciones → permisos SQL del ERP → simuladores (solo con el input) → worker → API → frontend.
- Un digest distinto al construido, un commit sin imagen, tráfico dividido o una migración fallida detienen el deploy antes de tocar la API.
- Un smoke fallido revierte API y frontend a sus revisiones previas y termina en rojo; un deploy fallido a mitad revierte solo lo que tocó.

`shellcheck` corre en el mismo job sobre `Fase3/deploy/`.

## 6. Qué debe confirmar Jhonatan (SGO3-18)

1. **Cargar las variables** de la sección 4 (nuevas obligatorias) con los valores de staging. Ninguna se escribe en el repositorio.
2. **Permisos de la cuenta de deploy** con un primer `apply`. `run.developer` debería cubrir `run jobs deploy/execute`, `run deploy`, `run services update-traffic` y `run services describe`; falta confirmar:
   - `run worker-pools deploy`.
   - El uso de la subred para Direct VPC egress al desplegar (`--network`/`--subnet`).
   - `iam.serviceAccountUser` sobre las cinco cuentas de runtime, incluida la de simuladores.
   - Lectura de Artifact Registry (incluida en `artifactregistry.writer`).
3. **Base de datos**: confirmar que la IP privada como variable es aceptable, o conceder lectura de Cloud SQL para resolverla en el pipeline.
4. **Vía oficial de despliegue**: si `deploy-staging` sustituye a los `Deploy-*.ps1` manuales para API, worker, migraciones y frontend. Mezclar ambos sin coordinación puede dejar revisiones con configuraciones distintas.
5. **Aprobación**: hoy `apply` lo puede lanzar cualquiera con permiso de escritura en el repositorio. Si se quiere aprobación, crear el environment `staging` con revisores, agregar `environment: staging` al job y endurecer la condición del proveedor WIF con `assertion.environment == 'staging'` (hoy solo verifica repositorio y `refs/heads/develop`, así que GCP no exige el environment).
6. **Simuladores**: confirmar que los bindings `run.invoker` existentes se conservan (el pipeline no los toca) y cuándo conviene redesplegarlos.
7. **Rollback**: la revisión anterior debe ser compatible con los simuladores que exigen IAM (README de GCP). Tras el primer deploy desde CI, todas las revisiones lo son.
8. **Intervalo del ERP**: valor de `STAGING_ERP_EXPORT_INTERVAL_MS` (decisión de equipo pendiente, ver `carga-solicitudes-y-dependencias.md`, fila 6).
9. **Producción y tags**: el WIF actual no autentica tags `v*` ni otras ramas. Un deploy a producción necesita otra identidad, otro proyecto y su propio environment.

## 7. Evidencia

Ejecuciones del workflow `CI` en GitHub Actions. Se citan solo por su número y su id; los datos de cada una se consultan en la propia ejecución.

### 7.1 Pruebas y publicación

| Ejecución | Qué muestra | Resultado |
| --- | --- | --- |
| id 37885001854 | Una prueba fallida bloquea la publicación y el despliegue: como `images` y `deploy-staging` dependen de las pruebas (`needs`), con pruebas en rojo `images` queda omitido y no hay deploy | Pruebas fallidas; imágenes omitidas; sin deploy |
| id 37889624442 | Pipeline completo en verde | 7 checks en verde |

Los resultados de estas dos ejecuciones se registran tal como los reportó el equipo al revisar GitHub Actions; este documento no los volvió a consultar.

**"Deploy omitido" en los `push` a `develop` es lo esperado.** Sin el interruptor `STAGING_DEPLOY_ENABLED`, el job `deploy-staging-omitido` lo explica en el resumen (sección 4). Los despliegues reales se lanzaron **a mano**, con `workflow_dispatch` sobre `develop` y `apply=true`.

### 7.2 Despliegues reales a staging por CI

Los registros de auditoría de Cloud Run atribuyen estas operaciones a la cuenta de despliegue del CI, que actúa por WIF desde GitHub Actions sobre `refs/heads/develop`. **La relación con cada ejecución es por hora, no por lectura directa** de la ejecución. El commit **no está verificado**: las revisiones de Cloud Run no lo registran y no hubo acceso de lectura a Artifact Registry para relacionar el digest con su etiqueta `sha-<commit>`.

| Ejecución | Inicio (hora de Guatemala) | Despliegue registrado | Simuladores | Commit |
| --- | --- | --- | --- | --- |
| CI#44 (id 38346850059) | 12/10/2026, 22:31 | Entre las 22:34 y las 22:38: migraciones, worker, API, frontend y traslado de tráfico | No | No verificado; probablemente `bd26841` (**inferido** por la hora: era la punta de `develop` a las 22:04) |
| CI#54 (id 38447415362) | 13/10/2026, 12:31 | Entre las 12:36 y las 12:45: migraciones, los seis simuladores, worker, API, frontend y traslado de tráfico | Sí | No verificado; probablemente `2351849` (**inferido** por la hora: era la punta de `develop` a las 12:24) |

- **Imágenes:** en los dos despliegues van por `@sha256`, como exige la sección 2.
- **Antes de las correcciones:** los dos despliegues son anteriores a las correcciones de SGO3-14. **Staging no las tiene hasta el despliegue de `v4`** (`proceso-de-release.md`).

El ensayo manual de reversión de tráfico y la restauración aislada de la base en staging están en [`recuperacion-staging.md`](./recuperacion-staging.md); no son ejecuciones de este workflow.
