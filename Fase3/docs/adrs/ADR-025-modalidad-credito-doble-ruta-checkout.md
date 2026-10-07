# ADR-025: Modalidad de crédito propio y doble ruta de checkout

> **Estado:** aceptado tras revisión de dos integrantes del equipo.

## 1. Contexto

La Fase 3 incorpora el requisito de una modalidad de crédito propio (“Compra ahora, paga en 30 días”) además de la ruta de pago existente con PayKlik. Las reglas de elegibilidad, límites, estados y respuesta observable para el cliente deben provenir de acuerdos de negocio y contratos; este ADR no fija una meta comercial ni una política de riesgo.

## 2. Alternativas de diseño

| Alternativa | Ventaja | Riesgo / costo | Estado |
| --- | --- | --- | --- |
| Evaluar crédito dentro de la petición del checkout | Flujo fácil de visualizar | La latencia y disponibilidad del ERP/módulo de crédito se trasladan a la petición; podría bloquear checkout | No recomendada como supuesto sin pruebas |
| Unificar/reemplazar PayKlik y crédito bajo un flujo nuevo | Un punto de coordinación | Refactoriza una ruta ya existente y aumenta el riesgo de regresión | No recomendada para el primer incremento |
| Mantener rutas diferenciadas y modelar crédito con estados explícitos | Aísla mejor los cambios y permite documentar la transición | Requiere completar el contrato de estado, idempotencia y actualización del cliente | **Elegida y aceptada** |

## 3. Decisión aceptada y flujo

Se adopta mantener PayKlik como ruta existente y agregar crédito como flujo independiente, con resultado pendiente y no bloqueante. Para que la API no declare un crédito aprobado antes de evaluarlo, el `POST /api/checkout` de crédito responderá `202 Accepted` con el identificador de la solicitud/orden y su estado pendiente. La decisión final se consultará desde el estado persistido y se comunicará por la notificación de ADR-027.

La selección de `202 Accepted` es para el flujo de crédito asíncrono; no cambia la respuesta del checkout PayKlik. El contrato v1 debe definir los campos exactos de la respuesta y los nombres definitivos de los estados.

### Ruta PayKlik

Se conserva el comportamiento actual de Fase 2. Antes de modificarlo, la implementación debe cotejarse con `payment-provider.port.ts`, Checkout y las pruebas existentes. Este ADR no promete disponibilidad absoluta ni añade envío real de email/SMS.

### Ruta de crédito

1. El cliente consulta la elegibilidad mediante el contrato compartido. La política y los motivos públicos los define el Product Owner.
2. El cliente solicita el checkout con una clave de idempotencia. La orden queda en estado pendiente (`CREDIT_PENDING`) y la solicitud de crédito inicia con `PENDING_EVALUATION`, como estados de entidades distintas.
3. El `POST` responde `202 Accepted`; no afirma que el crédito haya sido aprobado. El estado final se consulta desde la solicitud persistida y puede comunicarse mediante SSE de ADR-027.
4. Un resultado aprobado o rechazado se persiste en la frontera de dominio responsable. El estado del pedido, el estado de la solicitud y la obligación financiera deben actualizarse conforme a las reglas aprobadas; no se duplican productores entre Checkout y Crédito.
5. La creación de una obligación y la transición de la orden deben ser idempotentes. Los eventos de notificación se encolan solo cuando se persiste el resultado real.

## 4. Estados que debe consolidar el contrato v1

Los nombres deben quedar consistentes entre los contratos iniciales y el módulo de negocio; los enum finales se documentan en el contrato v1:

- Pedido: estados actuales de PayKlik y un estado pendiente de crédito (`CREDIT_PENDING`), además de estados terminales acordados con Checkout.
- Solicitud de crédito: `PENDING_EVALUATION`, `APPROVED` y `REJECTED` según el contrato inicial; el efecto de indisponibilidad del ERP y su posibilidad de reintento se definen con Crédito y Product Owner sin inventar un estado contractual adicional.

La expiración, la alternativa ofrecida al cliente, el tratamiento `UNAVAILABLE` y los campos exactos de la respuesta se definen en el contrato v1 y con el Product Owner antes de exponer la API estable.

## 5. Consecuencias y verificación propuestas

- La ruta existente de PayKlik se prueba antes y después de integrar crédito.
- Una repetición con la misma clave no crea órdenes ni obligaciones duplicadas.
- Se prueban aprobación, rechazo, indisponibilidad del ERP, repetición de petición y reconexión del cliente a notificaciones.
- Los estados financieros se verifican contra el contrato v1 y la política aprobada; no se presentan valores de ejemplo como reglas finales.

Los diagramas PNG `Ruta_A.png` y `Ruta_B.png` se conservan como borradores, pero no se enlazan como diagramas vigentes porque mezclan una respuesta síncrona final con un flujo asíncrono y muestran email/SMS que no forman parte de esta decisión. El flujo de notificaciones aceptado y editable está en [ADR-027](./ADR-027-estilo-event-driven-notificaciones-outbox.md); los diagramas de ruta se actualizarán al finalizar el contrato v1.
