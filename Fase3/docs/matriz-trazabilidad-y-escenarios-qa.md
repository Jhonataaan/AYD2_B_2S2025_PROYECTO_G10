# Matriz de Trazabilidad y Escenarios de Calidad Medibles — Fase 3



## 1. Matriz de Trazabilidad de Requisitos

| Código | Requisito / Driver | Descripción | Solución Arquitectónica (Artefacto / ADR) |
| --- | --- | --- | --- |
| **RF1** | Doble Ruta de Pago en Checkout | Permitir seleccionar entre la pasarela PayKlik tradicional y la modalidad "Compra ahora, paga en 30 días" (Crédito Propio). | [ADR-025](file:///c:/Users/abrah/OneDrive/Escritorio/USAC/AYD2_B_2S2025_PROYECTO_G10/Fase3/docs/adrs/ADR-025-modalidad-credito-doble-ruta-checkout.md) y [DDA-ampliacion-credito.md](file:///c:/Users/abrah/OneDrive/Escritorio/USAC/AYD2_B_2S2025_PROYECTO_G10/Fase3/docs/DDA-ampliacion-credito.md) |
| **RF2** | Elegibilidad basada en Historial ERP | Consultar el comportamiento factual de compras, puntualidad y devoluciones en el ERP sin congelar el checkout. | [ADR-026](file:///c:/Users/abrah/OneDrive/Escritorio/USAC/AYD2_B_2S2025_PROYECTO_G10/Fase3/docs/adrs/ADR-026-acceso-historial-erp-elegibilidad.md) y Contratos `libs/contracts/src/credit` |
| **RF3** | Notificaciones y Nuevo Estilo | Implementar un nuevo estilo arquitectónico (Event-Driven Reactive Push) para notificaciones en tiempo real conviviendo con Outbox. | [ADR-027](file:///c:/Users/abrah/OneDrive/Escritorio/USAC/AYD2_B_2S2025_PROYECTO_G10/Fase3/docs/adrs/ADR-027-estilo-event-driven-notificaciones-outbox.md) y `Fase2/backend/apps/worker` |
| **AR1** | Resiliencia y Aislamiento de Fallos | La caida o lentitud del ERP / Crédito no debe afectar en absoluto las compras por PayKlik ni congelar transacciones. | [ADR-025](file:///c:/Users/abrah/OneDrive/Escritorio/USAC/AYD2_B_2S2025_PROYECTO_G10/Fase3/docs/adrs/ADR-025-modalidad-credito-doble-ruta-checkout.md) y [ADR-026](file:///c:/Users/abrah/OneDrive/Escritorio/USAC/AYD2_B_2S2025_PROYECTO_G10/Fase3/docs/adrs/ADR-026-acceso-historial-erp-elegibilidad.md) |
| **DOC1** | Documentación y Diagramas | Entregar DDA actualizado, ADRs aprobados, diagramas C4 y de secuencia para guiar la implementación. | Todos los documentos en `Fase3/docs/` |

---

## 2. Escenarios de Calidad Medibles (QA Scenarios con SLAs)

### QA-01: Carga y Latencia de Decisión de Elegibilidad
* **Estímulo**: Ráfaga de 50 solicitudes de consulta de elegibilidad/crédito por segundo enviadas desde el Frontend Web durante la navegación por el checkout.
* **Entorno**: Sistema SGO-Logic operando bajo carga nominal en entorno Docker Compose.
* **Respuesta**: La API evalúa la elegibilidad consultando la capa de caché o la API acotada del ERP sin bloquear el hilo principal ni saturar PostgreSQL.
* **Medida Aprobada (SLA)**:
  * **Latencia p95 con Hit de Caché**: < 300 ms.
  * **Latencia p95 con Miss de Caché (Consulta ERP acotada)**: < 800 ms.
  * **Tasa de error HTTP 5xx**: 0%.

---

### QA-02: Indisponibilidad o Lentitud del ERP (`UNAVAILABLE`)
* **Estímulo**: El simulador ERP sufre un retraso > 1.500 ms o una falla de conexión (HTTP 500 / Conexión rechazada).
* **Entorno**: Usuario procesando el checkout y solicitando la opción de Crédito a 30 Días.
* **Respuesta**: El adaptador del ERP activa el tiempo límite (Timeout de 1.5s), aborta la llamada y emite el estado de señal `UNAVAILABLE`. El backend deshabilita de manera limpia el botón de crédito propio en el Frontend con el mensaje *"Crédito no disponible temporalmente"*.
* **Medida Aprobada (SLA)**:
  * **Tiempo máximo de resolución de Fallback**: <= 1.550 ms.
  * **Disponibilidad de la Ruta A (PayKlik)**: 100% operativa (0% de impacto).
  * **Cero congelamientos de navegador / petición colgada**.

---

### QA-03: Solicitudes Duplicadas e Idempotencia
* **Estímulo**: Envío duplicado del mismo comando de creación de orden a crédito con el mismo token de transacción y la misma `idempotencyKey` (debido a doble clic del usuario o reintento de red).
* **Entorno**: Proceso de checkout de la Ruta de Crédito Propio.
* **Respuesta**: El backend intercepta la clave `idempotencyKey` en PostgreSQL, detecta la duplicación, omite la reevaluación financiera y retorna exactamente la respuesta almacenada de la primera transacción.
* **Medida Aprobada (SLA)**:
  * **Órdenes duplicadas creadas**: 0.
  * **Obligaciones financieras de crédito duplicadas**: 0.
  * **Código de respuesta HTTP**: 200/201 idéntico al original.

---

### QA-04: Resiliencia y Reinicio del Worker Notificador
* **Estímulo**: Interrupción abrupta del contenedor `worker` mediante `docker compose restart worker` en el instante preciso en que se confirma una orden con crédito a 30 días.
* **Entorno**: Procesamiento de eventos en la tabla `outbox` de PostgreSQL.
* **Respuesta**: Al reiniciar, el worker escanea los registros con `status: PENDING` en la tabla `outbox` y reanuda la transmisión de notificaciones sin perder ningún evento ni duplicar los marcados como `COMPLETED`.
* **Medida Aprobada (SLA)**:
  * **Pérdida de eventos en Outbox**: 0%.
  * **Tiempo de recuperación del servicio de notificaciones**: < 10 segundos tras la estabilización del contenedor.

---

### QA-05: Frescura de Datos e Historial Antiguo (`observedAt`)
* **Estímulo**: Consulta de elegibilidad para un cliente cuyo último registro factual de historial en el ERP data de más de 15 minutos de antigüedad o no existe (`NO_HISTORY`).
* **Entorno**: Evaluación de riesgo en el servicio de crédito.
* **Respuesta**: Si la entrada de caché expiró (> 5 minutos), el sistema invalida la métrica antigua, emite una consulta fresca al ERP, actualiza el timestamp `observedAt` y aplica la política sobre datos vigentes. Si el cliente no posee compras previas (`purchasesCount = 0`), devuelve `NO_HISTORY` y le asigna el límite inicial de riesgo configurado por el PO.
* **Medida Aprobada (SLA)**:
  * **Antigüedad máxima del dato usado en decisión (`observedAt`)**: <= 5 minutos.
  * **Tratamiento de `NO_HISTORY`**: 100% calificado de acuerdo a la matriz de reglas (sin errores 500 ni falsos rechazos por mora).

---

### QA-06: Fallo en el Canal de Notificación Instantánea (SSE / Push)
* **Estímulo**: Pérdida de conectividad WebSocket / SSE entre la interfaz del cliente y el servidor en el momento exacto en que se aprueba la solicitud de crédito.
* **Entorno**: Confirmación de la orden de compra.
* **Respuesta**: La transacción financiera y la confirmación de la orden en la base de datos se completan con éxito de manera atómica. El sistema registra el evento en el Transactional Outbox y el Worker asegura la entrega diferida por correo electrónico.
* **Medida Aprobada (SLA)**:
  * **Inconsistencia de estado financiero por falla de red gráfica**: 0%.
  * **Garantía de entrega diferida por canal secundario (Email)**: 100%.
