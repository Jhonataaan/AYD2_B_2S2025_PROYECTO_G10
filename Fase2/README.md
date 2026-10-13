# SGO-Logic — Fase 2

Implementación del Sistema de Gestión de Órdenes omnicanal de MegaStore.

## Levantar el proyecto

Ejecutar desde `Fase2`:

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
$jwtSecret = [Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(64))
(Get-Content .env).Replace('replace-this-with-a-random-secret-of-at-least-64-characters-before-running', $jwtSecret) | Set-Content .env
docker compose up --build -d
docker compose ps -a
```

El arranque correcto muestra `postgres`, `api`, `api-2`, `web`, `nginx` y los seis simuladores como `healthy`; `worker` como `Up`; y `migrate` como `Exited (0)`. Este último estado es correcto: las migraciones terminaron y el proceso se cerró.

## Direcciones

| Recurso            | Dirección                                |
| ------------------ | ---------------------------------------- |
| Aplicación         | <http://localhost:8080>                  |
| Estado del sistema | <http://localhost:8080/system/health>    |
| API liveness       | <http://localhost:8080/api/health/live>  |
| API readiness      | <http://localhost:8080/api/health/ready> |
| Swagger            | <http://localhost:8080/api/docs>         |
| PostgreSQL local   | `127.0.0.1:5432`                         |

Nginx es la entrada HTTP pública. Los puertos internos `3000` de API y web no se exponen directamente.

`api` y `api-2` son dos replicas stateless del mismo backend. Nginx distribuye las peticiones entre ambas, refresca sus IP si Compose recrea un contenedor y deja de utilizar temporalmente una replica que no responde. Esta redundancia se limita al nivel de contenedor dentro del mismo host; no representa alta disponibilidad fisica ante la caida del servidor.

## Operación

```powershell
# Ver estado
docker compose ps -a

# Ver logs de un servicio
docker compose logs -f api
docker compose logs -f worker
docker compose logs -f web
docker compose logs -f api-2

# Simular la caida de una replica de API; Nginx debe continuar respondiendo
docker compose stop api
curl.exe http://localhost:8080/api/health/live
docker compose start api

# Simular la caída y recuperación de PayKlik
docker compose stop payklik
docker compose start payklik

# Detener el proyecto sin borrar PostgreSQL
docker compose down
```

No ejecutar `docker compose down -v` salvo que se quiera borrar completamente la base de datos local.

## Pendientes de despliegue y recuperacion

- La alta disponibilidad fisica requiere varios hosts, una entrada redundante y PostgreSQL en espera; no se simula dentro de este Compose de un solo host.

Compose aplica limites configurables de CPU y memoria a backend, simuladores,
PostgreSQL, web y Nginx. Los valores iniciales estan en `.env.example` y deben
ajustarse con mediciones del host antes de un entorno de carga.

Para repetir la prueba de recuperación de worker, PostgreSQL y readiness de la
API después de levantar el stack:

```powershell
.\scripts\verify-recovery.ps1
```

Para validar rutas directas del frontend y el contrato JSON de errores de API:

```powershell
.\scripts\verify-routing.ps1
```

### Backup y restauracion local

Crear un backup SQL desde cualquier directorio:

```powershell
.\scripts\backup-postgres.ps1
```

El archivo se guarda en `Fase2/backups/`, una ruta ignorada por Git. Para restaurarlo,
se debe indicar el archivo y confirmar explícitamente la operación:

```powershell
.\scripts\restore-postgres.ps1 -BackupPath .\backups\postgres-AAAAmmdd-HHmmss.sql -ConfirmRestore
```

La restauración reemplaza objetos existentes mediante `--clean --if-exists`. Para
una prueba aislada se puede usar otra base vacía pasando `-Database` y `-User`.

## Desarrollo fuera de Docker

Levantar PostgreSQL:

```powershell
docker compose up -d postgres
```

Ejecutar NestJS en una terminal:

```powershell
cd backend
pnpm install
$env:PORT = "3001"
pnpm run start:api:dev
```

Ejecutar Next.js en otra terminal:

```powershell
cd frontend
pnpm install
pnpm dev
```

Next queda en <http://localhost:3000> y reenvía `/api/*` hacia NestJS en el puerto `3001`. El proyecto utiliza pnpm; no deben generarse locks de npm o Yarn.

## Migraciones

Las migraciones están en `backend/libs/database/src/migrations/`. `synchronize` debe permanecer deshabilitado.

Crear una migración desde `Fase2/backend`:

```powershell
pnpm exec typeorm migration:create libs/database/src/migrations/nombre-descriptivo
```

Después se debe:

1. Implementar `up()` y `down()`.
2. Exportar la clase en `migrations/index.ts`.
3. Agregarla a `MODULE_MIGRATIONS`.

No modificar una migración que ya haya sido compartida o ejecutada; se crea una nueva.

## Autenticación local

Crear o verificar las seis cuentas de demostración sin guardar la contraseña en el repositorio:

```powershell
$env:AUTH_SEED_PASSWORD = Read-Host "Contraseña común de demostración" -MaskInput
docker compose --profile tools run --rm -e AUTH_SEED_PASSWORD identity-seed
Remove-Item Env:AUTH_SEED_PASSWORD
```

El comando es idempotente: completa roles o el perfil del cliente que falten, pero no cambia la contraseña de una cuenta existente.

| Correo                     | Rol                 |
| -------------------------- | ------------------- |
| `cliente@megastore.com`    | Cliente             |
| `atencion@megastore.com`   | Atención telefónica |
| `inventario@megastore.com` | Inventario          |
| `logistica@megastore.com`  | Logística           |
| `finanzas@megastore.com`   | Finanzas            |
| `admin@megastore.com`      | Administración      |

El access token se entrega en la respuesta de inicio o renovación. El refresh token solamente viaja en una cookie `HttpOnly`, se rota en cada uso y nunca debe guardarse en el frontend.

### Cargar inventario local para pruebas

Las migraciones crean las ubicaciones y el catálogo de demostración, pero no
inventan saldos iniciales: cada saldo debe proceder de un movimiento auditable
asociado a un usuario. Con la API local levantada y la cuenta de inventario
creada, el entrypoint `inventory-main` dentro de `backend/apps/identity-seed`
carga una entrada de 10 unidades por cada SKU activo en `DC-01` usando el
endpoint normal de movimientos (no escribe directamente en PostgreSQL).

Desde `Fase2/backend`, en PowerShell:

```powershell
$env:AUTH_SEED_PASSWORD = Read-Host "Contraseña de las cuentas de demostración" -MaskInput
$env:INVENTORY_SEED_CONFIRM = "YES"
pnpm run seed:inventory
Remove-Item Env:AUTH_SEED_PASSWORD, Env:INVENTORY_SEED_CONFIRM
```

Opcionalmente se pueden configurar `INVENTORY_SEED_LOCATION_ID` (por defecto
`DC-01`), `INVENTORY_SEED_QUANTITY` (por defecto `10`), `INVENTORY_SEED_USER`
(por defecto `inventario@megastore.com`) y `INVENTORY_SEED_API_URL` (por defecto
`http://localhost:8080/api`). De forma predeterminada solo acepta HTTP local.
Para una carga controlada en staging acepta HTTPS hacia un host Cloud Run cuyo
nombre empiece con `sgo-api-staging-`, siempre que
`INVENTORY_SEED_REMOTE_CONFIRM` coincida exactamente con su origen. En staging,
`INVENTORY_SEED_API_URL` debe ser el origen sin `/api`, porque Cloud Run expone
las rutas directamente; el `/api` local corresponde al proxy Nginx. En ambos
casos exige `INVENTORY_SEED_CONFIRM=YES`. La imagen Docker incluye el
entrypoint `dist/apps/identity-seed/inventory-main.js`; se debe ejecutar como
Job efímero con una cuenta de inventario, nunca con SQL que sobrescriba saldos.
`IDENTITY_SEED_ONLY_ROLE=INVENTORY` limita la seed de cuentas a ese operador.
La clave de idempotencia incluye `INVENTORY_SEED_RUN_ID` (por defecto
`v1`), por lo que repetir la misma ejecución no duplica movimientos. Si se
necesita una nueva carga intencional, primero revisar el inventario y luego
usar un identificador distinto, por ejemplo `v2`; eso agrega otra entrada y
no reemplaza ni borra movimientos anteriores. No usar esta herramienta en
producción.

Para poblar todas las ubicaciones físicas activas (tiendas `STORE` y centros
`DC`) con 100 unidades adicionales por SKU, habilitar la opción explícita de
alcance completo y usar un identificador de ejecución nuevo:

```powershell
$env:AUTH_SEED_PASSWORD = Read-Host "Contraseña de la cuenta de inventario" -MaskInput
$env:INVENTORY_SEED_CONFIRM = "YES"
$env:INVENTORY_SEED_ALL_LOCATIONS = "YES"
$env:INVENTORY_SEED_QUANTITY = "100"
$env:INVENTORY_SEED_RUN_ID = "calificacion-v1"
pnpm run seed:inventory
$seedVariables = @(
  "AUTH_SEED_PASSWORD",
  "INVENTORY_SEED_CONFIRM",
  "INVENTORY_SEED_ALL_LOCATIONS",
  "INVENTORY_SEED_QUANTITY",
  "INVENTORY_SEED_RUN_ID"
)
foreach ($name in $seedVariables) { Remove-Item "Env:$name" }
```

La opción de todas las ubicaciones está deshabilitada por defecto. La seed
descubre los destinos mediante la disponibilidad del primer SKU y carga solo
ubicaciones físicas activas; cada entrada queda registrada por la API y su
clave idempotente incluye SKU y ubicación. La cantidad indicada se suma al
saldo existente; no representa un saldo final ni reemplaza movimientos.

Ejecutar las pruebas e2e del backend contra un PostgreSQL temporal y aislado:

```powershell
docker compose --profile tools run --rm --build backend-tests
docker compose --profile tools rm -f -s postgres-outbox-test
```

`backend-tests` usa exclusivamente el servicio `postgres-outbox-test`, con almacenamiento `tmpfs` efímero y la base `sgo_outbox_test`; no apunta al volumen persistente de desarrollo. La suite aplica las migraciones en esa base descartable y verifica reclamos concurrentes, recuperación tras lease vencido/reinicio, deduplicación, rollback de transacción, reproceso idempotente y ocultamiento de payload sensible. El segundo comando detiene y elimina únicamente el contenedor de pruebas para descartar su base temporal.

## Reglas de implementación

- Cada ticket funcional debe incluir su backend, persistencia, frontend y pruebas aplicables.
- El frontend debe seguir los mockups de `../Fase1/diagramas/fuentes/mockups.pen` y sus exportaciones en `../Fase1/diagramas/exportaciones/mockups/`. Se debe conservar el flujo, la información y las acciones definidas; únicamente se permiten ajustes necesarios para hacerlo responsivo o mejorar su usabilidad sin alterar el alcance funcional.
- La lógica de negocio vive en el módulo propietario, no en controladores ni simuladores.
- Los actores externos se consumen mediante los puertos de `backend/libs/contracts` y adaptadores concretos.
- Un módulo no consulta directamente las tablas privadas de otro módulo.
- Las operaciones repetibles o sensibles deben manejar `Idempotency-Key`.
- Los errores HTTP usan `application/problem+json`.
- No se versionan credenciales, tokens, datos de tarjeta ni otros secretos.
- Antes de entregar deben pasar `pnpm run lint`, `pnpm run test` y `pnpm run build` en el área modificada.

## Evidencia del catálogo de productos (SGO2-4)

El catálogo está integrado de extremo a extremo:

- Persistencia versionada en `backend/libs/database/src/migrations/1789002800000-create-catalog-tables.ts`,
  con categorías, productos, SKUs y precios `NUMERIC(12,2)` más datos semilla.
- API real en `/api/products`, `/api/products/categories` y `/api/products/:id`, con
  búsqueda por nombre/SKU, filtro de categoría, ordenamiento, paginación, SKU y precio.
- El contrato de compra conserva `ProductRef`; el catálogo expone `amountMinor` para
  operaciones exactas sin usar `float` y un valor formateado para la interfaz.
- Interfaz responsive en `/products` y `/products/:productId`, incluyendo skeleton,
  vacío, error recuperable, producto inexistente y botón de carrito con estado de carga.
- El detalle conserva `LocationAvailabilitySlot` como extensión estable para SGO2-8,
  sin inventar cantidades de stock.

Validación realizada en esta entrega:

```powershell
cd backend
pnpm run typecheck
pnpm run lint
pnpm run test

cd ../frontend
pnpm run build
```

## Evidencia de atención telefónica (Paso 4/5)

La atención telefónica usa el mismo carrito persistente del cliente sin
suplantar su sesión:

- `/support/customers` permite buscar clientes de forma paginada por nombre,
  correo, teléfono, identificador, NIT o CUI.
- La acción **Atender cliente** crea un contexto `CALL_CENTER` asociado al
  agente autenticado, cliente atendido y `correlationId`.
- `/support/customers/:customerId/cart` solo opera mediante
  `/api/support/sessions/active/cart/*`; el token siempre pertenece al agente.
- El backend exige una sesión activa, reutiliza `CartUseCases` y registra cada
  consulta o modificación en `support.audit_logs` con actor, subject, canal,
  sesión y correlación.
- La banda fija muestra `Agente`, `Cliente atendido` y `Canal: CALL_CENTER`;
  **Cerrar atención** finaliza el contexto y regresa al buscador.
- Las rutas están protegidas por `JwtAuthGuard` y `RolesGuard`; un cliente
  normal no puede acceder al módulo de soporte.

Validación realizada:

```powershell
cd backend
pnpm run typecheck
pnpm run lint
pnpm run test

cd ../frontend
pnpm run build
```

Resultado: typecheck, lint y build correctos; **12 archivos de pruebas y 51
pruebas aprobadas**.

## Simuladores

PayKlik, LogiExpress, SAT, ERP-Core, POS y Messaging se ejecutan como aplicaciones NestJS y contenedores independientes. Inicialmente exponen `/health`, `/health/live` y `/health/ready`; cada ticket funcional agregará sus endpoints de negocio en la aplicación correspondiente.

API y worker reciben sus direcciones internas mediante las variables `PAYKLIK_BASE_URL`, `LOGIEXPRESS_BASE_URL`, `SAT_BASE_URL`, `ERP_BASE_URL`, `POS_BASE_URL` y `MESSAGING_BASE_URL`.

## Evidencia del simulador PayKlik y su adaptador (SGO2-18)

PayKlik ya expone su API de negocio como proceso y contenedor independientes de la API principal (`simulators/apps/payklik`, con su propio README):

- `POST /payments`, `GET /payments/:id`, `GET /payments/by-idempotency-key/:key` y `POST /payments/:id/refunds`, protegidos con una credencial de demostración (`PAYKLIK_API_KEY`).
- Repetir una `Idempotency-Key` devuelve el mismo pago sin cobrar dos veces; con otro contenido responde `409`. Nunca se acepta ni se guarda PAN, CVV ni el token de pago.
- `GET/PUT /__admin/scenario` y `POST /__admin/reset` controlan los escenarios `SUCCESS`, `REJECTED`, `HTTP_500`, `TIMEOUT_BEFORE_PROCESSING`, `TIMEOUT_AFTER_PROCESSING`, `INTERMITTENT_FAILURE` y `FAIL_FIRST_N`. Con `TIMEOUT_AFTER_PROCESSING` el cliente vence, pero el pago queda consultable por llave.
- Puerto `PaymentProviderPort` (`libs/contracts`) y adaptador `PayklikHttpAdapter` (`libs/payments`) con URL, credencial, timeout de 5 s e idempotencia configurables. Los fallos se traducen a `PaymentProviderError`: `PROVIDER_TIMEOUT` indica resultado desconocido y obliga a consultar por llave antes de reintentar.
- Proxy protegido `ADMIN` en `/api/admin/payklik-simulator/*` y panel en `/admin/simulators/payklik`: salud, escenario, contador de solicitudes, `FAIL_FIRST_N` con N, reinicio con confirmación y listado paginado con detalle sin datos de tarjeta. El navegador nunca llama al simulador.

Variables nuevas (ver `.env.example`): `PAYKLIK_API_KEY`, `PAYKLIK_REQUEST_TIMEOUT_MS`, `PAYKLIK_TIMEOUT_SCENARIO_DELAY_MS` y `PAYKLIK_BASE_LATENCY_MS`.

La prueba de contrato del adaptador corre contra el simulador real y se ejecuta con el resto de las pruebas e2e:

```powershell
docker compose --profile tools run --rm --build backend-tests
docker compose --profile tools rm -f -s postgres-outbox-test
```

Validación realizada: en `simulators`, typecheck, lint y **49 pruebas unitarias más 7 e2e de PayKlik**; en `backend`, typecheck, lint y **220 pruebas**; en `frontend`, lint y build; y las pruebas e2e en Docker (7 de contrato del adaptador contra el simulador real, entre otras).

## Evidencia de pagos de extremo a extremo (SGO2-19)

Los pagos ya se cobran a través del adaptador real de PayKlik (`PaymentProviderPort`) desde el módulo `payments` de la API (`backend/apps/api/src/payments`):

- **Persistencia versionada** en `1789003800000-create-payment-tables.ts`: `payments.payments` (operación) y `payments.payment_attempts` (un id por intento, con la llave estable enviada a PayKlik). Un índice único parcial garantiza un solo cobro vigente por orden aunque lleguen solicitudes distintas al mismo tiempo.
- **API:** `POST /api/orders/:id/payments`, `GET /api/orders/:id/payments`, `GET /api/payments/:id` y `POST /api/payments/:id/refunds` (solo FINANCE y ADMIN). El pago exige `Idempotency-Key`, es exclusivo del cliente dueño de la orden y el monto siempre sale de la orden: una solicitud con `amount`, `cardNumber` o `cvv` se rechaza con `400`.
- **Estados:** `PENDING`, `APPROVED`, `REJECTED`, `UNKNOWN`, `REFUND_PENDING` y `REFUNDED`. Un rechazo del emisor deja la orden pendiente y permite otro intento con otra llave. Un timeout o una falla del proveedor deja el cobro en `UNKNOWN` (nunca `REJECTED`) y bloquea nuevos intentos hasta conocer el resultado; la conciliación pertenece a SGO2-20.
- **Idempotencia:** repetir la llave, recargar la pantalla o enviar dos veces a la vez devuelve el mismo pago y PayKlik registra un solo cobro. Al aprobarse el cobro, la orden pasa a `PAID`; si esa transición falla, la siguiente consulta la corrige.
- **Medios de pago:** el MVP procesa solo tarjeta tokenizada a través de PayKlik, como pide el enunciado. La pantalla muestra transferencia y billetera digital como "No disponible en esta versión" y la API las rechaza con `400` sin llamar a la pasarela.
- **Frontend:** `/orders/:orderId/payment` con selector de medio ficticio, alias de tarjeta de prueba (nunca PAN ni CVV), botón con bloqueo ante doble clic, llave de idempotencia estable en `sessionStorage` y mensajes distintos para aprobado, rechazado, en verificación y pendiente. El detalle de la orden muestra el pago en la pestaña "Pago".
- **Datos sensibles:** el cliente nunca recibe alias, llaves ni identificadores del proveedor; los intentos técnicos solo se devuelven a FINANCE y ADMIN. No se guarda PAN ni CVV en base de datos, y una prueba escanea las tablas de pagos.

Validación realizada: en `backend`, typecheck, lint y **263 pruebas unitarias**; en `frontend`, lint del código nuevo y build; y **22 pruebas e2e en Docker** (8 de pagos contra PostgreSQL y PayKlik reales, 7 de contrato del adaptador, 6 del Outbox y 1 de salud):

```powershell
docker compose --profile tools run --rm --build backend-tests
docker compose --profile tools rm -f -s postgres-outbox-test
```

## Evidencia de contingencia y conciliación de pagos (SGO2-20)

Un cobro que no obtiene respuesta de PayKlik (timeout, HTTP 5xx, red) queda inmovilizado en la cola de contingencia del Outbox y se concilia sin perder la venta ni cobrar dos veces:

- **Cola de contingencia:** al dejar un cobro en `UNKNOWN`, `PaymentsRepository.resolveCharge` encola en la misma transacción el trabajo `payments.charge-reconciliation.v1` (solo `paymentId` y `orderId`, sin datos de tarjeta). La llave de deduplicación es `payment-reconciliation:<paymentId>`: un solo trabajo por cobro.
- **Conciliación** (`libs/payments`, `PaymentReconciliationService`): consulta a PayKlik por la llave estable `payment:<paymentId>`. Si el proveedor ya lo procesó, adopta su resultado (aprobado o rechazado). Si nunca lo procesó, reintenta el cobro con **esa misma llave**, de modo que un timeout, un reintento del worker o una conciliación manual concurrente no generan un segundo cobro.
- **Regla de seguridad:** un fallo del proveedor nunca rechaza el cobro. Sin respuesta queda `STILL_UNKNOWN` y se reintenta con el backoff del Outbox; una respuesta incoherente (monto, moneda u orden distintos) o un error no transitorio queda `NEEDS_REVIEW` y, al agotar los reintentos, pasa a `DEAD_LETTER` para Finanzas.
- **Efecto atómico:** al confirmarse el cobro, en una sola transacción se actualiza el pago y su intento, la orden pasa a `PAID` (con historial y aviso al cliente por Outbox) y se inserta la bitácora `payments.payment_reconciliations` (solo inserciones; sin alias de tarjeta ni llaves). Repetir la conciliación devuelve `ALREADY_RESOLVED` y no duplica nada.
- **Worker** (`apps/worker/src/payments`): `PaymentReconciliationHandler` procesa el trabajo y `PaymentReconciliationSweeper` encola, cada `PAYMENT_RECONCILIATION_SWEEP_INTERVAL_MS`, los cobros `UNKNOWN` sin trabajo y los `PENDING` huérfanos (más de `PAYMENT_PENDING_STALE_SECONDS`, por ejemplo si la API cayó entre el cobro y su registro).
- **API para Finanzas y ADMIN:** `GET /api/finance/payment-reconciliation` (resumen, cobros pendientes con el estado de su trabajo e historial) y `POST /api/finance/payment-reconciliation/:paymentId/reconcile` (consulta inmediata a la pasarela; idempotente).
- **Frontend:** `/finance/payment-reconciliation` con indicadores, tabla de cobros pendientes con el botón «Reconciliar ahora», historial de conciliaciones y actualización automática cada 15 s. La pantalla de pago del cliente consulta cada 5 s mientras el cobro está «En verificación» y muestra el resultado en cuanto el worker lo concilia.

Variables nuevas (ver `.env.example`): `PAYMENT_PENDING_STALE_SECONDS`, `PAYMENT_RECONCILIATION_SWEEP_INTERVAL_MS` y `PAYMENT_RECONCILIATION_SWEEP_BATCH_SIZE`.

Para reproducirlo con el simulador: en `/admin/simulators/payklik` elige `TIMEOUT_AFTER_PROCESSING` (o `TIMEOUT_BEFORE_PROCESSING`), paga una orden y observa el cobro en «En verificación»; con el worker levantado se concilia solo, o Finanzas puede pulsar «Reconciliar ahora».

Validación realizada: en `backend`, typecheck, lint y **307 pruebas unitarias** (servicio de conciliación, handler del worker, barrido y panel); en `frontend`, typecheck, lint y build. Las **29 pruebas e2e en Docker** contra PostgreSQL y PayKlik reales (7 son de esta conciliación, en `backend/apps/api/test/payment-reconciliation.e2e-spec.ts`) pasan con `docker compose --profile tools run --rm --build backend-tests`.

## Evidencia de auditoría fiscal de pagos (SGO2-21)

Finanzas consulta en menos de 1 segundo cada intento de cobro y reembolso, sin datos de tarjeta:

- **Bitácora append-only:** se reutiliza `payments.payment_attempts`, que ya es inmutable en la práctica — ningún código actualiza un intento una vez que sale de `PENDING`/`UNKNOWN` (`PaymentsRepository.resolveCharge/resolveRefund` y `PaymentReconciliationStore.applyResolution` solo lo hacen mientras sigue en ese estado). No se duplica en una tabla paralela; solo se agregaron los índices `idx_payment_attempts_started_at`, `idx_payment_attempts_channel_started` e `idx_payment_attempts_status_started` para responder rápido sobre todos los pagos, no solo por orden.
- **API para Finanzas y ADMIN:** `GET /api/finance/audit/payments`, paginado, con filtros por orden (id o número), canal, tipo (cobro/reembolso), resultado y rango de fechas ISO-8601 con zona horaria explícita. Cada renglón trae orden, canal, fecha, tipo, monto y resultado; nunca el alias de tarjeta, el PAN, el CVV ni las llaves internas del proveedor.
- **Frontend:** `/finance/audit` reemplaza el placeholder por la tabla real con los mismos filtros, paginación y aviso de límite de desplazamiento que el panel de Outbox.

Validación realizada: en `backend`, typecheck, lint y **326 pruebas unitarias** (17 nuevas: DTO de filtros, servicio de auditoría y controlador); en `frontend`, typecheck, lint y build. Las **34 pruebas e2e en Docker** contra PostgreSQL real (5 son de esta auditoría, en `backend/apps/api/test/payment-audit.e2e-spec.ts`) pasan con `docker compose --profile tools run --rm --build backend-tests`.

## Evidencia de la suite de seguridad y resiliencia de pagos (SGO2-22)

Cierra el dominio de pagos: valida con pruebas de caja negra reales (HTTP, PostgreSQL y PayKlik) los controles construidos en SGO2-18 a 21.

- **Escáner PCI reutilizable** (`@sgo/security`): `scanText`/`scanValue` (patrón de PAN + checksum de Luhn, para no marcar UUIDs ni montos como tarjeta) y `scanDatabaseForCardData`, que recorre cualquier esquema de PostgreSQL fila por fila. Se prueba con un canario: un esquema desechable con un PAN y un CVV sembrados a propósito, que el escáner debe detectar; luego confirma que `payments`, `integration` (Outbox) e `identity` completos no tienen ningún dato de tarjeta.
- **`/login`:** contraseña incorrecta y correo inexistente devuelven el mismo mensaje genérico (401, sin revelar si la cuenta existe); tokens ausentes, adulterados o con esquema distinto a `Bearer` se rechazan; reutilizar un refresh token ya rotado no otorga una nueva sesión.
- **`/orders/:orderId/payment`:** un cliente no puede consultar ni pagar la orden de otro (403/404); un payload con monto, PAN o CVV se rechaza sin llamar a la pasarela; doble clic con la misma `Idempotency-Key` nunca cobra dos veces; reutilizar la llave con un payload distinto se rechaza (409); no existe ningún endpoint de callback público que un atacante pueda suplantar; con PayKlik caído el cobro queda en verificación y, tras un "reinicio del worker" simulado (una conciliación abortada a medio camino seguida de otra), se resuelve sin duplicar el cobro en PayKlik.
- **`/finance/payment-reconciliation`, `/finance/audit` y `/admin/*`:** cada ruta financiera y administrativa rechaza con 403 a todo rol no autorizado (incluido FINANCE sobre rutas solo-ADMIN) y con 401 sin token; se verifica también el caso de éxito para el rol correcto.

Variable de entorno nueva: ninguna. Comando nuevo: `pnpm run test:security` (dentro del contenedor de pruebas) corre solo esta suite; el comando de siempre ya la incluye.

Validación realizada: en `backend`, typecheck, lint y **339 pruebas unitarias** (13 nuevas: escáner PCI); las **77 pruebas e2e en Docker** (43 nuevas: autenticación, autorización por rol, seguridad de pagos y escáner PCI contra datos reales) pasan con `docker compose --profile tools run --rm --build backend-tests`.

## Evidencia de evaluación, solicitudes y obligaciones de crédito (SGO3-3)

El crédito propio "Compra ahora, paga en 30 días" ya no usa fakes en memoria: el checkout consume un módulo real (`backend/libs/credit`) que decide con el historial del ERP y persiste cada solicitud sin que la petición espere al ERP.

- **Política versionada y configurable** (`domain/credit-policy.ts`): función pura y determinista. Cada límite (monto máximo, compras mínimas, impagos, pagos tardíos, devoluciones, incidencias, frescura del historial y vigencia) es un parámetro de `CREDIT_*` en `.env.example`; al cambiar uno de negocio se cambia `CREDIT_POLICY_VERSION` y cada decisión persistida guarda con qué versión se tomó.
- **Tres resultados distintos:** `ELIGIBLE`, `INELIGIBLE` (con razón pública: política, historia insuficiente o monto no soportado) e `INDETERMINATE` (ERP caído, datos incoherentes o desactualizados). Un fallo técnico **nunca** se interpreta como rechazo financiero.
- **Historial** (`ErpCreditHistoryReader`): une las compras, pagos y devoluciones del ERP con las incidencias locales de los últimos 180 días, y distingue datos disponibles, sin registros y fuente no disponible. La consulta al ERP ocurre fuera de cualquier transacción.
- **Persistencia** (`1789005000000-create-credit-tables`): `credit.credit_applications` (única por orden y por llave de idempotencia) y `credit.credit_obligations` (una por solicitud). Un trigger impide modificar una decisión terminal y un `CHECK` garantiza que el vencimiento a 30 días solo exista en las aprobadas. No se guarda el historial crudo, solo el resultado de cada regla.
- **Idempotencia:** repetir la llave devuelve el mismo recurso; la misma llave u orden con otro cliente o monto responde `409`. Cinco envíos simultáneos crean una sola solicitud.
- **Evaluación asíncrona:** al crear la solicitud se encola `credit.application.evaluation.v1` en la misma transacción; el worker la decide. Con el ERP caído se reintenta con el backoff del Outbox y solo en el último intento se cierra como rechazada con su razón pública, de modo que el pedido vuelve a poder pagarse con PayKlik.
- **Decisión atómica:** en una sola transacción se actualiza la solicitud, se crea la obligación, el pedido pasa de `CREDIT_PENDING` a `PENDING_FISCAL` (aprobada, con factura y certificación como un pago aprobado) o a `PENDING_PAYMENT` (rechazada), y se encola `credit.application.decided.v1`. Si algo falla, no queda ningún efecto ni evento huérfano.
- **Recuperación:** un barrido del worker crea la solicitud de los pedidos que quedaron en `CREDIT_PENDING` sin ella (por ejemplo, si la API cayó tras confirmar el pedido). Es idempotente por orden.
- **Cliente solo ve lo suyo:** consultar una solicitud ajena responde igual que una inexistente.

Variables nuevas (ver `.env.example`): `CREDIT_POLICY_VERSION`, `CREDIT_MAX_AMOUNT_MINOR`, `CREDIT_MIN_ORDER_COUNT`, `CREDIT_MAX_UNPAID_COUNT`, `CREDIT_MAX_LATE_PAYMENT_RATIO`, `CREDIT_MAX_RETURNED_AMOUNT_RATIO`, `CREDIT_MAX_INCIDENT_COUNT`, `CREDIT_MAX_HISTORY_AGE_HOURS`, `CREDIT_ELIGIBILITY_VALIDITY_SECONDS`, `CREDIT_ORPHAN_ORDER_SECONDS`, `CREDIT_RECOVERY_SWEEP_INTERVAL_MS` y `CREDIT_RECOVERY_BATCH_SIZE`.

Validación realizada: en `backend`, typecheck, lint y **597 pruebas unitarias** (política, normalización, lector de historial, servicios, handler y barrido); las **108 pruebas e2e en Docker** (12 son de crédito, en `backend/apps/api/test/credit-application.e2e-spec.ts`: idempotencia concurrente, decisión atómica, rollback sin evento huérfano, decisión terminal protegida y recuperación) pasan con `docker compose --profile tools run --rm --build backend-tests`.

## Evidencia de pruebas unitarias de la política de crédito (SGO3-12)

Las pruebas unitarias de la política y de la consistencia de las solicitudes se identifican como **UNIT-01..05**. No son una suite aparte: son los casos de `libs/credit` y se reconocen por el prefijo `UNIT-0X` en su nombre, de modo que cada caso se cuenta una sola vez. Corren sin PostgreSQL ni HTTP; solo se simulan los puertos externos (ERP e incidencias) y el reloj.

| ID | Regla que verifica | Dónde |
| --- | --- | --- |
| UNIT-01 | Señales elegibles devuelven decisión `ELIGIBLE`, versión de política y vigencia; la misma entrada produce siempre la misma decisión | `domain/credit-policy.spec.ts` |
| UNIT-02 | Mal comportamiento (impagos, pagos tardíos, devoluciones, incidencias) produce rechazo con la razón pública `POLICY_CRITERIA_NOT_MET`; los límites vienen de la configuración | `domain/credit-policy.spec.ts` |
| UNIT-03 | Sin historial o historial incompleto devuelve un estado distinto del error técnico (`INSUFFICIENT_HISTORY` o `INDETERMINATE`), y un ERP caído, datos incoherentes o desactualizados nunca es un rechazo | `domain/credit-policy.spec.ts` |
| UNIT-04 | Límites, moneda y cambio de importe: un monto sobre el tope o en otra moneda no es soportado, y el mismo historial se revalida con otro importe | `domain/credit-policy.spec.ts` |
| UNIT-05 | Duplicado, transición terminal y vencimiento: la misma llave devuelve el mismo recurso, la llave con otro monto responde conflicto, una solicitud ya decidida no se reevalúa y el vencimiento es exactamente a 30 días (incluido el cruce de mes y de año) | `application/credit-application.service.spec.ts` y `application/credit-decision.service.spec.ts` |

Comando (desde `Fase2/backend`), que además genera el reporte JUnit en `reports/junit-credit.xml`:

```powershell
pnpm run test:unit:credit
```

El CI ya ejecuta estas pruebas dentro de `pnpm run test`, por lo que un caso fallido bloquea el PR.

Adicionalmente, `backend/apps/api/test/credit-erp-eligibility.e2e-spec.ts` verifica la elegibilidad con el **adaptador HTTP real contra el simulador ERP** (cliente elegible, rechazado por política, desconocido, HTTP 500 y timeout), y corre con el resto de las e2e en `docker compose --profile tools run --rm --build backend-tests`.

Validación realizada: en `backend`, typecheck, lint y **71 pruebas unitarias de crédito** (7 archivos); las **115 pruebas e2e en Docker** pasan, 7 de ellas contra el ERP simulado real.
