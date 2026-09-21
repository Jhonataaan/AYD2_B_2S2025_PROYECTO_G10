# Simulador PayKlik

Proveedor de pagos **ficticio** para desarrollo y pruebas. No procesa dinero real
ni representa una certificación bancaria. Como los demás simuladores
independientes, guarda su estado en memoria: al reiniciar el contenedor se
limpian los pagos, las llaves de idempotencia y el escenario.

## API del proveedor

Las rutas de pagos exigen la credencial de demostración
`Authorization: Bearer <PAYKLIK_API_KEY>` (por defecto `payklik-demo-key`).
Salud y administración no la requieren, porque solo se consumen dentro de la red
interna de Docker.

- `GET /health`, `GET /health/live`, `GET /health/ready`: salud, registrada por
  `SimulatorCoreModule`.
- `POST /payments`: cobra con tarjeta. Requiere `Idempotency-Key` y el cuerpo
  `{ orderId, amount: { amountMinor, currency }, method: "CARD", paymentToken }`.
  Responde `APPROVED` o `REJECTED`.
- `GET /payments/:id` y `GET /payments/by-idempotency-key/:key`: consulta un pago.
- `GET /payments`: historial paginado (`page`, `limit`, `status`).
- `POST /payments/:id/refunds`: reembolsa total o parcialmente
  (`{ amount: { amountMinor, currency } }` opcional). Requiere `Idempotency-Key`.

Reglas:

- Repetir la misma `Idempotency-Key` con el mismo cuerpo devuelve el **mismo
  pago** sin cobrar de nuevo; reutilizarla con otro contenido devuelve `409`.
- No se aceptan datos de tarjeta. Los campos `cardNumber`, `cvv`, `cvc` y
  similares, o un `paymentToken` con forma de número de tarjeta, devuelven `400`.
  El token nunca se guarda ni se devuelve.
- Solo se procesa `CARD`. Las transferencias y billeteras no pasan por PayKlik.
- Un pago `REJECTED` no puede reembolsarse; un reembolso no puede exceder el saldo.

## Administración de escenarios

- `GET /__admin/scenario`: escenario activo, fallos pendientes, retraso y
  `requestCount` (solicitudes de cobro o reembolso recibidas).
- `PUT /__admin/scenario`: por ejemplo
  `{ "scenario": "FAIL_FIRST_N", "failFirstN": 2 }`.
- `POST /__admin/reset`: limpia escenario, pagos e idempotencia.

| Escenario                   | Comportamiento                                                                                     |
| --------------------------- | -------------------------------------------------------------------------------------------------- |
| `SUCCESS`                   | Aprueba el cobro.                                                                                  |
| `REJECTED`                  | Registra el pago como `REJECTED` (`CARD_DECLINED`). No afecta a los reembolsos.                    |
| `HTTP_500`                  | Responde `500` sin procesar nada.                                                                  |
| `TIMEOUT_BEFORE_PROCESSING` | Espera `delayMs` y responde `504` **sin** procesar: el pago no existe.                             |
| `TIMEOUT_AFTER_PROCESSING`  | Procesa y guarda el pago, espera `delayMs` y responde `504`: el pago queda consultable.            |
| `INTERMITTENT_FAILURE`      | Responde `503` una de cada tres solicitudes de forma determinista.                                 |
| `FAIL_FIRST_N`              | Responde `503` a las próximas `N` solicitudes y luego procesa los reintentos.                      |

Los escenarios aplican a cobros y reembolsos, pero no a las consultas (`GET`), para
que un pago siempre pueda conciliarse. Repetir una llave ya procesada devuelve el
resultado guardado sin volver a aplicar el escenario.

## Variables de entorno

| Variable                            | Por defecto        | Uso                                                    |
| ----------------------------------- | ------------------ | ------------------------------------------------------ |
| `PAYKLIK_API_KEY`                   | `payklik-demo-key` | Credencial de demostración de las rutas de pagos.      |
| `PAYKLIK_TIMEOUT_SCENARIO_DELAY_MS` | `6000`             | Espera de los escenarios `TIMEOUT_*` (mayor a 5 s).    |
| `PAYKLIK_BASE_LATENCY_MS`           | `0`                | Latencia base opcional (por ejemplo `800`) al responder. |
