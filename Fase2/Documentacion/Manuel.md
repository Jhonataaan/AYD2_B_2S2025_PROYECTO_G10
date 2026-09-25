# Documento de Definición de Arquitectura (DDA) - Refinamiento Continuo
## Sistema de Gestión de Órdenes (SGO-Logic) — MegaStore (Fase 2)
**Proyecto:** Fase 2 
**Grupo:** 10  
**Curso:** Análisis y Diseño de Sistemas 2  
**Fecha:** 23/09/2026
---

## 1. Resumen Ejecutivo y Contexto de la Fase 2

El **Sistema de Gestión de Órdenes (SGO-Logic)** de **MegaStore** representa la evolución hacia una plataforma omnicanal altamente resiliente, escalable y mantenible. En esta **Fase 2**, se consolidó la arquitectura definida durante la Fase 1, transformando los modelos y especificaciones de arquitectura en un sistema funcional ejecutado completamente sobre contenedores Docker.

El objetivo central de la Fase 2 es garantizar la **continuidad omnicanal** entre el canal Web y el centro de atención telefónica (**Call Center**), manteniendo la consistencia estricta en el inventario multi-ubicación, desacoplando las integraciones con proveedores externos mediante el patrón **Transactional Outbox**, y proporcionando un entorno seguro con trazabilidad inmutable de operaciones.

---

## 2. Guía de Despliegue y Ejecución 

Para desplegar y verificar el ecosistema completo de SGO-Logic de punta a punta, siga los pasos a continuación:

### 2.1 Requisitos Previos
* **Docker Desktop** v24.0+ y **Docker Compose** v2.20+
* **Node.js** v24 LTS (opcional, para ejecución local fuera de contenedor)
* **pnpm** v12+ o **npm**
* **Git**

### 2.2 Levantar la Plataforma Completa en Contenedores

Posiciónese en la raíz del proyecto correspondiente a la Fase 2 y ejecute el orquestador de Docker:

```bash
# 1. Posicionarse en la carpeta del proyecto
cd Fase2

# 2. Construir e iniciar los 16 contenedores del sistema en segundo plano
docker compose up --build -d

# 3. Verificar que todos los servicios estén iniciados y con salud (healthy)
docker compose ps
```

El orquestador de Docker levantará automáticamente los siguientes **16 servicios**:
* `sgo-logic-postgres-1`: Base de datos PostgreSQL 16 centralizada.
* `sgo-logic-migrate-1`: Servicio efímero que ejecuta todas las migraciones SQL pendientes en TypeORM.
* `sgo-logic-api-1` y `sgo-logic-api-2-1`: Instancias balanceadas del backend NestJS.
* `sgo-logic-worker-1`: Trabajador asíncrono para el procesamiento de la cola durable `outbox_jobs`.
* `sgo-logic-web-1`: Servidor web del Frontend en Next.js 16 (Tienda Web y Call Center).
* `sgo-logic-nginx-1`: Proxy inverso y balanceador de carga HTTP (Puerto `8080`).
* **6 Adaptadores/Simuladores Externos (QA):**
  * `sgo-logic-payklik-1` (Simulador de Pasarela de Pagos PayKlik)
  * `sgo-logic-logiexpress-1` (Simulador de Courier y Guías de Entrega)
  * `sgo-logic-sat-1` (Simulador de Facturación Electrónica DTE)
  * `sgo-logic-erp-1` (Simulador de AS/400 ERP Core)
  * `sgo-logic-pos-1` (Simulador de Movimientos de Tienda Física POS)
  * `sgo-logic-messaging-1` (Simulador de Notificaciones SMS / Email)

### 2.3 Acceso a las Aplicaciones

* **Tienda Web / Panel Omnicanal:** `http://localhost:8080/products`
* **Acceso a Login:** `http://localhost:8080/login`
* **Control de Simuladores e Inyección de Fallos QA (Admin):** `http://localhost:8080/admin/simulators`

### 2.4 Ejecución de Pruebas Automatizadas Integradas E2E (Playwright)

Para validar el flujo omnicanal integrado (Login → Catálogo → Detalle con fotos SKU → Carrito unificado → Call Center), ejecute la suite de pruebas:

```bash
# Entrar a la carpeta de pruebas E2E
cd Fase2/E2E

# Ejecutar las pruebas automatizadas en headless mode
npx playwright test

# Ejecutar las pruebas con la interfaz visual interactiva
npx playwright test --ui
```

---

## 3. Explicación de la Infraestructura y Topología

La infraestructura de **SGO-Logic** está diseñada bajo el principio de **separación de responsabilidades** e **invariantes de resiliencia**:

1. **Persistencia Centralizada (PostgreSQL 16):**
   Utiliza esquemas de base de datos aislados lógicamente (`identity`, `catalog`, `cart`, `orders`, `inventory`, `payments`, `support`, `operations`, `finance`), garantizando aislamiento y transacciones atómicas ACID.

2. **Backend API (NestJS - Arquitectura Hexagonal):**
   El código está estructurado en Puertos (Interfaces) y Adaptadores (Implementaciones). Las solicitudes entrantes son atendidas de forma stateless por los nodos de la API y dirigidas a los casos de uso correspondientes.

3. **Trabajador Asíncrono (Transactional Outbox Worker):**
   Procesa los eventos diferibles de la tabla `outbox_jobs` utilizando bloqueos pesimistas (`FOR UPDATE SKIP LOCKED`) para prevenir duplicados. Implementa políticas de reintentos exponenciales con jitter y circuit breakers ante caídas de adaptadores externos.

4. **Frontend Web & Call Center (Next.js 16 App Router):**
   Construido sobre React 19 y TailwindCSS. Soporta renderizado híbrido, hidratación progresiva de estado omnicanal y adaptabilidad visual dinámica basada en roles.

5. **Entorno de Simulación QA (Microservicios de Adaptadores):**
   Aísla las dependencias de terceros permitiendo inyectar fallos programados (tasas de error del 0% al 100% y latencias artificiales) para probar el comportamiento de resiliencia del sistema ante imprevistos.

### 3.1 Diagrama de Arquitectura e Infraestructura (Mermaid)

```mermaid
flowchart TB
    subgraph Clients["Canales de Entrada"]
        WebClient[" Cliente Web (Next.js 16)"]
        CCAgent[" Agente Call Center (Next.js 16)"]
        POSApp[" Sistema POS Tiendas"]
    end

    subgraph Infrastructure["Infraestructura SGO-Logic (Docker Compose)"]
        Nginx[" Nginx / Balanceador de Carga (Port 8080)"]

        subgraph CoreBackend["Core Backend NestJS (Arquitectura Hexagonal)"]
            API1[" SGO API Node 1"]
            API2[" SGO API Node 2"]
            OutboxWorker[" Transactional Outbox Worker"]
        end

        subgraph Storage["Persistencia Centralizada"]
            Database[(" PostgreSQL 16\n(Identity, Catalog, Cart, Orders,\nInventory, Outbox, Audit)")]
        end

        subgraph Adaptadores["Adaptadores / Simuladores Externos (QA)"]
            PayKlik[" PayKlik (Pagos)"]
            LogiExpress[" LogiExpress (Envíos)"]
            SAT[" SAT (Facturación DTE)"]
            ERP[" AS/400 ERP (Lotes CSV/XML)"]
            POSSim[" POS Simulator (Movimientos)"]
            Messaging[" Messaging (SMS/Email)"]
        end
    end

    WebClient --> Nginx
    CCAgent --> Nginx
    POSApp --> Nginx

    Nginx --> API1
    Nginx --> API2

    API1 --> Database
    API2 --> Database

    Database <--> OutboxWorker

    OutboxWorker --> PayKlik
    OutboxWorker --> LogiExpress
    OutboxWorker --> SAT
    OutboxWorker --> ERP
    OutboxWorker --> POSSim
    OutboxWorker --> Messaging
```

---

## 4. Matriz de Validación de Decisiones Arquitectónicas (ADRs de la Fase 1)

A continuación se presenta la trazabilidad entre las **Decisiones de Arquitectura (ADRs)** formuladas en la Fase 1 y la evidencia verificable en la Fase 2. Cada fila describe lo implementado y delimita el alcance que aún no está cubierto.

| ADR ID | Decisión Original (Fase 1) | Evidencia de Implementación y Validación (Fase 2) |
|---|---|---|
| **ADR-001** | **Adoptar una arquitectura modular evolutiva con trabajadores asíncronos** | Se implementó el backend en **NestJS** dividido en módulos de dominio desacoplados (`identity`, `catalog`, `cart`, `orders`, `inventory`, `payments`, `support`, `operations`, `finance`). Las APIs son stateless y las tareas pesadas se delegan al proceso `worker`. |
| **ADR-002** | **Integrar sistemas externos mediante adaptadores y una cola durable en PostgreSQL** | Implementación del patrón **Transactional Outbox** mediante la tabla `outbox_jobs`. El trabajador procesa eventos de envío, pagos y notificaciones de forma asíncrona mediante políticas de reintento (`PENDING` → `PROCESSING` → `COMPLETED` / `FAILED`) e idempotencia. |
| **ADR-003** | **Orquestar el ciclo de la orden mediante una máquina de estados** | La decisión se materializa en `order-state-machine.ts`: `canTransitionOrder` valida transiciones y `assertValidOrderTransition` rechaza las no permitidas. Se implementa como funciones de dominio en lugar de una clase `OrderStateMachine`. Los estados contemplados incluyen `PENDING_PAYMENT`, `PAYMENT_UNKNOWN`, `PAID`, `PENDING_FISCAL`, `CONFIRMED`, `PREPARING`, `IN_TRANSIT`, `DELIVERED`, `CANCELED` y `REFUNDED`. |
| **ADR-004** | **Mantener órdenes e inventario en una fuente relacional con consistencia fuerte** | Uso de PostgreSQL con transacciones atómicas y bloqueos pesimistas para reservas de stock (`UPDATE inventory SET reserved = reserved + qty`). Manejo de concurrencia y prevención de sobreventa (`CART_VERSION_CONFLICT`). |
| **ADR-005** | **Implementar auditoría append-only, seguridad por diseño y observabilidad** | Se implementaron registros funcionales y técnicos para operaciones específicas, control de acceso por roles y logs estructurados. El alcance restante comprende una vista general dedicada de auditoría, garantizar que toda la bitácora sea append-only y centralizar instrumentación OpenTelemetry. Los registros existentes no se presentan como inmutables cuando esa propiedad no está garantizada por permisos o restricciones de base de datos. |
| **ADR-006** | **Desplegar contenedores portables on-premises con escalamiento horizontal** | `Fase2/compose.yaml` configura dos instancias de API detrás de una instancia Nginx y un PostgreSQL 17; la redundancia de API cubre fallas de instancia, no la caída del host. El repositorio incluye scripts de respaldo y verificación de recuperación. Para completar el alcance del ADR faltan una réplica PostgreSQL en espera, dos instancias Nginx para eliminar el punto único de entrada y automatizar y probar periódicamente restauraciones desde respaldos. El ADR requiere una réplica en espera, pero no prescribe que deba ser física. |
| **ADR-007** | **Adoptar un stack TypeScript con NestJS y Next.js** | Código 100% en TypeScript con tipado estricto, validación DTO mediante `class-validator` y soporte de renderizado moderno con Next.js 16. |

---

## 5. Nuevos ADRs de Refinamiento (Fase 2)

Durante el desarrollo de la Fase 2, se formalizaron tres nuevos registros de decisiones para documentar refinamientos clave en el sistema:

### ADR-008: Inyección de Fallos Transversales y Latencia en Simuladores QA
* **Estatus:** Aprobado e Implementado.
* **Contexto:** Para validar los escenarios de calidad (EAC-02, EAC-03) ante caídas de proveedores externos (PayKlik, LogiExpress, SAT), se requería un mecanismo controlado para simular indisponibilidad de red sin modificar el código fuente.
* **Decisión:** Construir un panel de control interactivo en `/admin/simulators` que permite ajustar dinámicamente la tasa de fallos HTTP (0% a 100%) y la latencia en milisegundos de cada adaptador.
* **Consecuencia:** Facilita la ejecución de pruebas de estrés y tolerancia a fallos, confirmando que el worker asíncrono retiene las órdenes en el Outbox hasta que el servicio simulado se recupera.

### ADR-009: Catálogo Dinámico Omnicanal con Fotografías por Variante SKU
* **Estatus:** Aprobado e Implementado.
* **Contexto:** Los componentes visuales requerían mostrar imágenes reales de alta resolución para los productos y sus variantes (colores, tamaños, capacidades).
* **Decisión:** Actualizar los esquemas de base de datos (`catalog.products` y `catalog.skus`) con migración dedicada (`1789004600000-update-catalog-product-images.ts`) y rediseñar la galería ([`product-gallery.tsx`](file:///c:/Users/abrah/OneDrive/Escritorio/USAC/AYD2_B_2S2025_PROYECTO_G10/Fase2/frontend/app/products/%5BproductId%5D/components/product-gallery.tsx)) para alternar la fotografía principal al seleccionar cualquier variante SKU.
* **Consecuencia:** Se proporciona una experiencia e-commerce de primer nivel tanto para clientes finales como para agentes de Call Center que gestionan carritos asistidos.

### ADR-010: Navegación Categorizada Adaptativa Basada en Roles
* **Estatus:** Aprobado e Implementado.
* **Contexto:** Con la adición de más de 12 módulos de soporte, operaciones y finanzas, la barra de navegación horizontal se saturaba visualmente en pantallas estándar.
* **Decisión:** Implementar un renderizado condicional en el layout principal ([`app-shell.tsx`] los usuarios con rol `ADMIN` disponen de un menú desplegable por categorías (*Clientes*, *Soporte*, *Logística*, *Finanzas*, *Administración*), mientras que otros roles conservan una vista plana limpia y directa con sus opciones específicas.
* **Consecuencia:** Optimización del espacio en pantalla, manteniendo la usabilidad y la estética premium sin afectar los selectores de pruebas E2E.

### 6. Seguimiento del backlog en Linear
Link: https://linear.app/r-ayd2/team/SGO2/all

La captura muestra el tablero del equipo SGO-Fase2 con los 30 tickets en la vista Backlog y las columnas restantes sin tickets visibles.

![Backlog de los 30 tickets de Fase 2 en Linear](./img/linear0.png)

![Tablero de tickets en Linear](./img/linear1.png)

![Detalle del seguimiento en Linear](./img/linear2.png)

### 6.1 Gestión ágil y colaboración del equipo

El equipo de **seis integrantes** organizó la construcción incremental alrededor de los 30 tickets técnicos del [tablero de Linear](https://linear.app/r-ayd2/team/SGO2/all), con dependencias desde backbone y simuladores hasta integración, pruebas y despliegue. Se asignan los roles de **Scrum Master a Jhonatan Ivan Guoz Tubac** y **Product Owner a Daniel Abraham Ortiz Chinchilla**; los seis participan en el equipo de desarrollo. Linear permite seguir prioridades, bloqueos y estados; Git registra ramas, cambios e integración. El [seguimiento técnico por integrante](../docs/scrum/README.md) resume avances, siguiente paso y riesgos por ticket.

| Integrante | Responsabilidad principal | Tickets |
| --- | --- | --- |
| Jhonatan Ivan Guoz Tubac — Scrum Master | Backbone, Outbox, notificaciones, despliegue y validación de carga | SGO2-1, 3, 29, 28, 30 |
| Daniel Abraham Ortiz Chinchilla — Product Owner | Autenticación, catálogo, carrito y atención telefónica | SGO2-4, 2, 5, 7, 6 |
| Edison Garcia — desarrollo | PayKlik, pagos, contingencia, finanzas y seguridad de pagos | SGO2-18, 19, 20, 21, 22 |
| Javier Andrés Velásquez Bonilla — desarrollo | Inventario, reservas, simulador POS, eventos POS y concurrencia | SGO2-8, 9, 10, 11, 12 |
| Jaqueline Calanche — desarrollo | SAT, ERP, facturación, exportación e incidencias/devoluciones | SGO2-23, 24, 26, 27, 15 |
| Daniel Estuardo Salvatierra Macajola — desarrollo | LogiExpress, órdenes, checkout, despacho y validación integral | SGO2-25, 13, 14, 16, 17 |

El seguimiento se estructura como **Sprint Planning/backlog, notas de seguimiento por ticket y retrospectiva**, priorizando atributos de calidad y dependencias del flujo completo. El [README de Scrum](../docs/scrum/README.md) resume el proceso y enlaza una bitácora individual por integrante. Las capturas del tablero aparecen en la sección anterior.

---

## 6. Conclusión

El refinamiento continuo ejecutado en la Fase 2 demuestra que **SGO-Logic** cumple rigurosamente con las especificaciones del Documento de Definición de Arquitectura (DDA) trazado en la Fase 1. La combinación de una arquitectura hexagonal, transacciones relacionales atómicas y el patrón Transactional Outbox garantiza que MegaStore cuente con un sistema resiliente, escalable y preparado para operar eventos de alta demanda como Black Friday de forma ininterrumpida.
