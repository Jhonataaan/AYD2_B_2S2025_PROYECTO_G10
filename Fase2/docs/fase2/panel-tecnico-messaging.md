# Panel técnico del simulador Messaging

## Alcance

La página `/admin/simulators/messaging` permite a usuarios con rol `ADMIN`
consultar la salud del contenedor, aplicar escenarios por canal, reiniciar un
canal y revisar el historial paginado que conserva el simulador.

El navegador consume el proxy protegido de SGO-Logic, nunca la dirección del
contenedor:

| Método | Ruta de SGO-Logic                                       | Función                                                    |
| ------ | ------------------------------------------------------- | ---------------------------------------------------------- |
| `GET`  | `/admin/messaging-simulator/health`                     | Consulta salud del simulador.                              |
| `GET`  | `/admin/messaging-simulator/channels/:channel/scenario` | Lee el escenario de `EMAIL`, `SMS` o `PUSH`.               |
| `PUT`  | `/admin/messaging-simulator/channels/:channel/scenario` | Aplica escenario y sus parámetros.                         |
| `POST` | `/admin/messaging-simulator/channels/:channel/reset`    | Restablece el canal y elimina su historial temporal.       |
| `GET`  | `/admin/messaging-simulator/messages?page=&limit=`      | Consulta el historial paginado sin filtros en este bloque. |

El proxy usa `MESSAGING_BASE_URL` y `MESSAGING_REQUEST_TIMEOUT_MS`, ya definidos
en la configuración de Fase 2, y requiere autenticación con el rol `ADMIN`.

## Seguridad y semántica

- El historial incluye canal, plantilla, estado, llave de idempotencia, intentos
  y códigos de error sanitizados. El simulador no devuelve destinatario ni
  variables dinámicas y el panel tampoco intenta enviar mensajes de prueba.
- `SENT` significa que el simulador aceptó la solicitud; no confirma entrega ni
  lectura del mensaje.
- El reinicio borra el escenario y el historial en memoria del canal elegido;
  no altera órdenes ni trabajos de Outbox.
- El historial técnico del simulador se consulta paginado y sin filtros; el
  ticket no exige filtros administrativos en esta pantalla.

## Trazabilidad de diseño

Al no existir un mockup específico para Messaging, se toma como referencia el
panel administrativo POS en `/admin/simulators/pos`: encabezado técnico en
tonos rosa/rojo, tarjetas blancas, bordes slate y controles compactos. Los
botones de selección y la acción principal usan el tono slate oscuro del panel
POS; los canales quedan centrados para mantener una composición equilibrada.
El nuevo panel conserva ese lenguaje visual y se adapta a móvil con secciones
apiladas y tabla con desplazamiento horizontal. Los badges diferencian
disponibilidad, escenarios y aceptación/fallo sin afirmar entrega al destinatario.

## Integraciones implementadas

- Los cambios de estado procesados por `OrdersService.transitionOrderStatus()` se encolan con `notifications.order-status.v1` dentro de la misma transacción.
- `IncidentsService` encola `notifications.incident-status.v1` de forma transaccional al reportar, aprobar, rechazar, resolver o dejar pendiente una compensación. El worker respeta preferencias y canales, registra intentos idempotentes y no incluye motivos ni notas internas en el payload.
- El detalle técnico del Outbox proyecta únicamente los campos aprobados para la notificación de incidencia; el historial de cliente muestra etiquetas en español y conserva el vínculo a la orden.
- `backend/apps/api/test/notifications-messaging.e2e-spec.ts` incluye flujos de worker a PostgreSQL y Messaging para estado de orden e incidencia; está condicionado a `RUN_OUTBOX_POSTGRES_E2E=true` y `RUN_MESSAGING_INTEGRATION_E2E=true`.
- La cobertura de los endpoints protegidos de historial y preferencias se encuentra en `backend/apps/api/test/notifications-api.e2e-spec.ts`.
- Los webhooks de LogiExpress actualizan el envío, el historial de estado de la orden y el Outbox en una sola transacción PostgreSQL. Si el evento informa una entrega y faltan transiciones intermedias, se registran en orden antes de la entrega.
- Las incidencias reportadas por LogiExpress generan `notifications.shipment-incident.v1`; el worker respeta preferencias e idempotencia. El payload no incluye motivo, descripción ni contenido del webhook y su panel técnico expone solo campos allowlistados.

## Pendientes no bloqueantes

- Acordar con Producto/Observabilidad si se requieren métricas específicas por canal; el panel Outbox ya expone contadores genéricos de trabajos y backlog.

### Mapa de pendientes

| Pendiente                   | Responsable              | Qué se necesita                                                        |
| --------------------------- | ------------------------ | ---------------------------------------------------------------------- |
| Métricas específicas canal  | Producto/Observabilidad  | Acordar nombres, etiquetas y umbrales sin inventarlos en esta etapa.   |

La integración está completa a nivel de código; los escenarios con PostgreSQL y el simulador Messaging aún deben ejecutarse en el entorno de QA antes de cerrar la validación operativa.
