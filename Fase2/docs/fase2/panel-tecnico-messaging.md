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
- Los filtros por canal y estado quedan para el bloque final acordado.

## Trazabilidad de diseño

Al no existir un mockup específico para Messaging, se toma como referencia el
panel administrativo POS en `/admin/simulators/pos`: encabezado técnico en
tonos rosa/rojo, tarjetas blancas, bordes slate y controles compactos. El nuevo
panel conserva ese lenguaje visual y se adapta a móvil con secciones apiladas y
tabla con desplazamiento horizontal. Los badges diferencian disponibilidad,
escenarios y aceptación/fallo sin afirmar entrega al destinatario.
