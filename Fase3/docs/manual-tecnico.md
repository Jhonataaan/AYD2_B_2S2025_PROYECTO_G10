# Manual Técnico de Arquitectura e Infraestructura — Fase 3
## Sistema de Gestión de Órdenes (SGO-Logic) — MegaStore

---

### Metadatos del Documento
* **Proyecto:** Sistema de Gestión de Órdenes Omnicanal (SGO-Logic) — Fase 3
* **Institución:** Universidad de San Carlos de Guatemala (USAC) — Facultad de Ingeniería
* **Curso:** Análisis y Diseño de Sistemas 2 (AyD2) — 2S 2026 — Grupo 10
* **Estado:** Consolidado y validado contra el stack Docker, pruebas de backend y repositorio activo

---

## 1. Resumen de Arquitectura y Decisiones Vigentes

La **Fase 3** amplía las capacidades operativas de la plataforma omnicanal SGO-Logic de MegaStore desarrollada en Fase 2, incorporando la **modalidad de crédito propio a 30 días**, una arquitectura de notificaciones reactiva basada en Server-Sent Events (SSE) y resolución canónica de identidades entre servicios.


### 1.1 [ADR-025: Modalidad de Crédito y Doble Ruta en Checkout](./adrs/ADR-025-modalidad-credito-doble-ruta-checkout.md)
* **Problema:** Cómo incorporar financiamiento directo a 30 días sin alterar ni poner en riesgo la pasarela de pagos PayKlik existente.
* **Decisión:** Checkout bifurca su estrategia según el método seleccionado:
  * **Ruta Tradicional:** Redirige al flujo síncrono existente de [PayklikHttpAdapter]
  * **Ruta de Crédito Propio:** Invoca evaluación crediticia atómica, reserva inventario e inserta la obligación en `credit.credit_obligations`.
* **Aislamiento (Bulkhead):** Si el simulador de ERP o el evaluador de crédito fallan, la pasarela PayKlik permanece 100% operativa (demostrado en STRESS-04).

### 1.2 [ADR-026: Acceso a Historial ERP y Evaluación Factual de Elegibilidad](./adrs/ADR-026-acceso-historial-erp-elegibilidad.md)
* **Problema:** Cómo consultar la solvencia del cliente sin acoplar la política de riesgo a la base de datos del ERP externo.
* **Decisión:** El simulador ERP expone un endpoint de sólo lectura que entrega **hechos objetivos** (`compras_previas`, `morosidad_activa`, `dias_mora_maximo`, `saldo_pendiente`). 
* **Regla de Ausencia de Datos:** Un cliente nuevo sin historial devuelve `NO_HISTORY`, el cual la política interna trata como elegible para montos iniciales controlados (hasta Q1,500.00), evitando discriminación arbitraria.

### 1.3 [ADR-027: Notificaciones en Tiempo Real mediante SSE y PostgreSQL LISTEN/NOTIFY](./adrs/ADR-027-estilo-event-driven-notificaciones-outbox.md)
* **Problema:** Informar al cliente sobre la resolución de su crédito y estado de su orden en un entorno con balanceo Nginx y réplicas de API (`api` y `api-2`).
* **Decisión:** El cliente web establece un canal HTTP persistente mediante Server-Sent Events (`/api/notifications/stream`). El worker asíncrono actualiza `notifications.notification_history` y ejecuta `pg_notify('notification_channel', payload)`. Ambas réplicas de NestJS escuchan el canal y transmiten el evento al socket SSE del cliente autenticado.

### 1.4 [ADR-028: Identificador Canónico del Cliente en Crédito Propio](./adrs/ADR-028-id-canonico-cliente-credito.md)
* **Problema:** Un cliente posee dos identificadores: `users.id` (cuenta global y JWT) y `customers.id` (perfil comercial y ERP). Esto provocaba falsos rechazos por historial insuficiente (H-02).
* **Decisión:**
  * **Identificador Canónico de Crédito:** Es estrictamente `identity.users.id`. Solicitudes, obligaciones, propiedad de la orden y validaciones de seguridad usan el `users.id` extraído del JWT.
  * **Traducción en el Borde del ERP:** La consulta al simulador ERP se realiza utilizando `customers.id` mediante un `LEFT JOIN` con `identity.customers`.
  * **Regla H-21 (Ventas Impagas en ERP):** El simulador de ERP cuenta como venta impaga únicamente una venta **vencida** (aquella cuya fecha de compra más el plazo de 30 días `ERP_CREDIT_TERM_DAYS` ya expiró sin registro de pago). Esto previene que la compra recién efectuada en checkout sea considerada morosa por el evaluador.

---

## 2. Requisitos de Entorno e Instalación Local

El sistema está empaquetado para despliegue reproducible en contenedores locales mediante Docker Compose.

### 2.1 Requisitos del Sistema
* **Docker Desktop:** v24.0 o superior (con Docker Compose v2.20+ y motor Linux activo).
* **Node.js:** v22.x o v24.x LTS (para ejecución de scripts de prueba, k6 y arneses).
* **pnpm:** v9.x o v12.x.
* **Memoria RAM mínima:** 8 GB (16 GB recomendado para la ejecución simultánea de los 16 contenedores).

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

### 2.3 Inventario de Contenedores Levantados
| Servicio | Imagen / Contexto | Puerto Interno | Puerto Host | Descripción |
| :--- | :--- | :--- | :--- | :--- |
| `postgres` | `postgres:16-alpine` | `5432` | `5432` | Base de datos relacional principal multi-esquema |
| `api` | NestJS API (Instancia 1) | `3000` | N/A | Núcleo de la API REST y SSE de SGO-Logic |
| `api-2` | NestJS API (Instancia 2) | `3000` | N/A | Réplica balanceada para alta disponibilidad |
| `worker` | NestJS Worker | `3001` | N/A | Consumidor asíncrono de la cola Transactional Outbox |
| `nginx` | `nginx:alpine` | `80` | `8080` | Reverse proxy y balanceador round-robin |
| `web` | React + Vite Frontend | `80` | `8080/` | Aplicación web omnicanal para clientes |
| `erp` | Mock Simulator ERP | `3002` | `3002` | Simulador de ERP Megastore e historial crediticio |
| `payklik` | Mock Simulator PayKlik | `3003` | `3003` | Pasarela de pago tradicional con tarjeta de crédito |
| `logiexpress`| Mock Simulator Logística | `3004` | `3004` | Operador logístico de entregas y guías |
| `sat` | Mock Simulator SAT | `3005` | `3005` | Simulador fiscal de facturación electrónica FEL |
| `pos` | Mock Simulator POS | `3006` | `3006` | Simulador de sincronización de tiendas físicas |

---

## 3. Variables de Entorno y Configuración (Sin Secretos)

La configuración se administra mediante variables de entorno centralizadas en [Fase2/.env.example] y [Fase3/docs/ci-cd-contrato-variables.md]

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
JWT_ACCESS_TTL_SECONDS=900

# Parámetros del Dominio de Crédito y Política v1.1
CREDIT_POLICY_VERSION=v1.1.0
CREDIT_MAX_AMOUNT_MINOR=5000000
CREDIT_MIN_ORDER_COUNT=2
CREDIT_MAX_UNPAID_COUNT=0
CREDIT_MAX_INCIDENT_COUNT=2
CREDIT_ORPHAN_ORDER_SECONDS=120
CREDIT_RECOVERY_BATCH_SIZE=25
CREDIT_RECOVERY_SWEEP_INTERVAL_MS=60000
ERP_CREDIT_TERM_DAYS=30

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
ERP_EXPORT_INTERVAL_MS=180000
```

---

## 4. Esquemas de Base de Datos, Migraciones y Fixtures


### 4.1 Esquemas Principales
1. **`orders`**: Gestión del pedido omnicanal (`orders`, `order_items`, `order_snapshots`).
2. **`inventory`**: Balances multi-sucursal y reservas con expiración (`inventory_balances`, `reservations`).
3. **`credit`**: Gestión de solicitudes y compromisos a 30 días (`credit_applications`, `credit_obligations`).
4. **`integration`**: Cola durable de mensajería asíncrona (`outbox_jobs`).
5. **`notifications`**: Registro persistente de notificaciones y canales (`notification_history`).
6. **`security`**: Registro de usuarios, roles e identidades seguras (`users`, `roles`).

### 4.2 Fixtures de Prueba E2E Deterministas
Para pruebas de navegador y evaluación de crédito se dispone de los usuarios configurados en [Fase2/E2E/tests/fixtures-setup.js]:
* `qa-elegible@megastore.com` (Contraseña: `123456`, ID: `11111111-1111-4111-8111-111111111111`): 4 compras pagadas en el ERP; elegible para línea de crédito de hasta Q5,000.00.
* `qa-sin-historial@megastore.com` (Contraseña: `123456`, ID: `22222222-2222-4222-8222-222222222222`): 0 compras en ERP; elegible para crédito inclusivo de hasta Q1,500.00.
* `qa-moroso@megastore.com` (Contraseña: `123456`, ID: `33333333-3333-4333-8333-333333333333`): Cuenta con 1 factura vencida sin pago en ERP; opción de crédito rechazada preventivamente.

---

## 5. Patrón Transactional Outbox y Procesamiento Asíncrono

Para evitar transacciones distribuidas complejas (2PC) y prevenir pérdida de mensajes entre la base de datos y sistemas externos:

![Patrón Transactional Outbox](./images_DDA/PatronOutbox.png) 

### 5.1 Características del Worker
* **Bloqueo Pesimista Seguro:** Utiliza `SELECT ... FOR UPDATE SKIP LOCKED` para permitir que múltiples instancias del worker procesen lotes en paralelo sin colisiones ni condiciones de carrera.
* **Idempotencia Garantizada:** Todo trabajo incluye `deduplication_key`.
* **Manejo de Errores y Dead-Letter Queue (DLQ):** Reintentos con jitter exponencial (máximo 5 intentos). Si un trabajo excede los reintentos, transiciona a `DEAD_LETTER` para auditoría administrativa.

---

## 6. Guía de Ejecución de las Cinco Categorías de Pruebas

Todas las pruebas del proyecto pueden ejecutarse de manera local y determinista mediante los siguientes comandos:

### 6.1 Pruebas Unitarias (Backend)
Evalúan reglas puras de dominio, políticas de crédito y sanitización de datos sensibles:
```bash
cd Fase2/backend
# Ejecutar todas las pruebas unitarias
pnpm test

# Ejecutar específicamente las pruebas de la política de crédito (SGO3-12)
pnpm test:unit:credit
```

### 6.2 Pruebas de Integración (Backend y Adaptadores)
Evalúan la comunicación de los módulos contra PostgreSQL y simuladores:
```bash
cd Fase2/backend
# Pruebas de integración E2E del backend
pnpm test:e2e

# Pruebas de seguridad y amenazas de crédito (SGO3-14)
pnpm test:security
```

### 6.3 Pruebas Extremo a Extremo (E2E en Navegador con Playwright)
Ejecutan el flujo visual completo del catálogo, carrito, selección de crédito y notificaciones:
```bash
# Requiere que el stack Docker esté levantado (docker compose up -d en Fase2/)
cd Fase2/E2E
pnpm test
```

### 6.4 Pruebas de Carga (k6 en Docker y Harness SGO3-13)
Miden la contención y latencia bajo perfiles nominales. El script `run-profile.mjs` valida el destino, prepara datos aislados (`prepare.mjs`), ejecuta k6 en Docker, espera decisiones por SQL, verifica consistencia C1 a C12 y limpia (`cleanup.mjs`):
```bash
# 1. Modo seco (validar plan de usuarios y stock sin crear nada en BD):
node Fase3/load/run-profile.mjs --profile Fase3/load/k6/profiles/load-01.json --dry-run

# 2. Ejecución local con salvaguarda en PowerShell (perfil reducido o completo):
$env:TARGET_URL = 'http://localhost:8080/api'; $env:LOAD_ALLOWED_HOSTS = 'localhost,127.0.0.1'; $env:LOAD_TEST_CONFIRM = 'localhost'; $env:LOAD_TARGET_ENV = 'local'; $env:LOAD_DB_MODE = 'compose'
node Fase3/load/run-profile.mjs --profile Fase3/load/k6/profiles/reducidos/load-01.json
```

### 6.5 Pruebas de Estrés, Límites y Recuperación (SGO3-16)
Inyectan sobrecarga extrema por encima de la capacidad esperada y auditan la consistencia:
```bash
cd Fase2/scripts/stress
# Ejecutar suite completa de los 5 escenarios (STRESS-01 a STRESS-05)
.\run-stress.ps1 -Scenario all
```

---

## 7. Pipeline CI/CD, Despliegue Cloud (GCP) y Recuperación

### 7.1 Arquitectura de Despliegue en GCP (Staging)
![Diagrama de Despliegue UML 2.5.1 en GCP Staging](./images_DDA/Despliegue.png)

* **Entorno Cloud:** Google Cloud Platform (Región `us-central1`, VPC privada `sgo-vpc`).
* **Cómputo (Cloud Run):** Frontend Next.js, API NestJS (2 instancias balanceadas), Worker Pool y simuladores internos.
* **Persistencia:** Cloud SQL PostgreSQL 17 con IP privada y jobs de migración DDL previos al despliegue.
* **Seguridad y Secretos:** Secret Manager con inyección de credenciales en runtime e integración CI/CD mediante Workload Identity Federation (WIF).


### 7.2 Estrategia de Recuperación ante Fallos (Demostrada en Estrés)
* **Recuperación tras Sobrecarga:** Si un pico abrupto de tráfico (>300 peticiones en 500 ms) agota los sockets efímeros, Nginx rechaza controladamente el exceso y el servidor NestJS recupera su latencia baseline (<10 ms) en **1 segundo**.
* **Integridad de Datos Inalterable:** Las auditorías SQL post-estrés demostraron cero registros corruptos, cero duplicados y cero registros huérfanos gracias a constraints estrictos de clave foránea y claves de idempotencia.

---

## 8. Matriz de Estado: Implementado vs Simulado vs Alcance Futuro

| Componente | Estado Actual | Detalle Técnico |
| :--- | :--- | :--- |
| **Doble Ruta de Checkout** | **Implementado** | Bifurcación funcional entre PayKlik y Crédito en API y Frontend. |
| **Evaluación de Crédito** | **Implementado** | Política de 30 días v1.1, reglas de historial y cálculo atómico. |
| **Resolución Canónica ID** | **Implementado** | ADR-028: `users.id` para crédito y `customers.id` para ERP. |
| **Transactional Outbox** | **Implementado** | Tabla durable en Postgres y Worker continuo con skip-locked. |
| **Streaming SSE** | **Implementado** | Notificaciones vía SSE acopladas a Postgres Listen/Notify. |
| **Simulador de ERP** | **Simulado** | Microservicio mock en puerto 3002 que responde hechos factuales. |
| **Simulador PayKlik / SAT / POS** | **Simulado** | Microservicios mock con fallas y latencias configurables. |
| **Scoring Bancario Complejo** | *Fuera de Alcance* | La evaluación se basa en hechos históricos propios de MegaStore. |
| **Cobranza Judicial Automática** | *Pendiente Futuro* | Módulo administrativo para gestión de cobro post-vencimiento a 30 días. |
