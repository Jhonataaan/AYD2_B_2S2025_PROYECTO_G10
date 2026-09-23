# ADR 022: Exportación Periódica de Ventas hacia ERP Core Legacy (AS/400)

## Contexto
Siguiendo la especificación de integración legacy [Orden 07/30 · Paso 3/5], el sistema SGO-Logic debe consolidar y exportar periódicamente todas las ventas confirmadas hacia el sistema contable legacy AS/400.

Los requisitos y restricciones clave del negocio son:
1. **Desatendido y Periódico**: El proceso debe ejecutarse automáticamente sin intervención manual mediante un worker programado cada 30 minutos.
2. **Unicidad e Idempotencia**: Ninguna orden confirmada puede figurar en más de un lote aceptado, evitando discrepancias de facturación o duplicaciones contables.
3. **Determinismo e Integridad Criptográfica**: El contenido generado (CSV/XML) debe ser estrictamente determinista y acompañarse de un hash SHA-256 para verificar la integridad contra el receptor.
4. **Precisión Financiera**: Se debe erradicar cualquier error de redondeo derivado de punto flotante IEEE 754 mediante aritmética entera fija en centavos (`BigInt`).
5. **Visibilidad y Control Operativo**: El estado real del lote y su trazabilidad deben ser visibles en el frontend tras refresh para roles autorizados (`ADMIN` y `FINANCE`), con opción de descarga de archivo idéntico.
6. **No Invasión Legacy**: El sistema AS/400 real no debe ser alterado; la comunicación se canaliza a través de un puerto de integración desacoplado (`ErpExportPort`).

## Decisión

### 1. Modelo de Datos y Persistencia Atómica (`billing`)
Se crearon dos tablas en el esquema `billing`:
- `billing.erp_batches`: Almacena el identificador del lote, `idempotency_key`, rango temporal, conteo de ventas, monto total (`NUMERIC(12,2)`), formato (`CSV`/`XML`), checksum SHA-256, contenido crudo del archivo, estado (`SENT`, `ACCEPTED`, `REJECTED`, `FAILED`), respuesta/ACK del receptor ERP y contador de intentos.
- `billing.erp_exported_sales`: Tabla puente que vincula `order_id` con `batch_id`, registrando el monto transferido y el estado de la venta en el lote (`PENDING`, `ACCEPTED`, `REJECTED`).

Se implementó una restricción de unicidad y exclusión lógica: la consulta `findUnexportedSales` filtra órdenes confirmadas que no existan previamente con estado `ACCEPTED` en `erp_exported_sales`. La creación del lote y el bloqueo de órdenes se realizan dentro de una transacción TypeORM atómica.

### 2. Formateo Determinista y Precisión Monetaria (`ErpExportFormatter`)
- **Orden determinista**: Las ventas se ordenan alfanuméricamente por `order_number` antes de serializar, garantizando que el archivo y su hash SHA-256 sean 100% reproducibles.
- **Aritmética en centavos**: Se acumulan los subtotales convirtiendo a centavos enteros con `BigInt`, dividiendo entre 100 únicamente al momento del formateo final.
- **Integridad**: Se genera el checksum SHA-256 sobre el string UTF-8 generado y se envía en los metadatos de transmisión.

### 3. Ejecución Periódica (`ErpExportSweeper`)
- Se implementó un sweeper periódico en el worker (`apps/worker`) con un intervalo configurado de 30 minutos (1,800,000 ms).
- Si no existen ventas confirmadas pendientes, el ciclo termina limpiamente sin persistir lotes vacíos ni generar tráfico innecesario.
- Si existen ventas, se genera el lote, se transmite vía `ErpExportPort` y se actualiza el estado según el ACK (`RECEIVED` -> `ACCEPTED`, o fallos con sus causas).

### 4. Endpoints Operativos y Control de Acceso (`OperationsErpController`)
Se expusieron endpoints en `/operations/erp/`:
- `GET /batches`: Listado paginado con filtros, restringido a roles `ADMIN` y `FINANCE`.
- `GET /batches/:batchId`: Detalle con lista de ventas asociadas y respuesta de auditoría ERP.
- `GET /batches/:batchId/download`: Descarga del archivo exacto almacenado en base de datos con cabeceras `Content-Type` y `Content-Disposition`.
- `POST /batches/:batchId/retry`: Reintento manual controlado, restringido estrictamente a `ADMIN`.
- `GET /schedule`: Consulta del intervalo activo del worker cron.

### 5. Frontend y Trazabilidad Operativa
- Pantalla implementada en `/operations/erp/batches` con indicadores visuales de estado (`ACCEPTED`, `REJECTED`, etc.), desglose de órdenes, métricas de lote y descarga directa del archivo generado.
- Integración en la barra de navegación (`AppShell`) condicionada a roles `ADMIN` y `FINANCE`.

## Consecuencias

### Positivas
- Se cumple con la exigencia de exportación periódica desatendida hacia el simulador AS/400.
- Garantía matemática contra la duplicación contable y discrepancias por redondeo de punto flotante.
- Trazabilidad y auditoría completa: cualquier auditor puede cotejar el hash SHA-256 del archivo descargado con el registrado en el ACK del receptor.
- Pruebas automatizadas unitarias en `@sgo/erp-export` (`erp-export.service.spec.ts`) que corren en CI de forma inmediata sin dependencias complejas.

### Consideraciones
- Si el receptor ERP se encuentra caído temporalmente, el worker marca el lote como `FAILED` e incrementa el contador de intentos; el administrador puede consultar el motivo exacto desde la interfaz web o reintentar el lote.