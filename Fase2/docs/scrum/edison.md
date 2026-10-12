# Edison Garcia — desarrollo de pagos y finanzas

**Área:** simulación PayKlik, pagos, conciliación y auditoría financiera. El énfasis de calidad fue proteger operaciones monetarias, tolerar respuestas inciertas y dejar trazabilidad consultable.

## Bitácora de seguimiento individual

### 21 de septiembre — SGO2-18: PayKlik Simulator

Se preparó el actor externo simulado y su adaptador HTTP antes de depender de un proveedor real. El contrato cubre operaciones de pago, consulta y reembolso con idempotency key; el simulador permite respuestas de éxito, rechazo, timeout antes/después de procesar y errores de servidor.

**Resultado:** un proveedor controlable para reproducir tanto confirmaciones como fallas. **Siguiente foco:** consumirlo desde el dominio de pagos y comprobar que el estado local corresponde a la respuesta externa. **Riesgo atendido:** probar únicamente el camino feliz o depender de credenciales de un servicio real.

### 21 de septiembre — SGO2-19: pagos de extremo a extremo

Se conectó el pago con la orden, el monto calculado por el backend y el adaptador PayKlik. La operación mantiene estados explícitos como pendiente, aprobado, rechazado o desconocido, y soporta consulta y reembolso. Los estados no se deben decidir usando un monto enviado como autoridad desde el navegador.

**Resultado:** flujo de pago integrado con la orden. **Siguiente foco:** conciliar estados que quedan inciertos cuando la respuesta se pierde. **Riesgo atendido:** doble cobro o discrepancia entre la operación en PayKlik y la orden local.

### 21–22 de septiembre — SGO2-20: contingencia y conciliación

Se incorporó manejo de timeouts y recuperación con consulta por clave idempotente antes de volver a cobrar. Una respuesta desconocida se conserva como pendiente de conciliación; no se transforma automáticamente en rechazo. El flujo usa Outbox/reintentos para ejecutar trabajo recuperable fuera de la petición.

**Resultado:** el sistema puede resolver la diferencia entre timeout y operación realmente procesada. **Siguiente foco:** mantener casos de TIMEOUT_AFTER_PROCESSING y fallos intermitentes en pruebas. **Riesgo atendido:** repetir una operación que PayKlik ya aprobó o abandonar una operación que nunca se procesó.

### 22 de septiembre — SGO2-21: auditoría y panel financiero

Se registraron eventos críticos de pago/reembolso con actor, orden, correlación, resultado y estados antes/después, procurando que las correcciones se agreguen como nuevos eventos en vez de editar el pasado. El panel de Finanzas permite consultar la historia autorizada.

**Resultado:** las acciones monetarias dejan rastro para revisión. **Siguiente foco:** asegurar que el acceso a auditoría quede limitado al personal financiero. **Riesgo atendido:** pérdida de evidencia o exposición de información de pagos a roles no autorizados.

### 22 de septiembre — SGO2-22: seguridad y resiliencia de pagos

Se validaron controles de autorización, repetición/idempotencia, estados UNKNOWN y fallas del simulador. La comprobación cubre pago, conciliación financiera y administración del simulador con roles diferenciados.

**Resultado:** suite de verificación del límite de seguridad y comportamiento degradado del dominio. **Siguiente foco:** ampliar pruebas si se agregan nuevos estados o nuevos métodos de cobro. **Riesgo atendido:** acceso cruzado, replay o una pantalla técnica accesible a usuarios comunes.

## Retrospectiva

El hallazgo central es que el proveedor y PostgreSQL no comparten una transacción distribuida. Por eso UNKNOWN y conciliación no son detalles cosméticos: forman parte del modelo de dominio. Las claves idempotentes y la auditoría hacen posible recuperar sin suponer que un timeout significa que PayKlik no procesó el cobro.
