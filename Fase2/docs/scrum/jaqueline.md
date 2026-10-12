# Jaqueline Calanche — desarrollo de integraciones e incidencias

**Área:** SAT, ERP, facturación electrónica, exportación e incidencias. **Atributos:** interoperabilidad, trazabilidad y recuperación ante fallos externos.

## Bitácora de seguimiento individual

### 21–22 de septiembre — SGO2-23: SAT Simulator

Se preparó un receptor fiscal independiente y su adaptador XML. El simulador valida el XML con el esquema local de demostración y conserva respuesta/autorización ficticia; sus escenarios permiten certificar, rechazar por formato, retrasar, fallar HTTP o expirar después de recibir.

**Resultado:** integración fiscal comprobable sin conexión al SAT real. **Siguiente foco:** usar el adaptador desde facturación y preservar clave idempotente al consultar/reintentar. **Riesgo:** confundir aceptación HTTP con certificación fiscal.

### 23 de septiembre — SGO2-24: ERP-Core Simulator

Se creó el receptor simulado para lotes CSV/XML, validación de estructura, recálculo de cantidades y totales, y consulta del resultado por ID/checksum. Los escenarios incluyen aceptación, formato rechazado, error HTTP, timeout posterior a importación y falla intermitente.

**Resultado:** entorno aislado para desarrollar y probar el contrato legado. **Siguiente foco:** enviar exportaciones deterministas y verificar ACK. **Riesgo:** un timeout después de importar puede producir lotes duplicados si no se deduplica.

### 22–23 de septiembre — SGO2-26: facturación electrónica

Se enlazó la orden pagada con la creación de factura pendiente, generación/validación de XML y envío asíncrono a SAT mediante Outbox. El estado fiscal se conserva por separado del estado de pago; una factura certificada, rechazada o pendiente debe poder consultarse desde la operación de la orden.

**Resultado:** factura de demostración trazable con referencia del simulador. **Siguiente foco:** comprobar recuperación de respuestas retardadas y rechazos. **Riesgo:** duplicar facturas al reintentar o alterar el XML después del envío.

### 22–23 de septiembre — SGO2-27: exportación ERP

Se agregó consolidación periódica de ventas confirmadas/conciliadas y generación CSV/XML determinista con checksum, lote, intentos y confirmación del receptor. La frecuencia puede reducirse en demo mediante configuración.

**Resultado:** exportación observable y repetible. **Siguiente foco:** verificar que ventas ya exportadas no reaparezcan en otro lote y conciliar timeouts posteriores a importación. **Riesgo:** duplicados, pérdida de ACK y diferencias de totales.

### 23 de septiembre — SGO2-15: incidencias, cambios y devoluciones

Se implementó el registro del caso ligado a la venta original, con artículos/cantidades, motivo, tipo y transiciones de aprobación/rechazo/proceso. Los efectos sobre reembolso e inventario se coordinan mediante contratos de dominio y conservan referencias de compensación.

**Resultado:** el caso mantiene trazabilidad desde la solicitud hasta sus efectos. **Siguiente foco:** cubrir transiciones y fallos parciales entre reembolso y reintegro de stock. **Riesgo:** procesar dos veces una devolución o aceptar cantidades mayores a las compradas.

## Retrospectiva

Los simuladores hacen visibles respuestas ambiguas, lentas y duplicadas que deben formar parte del contrato. En facturación y ERP se necesitan identificadores y persistencia para consultar o conciliar; no basta inferir éxito por el código HTTP.
