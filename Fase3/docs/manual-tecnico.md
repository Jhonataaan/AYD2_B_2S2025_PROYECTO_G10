# Manual Técnico de Arquitectura e Infraestructura — Fase 3
## Sistema de Gestión de Órdenes (SGO-Logic) — MegaStore

---

### Metadatos del Documento
* **Proyecto:** Sistema de Gestión de Órdenes Omnicanal (SGO-Logic) — Fase 3
* **Institución:** Universidad de San Carlos de Guatemala (USAC) — Facultad de Ingeniería
* **Curso:** Análisis y Diseño de Sistemas 2 (AyD2) — 2S 2026 — Grupo 10
* **Estado:** Consolidado y validado contra el stack Docker y repositorio activo

---

## 1. Resumen de Arquitectura y Decisiones Vigentes

La **Fase 3** amplía las capacidades operativas de la plataforma omnicanal SGO-Logic de MegaStore desarrollada en Fase 2, incorporando la **modalidad de crédito propio a 30 días** y una arquitectura de notificaciones en tiempo real reactiva basada en Server-Sent Events (SSE).

Toda la ampliación arquitectónica se rige formalmente bajo tres Registros de Decisiones de Arquitectura (ADR) aprobados y vigentes:



### 1.1 [ADR-025: Modalidad de Crédito y Doble Ruta en Checkout]
* **Problema:** Cómo incorporar financiamiento directo a 30 días sin alterar ni poner en riesgo la pasarela de pagos PayKlik existente.
* **Decisión:** Checkout bifurca su estrategia según el método seleccionado:
  * **Ruta Tradicional:** Redirige al flujo síncrono existente de [PayklikHttpAdapter].
  * **Ruta de Crédito Propio:** Invoca evaluación crediticia atómica, reserva inventario e inserta la obligación en `credit.credit_obligations`.
* **Aislamiento (Bulkhead):** Si el simulador de ERP o el evaluador de crédito fallan, la pasarela PayKlik permanece 100% operativa.

### 1.2 [ADR-026: Acceso a Historial ERP y Evaluación Factual de Elegibilidad]
* **Problema:** Cómo consultar la solvencia del cliente sin acoplar la política de riesgo a la base de datos del ERP externo.
* **Decisión:** El simulador ERP expone un endpoint de sólo lectura que entrega **hechos objetivos** (`compras_previas`, `morosidad_activa`, `dias_mora_maximo`, `saldo_pendiente`). 
* **Regla de Ausencia de Datos:** Un cliente nuevo sin historial devuelve `NO_HISTORY`, el cual la política interna trata como elegible para montos iniciales controlados (hasta Q1,500.00), evitando discriminación arbitraria.

### 1.3 [ADR-027: Notificaciones en Tiempo Real mediante SSE y PostgreSQLLISTEN/NOTIFY]
* **Problema:** Informar al cliente sobre la resolución de su crédito y estado de su orden en un entorno con balanceo Nginx y réplicas de API (`api` y `api-2`).
* **Decisión:** El cliente web establece un canal HTTP persistente mediante Server-Sent Events (`/api/notifications/stream`). El worker asíncrono actualiza `notifications.notification_history` y ejecuta `pg_notify('notification_channel', payload)`. Ambas réplicas de NestJS escuchan el canal y transmiten el evento al socket SSE del cliente autenticado.

---

## 2. Requisitos de Entorno e Instalación Local

El sistema está empaquetado para despliegue reproducible en contenedores locales mediante Docker Compose.

### 2.1 Requisitos del Sistema
* **Docker Desktop:** v24.0 o superior (con Docker Compose v2.20+ habilitado y soporte de Linux containers).
* **Node.js:** v22.x o v24.x LTS (para ejecución de scripts de prueba y arneses).
* **pnpm:** v9.x o superior.
* **Memoria RAM mínima recomendada:** 8 GB (16 GB recomendado para la ejecución simultánea de los 16 contenedores).

### 2.2 Puesta en Marcha del Stack Completo
Ejecute los siguientes comandos en PowerShell o Terminal Bash desde la carpeta raíz:

```bash
# 1. Navegar al directorio de Fase 2 donde reside la composición de contenedores
cd Fase2

# 2. Construir e inicializar todos los microservicios en segundo plano
docker compose up --build -d

# 3. Comprobar que los contenedores estén levantados y en estado 'healthy'
docker compose ps
```

### 2.3 Servicios Levantados por Docker Compose
| Servicio | Imagen / Contexto | Puerto Interno | Puerto Host | Descripción |
| :--- | :--- | :--- | :--- | :--- |
| `postgres` | `postgres:16-alpine` | `5432` | `5432` | Base de datos relacional principal multi-esquema |
| `api` | NestJS API (Instancia 1) | `3000` | N/A | Núcleo de la API REST y SSE de SGO-Logic |
| `api-2` | NestJS API (Instancia 2) | `3000` | N/A | Réplica balanceada para alta disponibilidad |
| `worker` | NestJS Worker | `3001` | N/A | Consumidor asíncrono de la cola Transactional Outbox |
| `nginx` | `nginx:alpine` | `80` | `8080` | Reverse proxy y balanceador round-robin |
| `web` | React + Vite Frontend | `80` | `8080/` | Aplicación web omnicanal para clientes |
| `erp` | Mock Simulator ERP | `3002` | `3002` | Simulador de ERP Megastore e historial crediticio |
| `payklik` | Mock Simulator PayKlik | `3003` | `3003` | Pasarela de pago con tarjeta de crédito |
| `logiexpress`| Mock Simulator Logística | `3004` | `3004` | Operador logístico de entregas y guías |
| `sat` | Mock Simulator SAT | `3005` | `3005` | Simulador fiscal de facturación electrónica FEL |
| `pos` | Mock Simulator POS | `3006` | `3006` | Simulador de sincronización de tiendas físicas |

---

## 3. Variables de Entorno y Configuración (Sin Secretos)

La configuración se administra mediante variables de entorno centralizadas en [Fase2/.env.example]


```env
# Configuración de Base de Datos
DB_HOST=postgres
DB_PORT=5432
DB_USER=sgo
DB_PASSWORD=sgo_secure_password_dev
DB_NAME=sgo

# Configuración de API
PORT=3000
NODE_ENV=development
JWT_SECRET=super_secret_jwt_key_for_development_purposes_only
JWT_EXPIRATION_SEC=900

# URLs de Simuladores Internos (Red Docker)
ERP_BASE_URL=http://erp:3002
PAYKLIK_BASE_URL=http://payklik:3003
LOGIEXPRESS_BASE_URL=http://logiexpress:3004
SAT_BASE_URL=http://sat:3005
POS_BASE_URL=http://pos:3006

# Parámetros del Worker Outbox
OUTBOX_POLL_INTERVAL_MS=1000
OUTBOX_BATCH_SIZE=20
OUTBOX_MAX_ATTEMPTS=5
```

---

## 4. Esquemas de Base de Datos, Migraciones y Fixtures

PostgreSQL 16 organiza los datos en esquemas lógicos desacoplados para garantizar la modularidad:

![Diagrama de Datos](./images_DDA/Esquema.png)

### 4.1 Esquemas Principales
1. **`orders`**: Gestión del pedido omnicanal (`orders`, `order_items`, `order_snapshots`).
2. **`inventory`**: Balances multi-sucursal y reservas con expiración (`inventory_balances`, `reservations`).
3. **`credit`**: Gestión de solicitudes y compromisos a 30 días (`credit_applications`, `credit_obligations`).
4. **`integration`**: Cola durable de mensajería asíncrona (`outbox_jobs`).
5. **`notifications`**: Registro persistente de notificaciones y canales (`notification_history`).
6. **`security`**: Registro de usuarios, roles e identidades seguras (`users`, `roles`).

### 4.2 Fixtures de Prueba
Para pruebas automáticas y evaluación de crédito se dispone de los clientes semilla:
* `cliente@megastore.com` (Contraseña: `123456`): Cliente con historial intachable, elegible para créditos de hasta Q5,000.00.
* `customer-fixture-timeout`: Genera deliberadamente un delay de >3,500 ms en el ERP para probar el timeout y degradación controlada.
* `customer-fixture-moroso`: Cliente con mora reportada en ERP; genera respuesta `REJECTED` por política de riesgo.

---

## 5. Contratos de Integración y Módulos de Crédito

La Fase 3 estandariza los contratos de crédito en [libs/contracts/src/credit]

### 5.1 Estructura de Contratos
* **[credit-history.contracts.ts]:** Define la estructura de hechos entregada por el ERP (`CreditHistoryReport`, `FactItem`, `observedAt`).
* **[credit-eligibility.contracts.ts]:** Solicitud y respuesta de elegibilidad previa al checkout (`CreditEligibilityRequestDto`, `CreditEligibilityResponseDto`).
* **[credit-application.contracts.ts]:** Solicitud transaccional de crédito ligada al pedido (`CreditApplicationCommand`, `CreditApplicationResult`).
* **[credit-events.contracts.ts]:** Eventos de dominio emitidos al Transactional Outbox (`credit.evaluation.v1`, `credit.obligation-created.v1`).

### 5.2 Servicios del Dominio de Crédito
* [CreditPolicy]: Evalúa las reglas puras de negocio (monto máximo Q5,000.00, plazo estricto de 30 días, bloqueo ante mora activa).
* [CreditEligibilityService]: Orquesta la consulta al adaptador del ERP y evalúa la política.
* [CreditApplicationService]: Ejecuta la aprobación atómica dentro de la transacción del checkout.

---

## 6. Patrón Transactional Outbox y Procesamiento Asíncrono

Para evitar transacciones distribuidas complejas (2PC) y prevenir pérdida de mensajes entre la base de datos y sistemas externos:

![Diagrama C4 Nivel 3: Componentes](./images_DDA/Patron.png)

### 6.1 Características del Worker
* **Bloqueo Pesimista Seguro:** Utiliza `SELECT ... FOR UPDATE SKIP LOCKED` para permitir que múltiples instancias del worker procesen lotes en paralelo sin colisiones ni condiciones de carrera.
* **Idempotencia Garantizada:** Todo trabajo incluye `deduplication_key`.
* **Manejo de Errores y Dead-Letter Queue (DLQ):** Reintentos con jitter exponencial (máximo 5 intentos). Si un trabajo excede los reintentos, transiciona a `DEAD_LETTER` para auditoría administrativa.

---

## 7. Pipeline CI/CD, Despliegue Cloud (GCP) y Recuperación

### 7.1 Integración Continua (GitHub Actions)
El repositorio implementa flujos automatizados en `.github/workflows/`:
1. **Linter y Pruebas Unitarias:** Ejecución automática en cada Pull Request contra `develop`.
2. **Construcción de Imágenes y Publicación en GHCR:** Construcción no interactiva de contenedores Docker.
3. **Smoke Tests y Despliegue con Workload Identity Federation (WIF):**
   * Archivo: [.github/workflows/gcp-wif-smoke.yml]
   * Conexión sin secretos estáticos a Google Cloud Platform mediante tokens OIDC temporales contra el pool `github-actions-pool`.

### 7.2 Estrategia de Recuperación ante Fallos (Demostrada en Estrés)
* **Recuperación tras Sobrecarga:** Si un pico abrupto de tráfico (>300 peticiones en 500 ms) agota los sockets efímeros, Nginx rechaza controladamente el exceso y el servidor NestJS recupera su latencia baseline (<10 ms) en **1 segundo**.
* **Integridad de Datos Inalterable:** Las auditorías SQL post-estrés demostraron cero registros corruptos, cero duplicados y cero registros huérfanos gracias a constraints estrictos de clave foránea y claves de idempotencia.

---

## 8. Matriz de Estado: Implementado vs Simulado vs Alcance Futuro

| Componente | Estado Actual | Detalle Técnico |
| :--- | :--- | :--- |
| **Doble Ruta de Checkout** | **Implementado** | Bifurcación funcional entre PayKlik y Crédito en API y Frontend. |
| **Evaluación de Crédito** | **Implementado** | Política de 30 días, reglas de historial y cálculo atómico. |
| **Transactional Outbox** | **Implementado** | Tabla durable en Postgres y Worker continuo con skip-locked. |
| **Streaming SSE** | **Implementado** | Notificaciones vía SSE acopladas a Postgres Listen/Notify. |
| **Simulador de ERP** | **Simulado** | Microservicio mock en puerto 3002 que responde hechos factuales. |
| **Simulador PayKlik / SAT / POS** | **Simulado** | Microservicios mock con fallas y latencias configurables. |
| **Scoring Bancario Complejo** | *Fuera de Alcance* | La evaluación se basa en hechos históricos propios de MegaStore. |
| **Cobranza Judicial Automática** | *Pendiente Futuro* | Módulo administrativo para gestión de cobro post-vencimiento a 30 días. |
