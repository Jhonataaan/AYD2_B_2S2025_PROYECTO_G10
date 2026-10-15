# Matriz de trazabilidad y escenarios de calidad — Fase 3

> **Estado:** decisiones de arquitectura aceptadas; escenarios de validación. Los perfiles de carga y umbrales numéricos deben medirse antes de llamarlos SLA.

## 1. Trazabilidad de requisitos
| Código | Requisito / driver | Cobertura documental inicial |
| --- | --- | --- |
| RF1 | Ruta existente PayKlik y nueva modalidad de crédito propio | [ADR-025](../adrs/ADR-025-modalidad-credito-doble-ruta-checkout.md), contratos iniciales en `Fase2/backend/libs/contracts/src/credit` |
| RF2 | Elegibilidad con hechos del ERP, sin convertir ausencia de datos en una decisión arbitraria | [ADR-026](../adrs/ADR-026-acceso-historial-erp-elegibilidad.md), contratos de historial y elegibilidad |
| RF3 | Nuevo estilo de notificaciones que conviva con Outbox y funcione a través de las réplicas API | [ADR-027 aceptado](../adrs/ADR-027-estilo-event-driven-notificaciones-outbox.md), [DDA](./DDA-ampliacion-credito.md) |
| AR1 | Aislar fallas del ERP/Crédito y evitar regresiones en PayKlik | [ADR-025](../adrs/ADR-025-modalidad-credito-doble-ruta-checkout.md), [ADR-026](../adrs/ADR-026-acceso-historial-erp-elegibilidad.md) |
| DOC1 | Mantener decisiones, diagramas editables y casos de validación trazables | Documentación de `Fase3/docs/`; ADR aceptados y refinamientos de implementación trazables |

## 2. Escenarios propuestos de validación

Los siguientes son escenarios, no garantías de rendimiento. El equipo debe aprobar el perfil de carga, las métricas, los umbrales y el ambiente antes de declarar un SLA.

### QA-01: Carga y latencia de elegibilidad

- **Estímulo:** ejecutar consultas de elegibilidad con una mezcla acordada de datos disponibles, ausencia de historial y ERP lento.
- **Respuesta esperada:** registrar latencia, errores, uso de PostgreSQL/ERP y efecto de cualquier caché; no bloquear indefinidamente la petición.
- **Criterio por acordar:** perfil de concurrencia, latencia objetivo y tasa de error aceptable.

### QA-02: ERP no disponible o lento

- **Estímulo:** detener el simulador ERP, forzar error o retrasar la respuesta.
- **Respuesta esperada:** adapter informa `UNAVAILABLE` según el contrato aprobado y Checkout maneja el caso de forma explícita; probar por separado que PayKlik sigue su flujo existente.
- **Criterio por acordar:** timeout, fallback y efecto de una solicitud de crédito pendiente.

### QA-03: Idempotencia de una solicitud de crédito

- **Estímulo:** repetir el mismo comando con la misma clave de idempotencia, incluyendo reintento de red y doble envío.
- **Respuesta esperada:** no crear órdenes ni obligaciones duplicadas; la respuesta debe seguir el contrato v1 aprobado.
- **Criterio por acordar:** almacenamiento y ventana de expiración de la clave.

### QA-04: Reinicio del worker Outbox

- **Estímulo:** reiniciar el worker mientras existe un trabajo pendiente de notificación.
- **Entorno:** tabla `integration.outbox_jobs` en PostgreSQL.
- **Respuesta esperada:** el trabajo durable vuelve a ser procesable; un consumo repetido no duplica el registro visible de notificación.
- **Criterio por acordar:** tiempo de recuperación y evidencia de logs/estado. La semántica del worker es al menos una vez, no “exactamente una vez”.

### QA-05: Frescura y ausencia de historial

- **Estímulo:** consultar datos recientes, datos antiguos y cliente sin hechos previos.
- **Respuesta esperada:** reflejar `observedAt` y estados factuales del contrato; `NO_HISTORY` se trata según política aprobada, no como mora implícita.
- **Criterio por acordar:** ventana de frescura y si se requiere caché.

### QA-06: SSE y resincronización entre las dos réplicas

- **Estímulo:** conectar clientes por Nginx a distintas réplicas, cambiar el estado de una fila en `notifications.notification_history`, duplicar la entrega y desconectar/reconectar un cliente o el listener de una API.
- **Respuesta esperada:** ambas réplicas reciben la señal PostgreSQL; SSE solo avisa el cambio al usuario dueño de la fila. Al conectar/reconectar, el cliente consulta `/account/notifications` y recupera el estado actual persistido aunque se haya perdido un `NOTIFY`. El cliente envía el Bearer token en el encabezado con `fetch` y no lo expone en la URL.
- **Límite:** se recupera el estado actual del historial retenido; no se promete replay de cada estado intermedio, porque la tabla existente actualiza una fila por entrega/canal.
- **Criterio por acordar:** latencia de actualización, límites de conexiones simultáneas, retención y parámetros SSE de Nginx.
- **Límite:** `LISTEN/NOTIFY` es una señal no durable; no se considera un broker ni un fallback de correo.

## 3. Evidencia para cerrar cada escenario

Registrar versión/commit probado, configuración del ambiente, comandos, datos de entrada, resultados observados y umbrales finalmente aprobados. No etiquetar valores de ejemplo como “SLA aprobado” sin evidencia y acuerdo explícito.
