# Manual técnico — SGO-Logic, Fase 3

**Proyecto:** MegaStore / SGO-Logic · **Grupo 10** · **Alcance:** implementación y operación de la Fase 3.

Este documento describe el sistema **tal como está en el repositorio**. La Fase 3 amplía el MVP de `Fase2/`; no crea una aplicación independiente. Conserva checkout, inventario, pagos, logística, Outbox y simuladores, e incorpora crédito propio a 30 días, historial ERP persistente, avisos en tiempo real, automatización de despliegue y validaciones de carga/recuperación. Las decisiones y resultados detallados se enlazan al final en lugar de duplicarlos aquí.

## 1. Mapa del repositorio

| Ruta | Responsabilidad |
| --- | --- |
| `Fase2/backend/apps/api` | API NestJS: autenticación, checkout, crédito, órdenes, notificaciones y administración. |
| `Fase2/backend/apps/worker` | Procesamiento asíncrono del Outbox, evaluación de crédito, pagos y notificaciones. No es una segunda API HTTP. |
| `Fase2/backend/libs/credit` | Contratos, política de elegibilidad, solicitudes, decisiones, persistencia y adaptador al historial ERP. |
| `Fase2/backend/libs/outbox` | Contrato de publicación transaccional y persistencia de trabajos. |
| `Fase2/simulators/apps/erp` | Simulador ERP; su historial crediticio de ventas se persiste en PostgreSQL. |
| `Fase2/frontend` | Interfaz Next.js de cliente y administración. |
| `Fase2/compose.yaml` | Entorno local: PostgreSQL, migraciones, dos API, worker, web, Nginx y simuladores. |
| `.github/workflows/ci.yml` | CI, publicación de imágenes y despliegue controlado a staging. |
| `Fase2/infrastructure/gcp` y `Fase3/deploy` | Configuración y scripts de infraestructura, despliegue, smoke y verificación. |
| `Fase3/load` y `Fase2/scripts/stress` | Perfiles de carga, fixtures, pruebas de estrés y verificación. |

El [diagrama de arquitectura](../arquitectura-interactivo.html) y su [SVG](../image/arquitectura.svg) muestran los componentes y conexiones; la [DDA de crédito](../compartidos/DDA-ampliacion-credito.md) desarrolla sus contratos.

## 2. Arquitectura y decisiones de Fase 3

La API atiende las solicitudes y guarda el estado de negocio en PostgreSQL. Los efectos diferidos se publican en el **Outbox dentro de la misma transacción**. Un worker reclama trabajos, ejecuta el manejador correspondiente y registra éxito o reintento. Esto proporciona entrega **al menos una vez**, no exactamente una vez: los manejadores deben ser idempotentes. No se introdujo RabbitMQ.

| Decisión | Aplicación en el código |
| --- | --- |
| [ADR-025: doble ruta de checkout](../adrs/ADR-025-modalidad-credito-doble-ruta-checkout.md) | El método tradicional conserva PayKlik; el método de crédito abre una solicitud que se evalúa en segundo plano. No se debe describir la evaluación crediticia como una aprobación síncrona del checkout. |
| [ADR-026: historial ERP](../adrs/ADR-026-acceso-historial-erp-elegibilidad.md) | El ERP suministra hechos de compras y morosidad; la política de aprobación reside en `libs/credit`, no en el simulador. |
| [ADR-027: avisos reactivos](../adrs/ADR-027-estilo-event-driven-notificaciones-outbox.md) | Historial persistido + señal PostgreSQL `LISTEN/NOTIFY` + SSE. La señal solo invita al cliente a volver a consultar; no sustituye el historial durable. |
| [ADR-028: identidad canónica](../adrs/ADR-028-id-canonico-cliente-credito.md) | `identity.users.id` identifica al solicitante dentro del dominio; el adaptador resuelve `identity.customers.id` cuando consulta al ERP. El ADR conserva su estado documental de propuesta, aunque el código ya usa esta resolución. |

### 2.1 Checkout y crédito propio

1. El cliente autenticado selecciona pago tradicional o crédito en checkout. La API valida la operación y registra la orden y sus trabajos diferidos; `Fase2/backend/apps/api/src/checkout/application/checkout.service.ts` es el punto de entrada del flujo.
2. Para crédito se crea una solicitud pendiente. `Fase2/backend/apps/worker/src/credit/credit-evaluation.handler.ts` procesa el trabajo; `Fase2/backend/libs/credit/src/application/erp-credit-history.reader.ts` obtiene los hechos del ERP y la política del dominio determina la decisión.
3. La política exige, entre otras condiciones configurables, un mínimo de compras previas y ausencia de obligaciones incompatibles. **La falta de historial no equivale a aprobación**: el código devuelve `INELIGIBLE / INSUFFICIENT_HISTORY`. Si el historial no está disponible, se distingue de un rechazo factual; no se inventan compras.
4. La decisión actualiza la solicitud y el estado correspondiente; las obligaciones y trabajos posteriores se persisten desde `Fase2/backend/libs/credit/src/infrastructure/credit.store.ts`. La notificación se encola para el worker, no se envía directamente desde el request de checkout.

El tope configurado en `Fase2/.env.example` es `CREDIT_MAX_AMOUNT_MINOR=5000000`: **Q50,000.00** en centavos. `CREDIT_MIN_ORDER_COUNT=2` es el mínimo de órdenes para la política incluida. Ambos son configuración, no valores que deban duplicarse en el frontend. Para el comportamiento exacto, consultar `Fase2/backend/libs/credit/src/domain/credit-policy.ts` y las pruebas de `libs/credit`.

### 2.2 ERP e identidad

El ERP es un **simulador de una dependencia externa**, distinto de la lógica interna de crédito. Su historial de ventas y exportación está respaldado por PostgreSQL, por lo que no desaparece al reiniciar una réplica del simulador. El intervalo de exportación local se configura con `ERP_EXPORT_INTERVAL_MS` en `Fase2/compose.yaml` (180000 ms por defecto); no se debe confundir con el tiempo de respuesta de una solicitud de crédito. El adaptador de crédito resuelve la identidad del usuario hacia el cliente ERP en el límite entre sistemas. Las ventas vencidas e impagas se interpretan con el plazo `ERP_CREDIT_TERM_DAYS` (30 días por defecto). Véanse el [ADR-028](../adrs/ADR-028-id-canonico-cliente-credito.md) y las pruebas de elegibilidad antes de modificar esa relación.

### 2.3 Outbox, worker y reintentos

`checkout.service.ts`, `credit.store.ts` y otros servicios publican trabajos mediante `OutboxService.enqueue` usando el administrador de la **misma transacción** que cambia los datos de negocio. Un rollback revierte tanto la operación como el mensaje. `Fase2/backend/apps/worker/src/outbox/outbox-worker.service.ts` sondea; el dispatcher selecciona un manejador registrado por tipo/versión. El almacén controla reclamación, lease, reprogramación y estado final. Un proceso puede caer después de ejecutar el efecto y antes de confirmar el trabajo: por eso la clave de idempotencia y las comprobaciones del manejador son imprescindibles.

Las opciones se leen en `Fase2/backend/apps/worker/src/outbox/outbox-worker.module.ts`. El ejemplo local usa hasta **5 intentos**, retraso base **30 s** y máximo **60 s** (`OUTBOX_WORKER_MAX_ATTEMPTS`, `OUTBOX_WORKER_RETRY_BASE_DELAY_MS`, `OUTBOX_WORKER_RETRY_MAX_DELAY_MS`); los valores efectivos dependen del entorno. Un trabajo agotado pasa a *dead letter* para inspección y reproceso controlado, no desaparece. El panel técnico permite observar estados e intentos, pero oculta cuerpos de payload sin una lista segura por tipo y versión.

### 2.4 Notificaciones y SSE

La entrega guarda el registro en `notifications.notification_history`. Después emite una **señal opaca** mediante PostgreSQL `NOTIFY`; cada réplica de API mantiene su propio `LISTEN` y puede avisar por `/api/notifications/stream` a sus clientes autenticados. El frontend vuelve a consultar el historial por API al recibir la señal. Si se corta SSE, el historial permanece consultable; SSE no es la fuente de verdad ni garantiza la entrega de cada señal durante una desconexión. El simulador de mensajería prueba escenarios de canal; no implica un proveedor SMTP real. El detalle está en [ADR-027](../adrs/ADR-027-estilo-event-driven-notificaciones-outbox.md).

## 3. Ejecución local

**Requisitos:** Node y pnpm según los archivos de la aplicación, Docker Desktop con motor Linux y un archivo de entorno local. No incorporar contraseñas ni tokens al repositorio.

```powershell
cd Fase2
Copy-Item .env.example .env
# Revisar .env y establecer valores locales antes de iniciar.
docker compose up --build -d
docker compose ps
```

Nginx expone el frontend en `http://localhost:8080` y enruta `/api` hacia las réplicas de API. PostgreSQL local usa la imagen `postgres:17-alpine`. PayKlik, LogiExpress, SAT, ERP, POS y Messaging son servicios internos del Compose; sus puertos no se presentan como API pública del host. Las herramientas de migración y semillas se definen en el mismo `compose.yaml`; para su operación y confirmaciones de seguridad, seguir [la guía de entorno local](../../../Fase2/README.md) y las variables documentadas en `Fase2/.env.example`.

La prueba rápida del proxy es `http://localhost:8080/api/health/ready`. Si falla, revisar `docker compose ps` y los logs de `migrate`, `api`, `api-2`, `worker` y `nginx`; no asumir que un `404` en `/health/` significa que todas las réplicas estén caídas.

## 4. Despliegue en GCP

La infraestructura de staging está en el proyecto **`sgo-logic-f3-g10`**, región **`us-central1`**. Cloud Run aloja frontend, API, worker y simuladores; Cloud SQL para PostgreSQL 17 mantiene datos de negocio y Outbox; Artifact Registry guarda imágenes; Secret Manager suministra secretos; Workload Identity Federation evita credenciales de larga duración en GitHub Actions. Los simuladores tienen acceso de red restringido y los adaptadores HTTP emplean autenticación IAM/OIDC. La API y el frontend usan revisiones de Cloud Run y el frontend proxifica `/api/*` en tiempo de ejecución mediante `API_INTERNAL_URL`, sin fijar una URL de API al construir la imagen.

La configuración de staging busca dos instancias de API; **eso no replica PostgreSQL**. Cloud SQL es una instancia con respaldo y recuperación puntual, no una garantía de alta disponibilidad multi-zona. Tampoco se debe inferir que todas las dependencias externas están disponibles por tener dos réplicas de API. El acceso público previsto es el frontend; los servicios internos no deben exponerse como endpoints de administración abiertos.

### 4.1 CI/CD y releases

La fuente ejecutable es [`.github/workflows/ci.yml`](../../../.github/workflows/ci.yml), explicada en [CI/CD y despliegue](../compartidos/ci-cd-despliegue.md):

1. Los pull requests ejecutan compilación y pruebas sin desplegar.
2. Los pushes a `develop` publican imágenes identificadas por digest. Con `STAGING_DEPLOY_ENABLED=true`, el job de staging **solo prepara un plan en modo seco**; sin ese interruptor, el job se omite. Ninguno de los dos casos aplica cambios en Cloud Run.
3. `workflow_dispatch` desde `develop` con `apply=true` hace el despliegue real de un SHA publicado. `deploy_simulators=true` es optativo, no parte implícita de cada actualización.
4. Se ejecutan migraciones, permisos ERP cuando aplican, worker, API y frontend; luego smoke. La secuencia y el uso de digests buscan desplegar lo que se probó.
5. Ante fallo del smoke se revierte tráfico de API/frontend a revisiones anteriores. **No** hay rollback automático de migraciones, worker o simuladores; requieren procedimiento y diagnóstico específicos.

Los tags y el registro de entregas están en el [expediente de releases](../compartidos/expediente-releases-fase3.md). Para verificar cada versión, consultar el tag Git, la publicación correspondiente en *Releases* de GitHub y la ejecución de CI asociada; un tag por sí solo no documenta el resultado del despliegue.

### 4.2 Procedimiento para desplegar staging

El camino habitual es el workflow **CI** de GitHub Actions, no ejecutar `deploy-staging.sh` manualmente: ese script necesita variables, identidades y digests que prepara el workflow. Antes de desplegar, confirmar que el commit está en `develop`, que su CI terminó en verde y que sus imágenes ya están publicadas en Artifact Registry. Se requieren permisos de GitHub para ejecutar el workflow y la configuración WIF/variables descrita en [CI/CD y despliegue](../compartidos/ci-cd-despliegue.md).

Desde la raíz del repositorio, con GitHub CLI autenticado (`gh auth login`), se puede ejecutar:

```powershell
# Consultar la última ejecución del CI para develop.
gh run list --workflow CI --branch develop --limit 5

# Validar el plan sin aplicar cambios en GCP.
gh workflow run CI --ref develop -f apply=false -f deploy_simulators=false

# Aplicar a staging el HEAD de develop. No reinicia simuladores.
gh workflow run CI --ref develop -f apply=true -f deploy_simulators=false

# Consultar la ejecución creada y observar el resultado.
gh run list --workflow CI --branch develop --limit 3
gh run watch <ID_DE_LA_EJECUCION> --exit-status
```

Para desplegar **un commit específico ya publicado desde `develop`**, agregar `-f sha=<SHA_COMPLETO_DE_40_CARACTERES>` al comando de aplicación. Usar `-f deploy_simulators=true` únicamente cuando el cambio también requiera publicar simuladores: genera revisiones nuevas y puede reiniciar sus escenarios en memoria. En la interfaz de GitHub se hace lo mismo en **Actions → CI → Run workflow**, seleccionando `develop` y los campos `apply`, `sha` y `deploy_simulators`.

El pipeline ejecuta migraciones, despliega componentes y verifica `GET <frontend>/api/health/ready`; la ejecución debe terminar en verde. Para consultar el estado en GCP con una cuenta autorizada:

```powershell
gcloud config set project sgo-logic-f3-g10
gcloud config set run/region us-central1
gcloud run services list --region us-central1
gcloud run worker-pools list --region us-central1
```

La URL vigente del frontend se consulta en Cloud Run o en la salida del workflow; no conviene copiar una URL temporal en el manual. Si falla la verificación, revisar el log del run y seguir el [procedimiento de recuperación](../compartidos/recuperacion-staging.md). El rollback automático cubre **tráfico de API y frontend**, no migraciones, worker ni simuladores.

### 4.3 Recuperación y observabilidad

El runbook de [recuperación de staging](../compartidos/recuperacion-staging.md) describe inspección de revisiones, rollback de tráfico y restauración de backup a una instancia aislada. La prueba registrada verificó la creación de esa instancia y acceso básico a la base; **no equivale a una restauración completa de la aplicación con comparación de todas las filas**. Los logs y métricas se consultan en Google Cloud y deben correlacionarse con revisión, servicio, estado del Outbox y trazas de solicitud antes de atribuir una falla a un componente.

## 5. Pruebas y evidencia

Ejecutar los comandos desde la carpeta indicada, con dependencias instaladas mediante pnpm:

```powershell
cd Fase2/backend
pnpm typecheck
pnpm lint
pnpm test
pnpm test:e2e
pnpm test:unit:credit
pnpm test:security

cd ../E2E
pnpm test
```

Las pruebas Playwright bajo `Fase2/E2E` preparan sus fixtures y requieren el stack local. El [plan y evidencia E2E de crédito](../compartidos/pruebas-e2e-experiencia-credito.md) y la [matriz de trazabilidad](../compartidos/matriz-trazabilidad-fase3.md) indican casos, alcance y resultados. Para estrés, `Fase2/scripts/stress/run-stress.ps1 -Scenario all` invoca el harness; revisar sus prerequisitos y el [reporte de estrés](../compartidos/reporte-estres-limites-recuperacion.md) antes de citar cifras. Las métricas de una corrida describen **esa corrida**, no un SLA general del sistema.

Los perfiles de carga están en [Fase3/load](../../load/README.md). `run-profile.mjs` prepara fixtures, ejecuta k6, verifica consistencia y limpia en `finally`. Las salvaguardas `TARGET_URL`, `LOAD_ALLOWED_HOSTS`, `LOAD_TEST_CONFIRM` y `LOAD_TARGET_ENV` impiden apuntar accidentalmente a un destino no autorizado; `production` no es un valor admitido. El acceso a base puede ser mediante Compose o URL explícita, según `LOAD_DB_MODE`. Consultar el README del harness para comandos completos y no publicar archivos de `runs/` ni secretos.

## 6. Límites y fuentes de verdad

- Los datos de identidad, integración, crédito y notificaciones se organizan en los esquemas PostgreSQL `identity`, `integration`, `credit` y `notifications`.
- **Crédito no significa cobro inmediato por PayKlik**. La doble ruta preserva el pago tradicional y la decisión de crédito usa hechos del ERP y el worker.
- **Outbox no garantiza exactamente una vez**. Se deben mantener idempotencia, límites de reintento, inspección de *dead letter* y trazabilidad.
- **El simulador de mensajería no envía correo SMTP real** por el mero hecho de registrar una notificación.
- **Cloud Run no equivale a infraestructura IaaS administrada por el equipo**. El sistema usa servicios gestionados; sus límites y el comportamiento de escalado están documentados en los ADR y runbooks.
- Las decisiones arquitectónicas y su estado documental están en [`Fase3/docs/adrs`](../adrs/). Para cotejar requisitos con implementación y evidencia, usar la [matriz de trazabilidad](../compartidos/matriz-trazabilidad-fase3.md) y la [matriz de escenarios QA](../compartidos/matriz-trazabilidad-y-escenarios-qa.md).
