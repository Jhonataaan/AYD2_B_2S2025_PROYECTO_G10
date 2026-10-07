# ADR-027: Notificaciones event-driven con Outbox, PostgreSQL y SSE

> **Estado:** aceptado tras revisión de dos integrantes del equipo.
> Se adopta PostgreSQL compartido como registro durable, `LISTEN/NOTIFY` como señal y SSE como canal al cliente. Se reutiliza el historial de notificaciones que ya existe en Fase 2; no se incorpora una segunda tabla de historial ni un broker externo, ni se cambia la topología de dos réplicas API.

## 1. Contexto

La Fase 3 debe incorporar un estilo arquitectónico nuevo para las notificaciones y hacerlo convivir con la arquitectura existente. En Fase 2 ya existe un Outbox transaccional en PostgreSQL (`integration.outbox_jobs`) y un worker que reclama y procesa trabajos de forma asíncrona. Ese Outbox aporta durabilidad y reintentos, pero por sí solo no define cómo una notificación persistida llega en tiempo real a un navegador conectado a cualquiera de las réplicas de API.

La Fase 2 incluye simulación de canales de mensajería; este ADR no afirma que exista envío real por SMTP ni que el correo sea un canal de respaldo garantizado.

## 2. Alternativas

| Alternativa | Ventajas | Riesgos / costo | Evaluación |
| --- | --- | --- | --- |
| Emisor en memoria dentro de la API | Pocas piezas y baja latencia local | Cada réplica mantiene memoria independiente; el worker es otro proceso. Se pueden perder avisos entre procesos o réplicas | No recomendada |
| Agregar un broker externo | Distribución entre procesos y réplicas | Introduce infraestructura y operación que no se justifican en este alcance | No se adopta |
| Registro durable en PostgreSQL + `LISTEN/NOTIFY` como aviso + SSE desde la API | Reutiliza la base compartida, permite recuperar eventos y funciona con las réplicas actuales | Añade una conexión de escucha por réplica y exige probar carga, autorización, retención y configuración SSE de Nginx | **Elegida y aceptada** |

No se incorpora RabbitMQ. PostgreSQL `NOTIFY` no se tratará como cola ni como registro durable.

## 3. Flujo aceptado

1. La transacción de negocio guarda el cambio de orden/crédito y su trabajo Outbox en PostgreSQL, en la misma transacción local. No se publicará un evento en memoria como segundo efecto independiente de esa transacción.
2. El worker existente reclama el trabajo de `integration.outbox_jobs` y procesa el evento con semántica al menos una vez.
3. El consumidor actualiza de forma idempotente `notifications.notification_history`, tabla creada en Fase 2 y consultada por el historial de cuenta. Guarda el estado sanitizado de la entrega por usuario y canal (`event_type`, `channel`, `status`, versión y referencias), no el cuerpo del mensaje. Se reutiliza como fuente durable del estado visible; no se crea otra tabla de historial en paralelo.
4. En la misma transacción que inserta o actualiza esa fila, el proceso emite un `NOTIFY` con un identificador opaco. PostgreSQL entrega el aviso después del `COMMIT`; no se envía el contenido sensible del evento en el payload del aviso.
5. Cada réplica de API mantiene una conexión PostgreSQL dedicada y de larga vida para `LISTEN`. Al recibir el identificador, la API resuelve la fila y su propietario desde PostgreSQL y avisa únicamente a las conexiones SSE autenticadas de ese usuario. Si `LISTEN` se reconecta, la API solicita resincronizar las conexiones SSE activas.
6. La conexión SSE transmite una señal de cambio y, al conectarse o reconectarse, una señal de resincronización. El cliente vuelve a consultar el historial paginado ya autorizado (`/account/notifications`) para obtener el estado persistido más reciente. No se usa `Last-Event-ID` como cursor de reproducción: el historial existente actualiza una fila por entrega y no es un registro append-only de cada transición.

La fila persistida y la consulta de historial son la fuente de verdad; `NOTIFY` y SSE solo aceleran la actualización de la interfaz. Tras una desconexión se recupera el estado actual de las filas retenidas, no cada estado transitorio ocurrido mientras el cliente estaba desconectado. Si se necesitara reproducir cada transición, haría falta un registro append-only y una decisión de alcance distinta. No se fija un SLA numérico en este ADR; se mide en las pruebas de Fase 3.

```mermaid
sequenceDiagram
    autonumber
    participant API as API (réplica 1 o 2)
    participant DB as PostgreSQL compartido
    participant W as Worker Outbox
    participant UI as Cliente web (SSE)

    API->>DB: Transacción de negocio + INSERT integration.outbox_jobs
    DB-->>API: COMMIT
    W->>DB: Reclama trabajo pendiente (polling existente)
    W->>DB: Actualiza notifications.notification_history + NOTIFY(id)
    Note over DB: NOTIFY despierta listeners tras COMMIT; no es almacenamiento durable
    DB-->>API: Señal LISTEN con identificador opaco
    API->>DB: Resuelve propietario y autoriza la conexión SSE
    API-->>UI: Señal de historial actualizado
    UI->>API: GET /account/notifications con Bearer
    API->>DB: Consulta paginada, limitada al usuario autenticado
    DB-->>API: Estado durable actual del historial
    API-->>UI: Historial actualizado
    Note over API,UI: Al reconectar, la API envía resincronización y el cliente consulta de nuevo
```

## 4. Garantías y límites

- El Outbox conserva el trabajo pendiente y los reintentos del worker; el consumo puede repetirse.
- La escritura idempotente de la notificación evita duplicar el registro visible si el worker vuelve a procesar el mismo evento.
- SSE es un canal de aviso en vivo, no el almacenamiento ni un registro de eventos. Al conectar/reconectar, el cliente consulta el historial durable para recuperar el estado actual.
- Las dos réplicas leen la misma fuente PostgreSQL; no dependen de afinidad de sesión ni de memoria compartida.
- El acceso al stream y a cada fila debe estar autorizado por usuario. El identificador enviado por `NOTIFY` no sustituye autorización ni debe contener información personal.
- La entrega inmediata depende de la disponibilidad de PostgreSQL, el worker, la API y la conexión del cliente; no se promete entrega por email ni un tiempo menor a 50 ms.
- El frontend actual envía `Authorization: Bearer`. Por ello, se usará `fetch` con lectura de `ReadableStream` para enviar el token; no se incluirá el token en la URL. El cliente gestionará reconexión y resincronización del historial. No se usará el `EventSource` nativo salvo que se adopte autenticación por cookie compatible.

## 5. Validaciones de implementación

SGO3-15 implementa el contrato de las señales SSE y su autenticación, reutilizando `notifications.notification_history`; solo añadirá una migración a esa tabla si una consulta o índice lo requiere. Debe definir la retención operativa de las filas existentes y probar como mínimo: dos réplicas con clientes conectados a ambas, reinicio del worker, duplicación idempotente, aislamiento entre usuarios, caída/reconexión de una API o de `LISTEN`, y reconexión del cliente con resincronización. La prueba verifica recuperación del estado persistido, no reproducción de cada transición intermedia.

La configuración de Nginx para streaming SSE (buffering, timeout y keep-alive) pertenece a la integración/despliegue y debe validarse allí; este ADR no configura ni despliega infraestructura.
