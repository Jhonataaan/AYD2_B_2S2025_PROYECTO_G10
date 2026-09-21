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

El arranque correcto muestra `postgres`, `api`, `web`, `nginx` y los seis simuladores como `healthy`; `worker` como `Up`; y `migrate` como `Exited (0)`. Este último estado es correcto: las migraciones terminaron y el proceso se cerró.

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

## Operación

```powershell
# Ver estado
docker compose ps -a

# Ver logs de un servicio
docker compose logs -f api
docker compose logs -f worker
docker compose logs -f web

# Simular la caída y recuperación de PayKlik
docker compose stop payklik
docker compose start payklik

# Detener el proyecto sin borrar PostgreSQL
docker compose down
```

No ejecutar `docker compose down -v` salvo que se quiera borrar completamente la base de datos local.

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
