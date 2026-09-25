# Javier Andrés Velásquez Bonilla — desarrollo de inventario y POS

**Área:** inventario multiubicación, reservas temporales y sincronización con POS. **Atributos:** consistencia de existencias, idempotencia y rendimiento concurrente.

## Bitácora de seguimiento individual

### 20 de septiembre — SGO2-8: inventario y disponibilidad

Se implementó el modelo de existencias por SKU y ubicación, separando stock físico, reservado y disponible (`disponible = físico - reservado`). El alcance considera 32 tiendas y dos centros de distribución, movimientos de entrada/salida/ajuste y trazabilidad del actor y motivo.

**Resultado:** una vista central responde disponibilidad sin confundir unidades comprometidas con unidades vendibles. **Siguiente foco:** conectar reservas temporales con checkout y verificar más de una ubicación. **Riesgo:** sobreventa por leer todo el stock físico como libre.

### 20 de septiembre — SGO2-10: POS Simulator

Se creó un proceso separado para recibir y consultar eventos de tiendas, con controles de salud, escenarios y reset. Un simulador parametrizado representa cada tienda y permite probar éxito, indisponibilidad, error HTTP y timeout sin instalar POS reales.

**Resultado:** ambiente repetible para ejercitar comunicación tienda-backend. **Siguiente foco:** implementar entregas de eventos y tratar ACK/fallos. **Riesgo:** acoplar el dominio a una tienda real o validar únicamente el camino exitoso.

### 23 de septiembre — SGO2-9: reservas temporales

Se agregó el ciclo de reserva, consulta, consumo y liberación. La reserva agrupa los artículos de manera transaccional, y la expiración libera unidades cuando la compra no se completa. Consumo y liberación deben tolerar reintentos sin aplicar dos veces el efecto.

**Resultado:** checkout puede apartar unidades durante el intento de compra sin tratarlas como venta definitiva. **Siguiente foco:** confirmar transiciones de consumo/liberación con checkout y pagos. **Riesgo:** dejar stock reservado indefinidamente o reservar parcialmente una orden.

### 23 de septiembre — SGO2-11: eventos POS de extremo a extremo

Se integró la generación de entregas por evento y tienda, persistiendo identificador, destino, versión, intentos, ACK y error. La entrega asíncrona usa Outbox/reintentos e idempotencia para aislar fallas por sucursal.

**Resultado:** un POS que falla no bloquea la propagación a los demás; su entrega queda observable y recuperable. **Siguiente foco:** revisar estados tras escenarios intermitentes. **Riesgo:** perder un evento o duplicar un movimiento al reintentar.

### 23–24 de septiembre — SGO2-12: validación de concurrencia

Se ejecutaron escenarios concurrentes de reservas e inventario y se contrastaron los resultados en las vistas operativas. El criterio es que balances y reservas terminen coherentes aunque varios clientes intenten comprar unidades limitadas a la vez.

**Resultado:** validación de consistencia del dominio y su integración POS. **Siguiente foco:** conservar pruebas de concurrencia si cambian checkout o contratos. **Riesgo:** carreras y falsos positivos que no aparecen en pruebas secuenciales.

## Retrospectiva

Las existencias se deben modelar como estados y movimientos, no como una cifra editable sin contexto. Separar reserva de venta permite razonar sobre expiración; concurrencia y deduplicación POS son parte del comportamiento correcto, no infraestructura opcional.
