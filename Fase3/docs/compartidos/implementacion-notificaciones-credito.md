# Implementación incremental de notificaciones de crédito

## Alcance y responsabilidades

Este incremento corresponde a SGO3-15. Reutiliza Outbox, workers, Messaging
Simulator e historial de Fase 2. No modifica la evaluación financiera, el
checkout ni los productores de crédito; tampoco implementa el workflow de
despliegue de SGO3-11.

La arquitectura objetivo es la aceptada en
[ADR-027](../adrs/ADR-027-estilo-event-driven-notificaciones-outbox.md).
El consumidor de crédito es el primer bloque, no la implementación completa
del canal de notificaciones en tiempo real.

## Bloque implementado: decisión de crédito → entrega

1. `CreditStore.decide()` ya guarda la decisión y encola
   `credit.application.decided.v1` mediante el administrador de su transacción.
   Este productor existente se conserva sin cambios.
2. `CreditNotificationHandlerRegistrar` registra
   `CreditDecisionNotificationHandler` en el registro compartido del worker.
   Sus dependencias se conectan en `CreditWorkerModule`.
3. `parseCreditDecisionPayload()` valida tipo, versión, agregado, identificadores,
   decisión, versión de política, códigos públicos, correlación y fecha.
   Campos adicionales, incluyendo destinatarios o información financiera,
   invalidan el evento.
4. El consumidor consulta `CreditStore.findById()` y contrasta el evento con
   la decisión persistida. Obtiene el destinatario de `customerId`, que en
   `credit.credit_applications` referencia `identity.users.id`. No recibe
   el destinatario desde el navegador ni desde un campo nuevo del evento.
5. `NotificationDeliveryService` resuelve contacto y preferencias, escribe
   el historial existente y llama al Messaging Simulator. Se conserva el
   identificador del trabajo para reutilizar la deduplicación por evento/canal.
6. El historial recibe `CREDIT_APPROVED` o `CREDIT_REJECTED`. Las variables de
   envío contienen únicamente solicitud, decisión y un mensaje público;
   no contienen score, historial financiero ni reglas internas.
7. Si falla la entrega, el error se propaga al dispatcher existente para sus
   reintentos. El consumidor no modifica la decisión ni el pedido.

La deduplicación de entrega se mantiene en el servicio y almacén existentes;
el handler no crea otra tabla, otro trabajo ni otra cola. Una repetición del
handler usa la misma identidad lógica, pero no se declara entrega exactamente
una vez: la infraestructura conserva semántica al menos una vez.

## Validaciones del primer bloque

Desde `Fase2/backend`:

```powershell
pnpm exec vitest run apps/worker/src/notifications apps/worker/src/credit apps/worker/src/outbox
```

Resultado inicial: **10 archivos, 64 pruebas aprobadas**, incluidas 22 pruebas
del consumidor nuevo. Estas pruebas son unitarias/regresión con dobles de
dependencias; no sustituyen una compra real ni una prueba PostgreSQL/SSE
entre dos réplicas.

## Bloque implementado: privacidad y presentación

- Proyección por tipo/versión en el detalle técnico de Outbox.
  Solo muestra `applicationId`, `orderId`, `decision` y `occurredAt`; versiones
  desconocidas, campos adicionales o contratos inválidos permanecen ocultos.
  Las razones, versión de política y correlación del payload no se proyectan.
- Etiquetas «Crédito aprobado» y «Crédito rechazado» en el historial
  compartido por cuenta/pedido, sin modificar el diseño de los paneles.

Validación acumulada: **12 archivos y 93 pruebas aprobadas**. Además, TypeScript
de backend/frontend y lint de los archivos modificados pasaron sin errores.

```powershell
pnpm exec vitest run libs/outbox/src/application/credit-decision-payload.projection.spec.ts libs/outbox/src/application/outbox-payload-projection.spec.ts apps/worker/src/notifications apps/worker/src/credit apps/worker/src/outbox
```

## Criterio arquitectónico de SSE

Se mantiene el ADR aprobado: SSE encaja con avisos unidireccionales del servidor
al navegador; no se adopta únicamente por facilidad. Las acciones del cliente
siguen usando HTTP. PostgreSQL y el historial son la fuente durable; ni SSE
ni `NOTIFY` se tratarán como garantías de almacenamiento o entrega.

Cloud Run soporta SSE. Antes de cerrar la integración se deben validar el
streaming del proxy, timeouts, reconexión, autorización, consumo de conexiones
y distribución entre las réplicas. Si las mediciones justifican infraestructura
adicional, se documentará y consultará antes de desviarse del ADR.

Referencias: [SSE en MDN](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events/Using_server-sent_events)
y [streaming HTTP/SSE en Cloud Run](https://cloud.google.com/blog/products/serverless/cloud-run-now-supports-http-grpc-server-streaming).

## Bloque implementado: PostgreSQL y SSE autenticado

La migración `1789005100000-notify-notification-history-changes.ts` agrega dos
triggers al historial existente: inserción y actualización con cambio efectivo.
La función envía únicamente el UUID de la fila en
`sgo_notification_history_changed`. PostgreSQL entrega la señal después del
commit; un rollback no publica nada. No se modifica el código de los productores
ni se agrega una tabla o cola paralela.

`PostgresNotificationListener`, dentro de `notifications/realtime`, reserva una
conexión TypeORM por instancia API. Ejecuta `LISTEN` sin mantener una transacción
abierta y usa `Repository.findOne()` para resolver el propietario de cada UUID.
Las señales repetidas durante una consulta se agrupan. Si pierde la conexión,
reintenta con backoff/jitter y solicita resincronizar a los clientes al volver.
Un heartbeat SQL detecta conexiones silenciosamente rotas.

La conexión reservada consume una plaza del pool de cada API. La configuración
actual usa sesiones PostgreSQL directas; un pooler de modo transaccional no puede
reutilizarse para esta escucha sin revisar su configuración. Al cerrar se ejecuta
`UNLISTEN`, se restaura `statement_timeout` y se libera la conexión.

`NotificationStreamController` publica `GET /account/notifications/stream` con
los guards JWT y de roles existentes. Solo admite el rol `CLIENT` y toma el
propietario del usuario autenticado; no acepta un destinatario ni tokens en la URL.
El guard valida el JWT y el controller lee su expiración para limitar el stream.

`NotificationStreamService` entrega estas señales sin datos del mensaje:

| Evento | Uso del cliente |
| --- | --- |
| `notifications.resync` | Consultar el historial al conectar o recuperar LISTEN |
| `notifications.changed` | Volver a consultar el historial del usuario |
| `notifications.heartbeat` | Mantener/detectar la conexión viva |

El dato enviado es `{ "version": 1 }`. Nest agrega IDs locales al stream, pero
no son cursores durables ni se utilizan para reproducir transiciones mediante
`Last-Event-ID`. La recuperación siempre consiste en consultar el estado actual
del historial autorizado.

Límites iniciales por instancia: 500 conexiones totales, 5 por usuario y 5 minutos
de duración máxima; se cierra antes si expira el access token. Heartbeat cada 15
segundos. Al desconectar o apagar la API se limpian suscripciones y timers.
Estos valores son protecciones iniciales, no una afirmación de capacidad medida.

### Evidencia del bloque backend

- **130 pruebas unitarias/regresión aprobadas**, en 19 archivos.
- **9 pruebas E2E aprobadas** con PostgreSQL real: 6 del stream y 3 de la API
  existente de historial/preferencias.
- TypeScript y lint correctos; compilación `build:api` exitosa.
- Las pruebas usan dos aplicaciones Nest independientes, con puertos y sesiones
  PostgreSQL diferentes dentro de la suite; no representan todavía una prueba
  del despliegue Cloud Run, de Nginx ni del navegador.
- Se verificaron commit/rollback, avisos a ambas instancias, aislamiento de
  usuarios, actualizaciones, reconexión de LISTEN con `pg_terminate_backend`,
  resincronización e invalidación de acceso anónimo, rol ajeno y JWT expirado.

Para repetir en el entorno descartable, desde `Fase2`:

```powershell
docker compose --profile tools build backend-tests
docker compose --profile tools up -d postgres-outbox-test
docker compose --profile tools run --rm --no-deps backend-tests pnpm exec vitest run --config vitest.config.e2e.ts apps/api/test/notifications-stream.e2e-spec.ts apps/api/test/notifications-api.e2e-spec.ts
```

La suite exige `postgres-outbox-test`, `sgo_outbox_test` y `sgo_test`; no debe
ejecutarse contra la base de desarrollo o staging. La migración nueva se aplicó
solo en esa base descartable, no en los entornos del proyecto.

### Retención operativa

Se mantiene el historial existente sin purga automática durante Fase 3. No se
deben eliminar registros `SENT` mientras sus trabajos puedan reprocesarse, porque
son parte de la deduplicación de entrega. Cualquier futura retención con borrado
debe coordinarse con el horizonte de reproceso y preservar sus garantías; no se
introduce un TTL silencioso en este incremento.

## Bloque implementado: cliente del stream e historial en vivo

El frontend mantiene una conexión por pestaña autenticada con rol `CLIENT`.
`NotificationRealtime`, montado en el layout bajo los providers existentes,
invoca `useNotificationStream()`. No se abre otra conexión al montar cada tarjeta
de historial ni al navegar entre cuenta y pedidos.

Se separaron las responsabilidades en archivos de `features/notifications`:

- `realtime/notification-sse-parser.ts`: analiza frames fragmentados, CRLF,
  comentarios y datos multilínea. Solo acepta las tres señales conocidas con
  `{ "version": 1 }`; ignora contenido adicional y limita cada frame a 16 384
  caracteres para evitar crecimiento ilimitado.
- `realtime/notification-stream.client.ts`: abre `/api/account/notifications/stream`
  con `fetch`, Bearer y lectura de `ReadableStream`. No guarda tokens ni los envía
  en la URL. Cancela el lector al finalizar y reconecta con backoff/jitter de
  0.8–1 segundo inicial hasta 24–30 segundos. Una conexión que cierra de inmediato
  no reinicia continuamente el backoff.
- `hooks/use-notification-stream.ts`: agrupa señales durante 250 ms e invalida
  solo las consultas de historial del usuario actual. Heartbeats no provocan
  consultas. Cambiar token/usuario, cerrar sesión o desmontar aborta la conexión
  y limpia sus timers.
- `components/notification-realtime.tsx`: integra el hook sin alterar el diseño
  de las vistas existentes.

El cliente limita la espera de conexión a 15 segundos y detecta 45 segundos sin
señales válidas como desconexión. Un 403 detiene el stream sin mutar la sesión.
Un 401 solicita actualizar el historial activo: su interceptor HTTP existente
renueva la sesión y el token nuevo reinicia la conexión. Si no hay una consulta
de historial activa, se espera a la próxima renovación HTTP normal; no se crea
un segundo mecanismo de refresh ni una renovación de sesión en segundo plano.

Las claves de caché de historial y preferencias incluyen el usuario para no
reutilizar información de otra cuenta. Las consultas están deshabilitadas sin
sesión cliente. El historial conserva actualización manual y agrega refetch al
recuperar foco y cada 60 segundos mientras la vista está activa como respaldo
si el canal SSE no está disponible. Esta consulta periódica no reemplaza Outbox.

### Evidencia del cliente

La suite `Fase2/E2E/playwright.notifications.config.ts` aprobó **18 pruebas**:
11 unitarias del parser/transporte y 7 de navegador. Comprueba actualización sin
pulsar «Actualizar», reconexión con resincronización, renovación por el mecanismo
HTTP existente, cancelación al hacer logout y ausencia de streams para usuarios
anónimos o administradores.

TypeScript y lint del módulo frontend pasaron, y `pnpm run build` completó la
compilación optimizada de producción correctamente.

También comprueba en navegador el proxy runtime real de Next con un upstream
HTTP local controlado, sin interceptar ese stream: los frames actualizan la vista
antes de cerrar la conexión y cerrar sesión libera la conexión al upstream.
El fixture usa headers SSE sin transformación/buffering. No fue necesario cambiar
el proxy existente ni adoptar infraestructura adicional.

Las otras pruebas de esa suite de navegador usan respuestas contractuales
controladas. La prueba integrada real del siguiente bloque complementa esa
evidencia; ninguna de estas pruebas equivale a desplegar el cambio en Cloud Run.

Para repetir, desde `Fase2/E2E`:

```powershell
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
pnpm exec playwright test --config=playwright.notifications.config.ts
```

En esta ejecución se usó Chrome instalado en Windows, con
`$env:PLAYWRIGHT_CHANNEL = 'chrome'`, en lugar de descargar Chromium.
La suite inicia un frontend de prueba en `127.0.0.1:3018`; el fixture HTTP de la
prueba de proxy escucha temporalmente en `127.0.0.1:3031`. No usa datos del proyecto.

## Bloque validado: decisión real hasta el navegador

`apps/api/test/credit-notifications.e2e-spec.ts` valida ocho escenarios con
PostgreSQL, adaptador ERP, política de crédito, productor transaccional, registro
productivo de handlers, dispatcher y Messaging reales:

1. Aprobación con compras anteriores registradas por el contrato HTTP del ERP:
   decisión, pedido, notificación `SENT`, historial autorizado y aviso SSE.
2. Rechazo por historial insuficiente: `CREDIT_REJECTED` y pedido disponible para
   otra modalidad de pago; solo el propietario ve su historial.
3. `FAIL_FIRST_N`: el primer envío falla y el siguiente recupera un solo mensaje
   lógico, incluso recreando el contexto del worker.
4. Canal caído con recuperación: conserva aprobación, obligación y pedido;
   reintenta sin repetir la decisión.
5. Límite de intentos y dead letter: el historial queda `FAILED`; el endpoint
   ADMIN reprocesa idempotentemente y recupera la misma entrega.
6. Caída después de confirmar el historial pero antes del ACK de Outbox:
   recuperar el lease no vuelve a enviar el mensaje ya marcado `SENT`.
7. Messaging acepta el envío pero falla la confirmación del historial:
   el reintento utiliza la misma llave del proveedor y no duplica el mensaje.
8. Fallo antes del commit de la decisión: rollback de solicitud, obligación,
   pedido, factura y evento; al recuperar el trabajo se completa la entrega.

Las interrupciones entre ACKs se introducen únicamente como fallos controlados
de prueba. No se agregaron failpoints, endpoints artificiales ni cambios a las
reglas financieras en código productivo. Los tiempos de espera acelerados son
opciones del contexto de pruebas, no una modificación del backoff del proyecto.

La suite inicia desde pedidos `CREDIT_PENDING` preparados en la base descartable
y llama al caso de uso real para crear su solicitud. No fabrica eventos Outbox
ni pretende reemplazar las pruebas de catálogo/carrito/checkout de otros tickets.
El worker consulta el ERP real; el evento sale de la transición transaccional
existente. El scheduler se controla para hacer la prueba reproducible y se
utilizan los handlers registrados por `CreditWorkerModule`.

### Prueba integrada con frontend real

`credit-notifications-browser.e2e-spec.ts` prepara dos clientes y coordina la
ejecución con `Fase2/E2E/tests/credit-notifications-live.spec.ts`. Ambos inician
sesión por el formulario y endpoint reales. Primero ven el historial vacío;
entonces el worker procesa las solicitudes, llama al ERP y al Messaging Simulator,
y el frontend muestra «Crédito aprobado» o «Crédito rechazado» sin actualizar
manualmente. Se verifica que ninguno vea el aviso del otro cliente.

No se usa `page.route`, un falso adaptador ni un endpoint artificial para publicar
esa notificación. Los archivos temporales solo sincronizan las dos herramientas
de pruebas; las credenciales pertenecen exclusivamente a clientes descartables y
se eliminan al terminar. La fuente de cada aviso sigue siendo la transición real.

Resultado: **9 pruebas backend aprobadas** (los ocho escenarios y la coordinación
del flujo vivo), más **1 prueba de navegador real aprobada** con dos clientes.
TypeScript y lint de los archivos de integración también pasaron.

Para repetir el conjunto, desde `Fase2`:

```powershell
# Solo si aún no existen las imágenes locales del entorno de pruebas:
docker compose --profile tools build backend-tests erp messaging

# Preparar el runner de navegador si aún no está instalado:
pnpm --dir E2E install --frozen-lockfile
pnpm --dir E2E exec playwright install chromium

node scripts/verify-credit-notifications.mjs
```

Para usar Chrome instalado en Windows en lugar de Chromium:

```powershell
$env:PLAYWRIGHT_CHANNEL = 'chrome'
node scripts/verify-credit-notifications.mjs
```

El runner usa la base `postgres-outbox-test` y simuladores temporales con nombres
únicos, nunca los simuladores de trabajo ni los de GCP. Publica el API de prueba
solo en `127.0.0.1:3017` y arranca el frontend en `127.0.0.1:3018`.

La red interna de Compose no permite publicar ese API directamente al host.
Por eso el runner conecta el API a un bridge temporal exclusivo de la prueba,
comprueba su health y luego inicia Playwright. Al terminar elimina únicamente
los contenedores y la red creados por esa ejecución. Esto no cambia la topología
ni las redes del despliegue del proyecto.

## Estado de cierre e integración

- Implementación local y pruebas del flujo de notificaciones: completadas.
- Revisión final: TypeScript de backend/frontend y lint de los cambios aprobados.
- Integración Git: cambios confirmados y merge local a `develop` en
  `857f530114dda5c1aac282504c35a9fe48fbca0f`. No se hizo push ni se modificó Linear.
- Staging Cloud Run: API, worker y frontend actualizados desde esa imagen
  identificada por SHA. Stream verificado mediante el frontend desplegado.
- La ruta local de Nginx no forma parte de esta verificación Cloud Run; no se
  declara validada por el smoke WIF ni por las pruebas del proxy de Next.

No se agregan trabajos de CI/CD de otro integrante a este alcance. La publicación
Git remota y el estado de Linear quedan a decisión del responsable.

## Evidencia de staging — 12 de octubre de 2026

Se mantuvieron las redes, identidades, variables, secretos y cantidad de réplicas.
Solo se actualizaron imágenes y el timeout HTTP de API/frontend de 60 a 300
segundos, autorizado para que coincida con la duración máxima del stream SSE.
Los scripts de despliegue conservan este timeout para no revertirlo en futuras
actualizaciones. No se creó release ni tag Git.

| Componente | Revisión / ejecución verificada |
| --- | --- |
| API | `sgo-api-staging-00004-xfj` — tráfico 100 % |
| Frontend | `sgo-frontend-staging-00003-x2t` — tráfico 100 % |
| Worker | `sgo-worker-staging-00004-kdp` — Ready |
| Migración | `sgo-migrate-staging-p8xnx` — completada correctamente |
| Smoke SSE | `sgo-verify-notifications-857f530-j7h5w` — exit 0 |

El smoke `Fase2/infrastructure/gcp/smoke/notification-stream.cjs`, ejecutado
temporalmente dentro de la VPC, comprobó a través del frontend real:

- HTTP 401 para acceso anónimo.
- HTTP 200 y `text/event-stream` para dos clientes autenticados.
- Señal `notifications.resync` al conectar.
- Inserción de una fila de historial propia → trigger `NOTIFY` → señal SSE.
- El segundo usuario no recibió el aviso del primero.
- Heartbeats por ambas conexiones, sin transmitir cuerpos ni datos del cliente.

Resultado registrado en Cloud Logging a las `2026-10-12T22:44:36.330796Z`:

```json
{"ok":true,"checks":["anonymous-401","authenticated-SSE","resync","PostgreSQL-NOTIFY","owner-isolation","heartbeat"],"scope":"staging transport smoke"}
```

El smoke creó únicamente clientes y metadata de prueba propios y los eliminó al
terminar. No cambió datos financieros ni escenarios globales de simuladores.
El job temporal se retira tras registrar su resultado; la evidencia sigue en
Cloud Logging. Este smoke comprueba el transporte desplegado: el flujo de decisión
de crédito/worker/Messaging/navegador se verificó integralmente en el entorno local
descartable, no se presenta esta inserción de metadata como una compra real.

Para rollback se conservaron las revisiones anteriores del API
`sgo-api-staging-00002-p8j`, frontend `sgo-frontend-staging-00001-2fs` y la imagen
anterior del worker `backend:sha-aff4dea2cd4538e0a3ebf482dd115ef3d8c7fa6d`.
La migración agrega señales compatibles con el historial anterior; no se borraron
tablas ni filas de negocio para desplegar el incremento.
