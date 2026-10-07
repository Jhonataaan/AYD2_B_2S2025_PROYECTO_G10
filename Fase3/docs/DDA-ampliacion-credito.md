# Documento de Definición de Arquitectura — Ampliación Fase 3

## Sistema de Gestión de Órdenes y Logística Omnicanal (SGO-Logic)
### Crédito propio y estilo de notificaciones

> **Estado:** arquitectura revisada y aceptada por dos integrantes del equipo. Los valores de rendimiento y las reglas financieras que requieren medición o decisión del Product Owner siguen siendo parámetros, no SLA ni políticas inventadas.

## 1. Alcance y principios

La Fase 3 extiende la solución de Fase 2 con una modalidad de crédito propio y un estilo arquitectónico nuevo para notificaciones, manteniendo la compatibilidad con los módulos existentes.

1. **Ampliación in situ:** el código de aplicación continúa en el monorepo y backend existentes de `Fase2`; `Fase3/docs` contiene la documentación de esta fase.
2. **Convivencia con PayKlik:** la ruta de pago existente debe continuar operando. La integración de crédito no debe cambiar el contrato de PayKlik sin una decisión explícita y pruebas de regresión.
3. **Topología base:** se mantienen las dos réplicas de API, Nginx, PostgreSQL y el worker existentes en Fase 2. La configuración cloud se concreta en SGO3-18; este DDA no provisiona ni despliega recursos.
4. **Notificaciones compartidas:** decisión aceptada: Outbox + registro durable en PostgreSQL + `LISTEN/NOTIFY` como señal + SSE desde API. No se añade un broker externo; `NOTIFY` no es el registro durable. Ver [ADR-027](./adrs/ADR-027-estilo-event-driven-notificaciones-outbox.md).
5. **Decisiones financieras explícitas:** política, límites, elegibilidad y semántica de estados deben ser aprobados por el Product Owner; no se infieren métricas comerciales ni SLA a partir de ejemplos.

## 2. Línea base y decisiones aceptadas

| Área | Línea base conocida | Decisión / estado |
| --- | --- | --- |
| API y despliegue | Fase 2 define `api` y `api-2` detrás de Nginx, con PostgreSQL y worker | Se conserva la topología Fase 2; no se agrega una exigencia de réplicas nueva en Fase 3. Recursos cloud corresponden a SGO3-18 |
| PayKlik | Ruta tradicional existente | Conservarla y verificarla con pruebas de regresión; no afirmar disponibilidad absoluta |
| Outbox | PostgreSQL `integration.outbox_jobs` y worker asíncrono con reintentos | Reutilizar para trabajos durables; el consumidor puede recibir un trabajo más de una vez y debe ser idempotente |
| Crédito | No forma parte del flujo existente de Fase 2 | Rutas separadas y evaluación no bloqueante; crédito acepta la solicitud con `202 Accepted` y estado pendiente |
| Historial ERP | Simulador y contratos existentes | Consulta factual acotada on-demand; sin caché en la primera implementación, salvo que pruebas justifiquen añadirla |
| Notificaciones | Outbox, simulador y `notifications.notification_history` de Fase 2 | Decisión aceptada: reutilizar el historial durable existente; `LISTEN/NOTIFY` despierta SSE y el cliente vuelve a consultar el historial autorizado. No se crea una segunda tabla ni se añade SMTP |

## 3. Contexto del sistema

```mermaid
flowchart LR
    Cliente["Cliente web"] -->|Checkout, consulta y SSE| SGO["SGO-Logic"]
    SGO -->|Solicitud de pago| PayKlik["Simulador PayKlik"]
    SGO -->|Consulta factual de historial| ERP["Simulador ERP"]
```

## 4. Contenedores y distribución de notificaciones aceptada

```mermaid
flowchart LR
    Cliente["Cliente web"] -->|HTTP / SSE| Nginx["Nginx"]
    Nginx --> API1["API NestJS · réplica 1"]
    Nginx --> API2["API NestJS · réplica 2"]
    API1 -->|Transacción de negocio + Outbox| DB[("PostgreSQL compartido")]
    API2 -->|Transacción de negocio + Outbox| DB
    Worker -->|Consulta de trabajos pendientes| DB
    Worker -->|Actualiza historial durable + NOTIFY(id)| DB
    DB -.->|LISTEN · señal de despertar| API1
    DB -.->|LISTEN · señal de despertar| API2
    API1 -->|SSE · señal de cambio / resincronización| Cliente
    API2 -->|SSE · señal de cambio / resincronización| Cliente
```

El worker actualiza de forma idempotente la fila correspondiente en `notifications.notification_history`, que ya conserva el estado sanitizado por usuario y canal. Cada API escucha PostgreSQL y, al recibir un aviso, notifica solo a la conexión SSE autenticada de ese usuario; el cliente vuelve a consultar el endpoint de historial ya existente. Al abrir o reanudar SSE, la API manda una señal de resincronización, de modo que el cliente recupera el estado actual persistido aunque se haya perdido un `NOTIFY`. No se promete reproducir estados transitorios mientras el cliente estuvo desconectado. No se necesita memoria compartida ni afinidad de sesión entre las dos réplicas.

SGO3-15 implementa el contrato de SSE, la autenticación, la resincronización y la retención operativa del historial existente. Solo añadirá una migración a `notifications.notification_history` si hace falta un índice o ajuste de consulta; no crea otra tabla por defecto. `NOTIFY` es efímero y solo despierta al consumidor; PostgreSQL no se presenta como un broker de mensajes.

### 4.1 Componentes aceptados para notificaciones

```mermaid
flowchart LR
    subgraph API["Cada réplica de API"]
        Negocio["Productor de estado de negocio"] --> Escritor["Escritor Outbox"]
        SSE["Controlador SSE"] --> Repositorio["Repositorio de notificaciones"]
    end
    subgraph Worker["Worker"]
        Poller["Polling de integración.outbox_jobs"] --> Handler["Consumidor idempotente"]
    end
    subgraph PG["PostgreSQL compartido"]
        Jobs[("integration.outbox_jobs")]
        Feed[("notifications.notification_history · existente")]
    end
    Escritor -->|Misma transacción local| Jobs
    Poller -->|Reclamar trabajo| Jobs
    Handler -->|Actualizar por clave idempotente| Feed
    Handler -->|NOTIFY solo como señal| PG
    PG -.->|LISTEN| SSE
    Repositorio -->|Leer historial por usuario| Feed
    SSE -->|Stream autorizado| Cliente["Cliente web"]
```

## 5. Flujos de checkout aceptados a nivel arquitectónico

### 5.1 Pago tradicional (PayKlik)

Se conserva el flujo actual de PayKlik. Los cambios de Fase 3 deben evitar alterar sus estados y efectos secundarios sin acuerdo explícito. El comportamiento exacto se valida contra el código actual y las pruebas de regresión; no se promete que una caída externa jamás afecte el checkout.

### 5.2 Crédito propio

El diseño acordado mantiene separados los medios de pago y hace asíncrono el resultado de crédito. La política financiera y los campos exactos del contrato v1 se implementan según las responsabilidades de Checkout, Crédito y Product Owner:

1. La interfaz consulta la elegibilidad usando el contrato de crédito que se acuerde. No se fija aquí un TTL, límite de crédito ni SLA de consulta.
2. Al seleccionar crédito, se registra una solicitud idempotente; la orden queda en `CREDIT_PENDING` y la solicitud de crédito inicia en `PENDING_EVALUATION`, conforme al contrato inicial.
3. `POST /api/checkout` responde `202 Accepted` con identificadores y estado pendiente; no devuelve una decisión final calculada dentro de esa petición.
4. Una vez que exista un resultado aprobado o rechazado por la política de negocio, se persiste la transición correspondiente. La notificación se genera desde ese resultado persistido, mediante Outbox, y se entrega por el flujo descrito en la sección 4.
5. Si una dependencia no está disponible, la conducta de la solicitud de crédito y el mensaje que verá el cliente deben definirse con el Product Owner. La ruta PayKlik se prueba aparte para verificar que el nuevo flujo no la rompa.

## 6. Consulta de historial ERP aceptada

El adaptador consultará on-demand métricas factuales acordadas con ERP (por ejemplo, compras concluidas, pagos puntuales, devoluciones e incidencias), sin descargar historial innecesario. La primera implementación no agrega caché: evita infraestructura prematura y divergencia entre réplicas; se añade solo si las pruebas demuestran que se necesita. Los campos exactos coincidirán con el contrato v1.

`NO_HISTORY` y `UNAVAILABLE` distinguen ausencia de registros de una falla técnica. La respuesta de crédito asociada y la política para clientes sin historial las define el Product Owner. La llamada debe tener timeout; su valor y los umbrales de latencia se fijan con pruebas, no con las cifras de los borradores previos.

## 7. Outbox, idempotencia y seguridad

- El cambio de negocio y la creación del trabajo Outbox deben ser atómicos en la transacción local que corresponda.
- La entrega del worker es al menos una vez; el consumidor de notificaciones debe deduplicar usando un identificador estable del evento.
- `notifications.notification_history` es la fuente durable del estado actual por entrega/canal; SSE avisa que cambió y el cliente resincroniza consultando el historial. La tabla no representa cada transición como un evento append-only.
- El stream y las consultas de historial deben autorizar cada fila para el cliente autenticado; no se debe incluir PII en el payload de `NOTIFY`.
- El frontend existente usa `Authorization: Bearer`; el cliente SSE usará `fetch` con `ReadableStream` para enviar ese encabezado, sin exponer tokens en la URL.
- La ventana de idempotencia, la retención de eventos, la clasificación de datos y la política financiera se definen en el contrato y con el Product Owner antes de fijarlas en código.
- Este diseño no incluye SMTP ni garantiza una entrega de email. La simulación de canales existente no debe presentarse como envío real.

## 8. ADRs aceptados

1. [ADR-025: Modalidad de crédito y doble ruta de checkout](./adrs/ADR-025-modalidad-credito-doble-ruta-checkout.md) — rutas separadas y respuesta asíncrona `202 Accepted`.
2. [ADR-026: Acceso al historial ERP](./adrs/ADR-026-acceso-historial-erp-elegibilidad.md) — consulta on-demand inicial y caché solo si la evidencia la justifica.
3. [ADR-027: Notificaciones event-driven con Outbox, PostgreSQL y SSE](./adrs/ADR-027-estilo-event-driven-notificaciones-outbox.md) — distribución compartida para las dos réplicas, sin broker externo.

Los detalles de política financiera y umbrales se definen con el Product Owner y las pruebas; no reabren las decisiones de arquitectura aceptadas en estos ADR.

## 9. Relación con despliegue y CI/CD

Este documento define la arquitectura lógica aceptada para que los responsables de implementación y despliegue sepan qué componentes deben convivir; **no es la configuración cloud ni el procedimiento de despliegue**.

- **SGO3-18 (despliegue cloud):** concreta/provisiona los recursos aprobados, mantiene las dos réplicas API y el worker, configura conectividad a PostgreSQL, secretos, health checks y los parámetros de Nginx necesarios para streams SSE (por ejemplo, buffering y timeouts). Debe validar recuperación y conexión a través de ambas réplicas.
- **SGO3-11 (CI/CD):** automatiza build, pruebas y despliegue según el alcance de su ticket; no sustituye la definición de recursos cloud de SGO3-18.
- Antes de aprovisionar o incurrir en costos se deben acordar proveedor, servicios, configuración y variables de entorno. Cualquier valor de capacidad o costo debe documentarse como decisión del despliegue, no como una promesa de este DDA.

## 10. Fronteras de trabajo

- **SGO3-5:** documentar y facilitar la revisión de alternativas y ADR; un ADR por sí solo no implementa el estilo.
- **SGO3-15:** implementar el consumidor/mapeo de eventos y la integración de notificaciones aceptada, incluyendo persistencia, seguridad y entrega SSE.
- **Productores de eventos:** los tickets de Checkout y Crédito son responsables de emitir los hechos de negocio acordados; SGO3-15 no inventa ni duplica sus transiciones.
- **SGO3-18 / SGO3-11:** despliegue de recursos y automatización, respectivamente, conforme a la sección 9.
