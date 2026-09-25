# Jhonatan Ivan Guoz Tubac — Scrum Master y desarrollo

**Responsabilidad de coordinación:** facilitar el flujo de trabajo, mantener visibles dependencias/bloqueos y ayudar a que los tickets avancen hacia validación. **Área técnica:** backbone, Outbox, mensajería, despliegue y carga. En estos tickets se priorizaron resiliencia, disponibilidad, observabilidad y rendimiento.

## Bitácora de seguimiento individual

Las fechas indican movimientos e hitos visibles en Linear; cada registro describe la contribución técnica asociada al ticket.

### 06–10 de septiembre — SGO2-1: backbone y entorno inicial

El primer bloque estableció la base compartida para que las demás personas pudieran trabajar sin montar cada módulo desde cero. El alcance cubrió el backend NestJS modular, PostgreSQL/migraciones, Docker Compose, entry points separados para API y worker, validación y contratos iniciales. También dejó health checks, manejo común de errores y trazabilidad de solicitudes como capacidades transversales.

**Resultado para el equipo:** un punto de partida común sobre el que se conectaron los dominios. **Siguiente foco:** construir infraestructura asíncrona reutilizable y acordar cómo publican sus trabajos los módulos. **Riesgo atendido:** que cada feature inventara su propio arranque, configuración o contrato.

### 20 de septiembre — SGO2-3: Outbox transaccional y panel técnico

Se materializó el almacenamiento durable de jobs en PostgreSQL, con `enqueue()` dentro de la transacción de negocio y deduplicación por tipo/clave. El proceso worker reclama lotes mediante `FOR UPDATE SKIP LOCKED`, asigna leases, despacha handlers registrados por `jobType` y conserva intentos, errores saneados y estados `RETRY_SCHEDULED`/`DEAD_LETTER`. Los reintentos usan backoff exponencial con jitter; el panel ADMIN permite inspección y reproceso autorizado con proyección segura del payload.

**Siguiente foco:** conectar productores de cada dominio, probar caídas/reintentos y mantener idempotencia en los consumidores. **Riesgo atendido:** no perder el trabajo confirmado con una operación de negocio ni ejecutar simultáneamente el mismo lease en varios workers.

### 20–24 de septiembre — SGO2-29: mensajería y notificaciones

Se conectaron eventos de orden, incidencia y envío con handlers versionados y una capa `NotificationPort`. El worker consulta preferencias/contactos, registra resultado por usuario/canal en PostgreSQL y llama mediante HTTP al simulador Messaging. El simulador permite SUCCESS y escenarios de error/timeout para ejercitar reintentos; el cliente consulta historial en `/account/notifications` y administración gestiona escenarios desde el panel técnico.

**Siguiente foco:** comprobar el flujo al originarse eventos reales de los dominios y preservar la deduplicación por canal ante éxitos parciales. **Riesgo atendido:** una falla de mensajería no debe revertir la orden ni provocar que se repita un canal ya entregado. El adaptador actual simula entregas; no envía SMTP/SMS/PUSH reales.

### 23–24 de septiembre — SGO2-28: despliegue y recuperación

El bloque endureció la ejecución en contenedores con API replicada detrás de Nginx, health/readiness, reinicio y cierre controlado. Se revisó el procedimiento de recuperación y el script `verify-recovery.ps1`; la disponibilidad depende de que ambas réplicas y la base compartida estén sanas, no de una garantía automática ante cualquier fallo de máquina.

**Siguiente foco:** repetir recuperación tras cambios de infraestructura. **Riesgo atendido:** convertir “hay dos réplicas” en una afirmación no probada; la prueba debe confirmar health y continuidad observables.

### 23–24 de septiembre — SGO2-30: carga 8x y fallas

Se ejecutó la validación final con base y carga 8x, métricas de latencia/errores y escenarios de fallo. Durante la carga se corrigieron dos problemas de checkout: liberar la conexión transaccional antes de limpiar el carrito y generar números de orden sin colisiones concurrentes. Se conservaron resultados y evidencia bajo `Fase2/docs/fase2/evidencia/sgo2-30/`.

**Resultado:** los recorridos de validación registrados terminaron en PASS tras los fixes. **Riesgo atendido:** aceptar una carga nominal sin probar carreras, fallos del proveedor o recuperación.

## Retrospectiva

La base asíncrona fue útil solo cuando los módulos productores y handlers respetaron contratos e idempotencia. Las fallas visibles durante carga recordaron que la corrección transaccional no se valida únicamente leyendo código: se necesitan ejecuciones concurrentes y evidencia repetible. Como Scrum Master, el aprendizaje principal es hacer visibles temprano las dependencias y bloqueos que cruzan más de un ticket.
