# Informe de seguridad del crédito propio (SGO3-14) — PRELIMINAR

> **Estado del informe:** preliminar. Las correcciones se registran aquí a medida que se aplican, con su evidencia de cierre (sección 4.4).
> **Base revisada:** `develop` en `351fdeb` (13/10/2026). Modelo de amenazas: [`seguridad-credito-amenazas.md`](./seguridad-credito-amenazas.md) (los identificadores `T…` remiten a él). Reproducciones: [`../security/repro/`](../security/repro/README.md).
> **Responsable del informe:** Javier (202307775). Sin identificadores de GCP, URL ni credenciales.

## 1. Cómo leer este informe

- **(L) leído:** conclusión por lectura de código, con `archivo:línea`.
- **(E) observado:** comportamiento medido en una ejecución, con la corrida o el script que lo produjo. Las ejecuciones son locales, sobre la pila aislada `sgo-diag` de `Fase2/compose.yaml`.
- **Impacto** (qué se pierde si ocurre) y **probabilidad** (qué tan fácil es que ocurra) se califican por separado: Alto, Medio o Bajo. La **severidad** las combina con la escala del modelo de amenazas (sección 1).
- **Estado:** Abierto, Corregido (con la evidencia del cierre) o Aceptado (decisión documentada de no corregir en esta fase).

Rutas de backend relativas a `Fase2/backend/`. Responsables por módulo: **Daniel Estuardo** (checkout), **Edison** (pagos y crédito), **Jhonatan** (ERP y despliegue).

## 2. Resumen

| Severidad | Abiertos | Corregidos |
| --- | --- | --- |
| Alta | 1 (H-03) | 3 (H-01, H-02, H-21) |
| Media | 6 (H-05, H-06, H-08, H-09, H-10, H-22) | 1 (H-04) |
| Baja | 15 (H-13 a H-20, H-23 a H-29) | 5 (C-01, C-02, H-07, H-11, H-12) |

Los hallazgos Altos son de integridad del negocio, no de exposición de datos:

- **H-01** (corregido): el checkout aceptaba cualquier `reservationId`, lo que permite vender stock no reservado y consumir la reserva de otro cliente.
- **H-02** (corregido): la decisión de crédito consultaba el historial con un identificador distinto del que usa el ERP, y todo cliente con perfil quedaba rechazado.
- **H-03:** no hay tope de crédito por cliente.
- **H-21** (corregido; encontrado al corregir H-02): la decisión contaba como impaga la propia compra a crédito que estaba evaluando, así que buena parte de los clientes que cumplen la política quedaba rechazada.

El hallazgo de privacidad más grave es **H-04**: una llave de idempotencia ajena devuelve nombre, teléfono y dirección de otro cliente.

## 3. Casos de seguridad SEC1 a SEC5

Resultado: **Cumple**, **No cumple** o **Pendiente** (aún sin ejecución). Las pruebas que hoy cumplen se agregan a la suite de CI `apps/api/test/security/credit-security.e2e-spec.ts`; las que no cumplen se demuestran con los scripts de `Fase3/security/repro/`, fuera de la suite.

| Caso | Prueba | Esperado | Observado | Fuente | Resultado | Hallazgo |
| --- | --- | --- | --- | --- | --- | --- |
| **SEC1** acceso cruzado | Cliente A consulta la solicitud de crédito de la orden de B | `403` sin datos | `403` si no es dueño ni personal (`apps/api/src/checkout/application/checkout.service.ts:445-455`); la capa de crédito responde `null` ante un recurso ajeno (`libs/credit/src/application/credit-application.service.ts:74-81`) | L | Cumple (pendiente de E en la suite) | — |
| | Cliente A pasa a PayKlik la orden de B | `403` | `403` (`checkout.service.ts:471-481`) | L | Cumple (pendiente de E en la suite) | — |
| | Cliente A usa en su checkout la reserva de B | `409`; la reserva de B intacta | Antes: `201` (PayKlik) y `202` (crédito), y la reserva de B quedaba `CONSUMED`. Después: `409` en ambos modos; la reserva de B sigue `ACTIVE` y ninguna orden la usa | E (`t13-reservation-id.mjs`; suite `credit-security.e2e-spec.ts`) | Cumple (corregido) | H-01 |
| | El dueño consulta su propia solicitud | `200` con la solicitud | Antes: `200` con cuerpo vacío (`null`) para todo cliente con perfil. Después: `200` con la solicitud; otro cliente, `403` | E (`h02-credit-decision.mjs`; suite `credit-security.e2e-spec.ts`) | Cumple (corregido) | H-02 |
| **SEC2** sesión y rol | Sin token en las rutas de crédito y del panel | `401` | `JwtAuthGuard` en `checkout.controller.ts:35` y en los controladores de `admin/*` | L | Cumple (pendiente de E en la suite) | — |
| | Rol distinto de `ADMIN` en `/admin/erp-simulator/*` | `403` | `@Roles('ADMIN')` (`apps/api/src/admin/erp-simulator/erp-simulator-admin.controller.ts:25-27`); `/admin/outbox` y `/admin/payklik-simulator` ya probados en `authorization-security.e2e-spec.ts` | L; E para outbox y PayKlik (CI) | Cumple (ERP pendiente de E) | — |
| | Decisiones internas (`decision_checks`) en respuestas públicas | No aparecen | `toResult` no las incluye (`credit-application.service.ts:114-136`); el panel de outbox no proyecta jobs de evaluación ni ERP (`libs/outbox/src/application/outbox-payload-projection.ts:122-181`) | L | Cumple | — |
| **SEC3** manipulación del cuerpo | `customerId`, monto, moneda o estado en el cuerpo del checkout | Se ignoran; la orden usa el JWT y el carrito | El cliente sale del JWT (`checkout.service.ts:117,223,376`), el monto del snapshot (`:175,206-207,377`) y el estado es fijo (`:209-210`). Los campos extra se aceptan en silencio porque el DTO es una interfaz (`libs/contracts/src/orders/checkout.contracts.ts:29`) | L | Cumple (pendiente de E en la suite) | H-16 |
| | `reservationId` inventado en el cuerpo | `409`; sin orden | Antes: 4 órdenes sin reservar stock sobre un SKU de 2 unidades. Después: `409` y 0 órdenes; `reserved` 0→0 | E (`t13-reservation-id.mjs`; suite) | Cumple (corregido) | H-01 |
| | `reservationId` propio ya `RELEASED` | `409`; sin orden | Antes: `202`/`201` con la orden apuntando a la reserva liberada. Después: `409` en ambos modos, sin orden | E (`t13-released-reservation.mjs`; suite) | Cumple (corregido) | H-01 |
| **SEC4** idempotencia | Llave de idempotencia de otro cliente en el checkout | `409` sin datos | Antes: `201`/`202` con la orden, el `customerId`, la entrega y la solicitud de crédito de la víctima. Después: `409` sin datos de la orden ajena, con PayKlik y con crédito | E (`t14-idempotency-key.mjs`; suite) | Cumple (corregido) | H-04 |
| | Misma llave, mismo cliente, otro payload | `409` | Antes: `201` con la orden original. Después: `409`; la misma solicitud sigue devolviendo la orden original | E (`t14-idempotency-key.mjs`; suite) | Cumple (corregido) | H-04 |
| | Misma llave de solicitud de crédito con otra huella | `409` | `replay` compara la huella y responde `409` (`credit-application.service.ts:83-93,96-112`) | L | Cumple | — |
| | Dos pagos concurrentes con la misma llave | Un cobro; la segunda recibe el mismo resultado | Antes: un cobro, pero la segunda podía recibir `409` (1 de 200 pares). Después de la corrección: 0 de 600 pares con `409`, un cobro por orden | E (`h07-payment-race.mjs`) | Cumple (corregido) | H-07 |
| **SEC5** entradas inválidas | `orderId` con formato inválido en las rutas de crédito | `400` o `404` | Antes: `500` en 3 de 3 rutas. Después: `400` en 3 de 3 | E (`t24-invalid-order-id.mjs`; suite) | Cumple (corregido) | H-11 |
| | Cuerpo de más de 100 KB | `413` controlado | `500`: el filtro global de errores convierte el `PayloadTooLargeError` en error interno. Un JSON malformado sí responde `400` | E (`h20-payload-too-large.mjs`) | **No cumple** | H-20 |
| | Respuesta del ERP incoherente o inválida | Se descarta; la elegibilidad queda `INDETERMINATE` | El lector exige `customerId` coherente y descarta lo demás (`libs/credit/src/application/erp-credit-history.reader.ts:97,147-151`); el checkout responde `400` con alternativa PayKlik (`checkout.service.ts:190-194`) | L (pruebas unitarias del lector) | Cumple | — |
| | Job de pago ERP con claves extra o incoherentes | `INVALID_JOB_PAYLOAD` | Exactamente 3 claves coherentes con el agregado (`apps/worker/src/erp-sale/erp-payment-registration.handler.ts:42-58`) | L | Cumple | — |

## 4. Hallazgos

### 4.1 Evidencia de los hallazgos reproducidos (E)

Corridas del 13/10/2026 sobre `sgo-diag`, con datos creados y limpiados por cada script (limpieza con código 0 y saldos coherentes). Los datos personales de la víctima son ficticios y se imprimen enmascarados.

| Script | Caso | Resultado |
| --- | --- | --- |
| `t13-reservation-id.mjs` | T1.3a `reservationId` inventado | **REPRODUCIDO.** 4 órdenes (`202` crédito, 3 × `201` PayKlik) sobre un SKU de 2 unidades; `reserved` 0→0, disponible 2→2; después otro cliente reservó 2 unidades (`201`). Una orden pagada pasó a `CONFIRMED` con `reserved` en 0. |
| | T1.3b reserva ajena, PayKlik | **REPRODUCIDO.** Checkout ajeno `201`; reserva de la víctima `CONSUMED` antes de su compra; liberarla `409`; 2 órdenes comparten la reserva. |
| | T1.3b reserva ajena, crédito | **REPRODUCIDO.** Checkout ajeno `202`; mismo efecto que con PayKlik. |
| `t13-released-reservation.mjs` | T1.3 reserva `RELEASED` | **REPRODUCIDO** con crédito (`202`, `CREDIT_PENDING`) y con PayKlik (`201`, `PENDING_PAYMENT`): la orden apunta a una reserva que sigue `RELEASED` y `reserved` no cambia (0→0). |
| `t14-idempotency-key.mjs` | Llave ajena, PayKlik | **REPRODUCIDO.** `201` con la orden y la entrega de la víctima (nombre, teléfono, dirección). |
| | Llave ajena, crédito | **REPRODUCIDO.** `202` con la orden, la entrega y la solicitud de crédito (`PENDING_EVALUATION`) de la víctima. |
| | Misma llave, otro payload | **REPRODUCIDO.** `201` con la orden original en vez de `409`. |
| `t24-invalid-order-id.mjs` | `orderId` inválido | **REPRODUCIDO.** `500` en `GET .../credit-application` y `POST .../switch-to-payklik` con `no-es-un-uuid` y con 300 caracteres. |

### 4.2 Tabla de hallazgos

| Id | Hallazgo (modelo) | Fuente | Impacto | Probabilidad | Severidad | Archivo | Responsable | Estado |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **H-01** | El checkout acepta un `reservationId` inventado, ajeno o `RELEASED`: crea la orden sin reservar stock (sobreventa) o consume la reserva de otro cliente (T1.3) | L y E | Alto | Alta (solo requiere una cuenta de cliente) | **Alta** | `checkout.service.ts:133-147,356-362`; `apps/api/src/reservations/infrastructure/adapters/inventory-reservation.adapter.ts:58-60`; `libs/database/src/migrations/1789003400000-create-order-tables.ts:14` | Daniel Estuardo | **Corregido** (sección 4.4) |
| **H-02** | La decisión de crédito consulta el ERP con `users.id`, mientras la elegibilidad y el ERP usan `customers.id`: todo cliente con perfil queda `REJECTED / INSUFFICIENT_HISTORY`, y su dueño no puede consultar la solicitud. Los E2E de compra lo **enmascaran** al sembrar el historial bajo ambos ids (T3.2, T2.3) | L y E | Alto (el crédito no funciona) | Alta (afecta a todos) | **Alta** | `libs/credit/src/application/credit-decision.service.ts:62`; `checkout.service.ts:117,323,376,457-458`; `Fase2/E2E/tests/fixtures-setup.js:148-171` | Edison (crédito) y Daniel Estuardo (checkout) | **Corregido** (sección 4.4; ADR-028) |
| **H-03** | Historial auto-fabricable **mitigado en parte** (v1.1 exige pagos), pero bastan 2 compras pagadas de cualquier monto para financiar hasta Q 50,000.00 por orden, sin tope por cliente (solicitudes, obligaciones ni monto acumulado) (T3.1) | L | Alto | Media | **Alta** | `libs/credit/src/domain/credit-policy.ts:181-193`; `libs/database/src/migrations/1789005000000-create-credit-tables.ts:30-32,66-67` | Edison | Abierto (decisión: documentar; no se cambian umbrales en esta fase) |
| **H-04** | La idempotencia del checkout busca solo por llave: una llave ajena devuelve la orden, la entrega con datos personales y la solicitud de crédito de otro cliente; otro payload con la misma llave no da `409` (T1.4) | L y E | Alto (datos personales) | Baja (hay que conocer la llave de otro) | **Media** | `checkout.service.ts:110-113,343-347,497-560` (antes) | Daniel Estuardo | **Corregido** (sección 4.4) |
| **H-05** | Un crédito rechazado deja su reserva `ACTIVE` hasta el TTL (900 s): un cliente inelegible puede bloquear stock repitiendo el intento (T1.5) | L y E (corridas de carga) | Medio | Media | **Media** | `checkout.service.ts:136` frente a `:171` | Daniel Estuardo | Abierto |
| **H-06** | El access token sigue válido hasta 900 s tras desactivar a un usuario: el guard solo verifica firma y expiración (T6.2) | L | Medio | Baja | **Media** | `apps/api/src/auth/guards/jwt-auth.guard.ts:25`; `JWT_ACCESS_TTL_SECONDS` (`Fase2/compose.yaml:14`) | Equipo (autenticación) | Abierto (decisión: documentar) |
| **H-07** | Carrera en `createPayment`: con dos peticiones simultáneas con la misma llave, la segunda no encuentra el pago por llave pero sí el pago activo de la orden y recibe `409` en vez del mismo resultado. Sin doble cobro | L y E | Bajo | Media | **Baja** (rompe el contrato de idempotencia, sin doble cobro) | `apps/api/src/payments/application/payments.service.ts:100-111,142-144` (antes) | Edison | **Corregido** (sección 4.4) |
| **H-08** | Sin limitación de tasa en la API: cada consulta de elegibilidad llega al ERP (T3.4) | L | Medio | Media | **Media** | `apps/api/src` (no hay `Throttler`) | Daniel Estuardo (checkout) y Jhonatan (borde) | Abierto |
| **H-09** | El simulador ERP no autentica al llamante: la red interna es su único control para `record-sale`, `record-payment` y `__admin/*` (T5.1) | L | Alto | Baja | **Media** | `Fase2/simulators/apps/erp/src/erp.controller.ts:43-136` | Jhonatan | Abierto |
| **H-10** | Credenciales de prueba de staging cortas y conocidas por todo el equipo en una API pública; además, `Fase3/docs/recuperacion-staging.md` versiona identificadores de `<proyecto>` y nombres de `<servicio>` (T6.3) | L | Alto | Baja | **Media** | Entorno de staging; `Fase3/docs/recuperacion-staging.md` | Jhonatan | Abierto (decisión: rotar al terminar la evaluación) |
| **H-11** | `orderId` con formato inválido en las rutas de crédito responde `500` (T2.4) | L y E | Bajo | Alta | **Baja** | `apps/api/src/checkout/checkout.controller.ts:77-99`; `checkout.service.ts:440,466` (antes) | Daniel Estuardo | **Corregido** (sección 4.4) |
| **H-12** | `logger.error` del checkout vuelca `err.message` de PostgreSQL (restricciones y valores de clave) (T1.6) | L | Bajo | Media | **Baja** | `checkout.service.ts:383-386` (antes) | Daniel Estuardo | **Corregido** (sección 4.4) |
| **H-13** | `INSUFFICIENT_HISTORY` le revela al propio cliente que tiene menos de 2 compras o pagos (T3.3) | L | Bajo | Alta | **Baja** | `credit-policy.ts:174,190` | Edison | Abierto (aceptable: solo datos propios) |
| **H-14** | Datos de prueba en código desplegado: UUID de una base local con historial fijo en el simulador ERP; los E2E usan UUID fijos y la contraseña por defecto de la seed (T5.3) | L | Bajo | Baja | **Baja** | `Fase2/simulators/apps/erp/src/erp.service.ts:214-239`; `Fase2/E2E/tests/credentials.js` | Jhonatan (ERP) | Abierto |
| **H-15** | Un `404` del ERP al registrar un pago se reintenta como `UNAVAILABLE` hasta `DEAD_LETTER` (T4.3) | L | Bajo | Baja | **Baja** | `apps/worker/src/erp-sale/erp-sale-http.adapter.ts:74-75` | Edison | Abierto |
| **H-16** | El cuerpo del checkout acepta campos extra en silencio (DTO como interfaz, sin validación) (T1.1, T1.2) | L | Bajo | Alta | **Baja** | `libs/contracts/src/orders/checkout.contracts.ts:29`; `apps/api/src/main.ts:14-20` | Daniel Estuardo | Abierto |
| **H-17** | Cambiar el escenario del ERP en staging afecta a todos los clientes y no deja auditoría (T6.1) | L | Medio | Baja | **Baja** | `erp-simulator-admin.controller.ts` | Jhonatan | Abierto |
| **H-18** | En compose local el ERP usa el usuario principal de la base (T5.2) | L | Bajo | Baja | **Baja** | `Fase2/compose.yaml` (servicio `erp`) | Jhonatan | Abierto |
| **H-19** | `decision_checks` (reglas internas) se guarda sin una política de acceso documentada; hoy ninguna ruta la expone | L | Bajo | Baja | **Baja** | `libs/credit/src/infrastructure/credit.store.ts:190` | Edison | Abierto |
| **H-20** | Un cuerpo JSON de más de 100 KB responde `500` en vez de `413`: el filtro global `ProblemDetailsFilter` solo respeta el estado de las `HttpException`, convierte el `PayloadTooLargeError` de body-parser en error interno y lo registra con traza como error del servidor | L y E | Bajo | Alta | **Baja** | `libs/platform/src/errors/problem-details.filter.ts:21-24` | Jhonatan (plataforma) | Abierto (encontrado al escribir SEC5; fuera de la lista de correcciones) |
| **H-21** | La decisión cuenta como impaga la propia compra que evalúa. El checkout encola la venta al ERP en la misma transacción que la orden (`apps/api/src/checkout/application/checkout.service.ts`, job `erp.customer-sale-registration.v1`), y el simulador ERP calcula `unpaidCount = compras − pagos` sin fecha de vencimiento (`Fase2/simulators/apps/erp/src/erp.service.ts:570-573`). Si la venta llega al ERP antes que la evaluación, la regla `NO_UNPAID_PAYMENTS` falla (`CREDIT_MAX_UNPAID_COUNT=0`) y la solicitud queda `REJECTED / POLICY_CRITERIA_NOT_MET`. El resultado depende de qué job procese antes el worker | E | Alto (el crédito rechaza a clientes que cumplen la política) | Alta (afecta a toda compra a crédito) | **Alta** | `erp.service.ts:570-573`; venta en el checkout | Jhonatan (ERP) y Edison (crédito) | **Corregido** (sección 4.4; opción 1, autorizada por el equipo) |

### 4.3 Ya corregidos antes de este informe

| Id | Hallazgo | Corrección | Evidencia |
| --- | --- | --- | --- |
| C-01 | El escáner PCI de la suite de seguridad daba falsos positivos intermitentes | `cc6f1e1` (08/10/2026) afina `libs/security/src/pan-cvv-scanner.ts` y agrega 204 líneas de casos en su `spec` | Suite de seguridad estable en CI desde ese commit |
| C-02 | El resumen de k6 incluía `setup_data`, donde viajan los tokens de sesión | Antes de versionarse: el harness no usa `--summary-export` y su `handleSummary` excluye `setup_data` (`Fase3/load/k6/lib/summary-text.js:4-9`, desde `ef5731d`) | Ningún resumen versionado contiene tokens; `Fase3/load/runs/` está ignorado por Git |

### 4.4 Correcciones aplicadas

| Hallazgo | Cambio | Prueba que lo reproduce | Antes | Después | Suites |
| --- | --- | --- | --- | --- | --- |
| **H-07** carrera en `createPayment` | Si el pago activo de la orden es de la misma llave, se devuelve su `replay` (que ya compara la huella y responde `409` ante otro payload); en el `catch` de `ActivePaymentExistsError` se busca otra vez por llave antes de responder `409` (`apps/api/src/payments/application/payments.service.ts:110-117,149-155`) | Unitarias nuevas en `payments.service.spec.ts` (bloque «carrera: la búsqueda por llave lee antes de que el primero confirme»): las 2 primeras fallaban con el código anterior (`409` en `:111` y `:143`); las 2 últimas fijan que otro payload u otra llave siguen dando `409` | `h07-payment-race.mjs`: 1 de 200 pares con `409` (0,5 %), sin doble cobro — **REPRODUCIDO** | 0 de 600 pares con `409`, un pago y un intento de cobro por orden — **NO REPRODUCIDO** | Unitarias del backend: 95 archivos, 693 pruebas, todas en verde. Suite e2e como el job de integración del CI, 3 veces en `sgo-diag`: 38 suites, 121 de 121 en cada corrida, sin saltadas |
| **H-01** reserva del cuerpo sin validar | Antes de abrir la transacción, la reserva enviada en el cuerpo debe tener formato UUID, existir, ser del usuario del JWT y estar `ACTIVE` y vigente; si no, `409` (`RESERVATION_EXPIRED`) sin distinguir entre ajena e inexistente (`apps/api/src/checkout/application/checkout.service.ts:181-183,634-657`). El error de `consume()` ya no se descarta: se ejecuta dentro del `try`, antes del `commit`, y si falla la orden se revierte (`:387-391`) | Unitarias nuevas en `checkout.service.spec.ts` (bloque «Reserva enviada en el cuerpo»): 8 pruebas que fallaban con el código anterior | `t13-reservation-id.mjs`: inventada, ajena con PayKlik y ajena con crédito **REPRODUCIDO**; `t13-released-reservation.mjs`: **REPRODUCIDO** en ambos modos | Las 5 variantes **NO REPRODUCIDO**: `409`, sin órdenes, reserva de la víctima `ACTIVE` y liberable (`200`) | Unitarias del backend: 95 archivos, 706 pruebas. Suite e2e como el CI, 3 veces: 45 suites, 139 de 139 en cada corrida, sin saltadas |
| **H-04** llave de idempotencia ajena | La búsqueda por llave recibe el usuario y la solicitud: si la orden es de otro cliente, `409` sin datos y sin consultar su entrega; si es del mismo cliente con otra modalidad, canal, entrega o reserva, `409`; si es la misma solicitud, la respuesta original (`checkout.service.ts:81-118,569-581`). Sin migración | Unitarias nuevas (bloque «Llave de idempotencia y logs»): 4 que fallaban con el código anterior | `t14-idempotency-key.mjs`: los 3 casos **REPRODUCIDO** | Los 3 casos **NO REPRODUCIDO** (`409`, sin orden ni entrega ajenas) | Las mismas corridas |
| **H-11** `orderId` inválido | `ParseUUIDPipe` en `GET .../credit-application` y `POST .../switch-to-payklik` (`apps/api/src/checkout/checkout.controller.ts:81,90`), como ya hace el panel de outbox | Pruebas e2e de la suite nueva | `t24-invalid-order-id.mjs`: `500` en 3 de 3 — **REPRODUCIDO** | `400` en 3 de 3 — **NO REPRODUCIDO** | Las mismas corridas |
| **H-12** `err.message` en el log | El log registra solo el código o el nombre del error y el `correlationId` (`checkout.service.ts:434-441`) | Unitaria nueva: el mensaje no contiene el texto de la BD (fallaba con el código anterior) | — | — | Las mismas corridas |
| **H-02** id del cliente en la decisión | `CreditStore.findById` devuelve la clave ERP del cliente (`customers.id`, o `users.id` sin perfil) con un `LEFT JOIN identity.customers` y la decisión consulta el historial con ella (`libs/credit/src/infrastructure/credit.store.ts`; `libs/credit/src/application/credit-decision.service.ts`). El contador de incidencias acepta ambos ids (`libs/credit/src/infrastructure/support-incident-counter.adapter.ts`). `GET .../credit-application`, ya autorizado, busca con el `users.id` del dueño de la orden (`checkout.service.ts`). Decisión registrada en [ADR-028](./adrs/ADR-028-id-canonico-cliente-credito.md) | Unitarias: la decisión con perfil consulta con `customers.id`, y `GET` busca con `users.id` (fallaban con el código anterior). E2E: clave ERP en `findById`, incidencias por ambos ids y `GET` del dueño `200` / de otro `403` | `h02-credit-decision.mjs`: el cliente que cumple, `REJECTED / INSUFFICIENT_HISTORY`; `GET` del dueño, `null` — **REPRODUCIDO** | La decisión ya lee el historial real: la regla de incidencias se evalúa (el cliente con 3 incidencias la reprueba) y `GET` devuelve la solicitud a su dueño (`403` a otro) — **NO REPRODUCIDO**. El cliente que cumple aún podía quedar rechazado por **H-21**, ya corregido | Unitarias del backend: 709 de 709. Suite e2e, 3 veces: 46 suites, 142 de 142, sin saltadas. Perfil reducido LOAD-02: 5/5 decisiones en 0,4–0,8 s desde la orden; 2 `APPROVED` (con obligación, factura y despacho) y 3 `REJECTED` por H-21; `verify`: C11a OK por primera vez y C12b OK con la definición del ADR-028 |
| **H-21** la decisión contaba como impaga la compra que evalúa | El simulador ERP cuenta como impaga solo la venta **vencida** (fecha de la venta + plazo) y sin pago. `getHistory` calcula `overdueUnpaidCount` en SQL con `make_interval(days => $2)` (`Fase2/simulators/apps/erp/src/erp-history.store.ts`), y el servicio lo usa como `unpaidCount` (`erp.service.ts`). El plazo es `ERP_CREDIT_TERM_DAYS` (30 por defecto, el del crédito propio); un valor inválido detiene el arranque. No cambia lo que guarda el ERP ni los umbrales de la política | Pruebas del simulador (`erp.service.spec.ts`, bloque «impaga solo si está vencida»): una venta no vencida no cuenta (fallaba antes), una vencida sin pago sí cuenta, una vencida y pagada no cuenta, y la venta de la compra en evaluación no cambia la mora, llegue antes o después de la evaluación (fallaba antes). Pruebas existentes ajustadas con autorización: la aserción de `erp.service.spec.ts` que esperaba impaga una venta de hace 2 días, y el contrato de `erp-history.store.spec.ts` (parámetro de plazo y nuevo campo). E2E: la venta impaga del moroso pasa a hace 40 días con `DO UPDATE` de `occurred_at` (`Fase2/E2E/tests/fixtures-setup.js`) | `h02-credit-decision.mjs`: el cliente que cumple, `REJECTED` solo por `NO_UNPAID_PAYMENTS`; perfil reducido LOAD-02: 3 de 5 rechazos por esa regla y 2 aprobadas según el orden de los jobs | `h02`, 3 corridas: el que cumple, `APPROVED` con obligación; el de 3 incidencias, `REJECTED` por incidencias. Perfil reducido LOAD-02, 3 corridas: **44 de 44 `APPROVED`** en cada una (decididas en 3–4 s), 0 rechazos por `NO_UNPAID_PAYMENTS` y `verify` sin FALLAS. Contraprueba (`h21-moroso-fixture.mjs`, siembra del fixture reproducida por SQL): el moroso sigue `INELIGIBLE / POLICY_CRITERIA_NOT_MET` y el elegible sigue `ELIGIBLE` | Simulador: 12 archivos, 79 de 79, 3 veces. Unitarias del backend: 709 de 709. Suite e2e del backend como el CI, 3 veces: 46 suites, 142 de 142 en cada corrida, sin saltadas |

## 5. Corrección mínima propuesta (Alta y Media, más H-07)

Propuestas sin aplicar, salvo las marcadas como aplicadas (detalle en la sección 4.4). H-07 es Baja, pero se incluye porque su corrección ya está planificada. Cada una debe llegar con una prueba que falle antes y pase después.

| Id | Corrección mínima propuesta |
| --- | --- |
| H-01 | **Aplicada.** Antes de crear la orden, cargar la reserva del cuerpo y exigir que exista, que su `customer_id` sea el del JWT y que esté `ACTIVE` y vigente; si no, `409` sin crear nada. No descartar el error de `consume()`: si falla, la orden no debe quedar creada. Opcional: comprobar que la reserva cubra los ítems del carrito. |
| H-02 | **Aplicada** (ADR-028). Usar un solo identificador para consultar el ERP. La opción de menor diff: que la decisión traduzca `users.id` a `customers.id` antes de consultar el historial (como ya hace `libs/payments/src/erp-payment-outbox.ts:20-25`), y que `GET credit-application` compare con `user.id`. Registrar el id canónico en un ADR. Retirar la siembra doble de los E2E cuando el arreglo esté en `develop`. |
| H-03 | Decisión del equipo (no se cambia en esta fase): tope por cliente de solicitudes abiertas, obligaciones vigentes y monto acumulado, y exigir un monto mínimo pagado en el historial. |
| H-21 | **Aplicada la opción 1.** Opciones, a decidir por los dueños del ERP y del crédito: (1) que el ERP cuente como impaga solo una venta vencida (crédito a 30 días), sin cambiar lo que guarda; o (2) que la venta de una compra a crédito se registre en el ERP al aprobarse, no en el checkout; o (3) que la decisión excluya del historial la orden que evalúa. La (1) es la de menor diff y no toca el flujo del checkout. |
| H-04 | **Aplicada.** Filtrar la búsqueda por llave por el cliente del JWT. Si la orden hallada es de otro cliente, `409` sin datos; si es del mismo cliente, comparar una huella del payload (modo de pago, entrega y carrito) y responder `409` si difiere. |
| H-05 | Evaluar la elegibilidad **antes** de reservar, o liberar la reserva en la rama de rechazo. |
| H-06 | Decisión: documentar. Mitigación mínima si se pide: comprobar `is_active` del usuario en el guard (una consulta por petición), o bajar el TTL del access token. |
| H-07 | **Aplicada** (sección 4.4). En `createPayment`, si la búsqueda por llave falla pero el pago activo de la orden tiene la misma llave, devolver `replay(active, …)` (que ya compara la huella) en vez de `409`; en el `catch` de `ActivePaymentExistsError`, buscar otra vez por llave antes de responder `409`. |
| H-08 | Limitación de tasa por usuario en `GET /checkouts/credit-eligibility` y en el login (Nginx o `@nestjs/throttler`; lo segundo agrega dependencia y queda a decisión del equipo). |
| H-09 | Mantener ingress interno con IAM en staging (ya aplicado) y documentarlo como control obligatorio; opcional: un secreto compartido entre el worker y el ERP. |
| H-10 | Rotar las credenciales de staging al terminar la evaluación, con contraseñas largas, y reemplazar los identificadores de `recuperacion-staging.md` por marcadores. |

## 6. Revisión de privacidad

| Superficie | Qué se revisó | Resultado |
| --- | --- | --- |
| Respuestas públicas del crédito | `CreditApplicationResultV1` y elegibilidad | Solo estado, monto, plazo, versión de política, códigos públicos de una lista cerrada (`libs/contracts/src/credit/credit-eligibility.contracts.ts:19-25`) y fechas. Sin historial crudo, puntaje ni `decision_checks` (L). |
| Resultado del checkout | Orden, entrega y solicitud | Exponía datos personales a un tercero con H-04 (E), **ya corregido**: nombre, teléfono y dirección de entrega. |
| Logs | Checkout, pagos | H-12 (corregido): el log del checkout ya no incluye `err.message` de la BD, solo el código y el `correlationId`. El escáner PCI vigila PAN y CVV en logs de la suite (C-01). No se encontró historial ERP en logs (L). |
| Outbox y panel interno | Proyección del detalle de jobs | Lista blanca por tipo y versión; los jobs ERP y de evaluación no se proyectan; el evento de decisión solo muestra ids, decisión y fecha (L). |
| Notificaciones y SSE | Payload del evento, destinatario y variables | El destinatario sale de la solicitud persistida; las variables solo llevan solicitud, decisión y mensaje público; SSE con Bearer y solo al dueño (L; `implementacion-notificaciones-credito.md`). |
| Secretos | Repositorio e imágenes | Sin secretos en el repositorio revisado. **Identificadores de GCP versionados** en `recuperacion-staging.md` (H-10). |

### 6.1 Relación con la normativa de protección de datos

H-04 expone **datos personales identificables** (nombre, teléfono y dirección de entrega) de un cliente a otro.

- **Guatemala:** no hay, hasta donde se revisó, una ley general de protección de datos personales vigente para empresas privadas.
  - La Constitución protege la intimidad y la correspondencia (art. 24) y el acceso a registros (art. 31).
  - La Ley de Acceso a la Información Pública (Decreto 57-2008) define los datos personales y los datos sensibles y regula su protección, pero obliga a los sujetos obligados (entidades públicas), no a un comercio privado.
- **Buenas prácticas de referencia:** el principio de confidencialidad e integridad y la obligación de medidas técnicas adecuadas del RGPD europeo (arts. 5.1.f y 32), y la norma ISO/IEC 27701.
- **Conclusión para SGO-Logic:** H-04 sería un incidente de confidencialidad de datos personales. Lo prudente es corregirlo antes de usar datos reales y, si ocurriera en producción, tratarlo como incidente (contención, registro y aviso a los afectados).

Esta sección no es asesoría legal; para un despliegue real, confirmarla con quien corresponda.

## 7. Qué NO se probó

- **Staging.** Ninguna prueba de seguridad se ejecutó contra staging ni contra sistemas ajenos (sin escaneo agresivo, por diseño del ticket). Los controles de staging (ingress interno con IAM, usuarios SQL mínimos) se revisaron por documentación.
- **H-05, H-06, H-08 y H-09** se sostienen por lectura de código; H-05 se observó además en las corridas de carga. No tienen script propio.
- **SSE entre réplicas** con tokens ajenos, y **concurrencia** de solicitudes de crédito con la misma llave desde clientes distintos.
- **Frontend:** XSS, CSRF, almacenamiento de tokens en el navegador y cabeceras de seguridad de Nginx.
- **Dependencias e imágenes:** sin `npm audit` ni escaneo de vulnerabilidades de imágenes en este ticket.
- **Ataques de temporización** sobre la elegibilidad o el login.
- **Reserva `EXPIRED`:** el caso `RELEASED` cubre la misma ruta de código, pero la expiración real (900 s) no se esperó.

## 8. Cómo reproducir

**Solo contra una pila local.** Nada de esta sección se ejecuta contra staging, contra sistemas ajenos ni dentro del CI. Las pruebas que hoy pasan ya están en la suite de integración del CI (`credit-security.e2e-spec.ts`). Los scripts de reproducción no forman parte de esa suite y rechazan cualquier destino que no sea `localhost` y el proyecto compose `sgo-diag` (`Fase3/security/repro/lib/repro.mjs`).

1. **Pila local aislada.** Desde `Fase2/`, levantar el compose con un proyecto propio (`docker compose -p sgo-diag …`), aplicar `migrate` y ejecutar `identity-seed`, con secretos aleatorios solo en el entorno de la sesión. Al terminar, desmontarla por completo: `down -v` e imágenes del proyecto.
2. **Pruebas automatizadas**, como el job de integración del CI:
   - Unitarias del backend: `docker compose -p sgo-diag --profile tools run --rm --no-deps backend-tests pnpm test`.
   - E2E del backend contra PostgreSQL y simuladores: levantar `postgres` y aplicar `migrate`, y después `docker compose -p sgo-diag --profile tools run --rm backend-tests`. Incluye `apps/api/test/security/credit-security.e2e-spec.ts`.
   - Simulador ERP: `pnpm test` en `Fase2/simulators`.
3. **Reproducciones de hallazgos** (desde la raíz del repositorio, con las variables de [`../security/repro/README.md`](../security/repro/README.md); las contraseñas solo por entorno):

| Script | Hallazgo | Resultado esperado hoy |
| --- | --- | --- |
| `t13-reservation-id.mjs`, `t13-released-reservation.mjs` | H-01 | NO REPRODUCIDO: `409` y ninguna orden con una reserva inventada, ajena o `RELEASED` |
| `t14-idempotency-key.mjs` | H-04 | NO REPRODUCIDO: `409` sin datos de la orden ajena |
| `t24-invalid-order-id.mjs` | H-11 | NO REPRODUCIDO: `400` con un `orderId` inválido |
| `h07-payment-race.mjs --pairs 200` | H-07 | NO REPRODUCIDO: ningún par con `409` y sin doble cobro |
| `h02-credit-decision.mjs` | H-02 y H-21 | El cliente que cumple, `APPROVED`; el de 3 incidencias, `REJECTED`; `GET` de la solicitud, `200` a su dueño y `403` a otro |
| `h21-moroso-fixture.mjs` | H-21 | El moroso, `INELIGIBLE / POLICY_CRITERIA_NOT_MET`; el elegible, `ELIGIBLE` |
| `h20-payload-too-large.mjs` | H-20 | **REPRODUCIDO** (abierto): un cuerpo de 200 KB responde `500` |

Cada script crea sus datos con el harness de carga, bajo un run-id propio, los limpia al terminar e imprime los datos personales enmascarados.

**Manual técnico:** [Manual técnico de Fase 3 — sección de seguridad](./manual-tecnico.md#seguridad). *Marcador pendiente: el manual técnico de Fase 3 aún no existe; este enlace debe apuntar a su sección de seguridad cuando se publique.*

## 9. Revisión de la interfaz y del panel

Criterio del ticket: "sin exposición sensible en UI y panel de administración más allá de los permisos acordados". Revisión del 14/10/2026, sobre `develop` en `c143c95`:

- **(L) Lectura estática** de `Fase2/frontend/app`: pantallas, guards de ruta, menú por rol, almacenamiento de la sesión y render.
- **(E) Matriz por rol** contra la API de una pila local aislada (`sgo-diag`), con las cuentas de la semilla y dos clientes de prueba. A es dueño de una orden PayKlik pagada y de una orden a crédito aprobada; B no es dueño. Se registraron el estado HTTP y los **nombres** de los campos devueltos, nunca sus valores. La pila se desmontó al terminar.

### 9.1 Cómo controla los roles la interfaz (L)

- **Un solo guard, en el cliente:** `RoleGuard` (`Fase2/frontend/app/features/auth/authorization/role-guard.tsx:52-83`) redirige a `/login` o `/forbidden`. No hay middleware de autenticación: `proxy.ts` solo reescribe `/api/*`. El menú por rol está en `app/ui/app-shell.tsx:22-140`. **La protección real está en el backend**, y la matriz lo confirma.
- **Sesión:** el access token y el usuario viven **en memoria** (zustand, `features/auth/session/model/session.store.ts:8,18-20`) y viajan como `Authorization: Bearer`. El refresh token no lo maneja el JavaScript: se renueva con `withCredentials`. Las notificaciones en tiempo real (SSE) envían el token en el encabezado, no en la URL (`notification-stream.client.ts:40-51`).
- **Render:** no hay `dangerouslySetInnerHTML`, `innerHTML`, `eval` ni `new Function`. El XML y los archivos crudos de los paneles de simuladores se muestran como texto dentro de `<pre>`, que React escapa.

### 9.2 Matriz por rol (E)

Estado HTTP por endpoint y rol. "A" es el dueño de las órdenes y "B" otro cliente.

| Endpoint | Sin sesión | Cliente A | Cliente B | CALL_CENTER | LOGISTICS | INVENTORY | FINANCE | ADMIN |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `GET /checkouts/orders/:id/credit-application` | 401 | 200 | 403 | 200 | 403 | 403 | 403 | 200 |
| `GET /checkouts/credit-eligibility` (carrito vacío) | 401 | 400 | 400 | **500** | 403 | 403 | 403 | **500** |
| `GET /orders/:id` y `/orders/:id/status` | 401 | 200 | 403 | 200 | 403 | 403 | 403 | 200 |
| `GET /customers/me/orders` | 401 | 200 (sus órdenes) | 200 (vacío) | 200 (vacío) | 200 (vacío) | 200 (vacío) | 200 (vacío) | 200 (vacío) |
| `GET /support/orders` | 401 | 403 | 403 | 200 | 403 | 403 | 403 | 200 |
| `GET /orders/:id/invoice` y `/invoice/xml` | 401 | 200 | 403 | 403 | 403 | 403 | 200 | 200 |
| `GET /shipments/order/:id` | 401 | 200 | 403 | 200 | 200 | 403 | 403 | 200 |
| `GET /orders/:id/payments` | 401 | 200 | 403 | 200 | 403 | 403 | 200 | 200 |
| `GET /finance/audit/payments`, `/finance/payment-reconciliation` | 401 | 403 | 403 | 403 | 403 | 403 | 200 | 200 |
| `GET /incidents` | 401 | 200 (solo las propias) | 200 (solo las propias) | 200 | 200 | 200 (solo las propias) | 200 | 200 |
| `GET /orders/:id/incidents` | 401 | 200 | 200 (`[]`, sin datos ajenos) | 200 | 200 | 200 (`[]`) | 200 | 200 |
| `GET /support/customers`, `/support/customers/:id`, `/:id/audit` | 401 | 403 | 403 | 200 | 403 | 403 | 403 | 200 |
| `GET /operations/invoices`, `/operations/invoices/:id` | 401 | 403 | 403 | 403 | 403 | 403 | 200 | 200 |
| `GET /operations/erp/batches`, `/schedule` | 401 | 403 | 403 | 403 | 403 | 403 | 200 | 200 |
| `GET /operations/erp/batches/:id` y `/download` (id no válido) | 401 | 403 | 403 | 403 | 403 | 403 | **500** | **500** |
| `GET /shipments`, `/shipments/:id` | 401 | 403 | 403 | 403 | 200 | 403 | 403 | 200 |
| `GET /reservations` | 401 | 403 | 403 | 403 | 200 | 200 | 403 | 200 |
| `GET /admin/outbox/jobs`, `/jobs/:id`, `/admin/erp-simulator/*` | 401 | 403 | 403 | 403 | 403 | 403 | 403 | 200 |
| `GET /account/notifications` | 401 | 200 | 200 (vacío) | 403 | 403 | 403 | 403 | 403 |

**Campos devueltos (E), solo nombres:**

- **Solicitud de crédito:** `applicationId`, `orderId`, `status`, `requestedAmount`, `repaymentPeriodDays`, `policyVersion`, `publicReasonCodes`, `createdAt`, `decidedAt`, `dueAt`. **Sin** `decision_checks`, puntaje ni historial del ERP.
- **Detalle del outbox (ADMIN):** proyección con `orderId`, `orderNumber`, `occurredAt` y `total`, más `lastErrorSanitized`.
- **Pedido (dueño y soporte):** incluye `history[].actorId`, `actorRole`, `reason` y `correlationId`.
- **Factura (dueño, FINANCE y ADMIN):** incluye `xml`, `hash` y **`rawResponse`** (`certifiedXml`, `authorizationCode`, …).
- **Envío (dueño, soporte y logística):** `recipientName`, `phone` y `shippingAddress` del propio pedido.
- **Clientes (soporte):** `email`, `nit`, `phone` y `address`, dentro del rol de soporte.

En ningún endpoint ni rol apareció `decision_checks`, un puntaje de crédito, el historial crudo del ERP, tokens de pago ni mensajes de la base de datos.

### 9.3 Hallazgos

| Id | Hallazgo | Fuente | Impacto | Probabilidad | Severidad | Archivo | Responsable | Estado | Corrección propuesta (sin aplicar) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **H-22** | La tarjeta de factura guarda el access token en `localStorage` tras renovarlo y lo lee de ahí; el panel del simulador ERP también lo lee como respaldo. Un XSS podría robarlo, y queda guardado después de cerrar sesión, porque el cierre solo limpia el estado en memoria | L | Medio | Baja (no se encontró ningún vector de XSS) | **Media** | `Fase2/frontend/app/orders/[orderId]/invoice-card.tsx:69,93`; `app/admin/simulators/erp/page.tsx:83` | Por asignar (frontend de facturación y panel ERP) | Abierto. Leído (L), pendiente de observar (sección 9.4) | Usar el cliente HTTP con la sesión en memoria (`session.interceptor.ts`), quitar `localStorage` y borrar el código muerto que también lo usa (`app/lib/auth-context.tsx`, `app/lib/api-client.ts`) |
| **H-23** | Las pantallas de facturas y de lotes ERP no tienen `RoleGuard`: cualquier usuario autenticado que escriba la ruta ve la pantalla. El backend sí responde `403` a los roles no autorizados (E), así que no se filtran datos | L y E | Bajo | Media | **Baja** (defensa en profundidad) | `app/operations/invoices/page.tsx`; `app/operations/erp/batches/page.tsx` | Jhonatan (ERP y facturación) | Abierto | Envolver ambas pantallas en `RoleGuard` con `FINANCE` y `ADMIN`, como `finance/audit` |
| **H-24** | Muchas pantallas muestran tal cual el `detail` o el `message` del servidor, y la de incidencias muestra `JSON.stringify(errors)`. Hoy el filtro global devuelve un texto genérico para los `500` (`libs/platform/src/errors/problem-details.filter.ts`), así que no se observaron mensajes de la base de datos | L | Bajo | Baja | **Baja** | `shared/http/api-error.ts:14-17`; `orders/[orderId]/incidents/new/page.tsx:175`, entre otros | Javier (control transversal) | Abierto | Mostrar mensajes de una lista de códigos conocidos y, para el resto, un texto genérico con el `correlationId` |
| **H-25** | El cliente ve datos técnicos internos: `correlationId` y `actorRole` en la línea de tiempo del pedido, y `refundPaymentId` e `inventoryMovementId` en su incidencia | L y E (los campos llegan en `GET /orders/:id`) | Bajo | Alta | **Baja** | `app/orders/order-timeline.tsx:64-67`; `app/orders/[orderId]/incidents/[incidentId]/page.tsx:377,386` | Daniel Estuardo (pedidos) | Abierto | No mostrarlos en las vistas del cliente; dejarlos en las de soporte |
| **H-26** | `GET /checkouts/credit-eligibility` responde `500` a `CALL_CENTER` y `ADMIN` | E | Bajo | Media | **Baja** | `apps/api/src/checkout/application/checkout.service.ts` (`checkCreditEligibility`) | Daniel Estuardo (checkout) | Abierto (causa no confirmada; probablemente el carrito se busca con un id de usuario sin perfil de cliente) | Responder `400` o `403` controlado a quien no tiene perfil de cliente |
| **H-27** | `GET /operations/erp/batches/:id` y `/download` responden `500` con un id que no es UUID; es la misma clase que H-11 | E | Bajo | Alta | **Baja** | `apps/api/src/erp-export/operations-erp.controller.ts` | Jhonatan (ERP) | Abierto | `ParseUUIDPipe` en `:batchId`, como en las rutas de crédito |
| **H-28** | La factura que recibe el cliente dueño incluye `rawResponse`, la respuesta cruda del certificador (`certifiedXml`, `authorizationCode`, `hash`). El XML es legítimo para su dueño; la respuesta cruda del proveedor no hace falta | E | Bajo | Alta | **Baja** | `apps/api/src/billing/order-invoice.controller.ts` | Por asignar (facturación) | Abierto | Proyectar la factura sin `rawResponse` en la vista del cliente |
| **H-29** | Alcance de las incidencias: el servicio trata a `LOGISTICS` y `FINANCE` como personal, así que pueden listar las incidencias de todos los clientes. La matriz no lo pudo comprobar con datos, porque no había incidencias | L | Medio | Baja | **Baja** (por confirmar) | `apps/api/src/incidents/application/incidents.service.ts:655-667` | Equipo (permisos acordados) | Por confirmar | Confirmar si ese alcance es parte de los permisos acordados; si no, limitarlo a `CALL_CENTER` y `ADMIN` |

**Lo que se confirmó que está bien:**

- **(E)** No hay acceso cruzado entre clientes: B recibe `403` o una lista vacía en todos los endpoints de A.
- **(E)** Los roles operativos solo ven sus áreas.
- **(E)** El panel `/admin/*` es solo para `ADMIN`.
- **(E)** La solicitud de crédito no expone reglas, puntaje ni historial.
- **(L)** La sesión vive en memoria y no hay HTML inyectado.

### 9.4 Comprobación manual (E)

La hizo Javier (202307775) con una cuenta de prueba en el frontend desplegado en staging, por HTTPS y solo con lecturas. Staging corre una versión anterior a las correcciones de SGO3-14 (ver `ci-cd-despliegue.md`, sección 7).

| Comprobación | Resultado | Fuente |
| --- | --- | --- |
| Atributos de la cookie del refresh token | `HttpOnly`: sí; `Secure`: sí; `SameSite=Strict`. OK | E |
| Un cliente que abre `/operations/...` o `/admin/...` | Redirige a `/forbidden` sin mostrar datos. La protección real de los datos es la del backend (`403`, confirmado en la matriz por rol, sección 9.2) | E |
| Respuestas de red de la pantalla del crédito | No traen campos internos (`decision_checks`, puntaje ni historial). OK | E |
| H-22, token en `localStorage` | **No comprobado manualmente.** Sigue como leído (L), pendiente de observar; su severidad no cambia | L |

Para observar H-22: en el detalle de un pedido con factura `CERTIFIED` (`/orders/[orderId]`), el botón "Descargar XML DTE" escribe la clave `sgo_access_token` en `localStorage`. Solo lo hace cuando la primera descarga responde `401` y la renovación de la sesión tiene éxito (`invoice-card.tsx:80-94`); por ejemplo, después de dejar la pantalla abierta más de lo que dura el access token (900 s).

### 9.5 Qué no se revisó

- **Render visual:** fuera de las comprobaciones del apartado 9.4, no se revisó el render de las pantallas ni su comportamiento en distintos navegadores (mensajes en pantalla, caché del navegador).
- **XSS dinámico y CSP:** no se probaron cargas maliciosas en campos libres (por ejemplo, `evidenceUrl` de una incidencia, que se usa como `href`), ni las cabeceras de seguridad de Nginx.
- **Incidencias con datos:** H-29 sigue por confirmar.
- **Staging:** la matriz por rol se hizo solo contra la pila local; en staging solo se hicieron las comprobaciones manuales del apartado 9.4.
