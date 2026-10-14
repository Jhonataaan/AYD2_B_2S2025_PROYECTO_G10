# Modelo de amenazas del crédito propio (SGO3-14)

> **Alcance:** compra con crédito propio a 30 días, de punta a punta: checkout, consulta de la solicitud, elegibilidad, outbox y notificaciones, simulador ERP y panel interno.
> **Base revisada:** `develop` en `351fdeb` (13/10/2026), por lectura de código. Las corridas de carga del 13/10 (`carga-resultados.md`) y las reproducciones locales de T1.3, T1.4 y T2.4 del 13/10 (`Fase3/security/repro/`, pila aislada `sgo-diag`) aportan la evidencia observada.
> **Responsable:** Javier (202307775). El informe con los casos SEC1 a SEC5 y el estado de cada hallazgo está en [`seguridad-credito-informe.md`](./seguridad-credito-informe.md).
> No incluye identificadores de GCP, URL ni credenciales; donde hace falta se usan `<proyecto>` y `<servicio>`.

Cada afirmación lleva su fuente:

- **(L)**: lectura de código, con `archivo:línea`.
- **(E)**: comportamiento observado en una ejecución.

Las rutas de backend son relativas a `Fase2/backend/`.

## 1. Escala de severidad

| Severidad | Criterio |
| --- | --- |
| **Alta** | Permite obtener crédito, stock o datos personales ajenos, o deja sin servicio una función de negocio, sin más privilegio que una cuenta de cliente. |
| **Media** | Tiene impacto alto pero requiere una condición poco probable (conocer un secreto de otro, acceso a la red interna, cuenta desactivada aún con token), o tiene impacto moderado y es fácil de explotar. |
| **Baja** | Expone información de bajo valor o degrada la operación sin afectar dinero, stock ni datos personales. |

## 2. Activos

| Activo | Dónde vive | Por qué importa |
| --- | --- | --- |
| Decisión de crédito y obligación de pago | `credit.credit_applications`, `credit.credit_obligations` | Cada aprobación financia hasta `CREDIT_MAX_AMOUNT_MINOR` (Q 50,000.00 por orden, `Fase2/.env.example`) sin cobro inmediato. |
| Historial ERP del cliente (compras y pagos) | Esquema `erp_simulator` de PostgreSQL (migración `1789005200000-create-erp-simulator-history`) | Es el único insumo de la política. Quien lo altere decide la elegibilidad. Es información financiera personal. |
| Reglas internas de la decisión | Columna `decision_checks` (`libs/credit/src/infrastructure/credit.store.ts:190`) | Revelarlas facilita ajustar el comportamiento justo por encima del umbral. |
| Datos de entrega (nombre, teléfono, dirección) | `orders.order_deliveries` | Datos personales; se devuelven en el resultado del checkout. |
| Reservas e inventario | `inventory.reservations` | Una reserva mal atribuida produce sobreventa o bloquea stock a otros clientes. |
| Sesión del cliente | JWT de acceso (`JWT_ACCESS_TTL_SECONDS`) | Autoriza todas las operaciones anteriores. |
| Credenciales de BD y de staging | Secret Manager, `compose.yaml`, variables de entorno | Dan acceso directo a los activos anteriores. |

## 3. Actores

| Actor | Capacidad | Interés |
| --- | --- | --- |
| Cliente legítimo | Cuenta `CLIENT`, solo sus recursos | Comprar a crédito y conocer el estado de su solicitud. |
| Cliente malicioso | Cuenta `CLIENT` propia, puede alterar peticiones (cuerpo, cabeceras, ids) | Obtener crédito sin cumplir la política, ver datos de otros, acaparar stock. |
| Anónimo | Sin sesión, acceso a la API pública | Enumerar, sondear, agotar recursos. |
| Personal interno | Roles `CALL_CENTER`, `INVENTORY`, `LOGISTICS`, `FINANCE`, `ADMIN` | Operar; un rol sin necesidad no debe ver decisiones ni controlar simuladores. |
| Componente en la red interna | Proceso con acceso de red a los simuladores o a la BD | Escribir historial ERP o leer datos sin pasar por la API. |
| Operador o desarrollador | Lee logs, repositorio y reportes de pruebas | Puede filtrar datos o secretos de forma accidental. |
| Pruebas automatizadas (E2E, carga) | Escriben fixtures, a veces directamente en BD | Pueden ocultar defectos o dejar datos de prueba en código desplegado. |

## 4. Superficies

| Id | Superficie | Entrada | Protección de borde |
| --- | --- | --- | --- |
| S1 | Checkout de crédito: `POST /checkouts` con `paymentMode: CREDIT_30_DAYS` | Cuerpo `CreateCheckoutDto` y cabecera `Idempotency-Key` | `JwtAuthGuard` y `RolesGuard`, roles `CLIENT`, `CALL_CENTER` y `ADMIN` (`apps/api/src/checkout/checkout.controller.ts:35,43`) |
| S2 | Consulta de la solicitud: `GET /checkouts/orders/:orderId/credit-application` y `POST .../switch-to-payklik` | `orderId` en la ruta | Igual que S1 (`checkout.controller.ts:77-99`) |
| S3 | Elegibilidad: `GET /checkouts/credit-eligibility` | Carrito actual del usuario | Igual que S1 (`checkout.controller.ts:68-75`) |
| S4 | Outbox y notificaciones | Jobs `credit.application.evaluation.v1`, `erp.customer-sale-registration.v1`, `erp.customer-payment-registration.v1`, evento de decisión; historial y SSE en `/account/notifications` | Solo procesos internos escriben jobs; SSE con Bearer |
| S5 | Simulador ERP | `POST /customers/:id/record-sale`, `.../record-payment`, `GET` de historial, `__admin/*` (`Fase2/simulators/apps/erp/src/erp.controller.ts:43-136`) | Solo red: sin puerto publicado en compose; ingress interno con IAM en staging (`Fase3/docs/ci-cd-despliegue.md`) |
| S6 | Panel interno | `/admin/erp-simulator/*` (escenario, reset, importaciones) y `/admin/outbox/*` (detalle y reproceso de jobs) | Rol `ADMIN` (`apps/api/src/admin/erp-simulator/erp-simulator-admin.controller.ts:25-27`; `apps/api/src/admin/outbox/outbox-admin.controller.ts:36`) |

## 5. Amenazas, controles y huecos

Estados:

- **Controlado:** el control existente cubre la amenaza.
- **Hueco:** falta un control y la amenaza está abierta.
- **Mitigado en parte:** hay un control, pero queda riesgo residual.

### S1. Checkout de crédito

| Id | Amenaza | Control existente | Hueco | Severidad | Estado |
| --- | --- | --- | --- | --- | --- |
| T1.1 | Suplantar a otro cliente enviando `customerId` en el cuerpo | El cliente sale del JWT: carrito y elegibilidad con `user.customerId \|\| user.id` (`apps/api/src/checkout/application/checkout.service.ts:117,173`), orden con `user.id` (`:223`), solicitud con `user.id` (`:376`) (L) | `CreateCheckoutDto` es una interfaz (`libs/contracts/src/orders/checkout.contracts.ts:29`), así que el `ValidationPipe` global (`apps/api/src/main.ts:14-20`) no filtra campos extra: se aceptan en silencio y se ignoran | Baja | Controlado |
| T1.2 | Alterar monto, moneda o estado inicial desde el cuerpo | Monto y moneda salen del snapshot del carrito (`checkout.service.ts:125,175,206-207,377`) y el estado inicial es fijo (`:209-210`) (L) | Igual que T1.1: no hay rechazo explícito del campo extra | Baja | Controlado |
| T1.3 | **Usar un `reservationId` ajeno o inventado** | Ninguno: el checkout acepta `dto.reservationId` y, si viene, no reserva (`checkout.service.ts:133-147`) | `orders.reservation_id` es `VARCHAR(128)` sin FK (`libs/database/src/migrations/1789003400000-create-order-tables.ts:14`). `consume()` del adaptador no verifica dueño (`apps/api/src/reservations/infrastructure/adapters/inventory-reservation.adapter.ts:58-60`), y su error se descarta (`checkout.service.ts:357-361`). Un id inventado crea la orden **sin reservar stock** (sobreventa); uno ajeno **consume la reserva de otro cliente** (L). **Reproducido (E):** con un SKU de 2 unidades se crearon 4 órdenes (3 PayKlik y 1 de crédito) con reservas inventadas, sin cambiar `reserved` (0) ni el disponible (2), y después otro cliente reservó las 2 unidades. Una de esas órdenes se pagó y quedó `CONFIRMED` sin ninguna unidad reservada. Con la reserva de otro cliente, el checkout del atacante (`201` PayKlik, `202` crédito) la deja `CONSUMED` antes de que su dueño compre: este ya no puede liberarla (`409`) y su propia orden comparte la reserva. Además, el checkout acepta una reserva propia ya `RELEASED` (`202` crédito, `201` PayKlik) y la orden queda apuntando a ella sin reservar nada (`t13-released-reservation.mjs`) **Corregido (14/10):** la reserva del cuerpo debe existir, ser del usuario y estar `ACTIVE` y vigente, o el checkout responde `409`; `consume()` corre antes del `commit` y su fallo revierte la orden (`checkout.service.ts:181-183,387-391,634-657`). Las 5 variantes pasan a NO REPRODUCIDO (E). Riesgo residual: dos checkouts simultáneos del mismo dueño con su misma reserva podrían compartirla, porque `consume()` es idempotente sobre `CONSUMED`; y no se comprueba que la reserva cubra los ítems del carrito | **Alta** | Corregido |
| T1.4 | **Reutilizar la `Idempotency-Key` de otro cliente** para obtener su resultado | Unicidad global de la llave (`1789003400000-create-order-tables.ts:29`) | La búsqueda es solo por llave, sin filtrar por cliente (`checkout.service.ts:110-113,497-503`; también en la rama de colisión, `:343-347`). Devuelve la orden, la entrega con nombre, teléfono y dirección, y la solicitud de crédito ajenas (`:513-560`). Tampoco compara el payload: la misma llave con otro cuerpo devuelve el resultado anterior sin `409`. Atenuante: la llave del frontend es `idem-<Date.now()>-<7 caracteres de Math.random>` (`Fase2/frontend/app/checkout/review/page.tsx:46-49`), no adivinable a ciegas aunque tampoco criptográfica (L). **Reproducido (E):** otro cliente que envía esa llave recibe `201`/`202` con la orden de la víctima (`customerId` incluido), su entrega completa y, en crédito, su solicitud (`PENDING_EVALUATION`); no se crea orden propia. El mismo cliente con la misma llave y otro modo de pago, cantidad y entrega recibe `201` con la orden original **Corregido (14/10):** la orden de otro cliente responde `409` sin datos; el mismo cliente con otra modalidad, canal, entrega o reserva, `409`; la misma solicitud, la respuesta original (`checkout.service.ts:81-118,569-581`). Los 3 casos pasan a NO REPRODUCIDO (E). Límite: el carrito ya se vació, así que una diferencia solo de cantidades no se detecta | **Media** (impacto alto, probabilidad baja) | Corregido |
| T1.5 | Acaparar stock con intentos de crédito rechazados | Ninguno | El checkout reserva (`checkout.service.ts:136`) **antes** de evaluar la elegibilidad (`:171`). Un `400` por inelegibilidad deja la reserva `ACTIVE` hasta el TTL de 900 s (`:138`). Un cliente inelegible puede repetir el intento y bloquear unidades (L, E en carga) | **Media** | Hueco |
| T1.6 | Error de BD filtrado en los logs | El error ya no se oculta con un `catch {}` vacío | `logger.error` vuelca `err.message` tal cual (`checkout.service.ts:383-386`); un error de PostgreSQL incluye nombres de restricciones y valores de clave (L) **Corregido (14/10):** se registra solo el código o el nombre del error y el `correlationId` (`checkout.service.ts:434-441`) | Baja | Corregido |
| T1.7 | Doble envío que crea dos órdenes u obligaciones | Llave única en la orden y colisión `23505` resuelta (`checkout.service.ts:343-347`); solicitud única por orden y por llave con huella del comando (`libs/credit/src/application/credit-application.service.ts:23-56,96-112`) (L) | — | — | Controlado |
| T1.8 | Doble envío simultáneo del pago con la misma llave (H-07) | Índices únicos por llave y por pago activo de la orden; `replay` con huella (`apps/api/src/payments/application/payments.service.ts`) (L) | Antes, la segunda petición podía leer antes de que la primera confirmara y recibir `409` en vez del mismo resultado (1 de 200 pares, E), sin doble cobro. **Corregido:** el pago activo de la misma llave se devuelve como `replay` y el `catch` de `ActivePaymentExistsError` vuelve a buscar por llave (`:110-117,149-155`); después, 0 de 600 pares con `409` (E, `h07-payment-race.mjs`) | Baja | Corregido |
| T1.9 | Cuerpo enorme para forzar errores internos (H-20) | Límite de 100 KB del parser JSON | El filtro global `ProblemDetailsFilter` convierte el `PayloadTooLargeError` en `500` y lo registra como error del servidor (`libs/platform/src/errors/problem-details.filter.ts:21-24`). Reproducido (E, `h20-payload-too-large.mjs`): 200 KB → `500`; un JSON malformado sí da `400` | Baja | Hueco (reproducido) |

### S2. Consulta de la solicitud de crédito

| Id | Amenaza | Control existente | Hueco | Severidad | Estado |
| --- | --- | --- | --- | --- | --- |
| T2.1 | Consultar la solicitud de una orden ajena | Dueño o personal (`CALL_CENTER`, `ADMIN`); si no, `403` (`checkout.service.ts:445-455`). Además, la capa de crédito responde `null` ante un recurso ajeno sin revelar si existe (`credit-application.service.ts:74-81`) (L) | — | — | Controlado |
| T2.2 | Pasar a PayKlik la orden de otro cliente | La misma verificación de propiedad (`checkout.service.ts:471-481`) y solo desde `CREDIT_PENDING` (`:483-487`) (L) | — | — | Controlado |
| T2.3 | El dueño no puede consultar su propia solicitud (disponibilidad) | — | La solicitud se guarda con `users.id` (`checkout.service.ts:376`), pero la consulta compara con `user.customerId \|\| user.id` (`:457-458`). Para un cliente con perfil devuelve `null` siempre (L, E en la sonda del 12/10)  **Corregido (14/10, ADR-028):** ya autorizado, se busca con el `users.id` del dueño de la orden; `200` con la solicitud a su dueño y `403` a otro cliente (E, `h02-credit-decision.mjs`) | Media (funcional, no de confidencialidad) | Corregido |
| T2.4 | `orderId` con formato inválido provoca un `500` | — | La ruta no valida el formato antes de consultar (`checkout.controller.ts:79-80`; `checkout.service.ts:440`) (L). **Reproducido (E):** `GET .../credit-application` y `POST .../switch-to-payklik` con `no-es-un-uuid`, y con un id de 300 caracteres, responden `500` (3 de 3); un UUID inexistente responde `404`, y `GET /orders/no-es-un-uuid` también `404`: el módulo de órdenes sí lo controla. **Corregido (14/10):** `ParseUUIDPipe` en ambas rutas (`checkout.controller.ts:81,90`); `400` en 3 de 3 (E) | Baja | Corregido |
| T2.5 | Enumerar órdenes por id | Los ids son UUID v4 (`checkout.service.ts:202`), así que no son secuenciales (L) | — | — | Controlado |

### S3. Elegibilidad

| Id | Amenaza | Control existente | Hueco | Severidad | Estado |
| --- | --- | --- | --- | --- | --- |
| T3.1 | **Fabricar historial** para volverse elegible | Política v1.1: exige compras **y** al menos `minOrderCount` pagos realizados (`libs/credit/src/domain/credit-policy.ts:181-193`) (L) | Bastan 2 compras pagadas de cualquier monto para financiar hasta Q 50,000.00 por orden. No hay tope por cliente: ni de solicitudes abiertas, ni de obligaciones vigentes, ni de monto acumulado. La unicidad es solo por orden y por llave (`libs/database/src/migrations/1789005000000-create-credit-tables.ts:30-32,66-67`) (L) | **Alta** | Mitigado en parte |
| T3.2 | **La decisión usa otro cliente que la elegibilidad** (integridad) | — | La elegibilidad y la venta al ERP usan `customers.id` (`checkout.service.ts:117,323`). El pago al ERP traduce a `customers.id` (`libs/payments/src/erp-payment-outbox.ts:20-25`). Pero el worker decide con `application.customerId`, que es `users.id` (`libs/credit/src/application/credit-decision.service.ts:62`): consulta el historial de otro identificador. Resultado: todo cliente con perfil queda `REJECTED / INSUFFICIENT_HISTORY` (E: 44 de 44, 18 de 18, 14 de 14 y 9 de 9 en las corridas del 13/10). Los E2E de compra siembran historial bajo **ambos** ids (`Fase2/E2E/tests/fixtures-setup.js:148-171`), lo que **enmascara** el defecto  **Corregido (14/10, ADR-028):** la decisión consulta el ERP con la clave del perfil (`customers.id`, o `users.id` sin perfil) que carga `CreditStore.findById`, y el contador de incidencias acepta ambos ids, así que la regla de incidencias también se aplica en la elegibilidad del checkout (E, `h02-credit-decision.mjs`; `verify` C12b OK) | **Alta** | Corregido |
| T3.3 | Usar la elegibilidad como oráculo | Solo evalúa al usuario de la sesión (`checkout.service.ts:415`) y devuelve códigos públicos de una lista cerrada (`libs/contracts/src/credit/credit-eligibility.contracts.ts:19-25`) (L) | `INSUFFICIENT_HISTORY` (`credit-policy.ts:174,190`) revela al propio cliente que tiene menos de 2 compras o de 2 pagos, lo que le dice cuánto le falta para el umbral | Baja | Mitigado en parte |
| T3.4 | Agotar el ERP con consultas de elegibilidad | Timeout del adaptador ERP | La API no tiene limitación de tasa (no hay `Throttler` en `apps/api/src`): cada consulta llega al ERP (L) | Media | Hueco |
| T3.5 | ERP caído o lento que bloquea la compra | `INDETERMINATE` responde `400` con un mensaje que ofrece PayKlik (`checkout.service.ts:190-194`) (L) | — | — | Controlado |
| T3.6 | **La decisión cuenta como impaga la compra que evalúa** (H-21, integridad) | — | La venta al ERP se encola en el checkout, y el simulador calcula `unpaidCount = compras − pagos` sin vencimiento (`Fase2/simulators/apps/erp/src/erp.service.ts:570-573`). Si el worker entrega la venta antes de evaluar, `NO_UNPAID_PAYMENTS` falla. E: en el perfil reducido LOAD-02, 3 de 5 solicitudes `REJECTED` solo por esa regla y 2 `APPROVED` según el orden de los jobs  **Corregido (14/10):** el simulador ERP cuenta como impaga solo la venta vencida (venta + `ERP_CREDIT_TERM_DAYS`, 30 por defecto) y sin pago (`erp-history.store.ts`, `erp.service.ts`). E: en el perfil reducido LOAD-02, 44 de 44 `APPROVED` en 3 corridas; un cliente con una venta vencida sin pago sigue `INELIGIBLE` (`h21-moroso-fixture.mjs`) | **Alta** | Corregido |

### S4. Outbox y notificaciones

| Id | Amenaza | Control existente | Hueco | Severidad | Estado |
| --- | --- | --- | --- | --- | --- |
| T4.1 | Job con payload manipulado o con campos extra | Validación estricta: el pago ERP exige exactamente 3 claves coherentes con el agregado (`apps/worker/src/erp-sale/erp-payment-registration.handler.ts:42-58`), y el evento de decisión solo admite códigos públicos de la lista (`apps/worker/src/notifications/credit-decision.payload.ts:48`) (L) | — | — | Controlado |
| T4.2 | Pago y venta duplicados en el ERP | Llave de deduplicación por orden `erp-payment-registration:<orderId>` (`libs/contracts/src/erp/erp-sale.contracts.ts:39-41`); el ERP exige la `Idempotency-Key` exacta `erp-payment:<orderId>:<customerId>` (`Fase2/simulators/apps/erp/src/erp.service.ts:663-666`) (L) | — | — | Controlado |
| T4.3 | Reintentos indefinidos de un pago cuya venta nunca llega | Paso a `DEAD_LETTER` por el dispatcher | Un `404` del ERP en `record-payment` se trata como `UNAVAILABLE` y se reintenta (`apps/worker/src/erp-sale/erp-sale-http.adapter.ts:74-75`) (L) | Baja | Mitigado en parte |
| T4.4 | Filtrar historial, reglas o destinatarios en el panel de outbox | Proyección con lista blanca por tipo y versión; los jobs ERP y de evaluación no se proyectan, y el evento de decisión solo muestra `applicationId`, `orderId`, `decision` y `occurredAt` (`libs/outbox/src/application/outbox-payload-projection.ts:122-181`; `Fase3/docs/implementacion-notificaciones-credito.md`) (L) | — | — | Controlado |
| T4.5 | Notificar a un destinatario elegido por el atacante | El destinatario sale de la solicitud persistida, no del evento ni del navegador; las variables del mensaje solo llevan solicitud, decisión y mensaje público (`implementacion-notificaciones-credito.md`, pasos 4 a 6) (L) | La notificación hereda el defecto T3.2: se envía `CREDIT_REJECTED` al cliente | Baja | Controlado |
| T4.6 | SSE que avisa a otro usuario | El stream exige Bearer y solo avisa al dueño de la fila (QA-06, `matriz-trazabilidad-y-escenarios-qa.md`) (L) | — | — | Controlado |

### S5. Simulador ERP

| Id | Amenaza | Control existente | Hueco | Severidad | Estado |
| --- | --- | --- | --- | --- | --- |
| T5.1 | **Escribir historial directamente** (`record-sale`, `record-payment`, `__admin/*`) desde la red interna | En compose, `erp` no publica puerto (`Fase2/compose.yaml`, servicio `erp`); en staging, ingress interno con IAM/OIDC (`Fase3/docs/ci-cd-despliegue.md`, sección 4) (L) | Los endpoints no autentican al llamante (`erp.controller.ts:43-136`): la red es el único control. Un proceso comprometido en esa red fabrica elegibilidad | Media | Mitigado en parte |
| T5.2 | Privilegio excesivo del ERP sobre la BD | En staging, usuario SQL exclusivo con `USAGE` y `SELECT`/`INSERT` sobre su esquema (`Fase3/docs/ci-cd-contrato-variables.md`) (L) | En compose local, el ERP usa el usuario principal de la base (`ERP_DB_USER: ${DB_USER:-sgo}`) | Baja (solo local) | Mitigado en parte |
| T5.3 | Datos de prueba en código desplegado | — | Hay un UUID real de una base local con historial fijo dentro de `erp.service.ts:214-239`; el simulador se despliega a staging. Los E2E además usan UUID fijos y la contraseña por defecto de la seed (`Fase2/E2E/tests/credentials.js`) (L) | Baja | Hueco |
| T5.4 | Payload inválido o respuesta ERP incoherente | El simulador valida el número exacto de claves y los tipos (`erp.service.ts:677-691`). El lector de historial descarta respuestas incoherentes (`libs/credit/src/application/erp-credit-history.reader.ts:97,147-151`), y el adaptador de ventas y pagos compara el `customerId` de la respuesta (`erp-sale-http.adapter.ts`) (L) | — | — | Controlado |

### S6. Panel interno

| Id | Amenaza | Control existente | Hueco | Severidad | Estado |
| --- | --- | --- | --- | --- | --- |
| T6.1 | Un rol sin necesidad cambia el escenario del ERP o reprocesa jobs | Rol `ADMIN` en `/admin/erp-simulator/*` y `/admin/outbox/*` (ver S6) (L) | Cambiar el escenario en staging afecta a la elegibilidad de **todos** los clientes; no hay registro de auditoría del cambio | Baja | Mitigado en parte |
| T6.2 | Sesión de un usuario desactivado | Firma y expiración del JWT | El guard solo verifica el token (`apps/api/src/auth/guards/jwt-auth.guard.ts:25`): un usuario desactivado conserva acceso hasta que expire (`JWT_ACCESS_TTL_SECONDS`, 900 s) (L) | Media | Hueco |
| T6.3 | Credenciales de staging cortas y conocidas en una API pública | Entrega fuera del repositorio | Las credenciales de prueba de staging son cortas y las conoce todo el equipo. Además, `Fase3/docs/recuperacion-staging.md` versiona identificadores de `<proyecto>` y nombres de `<servicio>` (L) | Media | Hueco |

## 6. Resumen de huecos por severidad

Corregidos el 14/10/2026 (fuera de esta tabla): T1.3, T1.4, T1.6, T1.8, T2.3, T2.4, T3.2 y T3.6.

| Severidad | Huecos |
| --- | --- |
| Alta | T3.1 crédito sin tope por cliente |
| Media | T1.5 reserva retenida tras un rechazo; T3.4 sin limitación de tasa; T5.1 ERP sin autenticación propia; T6.2 token vigente tras desactivar; T6.3 credenciales e identificadores de staging |
| Baja | T1.1 y T1.2 campos extra aceptados en silencio; T1.9 cuerpo enorme responde `500`; T3.3 código público revelador; T4.3 reintentos del pago; T5.2 usuario de BD local; T5.3 datos de prueba en el simulador; T6.1 cambio de escenario sin auditoría |

La verificación de cada amenaza (casos SEC1 a SEC5), la reproducción de los huecos y su responsable están en [`seguridad-credito-informe.md`](./seguridad-credito-informe.md).
