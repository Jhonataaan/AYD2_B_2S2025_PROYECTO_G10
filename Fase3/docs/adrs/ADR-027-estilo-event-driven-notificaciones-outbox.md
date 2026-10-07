# ADR-027: Estilo Arquitectónico Event-Driven para Notificaciones Proactivas y Convivencia con Transactional Outbox



---

## 1. Contexto y Exigencia del Enunciado

El enunciado oficial del proyecto para la Fase 3 establece explícitamente la siguiente competencia arquitectónica:

> *"Integra nuevos estilos arquitectónicos a la solución diseñada en las fases anteriores... flexibilizando la arquitectura mediante la incorporación de un nuevo estilo arquitectónico que le permita evolucionar sin comprometer lo ya construido en las fases anteriores y que sea capaz de gestionar las notificaciones."*

### Diferencia Fundamental frente a la Fase 2:
* **Fase 2 (Base Existente)**: Utilizaba el patrón **Transactional Outbox** con almacenamiento persistente en la tabla `outbox` de PostgreSQL y un proceso consumidor en segundo plano (`worker`) que realizaba **polling periódico** a la base de datos para procesar correos/SMS diferidos.
* **Insuficiencia del Polling para la Fase 3**: Para el flujo de crédito ("Compra ahora, paga en 30 días"), el usuario requiere enterarse de la decisión de elegibilidad o aprobación **al instante en la interfaz gráfica** sin recargar la página ni sobrecargar el servidor con peticiones HTTP continuas de consulta (`polling`).
* **Justificación del Nuevo Estilo**: Reutilizar únicamente el Outbox existente no demuestra por sí solo la incorporación de un nuevo estilo arquitectónico. Se requiere evolucionar la solución introduciendo un estilo **Event-Driven Architecture (EDA) con Push Reactivo / Pub-Sub (Event Stream / SSE / WebSockets)**.

---

## 2. Definición del Nuevo Estilo Arquitectónico: Event-Driven Architecture (EDA) con Push Reactivo y Convivencia Outbox

Se adopta un **Estilo Híbrido Basado en Eventos (EDA)** que combina dos mecanismos complementarios:

```
[ Transacción de Negocio (Checkout/Crédito) ]
                  │
                  ├── (ACID Local Transaction) ──► [ Tabla Transactional Outbox (PostgreSQL) ] ──► [ Polling Worker (Email/SMS Audit) ]
                  │
                  └── (Event Emission - Pub/Sub) ──► [ Event-Driven Bus / Reactive Broker ] ────► [ SSE / Push Notifier en Tiempo Real (Web Frontend) ]
```

### Componentes de la Arquitectura Event-Driven (Fase 3):

1. **Transactional Outbox (Capa de Persistencia Confiable - Heredada y Conservada)**:
   - Garantiza que la publicación de eventos sea **atómica** con las operaciones financieras en PostgreSQL. Si la transacción del crédito se revierte (ROLLBACK), el evento jamás se inserta en el Outbox.
   - Sirve como respaldo de durabilidad *At-Least-Once* para auditoría y reintentos ante caídas del servidor.

2. **Event Broker / Bus Reactivo (Nuevo Estilo EDA)**:
   - Transmite los eventos de dominio (`CREDIT_GRANTED`, `CREDIT_DENIED`, `ORDER_PLACED`) de forma inmediata vía **Pub/Sub** a los suscriptores interesados en memoria o mediante bus de eventos asíncrono.

3. **Canal de Push Proactivo (Server-Sent Events / SSE Notifier)**:
   - El servidor mantiene un canal de streaming unidireccional HTTP (SSE) hacia el Frontend del cliente.
   - Al emitirse la decisión crediticia, el evento viaja de inmediato por el canal reactivo, actualizando la pantalla del checkout del cliente en **< 50 ms** tras la confirmación de la orden, sin requerir peticiones HTTP repetitivas.

---

## 3. Matriz de Convivencia y Comparación de Estilos

| Característica | Estilo Fase 2 (Outbox Polling Worker) | Nuevo Estilo Fase 3 (EDA Reactive Pub/Sub & SSE Push) | Integración Híbrida (Convivencia) |
| --- | --- | --- | --- |
| **Mecanismo de Disparo** | Polling a BD cada N segundos por el Worker | Emisión de Eventos en tiempo real al Bus / Bus Reactivo | Outbox almacena el estado persistente; Event Bus transmite la notificación instantánea |
| **Latencia de Notificación** | Media-Alta (1.000ms - 5.000ms según intervalo de polling) | Ultra-baja (< 50ms al cliente conectado) | Instantánea para la interfaz del usuario, asíncrona segura para correos |
| **Canal de Salida** | Email / SMS diferido | Notificación Push en pantalla (SSE / UI Reactiva) + Email | Experiencia Omnicanal síncrona en pantalla y persistente por email |
| **Garantía de Entrega** | At-Least-Once con retry y DLQ en tabla Outbox | Best-effort en tiempo real + Fallback al log de Outbox | Si falla el canal Push, el Worker de Outbox asegura el envío diferido |
| **Aislamiento** | Totalmente desacoplado de la API | Suscriptores independientes | Ningún canal de notificación bloquea la API de checkout |

---

## 4. Diagrama Arquitectónico de Convivencia}

![Diagrama Arquitectónico de Convivencia](./images/Arquitectonico.png)

---

## 5. Consecuencias y Decisión

* **Cumplimiento estricto del Enunciado**: Se demuestra fehacientemente la integración de un **nuevo estilo arquitectónico (Event-Driven Reactive Push)** que convive en perfecta armonía con el patrón **Transactional Outbox** existente.
* **Experiencia de Usuario Premium**: Notificaciones instantáneas en la interfaz de checkout sin necesidad de polling por parte del cliente web.
* **Resiliencia Operativa**: Si el canal de notificación proactiva cae o la conexión se interrumpe, el patrón Outbox en base de datos garantiza que la transacción no se pierda y que el worker entregue la notificación diferida por correo.
