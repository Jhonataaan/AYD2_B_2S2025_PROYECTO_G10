# Panel técnico del simulador Messaging

## Alcance

La página `/admin/simulators/messaging` permite a usuarios con rol `ADMIN`
consultar la salud del contenedor, aplicar escenarios por canal, reiniciar un
canal y revisar el historial paginado que conserva el simulador.

El navegador consume el proxy protegido de SGO-Logic, nunca la dirección del
contenedor:

| Método | Ruta de SGO-Logic | Función |
| --- | --- | --- |
| `GET` | `/admin/messaging-simulator/health` | Consulta salud del simulador. |
| `GET` | `/admin/messaging-simulator/channels/:channel/scenario` | Lee el escenario de `EMAIL`, `SMS` o `PUSH`. |
| `PUT` | `/admin/messaging-simulator/channels/:channel/scenario` | Aplica escenario y sus parámetros. |
| `POST` | `/admin/messaging-simulator/channels/:channel/reset` | Restablece el canal y elimina su historial temporal. |
| `GET` | `/admin/messaging-simulator/messages?page=&limit=` | Consulta el historial paginado sin filtros en este bloque. |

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

## TODOs de integración pendientes

- El resultado final `APPROVED` del flujo de pagos ya llama a
  `OrdersService.transitionOrderStatus()` y ese caso de uso publica el evento
  de notificación dentro de la misma transacción. No se generan avisos al
  crear la orden ni ante pagos rechazados o con resultado indeterminado.
- `TODO`: incorporar los eventos de incidencia cuando el módulo de
  negocio que los produce publique su contrato y evento Outbox. En Linear,
  SGO2-15 (incidencias, cambios y devoluciones) está `To Do` y exige publicar
  eventos al aprobar compensaciones; SGO2-16 está `In Progress` y contempla
  incidencias logísticas. SGO2-20 (pagos) está `Done`, pero solo cubre
  contingencia y conciliación, no es el propietario de estos eventos.
- Las pruebas integrales reproducibles se ejecutan en
  `backend/apps/api/test/notifications-messaging.e2e-spec.ts` cuando se
  habilita `RUN_MESSAGING_INTEGRATION_E2E=true`; cubren API, PostgreSQL,
  worker, deduplicación, recuperación de `CHANNEL_DOWN` y `FAIL_FIRST_N`,
  además del simulador Messaging.
- La cobertura de los endpoints protegidos de historial y preferencias se
  encuentra en `backend/apps/api/test/notifications-api.e2e-spec.ts`.
- `TODO`: precisar si se requieren métricas específicas por canal; el
  panel Outbox actual ya expone contadores genéricos de trabajos y backlog.

### Mapa de responsables y desbloqueos

| Pendiente | Quién debe resolverlo | Qué necesitamos para retirarlo |
| --- | --- | --- |
| Eventos de incidencias, cambios y devoluciones | Equipo del ticket **SGO2-15** (`To Do`) | Contrato del evento de negocio y publicación Outbox idempotente al aprobar una compensación. |
| Incidencias del despacho y seguimiento | Equipo del ticket **SGO2-16** (`In Progress`) | Confirmar si el estado `INCIDENT` publica un evento consumible por Notifications y definir su payload/versionado. |
| Métricas específicas por canal | Producto/observabilidad, pendiente de definición | Acordar nombres, etiquetas y umbrales; no bloquear el flujo actual ni inventar métricas en este ticket. |

Mientras esos contratos no estén disponibles, SGO2-29 no agrega handlers ni
`jobType` ficticios: los TODOs anteriores son la lista explícita de trabajo
pendiente y el ticket se mantiene en `Test/QA`.
