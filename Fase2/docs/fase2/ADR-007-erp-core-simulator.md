# ADR 007: Crear ERP-Core Simulator y adaptador CSV/XML

## Contexto
En el marco de la integración con el sistema legacy AS/400 [Orden 07/30 · Paso 2/5], el sistema SGO-Logic requiere exportar periódicamente lotes de ventas en formatos estructurados (CSV y XML). Antes de habilitar los procesos batch de exportación periódica, es indispensable contar con un receptor legacy simulado que reproduzca fielmente el comportamiento de red, reglas de formato, fallas transitorias y reintentos del entorno productivo.

El diseño debe garantizar que:
1. Las fallas de red posteriores al procesamiento del receptor (ACKs perdidos) no generen duplicación de ventas.
2. El entorno del simulador permanezca aislado de la base de datos y lógica principal de negocio.
3. El frontend de administración técnica pueda operar y cambiar escenarios sin exponer el simulador a la red pública.

## Decisión

### 1. Desacoplamiento de Servicios y Contenedor Dedicado
- Se implementa `ERP-Core Simulator` como un microservicio independiente en NestJS (`apps/erp`), empaquetado en su propio contenedor Docker (`sgo-logic-erp`).
- El simulador no comparte persistencia con la base de datos PostgreSQL de negocio; mantiene un almacenamiento en memoria indexado durante la sesión de pruebas.
- No se expone ningún puerto del simulador al exterior en producción; toda interacción desde el navegador pasa por `SGO-Logic` (API Gateway / Backend) actuando como proxy seguro con rol `ADMIN`.
- Todas las respuestas del simulador declaran explícitamente su naturaleza simulada (`service: "erp-core-simulator"`, `system: "AS/400 Legacy Sales Importer"`).

### 2. Contrato de Ingesta y Recálculo de Lotes
- El endpoint `POST /imports/sales` acepta payloads en formatos CSV y XML.
- Regla de validación: El simulador valida delimitadores, consistencia de columnas y etiquetas requeridas, recalculando de forma independiente la cantidad de registros (`lineCount`) y el monto total (`totalCalculated`) para contrastarlo contra discrepancias declaradas.

### 3. Estrategia de Idempotencia y Deduplicación
Para mitigar la pérdida de acuse de recibo (ACK) en entornos de red inestables o timeouts del cliente:
- Se implementa un doble mecanismo de indexación para deduplicación:
  - **Header `idempotency-key`**: Identificador único emitido por el emisor por cada intento/lote.
  - **Hash SHA-256 (`checksum`)**: Calculado sobre el contenido crudo del archivo (`rawContent`).
- Si un lote reenviado coincide con una clave de idempotencia o un checksum ya registrado:
  - No se inserta una nueva importación ni se recalculan saldos.
  - Se retorna el registro preexistente con código de estado HTTP exitoso idempotente (`200 OK` / `201 Created`), preservando el `importId` original.

### 4. Simulación de Escenarios Operativos
Se incorpora la gestión de escenarios de prueba vía API administrativa (`/__admin/scenario`):
- `ACCEPTED`: Procesamiento normal y aceptación de lotes válidos.
- `REJECTED_FORMAT`: Simulación de rechazo por discrepancias estructurales o de totales (HTTP 400/422).
- `HTTP_500`: Falla interna del sistema AS/400.
- `TIMEOUT_AFTER_IMPORT`: Retardo deliberado para forzar timeouts del cliente tras la persistencia interna.
- `FAIL_FIRST_N`: Simulación de fallos intermitentes transitorios que se recuperan tras $N$ reintentos.

## Consecuencias

### Positivas
- Se valida y prueba el adaptador `ErpExportPort` contra un receptor con comportamiento determinista antes de activar los workers de exportación.
- Seguridad reforzada al no exponer el simulador fuera de la red interna de Docker.
- Se previene la sobreescritura o duplicación contable ante reintentos automáticos del worker.

### Mitigaciones
- Al residir los registros en memoria dentro del simulador, un reinicio del contenedor restablece el estado; esto se alinea con el propósito de pruebas controladas y la existencia del endpoint `POST /__admin/reset`.