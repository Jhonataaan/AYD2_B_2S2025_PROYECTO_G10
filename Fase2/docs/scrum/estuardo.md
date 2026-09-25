# Daniel Estuardo Salvatierra Macajola — desarrollo de órdenes y logística

**Área:** LogiExpress, órdenes, checkout, despacho y validación integral. **Atributos:** consistencia transaccional, idempotencia y continuidad del flujo.

## Bitácora de seguimiento individual

### 21–23 de septiembre — SGO2-25: LogiExpress Simulator

Se habilitó el actor logístico independiente y su adaptador REST antes de integrar el despacho. El simulador crea guías y tracking, recibe cambios de estado y puede enviar webhooks; sus escenarios controlan éxito, dirección inválida, errores, timeout después de crear guía y eventos duplicados.

**Resultado:** pruebas repetibles del contrato logístico y sus callbacks. **Siguiente foco:** vincular envío con la orden y verificar firma/deduplicación de webhooks. **Riesgo:** perder la referencia de guía si el proveedor procesa pero la respuesta se pierde.

### 20 de septiembre — SGO2-13: órdenes y consulta de estado

Se implementó el núcleo persistente de órdenes con snapshot de artículos y precios al momento de compra, canal, total y estado. El historial registra cada transición y su contexto, de modo que cambios posteriores del catálogo no alteren una venta pasada.

**Resultado:** consulta del estado actual con trazabilidad de las transiciones. **Siguiente foco:** coordinar las transiciones con pagos, notificaciones y despacho. **Riesgo:** aceptar estados inválidos o modificar pedidos históricos al cambiar el catálogo.

### 21 de septiembre — SGO2-14: checkout y orquestación

Se conectó la conversión del carrito en checkout idempotente con las capacidades de carrito, reserva, orden, pago y Outbox. Las llamadas a servicios externos se realizan fuera de transacciones largas; cada paso conserva el resultado necesario para continuar o compensar el proceso.

**Resultado:** checkout inicia la compra sin depender de una única transacción distribuida. **Siguiente foco:** probar errores parciales con servicios reales y contratos compartidos. **Riesgo:** mantener locks mientras se espera HTTP o duplicar una orden por reintento del cliente.

### 23 de septiembre — SGO2-16: despacho y seguimiento

Se implementó selección de origen usando stock reservado, creación de envío/guía y registro de eventos de tracking. La guía se solicita solo cuando la orden cumple las condiciones de pago y facturación; webhooks actualizan envío y, cuando corresponde, el estado de la orden.

**Resultado:** seguimiento logístico conectado con la orden. **Siguiente foco:** asegurar deduplicación de callbacks y consistencia entre estado del envío e historial de la orden. **Riesgo:** reflejar un cambio repetido o despachar una orden que todavía no está lista.

### 23–24 de septiembre — SGO2-17: validación de diez pasos del MVP

Se recorrió la integración completa con datos reproducibles y simuladores: desde catálogo/carrito y reserva, hasta pago, auditoría, factura, despacho, ERP, POS y notificación, incluyendo escenarios relevantes de falla.

**Resultado:** verificación de que los contratos funcionan integrados y no solo en pruebas aisladas. **Siguiente foco:** conservar la secuencia E2E y la evidencia para regresiones. **Riesgo:** defectos de orden entre módulos que solo emergen al ejecutar la compra completa.

## Retrospectiva

Checkout actúa como orquestador, no como una gran transacción que abarque todos los proveedores. La separación de pasos y la idempotencia permiten recuperarse de respuestas repetidas o perdidas, pero la validación integral es lo que comprueba que cada módulo interpreta los estados de la misma forma.
