# ADR-028: Identificador canónico del cliente en el crédito propio

> **Estado:** propuesto (SGO3-14), pendiente de revisión del equipo. Ya está implementado en `develop` como corrección del hallazgo H-02 de [`seguridad-credito-informe.md`](../compartidos/seguridad-credito-informe.md).
> El crédito identifica al cliente por `identity.users.id`. El historial del ERP se consulta con su clave propia, `identity.customers.id`, que se obtiene a partir de `users.id` solo en el borde con el ERP. No cambia lo que guarda el ERP ni los umbrales de la política.

## 1. Contexto

Un cliente tiene dos identificadores:

- **`users.id`** (cuenta): lo usan `orders.orders.customer_id`, `credit.credit_applications.customer_id` (FK a `identity.users`), las obligaciones, `support.incidents.customer_id` y el JWT (`sub`).
- **`customers.id`** (perfil): lo usan el carrito, la elegibilidad del checkout y el historial del simulador ERP. Las ventas y los pagos se registran en el ERP con este id (`checkout.service.ts`, payload de venta; `libs/payments/src/erp-payment-outbox.ts`, que traduce `users.id` → `customers.id`).

El worker decidía con el id guardado en la solicitud (`users.id`) y consultaba el ERP con él. Como el ERP no tiene historial bajo ese id, todo cliente con perfil quedaba `REJECTED / INSUFFICIENT_HISTORY` (corridas de carga del 13/10: 44 de 44, 18 de 18, 14 de 14 y 9 de 9). Además, `GET .../credit-application` comparaba con `customers.id` y devolvía `null` a su dueño. Los E2E de compra enmascaraban el defecto porque siembran historial ERP bajo ambos ids.

## 2. Alternativas

| Alternativa | Ventajas | Riesgos / costo | Evaluación |
| --- | --- | --- | --- |
| (a) `users.id` canónico; traducir a `customers.id` solo al consultar el ERP | Diff mínimo y sin migración; respeta las FK existentes; coincide con la traducción que ya hace el outbox de pagos | Hay una traducción más (una lectura de `identity.customers`) | **Elegida** |
| (b) Registrar también las ventas del ERP con `users.id`, como antes de `16e0ecd` | La decisión encuentra historial sin traducir | Cambia lo que guarda el ERP y duplica el historial bajo dos claves; el historial de un cliente queda partido | Descartada |
| (c) Unificar todo en un solo id (cambiar la clave del ERP o las FK) | Un solo identificador en todo el sistema | Cambia el contrato y los datos del ERP o exige migrar FK; diff grande a días de la entrega | Descartada para Fase 3 |

## 3. Decisión

1. **Id canónico del crédito: `users.id`.** Solicitudes, obligaciones, propiedad y autorización usan el id de la cuenta del JWT.
2. **Clave del ERP: `customers.id`, o `users.id` si el cliente no tiene perfil.** La obtiene `CreditStore.findById` con un `LEFT JOIN identity.customers` (campo `erpCustomerId`), y la decisión la usa solo para consultar el historial (`credit-decision.service.ts`).
3. **Incidencias:** el contador acepta cualquiera de los dos ids y los resuelve a `users.id`, que es lo que guarda `support.incidents`. Así la regla de incidencias se aplica tanto en la elegibilidad del checkout (que llega con `customers.id`) como en la decisión.
4. **Consulta de la solicitud:** una vez autorizada (dueño o personal), se busca con el `users.id` del dueño de la orden. El acceso cruzado sigue respondiendo `403`.

## 4. Consecuencias

- La decisión evalúa el historial real del cliente: la regla de incidencias se aplica y la verificación del harness de carga C12b queda en OK. Que un cliente que cumple la política quede `APPROVED` dependía además de **H-21**, ya corregido (sección 5).
- La siembra doble de los E2E de compra deja de ser necesaria. Se recomienda retirarla cuando este cambio esté en `develop`, para que los E2E no oculten otra divergencia de ids.
- Toda integración nueva con el ERP debe traducir `users.id` → `customers.id` en su borde, como el outbox de pagos y la decisión. No debe guardar `customers.id` en tablas del crédito.
- Queda pendiente, fuera de este ADR, decidir si el carrito y la elegibilidad del checkout deben pasar también a `users.id`.

## 5. Adenda (14/10/2026): ventas impagas en el ERP

Al corregir el id apareció H-21: el simulador ERP contaba como impaga toda venta sin pago, incluida la compra a crédito que la decisión estaba evaluando, porque el checkout registra la venta antes de que el worker decida. El resultado dependía de qué job procesara antes el worker.

**Decisión del equipo (opción 1):** el ERP cuenta como impaga solo una venta **vencida**, es decir, cuya fecha más el plazo (`ERP_CREDIT_TERM_DAYS`, 30 días por defecto, el mismo del crédito propio) ya pasó, y que no tiene pago. No cambia lo que guarda el ERP ni los umbrales de la política. Con esto, la decisión ya no depende del orden en que se procesen la venta y la evaluación: en el perfil reducido LOAD-02, 44 de 44 solicitudes quedaron `APPROVED` en tres corridas, y un cliente con una venta vencida sin pago sigue rechazado.
