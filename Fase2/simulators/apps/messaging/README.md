# Simulador de mensajería

El servicio representa al proveedor externo de notificaciones y mantiene su
estado en memoria, igual que los demás simuladores independientes. Al reiniciar
el contenedor se limpian el historial, los escenarios y las llaves de
idempotencia.

## API del proveedor

- `GET /health/ready`: salud del simulador, registrada por `SimulatorCoreModule`.
- `POST /messages`: acepta `channel` (`EMAIL`, `SMS` o `PUSH`), `recipient`,
  `template` y `variables` opcionales. Requiere el encabezado
  `Idempotency-Key`.
- `GET /messages`: historial paginado; acepta `page`, `limit` y `channel`
  opcionales. El historial expone plantilla, canal, llave de idempotencia,
  intentos y códigos de error sanitizados; no expone destinatario ni variables.

Las llaves de idempotencia son únicas para el endpoint `POST /messages` y se
comparan con una huella del cuerpo normalizado. Repetir la misma llave con el
mismo mensaje devuelve el resultado aceptado sin duplicarlo; reutilizarla con
contenido distinto devuelve `409`.

## Administración de escenarios

- `GET /__admin/scenario?channel=EMAIL`: consulta la configuración del canal.
- `PUT /__admin/scenario`: actualiza un canal, por ejemplo
  `{ "channel": "SMS", "scenario": "FAIL_FIRST_N", "failFirstN": 2 }`.
- `POST /__admin/reset`: limpia escenario e historial de un canal con
  `{ "channel": "SMS" }`, o todos si se omite el canal.

Escenarios permitidos: `SUCCESS`, `HTTP_500`, `TIMEOUT`, `CHANNEL_DOWN` y
`FAIL_FIRST_N`. Este último falla los próximos `N` intentos del canal y luego
acepta los reintentos; el registro conserva hasta los últimos 20 códigos de
error sanitizados.
`TIMEOUT` espera el valor de `delayMs` configurado en el escenario, o
`MESSAGING_TIMEOUT_SCENARIO_DELAY_MS` (5 segundos por defecto) si se omite.
