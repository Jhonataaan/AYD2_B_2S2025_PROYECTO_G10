# Reproducciones locales de SGO3-14

Scripts que reproducen los huecos del checkout descritos en [`../../docs/seguridad-credito-amenazas.md`](../../docs/seguridad-credito-amenazas.md). El resultado de cada uno queda en [`../../docs/seguridad-credito-informe.md`](../../docs/seguridad-credito-informe.md).

**No forman parte de la suite de CI.** Demuestran defectos (abiertos o ya corregidos, para verificar su cierre), así que mientras el defecto esté abierto saldrían en rojo. Viven aquí, fuera de `Fase2/backend/apps/api/test/security/`.

| Script | Hallazgo | Qué comprueba |
| --- | --- | --- |
| `t13-reservation-id.mjs` | T1.3 | Checkout con un `reservationId` inventado (¿orden sin reservar stock, sobreventa?) y con el de otro cliente (¿consume su reserva?), con PayKlik y con crédito. |
| `t13-released-reservation.mjs` | T1.3 | Checkout con una reserva propia ya `RELEASED`, con crédito y con PayKlik (¿se crea la orden sin reservar nada?). |
| `t14-idempotency-key.mjs` | T1.4 | `Idempotency-Key` de otro cliente (¿devuelve su orden, su entrega y su solicitud de crédito?) y la misma llave con otro payload (¿`409` o la orden original?). |
| `h02-credit-decision.mjs` | H-02 y H-21 | Con el worker detenido, dos clientes calentados compran a crédito y a uno se le registran 3 incidencias; al reanudar, ¿el que cumple queda `APPROVED`, el otro `REJECTED` por incidencias, y `GET` de la solicitud devuelve `200` a su dueño y `403` a otro? Detiene y reanuda `sgo-diag-worker-1`. |
| `h21-moroso-fixture.mjs` | H-21 | Reproduce por SQL la siembra del moroso y del cliente elegible de los E2E de compra (venta impaga de hace 40 días): ¿el moroso sigue `INELIGIBLE / POLICY_CRITERIA_NOT_MET` y el elegible `ELIGIBLE`? |
| `h07-payment-race.mjs` | H-07 | Pares de pagos concurrentes con la misma `Idempotency-Key` (200 por defecto, `--pairs` o `REPRO_PAIRS`): ¿algún par recibe `409`? Comprueba por SQL que no haya doble cobro. |
| `h20-payload-too-large.mjs` | H-20 | Cuerpo JSON de 200 KB en el checkout (¿`413` o `500`?) y, como control, un JSON malformado (`400`). |
| `t24-invalid-order-id.mjs` | T2.4 | `orderId` con formato inválido en las rutas de crédito del checkout (¿`500`?). |

Cada script imprime lo observado y termina con un veredicto por caso: **REPRODUCIDO**, **PARCIAL** o **NO REPRODUCIDO**.

## Salvaguardas

- **Solo la pila local.** `TARGET_URL` debe apuntar a `localhost`, `127.0.0.1` o `[::1]`. El acceso SQL debe ser el modo `compose` del harness con `LOAD_COMPOSE_PROJECT=sgo-diag`. Cualquier otro destino se rechaza antes de crear nada (`lib/repro.mjs`).
- **Datos propios.** Cada script crea sus clientes, SKU y stock con `Fase3/load/fixtures/prepare.mjs`, bajo un run-id `sec…`, y los limpia al final con `cleanup.mjs`, también si falla. La limpieza libera las reservas activas y desactiva los SKU y clientes del run-id. Las órdenes de prueba quedan en la base local descartable de `sgo-diag`.
- **Datos personales enmascarados.** La entrega de la víctima usa datos ficticios, y el nombre, el teléfono y la dirección se imprimen enmascarados.
- **Sin dependencias npm.** Solo usan módulos de Node y los módulos del harness de carga.

## Uso

Desde la raíz del repositorio, con la pila de `Fase2/` levantada en el proyecto `sgo-diag` (migrada y con `identity-seed`). Las contraseñas llegan solo por entorno:

```powershell
$env:TARGET_URL = 'http://localhost:<puerto>/api'
$env:LOAD_COMPOSE_PROJECT = 'sgo-diag'
$env:LOAD_CLIENT_PASSWORD = Read-Host 'Contraseña semilla local' -MaskInput
$env:LOAD_STOCK_PASSWORD = $env:LOAD_CLIENT_PASSWORD
node Fase3/security/repro/t24-invalid-order-id.mjs
node Fase3/security/repro/t14-idempotency-key.mjs
node Fase3/security/repro/t13-reservation-id.mjs
node Fase3/security/repro/t13-released-reservation.mjs
node Fase3/security/repro/h07-payment-race.mjs --pairs 200
node Fase3/security/repro/h20-payload-too-large.mjs
node Fase3/security/repro/h02-credit-decision.mjs
node Fase3/security/repro/h21-moroso-fixture.mjs
Remove-Item Env:LOAD_CLIENT_PASSWORD,Env:LOAD_STOCK_PASSWORD
```

Si la pila se levantó con un archivo de variables distinto de `Fase2/.env`, indícalo en `LOAD_COMPOSE_ENV_FILE`; también pueden hacer falta `JWT_SECRET` y `AUTH_SEED_PASSWORD` en el entorno para que compose interpole el archivo.

Los `t13` y `t14` calientan clientes de crédito con compras pagadas. Esperan a que los jobs ERP lleguen a `SUCCESS`, lo que tarda uno o dos minutos.
