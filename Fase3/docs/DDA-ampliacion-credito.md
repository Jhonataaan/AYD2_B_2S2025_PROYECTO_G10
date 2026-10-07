# Documento de Definición de Arquitectura (DDA) — Ampliación Fase 3

## Sistema de Gestión de Órdenes y Logística Omnicanal (SGO-Logic)
### Módulo de Crédito Propio ("Compra ahora, paga en 30 días") y Nuevo Estilo Arquitectónico Event-Driven


---

## 1. Resumen Ejecutivo y Visión General

La **Fase 3 de SGO-Logic** extiende la arquitectura construida en la Fase 2 para incorporar una nueva línea de ingresos clave para MegaStore: la modalidad de **Crédito Propio ("Compra ahora, paga en 30 días")**. Esta ampliación busca incrementar el ticket promedio en un 40% al permitir que clientes elegibles financien sus compras en el punto de checkout sin pasar por pasarelas externas.

### Principios Fundamentales del Diseño Arquitectónico:
1. **Ampliación In-Situ**: La Fase 3 se desarrolla sobre la base técnica existente de `Fase2` (Monorepo TypeScript, NestJS, PostgreSQL, Nginx, Docker Compose). No se realiza migración de carpetas ni copia masiva de código a otra aplicación.
2. **Independencia Total de Rutas de Pago**: La ruta tradicional de pago por **PayKlik** permanece 100% funcional e inalterada. El fallo o lentitud de la infraestructura crediticia no afecta las compras pagadas con pasarela tradicional.
3. **Checkout Fluido No Bloqueante**: La evaluación de elegibilidad y la solicitud de crédito se resuelven en milisegundos mediante caching acotado y fallbacks inmediatos (`UNAVAILABLE`), evitando congelar la interfaz del usuario o mantener transacciones colgadas.
4. **Nuevo Estilo Arquitectónico (Event-Driven Reactive Push)**: Para la gestión de notificaciones proactivas en tiempo real al usuario en el checkout, se introduce un estilo basado en **Event-Driven Architecture (EDA)** mediante un bus de eventos y streaming de Server-Sent Events (SSE), conviviendo pacíficamente con el patrón **Transactional Outbox** con base de datos PostgreSQL de la Fase 2.

---

## 2. Estado de la Arquitectura: Vigente, Cambiado y Pendiente

| Componente / Aspecto | Estado en Fase 1 & 2 | Definición en Fase 3 | Calificación / Acción |
| --- | --- | --- | --- |
| **Infraestructura Base** | Docker Compose con Nginx, 2 réplicas API NestJS, PostgreSQL, Frontend React | Se conserva la misma infraestructura en `Fase2/compose.yaml` | **Vigente** |
| **Pago Tradicional** | Integra pasarela PayKlik vía `payment-provider.port.ts` | Se mantiene exactamente igual sin alteraciones de flujo | **Vigente** |
| **Persistencia de Eventos** | Tabla `outbox` en PostgreSQL con worker polling | Se conserva como capa de durabilidad y auditoría *At-Least-Once* | **Vigente** |
| **Checkout API** | Solo procesaba órdenes para pago directo / PayKlik | Incorpora la modalidad `CREDIT_30_DAYS` y máquina de estados ampliada | **Cambiado** |
| **Contratos Compartidos** | `libs/contracts/src/orders`, `payments`, `erp` | Se agrega `libs/contracts/src/credit` con contratos v0/v1 | **Cambiado** |
| **Evaluación Crediticia** | Inexistente (proceso manual en sucursales) | Módulo `credit.service.ts` automático con política factual | **Nuevo (Fase 3)** |
| **Historial en ERP** | Solo importación y exportación de ventas batch | Exposición de API de consulta factual acotada con caching | **Cambiado (ERP Adapter)** |
| **Estilo Notificaciones** | Únicamente Polling Asíncrono por Worker DB | Estilo **Event-Driven Reactive Push (EDA + SSE)** conviviente con Outbox | **Nuevo Estilo (Fase 3)** |

---

## 3. Diagramas C4 de Arquitectura (Fase 3)

### 3.1 C4 Nivel 1: Contexto del Sistema (System Context)

![Diagrama C4 Nivel 1: Contexto del Sistema](./images_DDA/contexto.png)
---
### 3.2 C4 Nivel 2: Contenedores (Containers)
![Diagrama C4 Nivel 2: Contenedores](./images_DDA/contenedores.png)

---

### 3.3 C4 Nivel 3: Componentes en Backend API (`Fase2/backend/apps/api`)
![Diagrama C4 Nivel 3: Componentes del Sistema](./images_DDA/componentes.png)

---

## 4. Especificación de las Dos Rutas Independientes de Pago

### 4.1 Ruta A: Pago Tradicional (PayKlik)
* **Objetivo**: Garantizar que el pago con tarjeta de crédito/débito tradicional mantenga exactamente el mismo nivel de rendimiento y estabilidad validado en la Fase 2.
* **Transiciones de Estado**:
  1. `POST /api/checkout` (con `method: PAYKLIK`) -> Se crea la orden con `OrderState: PENDING_PAYMENT`.
  2. Invocación al puerto `payment-provider.port.ts` para procesar cobro en PayKlik.
  3. Si PayKlik responde exitoso -> Se actualiza la orden a `OrderState: PAYMENT_COMPLETED` y se inserta evento `ORDER_PLACED` en Outbox.
  4. Si PayKlik falla -> Se actualiza la orden a `OrderState: CANCELLED`.

---

### 4.2 Ruta B: Crédito Propio ("Compra ahora, paga en 30 días")
* **Objetivo**: Permitir al usuario financiar su orden sin congelar la transacción ni acoplar el checkout a respuestas lentas del ERP.
* **Consulta de Pre-Elegibilidad (Al cargar el Checkout)**:
  * El Frontend invoca `GET /api/credit/eligibility?customerId=XYZ`.
  * `ErpHistoryAdapter` revisa la capa de caché. Si existe un registro válido con `observedAt` <= 5 min, lo retorna de inmediato (< 20 ms).
  * Si no está en caché, consulta al ERP con un **Timeout de 1.500 ms**.
  * Si el cliente es elegible -> Devuelve `status: ELIGIBLE` y el monto límite disponible.
  * Si no califica por política -> Devuelve `status: INELIGIBLE` con código de razón pública (`CREDIT_LIMIT_EXCEEDED`, `UNSETTLED_INCIDENTS`).
  * Si no tiene compras registradas -> Devuelve `status: NO_HISTORY` (límite inicial por defecto).
  * Si el ERP falla o supera 1.5s -> Devuelve `status: UNAVAILABLE`.

* **Confirmación de Orden a Crédito**:
  * El Frontend envía `POST /api/checkout` (con `method: CREDIT_30_DAYS` e `idempotencyKey`).
  * Se crea el pedido con `OrderState: CREDIT_PENDING` y la solicitud de crédito con `CreditApplicationState: SUBMITTED`.
  * `CreditService` evalúa la solicitud. Si es aprobada:
    * Se registra la obligación crediticia a 30 días.
    * Se actualiza la solicitud a `CreditApplicationState: APPROVED`.
    * Se actualiza el pedido a `OrderState: PAYMENT_COMPLETED`.
    * Se escribe en Outbox (`CREDIT_GRANTED`) y se emite la notificación reactiva (Event-Driven Push).
  * Si es rechazada:
    * Se actualiza la solicitud a `CreditApplicationState: REJECTED`.
    * Se cancela el pedido `OrderState: CANCELLED`.
    * El Frontend notifica al cliente la razón pública y le permite alternar a la Ruta PayKlik.

---

## 5. Especificación del Acceso al Historial ERP


1. **Ventana de Datos Factuales**: La consulta extrae agregados de los últimos 12 meses (compras concluidas, ratio de puntualidad, devoluciones e incidencias activas).
2. **Capa de Caché de Elegibilidad**: Almacenamiento en caché con TTL de **300 segundos (5 minutos)** por `customerId`.
3. **Control de Timeout y Fallback**: Timeout estricto de **1.500 ms**. Si el ERP se encuentra fuera de servicio, el adaptador responde de inmediato con `UNAVAILABLE`, garantizando que la Ruta A (PayKlik) permanezca operable.
4. **Ausencia de Historial (`NO_HISTORY`)**: Representación formal explícita para clientes nuevos. Evita clasificar como moroso a un usuario sin compras anteriores.

---

## 6. Nuevo Estilo Arquitectónico: Event-Driven Reactive Push + Transactional Outbox



* **Por qué un nuevo estilo**: El enunciado exige explícitamente integrar un nuevo estilo arquitectónico para la gestión de notificaciones. El patrón Outbox por sí solo (con Polling Worker en DB) era el mecanismo de la Fase 2.
* **Solución Event-Driven (EDA)**: Se introduce un **Event Broker Reactivo** con transmisión vía **Server-Sent Events (SSE)** hacia el Frontend Web del usuario.
* **Convivencia Armónica**:
  * **Transactional Outbox (PostgreSQL)**: Se encarga de la **persistencia ACID, durabilidad y auditoría** (*At-Least-Once delivery*).
  * **Event-Driven Push (SSE Stream)**: Se encarga de la **experiencia proactiva e instantánea en pantalla** (< 50 ms) cuando la decisión de crédito u orden es emitida.

---

## 7. Fronteras, Seguridad e Idempotencia

### 7.1 Fronteras de Dominio
* **Módulo Checkout**: Responsable exclusivo de la entidad `Order` y las reservas de inventario.
* **Módulo de Crédito**: Responsable exclusivo de la entidad `CreditApplication` y la emisión de obligaciones financieras.
* **Módulo ERP Adapter**: Responsable exclusivo del desacoplamiento HTTP, caching y transformación de señales del ERP.

### 7.2 Idempotencia y Seguridad Operacional
* Todas las solicitudes financieras de crédito exigen un encabezado u objeto con `idempotencyKey`.
* Repeticiones de la misma clave en PostgreSQL dentro de una ventana de 24 horas devuelven la respuesta guardada sin duplicar el otorgamiento del crédito ni la orden de compra.
* Toda transacción crediticia captura un snapshot inmutable de precios (`Money` snapshot) para evitar manipulaciones de monto durante la evaluación.

---

## 8. Registro de ADRs Aprobados (Fase 3)

1. [ADR-025: Modalidad de Crédito Propio y Doble Ruta de Pago en Checkout] Aprobación de la doble ruta independiente (PayKlik vs Crédito Propio) y la máquina de estados no bloqueante.
2. [ADR-026: Estrategia de Acceso al Historial del ERP para Elegibilidad Crediticia] Aprobación de la consulta acotada on-demand con caching de 5 minutos, timeout de 1.5s y fallbacks `NO_HISTORY` / `UNAVAILABLE`.
3. [ADR-027: Estilo Arquitectónico Event-Driven para Notificaciones Proactivas y Convivencia con Transactional Outbox] Aprobación del nuevo estilo Event-Driven con SSE Push en tiempo real conviviendo con el Outbox de la Fase 2.

---

## 9. Guía de Integración para los Integrantes del Equipo

* **Jhonatan (Contratos & Outbox/Cloud)**: Consolidar los contratos v1 en `Fase2/backend/libs/contracts/src/credit` utilizando las definiciones aprobadas en este DDA y mantener la compatibilidad del Outbox y fixtures en `test-support/credit`.
* **Salvatierra (Checkout & Frontend)**: Implementar en el Checkout la selección de doble ruta de pago (PayKlik vs Crédito Propio) y consumir el endpoint de pre-elegibilidad sin alterar la ruta PayKlik.
* **Jaqueline (ERP)**: Exponer en el simulador ERP la API de consulta factual acotada de historial (compras, puntualidad, devoluciones e incidencias) bajo el formato definido en el ADR-026.
* **Edison (Servicio de Crédito)**: Implementar el módulo `credit.service.ts` para evaluación de política de elegibilidad, registro de obligaciones crediticias a 30 días e idempotencia.
* **Javier (CI/CD & Pruebas)**: Configurar las ejecuciones automatizadas del pipeline de CI/CD para ejecutar los tests de contrato, linting y typechecking (`vitest`, `oxlint`, `pnpm typecheck`).
