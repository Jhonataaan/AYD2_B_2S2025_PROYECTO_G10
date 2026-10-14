# Matriz de Trazabilidad y Cobertura Integral de Pruebas — Fase 3
## Sistema de Gestión de Órdenes (SGO-Logic) — MegaStore

---

### Metadatos del Documento
* **Proyecto:** Sistema de Gestión de Órdenes Omnicanal (SGO-Logic) — Fase 3
* **Institución:** Universidad de San Carlos de Guatemala (USAC) — Facultad de Ingeniería
* **Curso:** Análisis y Diseño de Sistemas 2 (AyD2) — 2S 2026 — Grupo 10
* **Objetivo:** Trazabilidad bidireccional entre Requisitos, Decisiones (ADR), Código Fuente, Pruebas y Evidencias Reales.

---

## 1. Matriz General de Requisitos vs Tickets de Fase 3

| Requisito / Driver | Ticket (Orden) | Módulo / Código Fuente | Decisión de Arquitectura | Tipo de Prueba | Estado |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **RF1: Crédito Propio y Doble Ruta** | SGO3-1 / SGO3-6 (Orden 1, 6) | `apps/api/src/checkout/`, `libs/credit/` | [ADR-025](../adrs/ADR-025-modalidad-credito-doble-ruta-checkout.md) | E2E, Estrés | **Cumplido** |
| **RF2: Elegibilidad Factual con ERP** | SGO3-2 / SGO3-15 (Orden 2, 3) | `libs/erp-credit-history/`, `simulators/erp/` | [ADR-026](../adrs/ADR-026-acceso-historial-erp-elegibilidad.md) | Integración, Unitarias | **Cumplido** |
| **RF3: Notificaciones SSE y Outbox** | SGO3-5 / SGO3-13 (Orden 4, 11) | `apps/api/src/notifications/`, `apps/worker/` | [ADR-027](../adrs/ADR-027-estilo-event-driven-notificaciones-outbox.md) | E2E, Carga | **Cumplido** |
| **RF4: Identidad Canónica y Venta ERP** | SGO3-14 (Orden 12) | `libs/credit/`, `simulators/erp/` | [ADR-028](../adrs/ADR-028-id-canonico-cliente-credito.md) | Seguridad, Unitarias | **Cumplido** |
| **AR1: Aislamiento de Fallas (Bulkhead)** | SGO3-16 (Orden 14) | `libs/payments/`, `libs/contracts/` | [ADR-025](../adrs/ADR-025-modalidad-credito-doble-ruta-checkout.md) | Estrés (STRESS-04) | **Cumplido** |
| **DOC1: Trazabilidad y Decisiones** | SGO3-8 (Orden 8) | `Fase3/docs/`, diagramas editables | [DDA Ampliación Crédito](./DDA-ampliacion-credito.md) | Revisión de pares | **Cumplido** |
| **DOC2: Manuales de Fase 3** | SGO3-17 (Orden 15) | [manual técnico](../manuales/manual-tecnico.md), [manual de usuario](../manuales/manual-usuario.md) | Estándares IEEE / USAC | Documental | **Cumplido** |
| **OPS3: CI/CD y Cloud Staging** | SGO3-18 (Orden 13) | `.github/workflows/`, GCP WIF | [ci-cd-contrato-variables.md](./ci-cd-contrato-variables.md) | Smoke Tests WIF | **Cumplido** |
| **TEAM1: Coordinación y Gitflow** | Todos los tickets | Commits `carnet: mensaje`, PRs a develop | Contrato de trabajo AyD2 | Auditoría Git | **Cumplido** |

---

## 2. Batería de Pruebas: 25 Casos Identificables por Categoría

Se consolidan formalmente cinco categorías de pruebas con un mínimo de cinco casos identificables por categoría (25 casos en total), verificables con archivos, comandos y evidencias en el repositorio:

### 2.1 Categoría 1: Pruebas Unitarias (5 Casos)
Validan la lógica pura de negocio, reglas de dominio y transformación de datos sin dependencias externas:

| ID Caso | Módulo Evaluado | Archivo de Prueba | Comando de Ejecución | Resultado Verificado |
| :--- | :--- | :--- | :--- | :--- |
| **UNIT-01** | Reglas de Política Crediticia v1.1 (Score, Pagos Mínimos, Monto Máx) | [credit-policy.spec.ts] | `cd Fase2/backend && pnpm test libs/credit/src/domain/credit-policy.spec.ts` | Pasa (Límite Q5,000, exige 2 pagos y rechazo por morosidad) |
| **UNIT-02** | Servicio de Elegibilidad de Crédito | [credit-eligibility.service.spec.ts] | `cd Fase2/backend && pnpm test libs/credit/src/application/credit-eligibility.service.spec.ts` | Pasa (Tratamiento inclusivo de `NO_HISTORY` hasta Q1,500) |
| **UNIT-03** | Servicio de Decisión y Compromiso Financiero | [credit-decision.service.spec.ts] | `cd Fase2/backend && pnpm test libs/credit/src/application/credit-decision.service.spec.ts` | Pasa (Resolución de `users.id` y fecha exacta a 30 días) |
| **UNIT-04** | Escáner y Sanitización de Datos Sensibles PAN/CVV | [pan-cvv-scanner.spec.ts] | `cd Fase2/backend && pnpm test libs/security/src/pan-cvv-scanner.spec.ts` | Pasa (Enmascaramiento PCI de números de tarjeta) |
| **UNIT-05** | Handler de Registro de Ventas a ERP | [erp-sale-registration.handler.spec.ts] | `cd Fase2/backend && pnpm test apps/worker/src/erp-sale/erp-sale-registration.handler.spec.ts` | Pasa (Construcción del payload y reintentos ante fallas) |

---

### 2.2 Categoría 2: Pruebas de Integración (5 Casos)
Validan la comunicación entre adaptadores, bases de datos PostgreSQL y simuladores HTTP externos:

| ID Caso | Módulo Evaluado | Archivo de Prueba | Comando de Ejecución | Resultado Verificado |
| :--- | :--- | :--- | :--- | :--- |
| **INT-01** | Adaptador HTTP de Historial ERP | [erp-credit-history-http.adapter.spec.ts] | `cd Fase2/backend && pnpm test libs/erp-credit-history` | Pasa (Parsing de hechos y manejo de HTTP 404/500) |
| **INT-02** | Adaptador HTTP de Pasarela PayKlik | [payklik-http.adapter.spec.ts] | `cd Fase2/backend && pnpm test libs/payments/src/payklik-http.adapter.spec.ts` | Pasa (Autorización de transacciones y capturas) |
| **INT-03** | Worker Asíncrono de Transactional Outbox | [outbox-worker.service.spec.ts] | `cd Fase2/backend && pnpm test apps/worker/src/outbox` | Pasa (Polling con bloqueo pesimista `SKIP LOCKED`) |
| **INT-04** | Almacenamiento y Registro de Notificaciones | [notification-delivery.store.spec.ts] | `cd Fase2/backend && pnpm test libs/notifications` | Pasa (Persistencia de eventos y actualización de entrega) |
| **INT-05** | Adaptador de Sincronización de Entregas POS | [pos-delivery-http.adapter.spec.ts] | `cd Fase2/backend && pnpm test libs/pos-integration` | Pasa (Envío y recepción de acks de inventario físico) |

---

### 2.3 Categoría 3: Pruebas de Extremo a Extremo (E2E) (5 Casos)
Verifican flujos transaccionales completos en navegador con Playwright y pruebas de backend E2E: cd Fase2/E2E y pnpm exec playwright test tests/02-experiencia-compra-credito.spec.js

| ID Caso | Flujo E2E Evaluado | Archivo de Prueba | Comando de Ejecución | Resultado Verificado |
| :--- | :--- | :--- | :--- | :--- |
| **E2E-01** | Catálogo y Carrito Omnicanal | [01-flujo-catalogo-carrito-omnicanal.spec.js] | `cd Fase2/E2E && npx playwright test tests/01-flujo-catalogo-carrito-omnicanal.spec.js` | Pasa (Navegación de productos y reservas de stock) |
| **E2E-02** | Experiencia de Compra con Crédito Propio a 30 Días | [02-experiencia-compra-credito.spec.js] | `cd Fase2/E2E && npx playwright test tests/02-experiencia-compra-credito.spec.js` | Pasa (Aprobación, badge `✓ Elegible`, rechazo moroso y fallback PayKlik) |
| **E2E-03** | Notificaciones en Tiempo Real mediante SSE | [notifications-realtime.spec.ts] | `cd Fase2/E2E && npx playwright test tests/notifications-realtime.spec.ts` | Pasa (Recepción de evento en el cliente vía SSE sin recargar página) |
| **E2E-04** | Checkout Transaccional y Bloqueo de Concurrencia | [checkout.e2e-spec.ts] | `cd Fase2/backend && pnpm test:e2e apps/api/test/checkout.e2e-spec.ts` | Pasa (Transición atómica de carrito a orden confirmada) |
| **E2E-05** | Seguridad, Amenazas y Acceso Cruzado de Crédito | [credit-security.e2e-spec.ts] | `cd Fase2/backend && pnpm test:security` | Pasa (Validación de propiedad en órdenes y prevención de spoofing H-02) |

---

### 2.4 Categoría 4: Pruebas de Carga Nominal (5 Casos)
Miden el rendimiento bajo carga esperada y condiciones operativas nominales utilizando **k6 en Docker** orquestado por scripts de Node.js ([Fase3/docs/carga-resultados.md](./carga-resultados.md)).

* **Requisitos:** Stack Docker de Fase 2 levantado (`docker compose up -d`), Node 24 y Docker activo.
* **Orquestación automatizada:** `Fase3/load/run-profile.mjs` valida el destino, prepara datos aislados y calentamiento de compras pagadas (`prepare.mjs`), ejecuta k6 en contenedor Docker, espera las decisiones de crédito por SQL, verifica la consistencia C1 a C12 ([verify.mjs](../../load/verify.mjs)) y ejecuta la limpieza automática (`cleanup.mjs`).
* **Perfiles disponibles:** 5 perfiles completos en `Fase3/load/k6/profiles/load-0N.json` y sus versiones reducidas en `Fase3/load/k6/profiles/reducidos/load-0N.json`.
* **Modo seco (validación sin crear datos):**
  ```bash
  node Fase3/load/run-profile.mjs --profile Fase3/load/k6/profiles/load-01.json --dry-run
  ```
* **Ejecución local con salvaguarda:** Se definen las variables requeridas descritas en [Fase3/load/README.md](../../load/README.md) (`TARGET_URL`, `LOAD_ALLOWED_HOSTS`, `LOAD_TEST_CONFIRM`, `LOAD_TARGET_ENV`, `LOAD_DB_MODE=compose`):
  ```powershell
  $env:TARGET_URL = 'http://localhost:8080/api'; $env:LOAD_ALLOWED_HOSTS = 'localhost,127.0.0.1'; $env:LOAD_TEST_CONFIRM = 'localhost'; $env:LOAD_TARGET_ENV = 'local'; $env:LOAD_DB_MODE = 'compose'
  node Fase3/load/run-profile.mjs --profile Fase3/load/k6/profiles/reducidos/load-01.json
  ```

| ID Caso | Perfil de Carga Evaluado | Perfil JSON / Comando | Métrica Clave | Resultado Observado |
| :--- | :--- | :--- | :--- | :--- |
| **LOAD-01** | Operaciones de Usuario Concurrente (Checkout/Carrito) | `Fase3/load/k6/profiles/load-01.json` | p95 Operaciones | **123 ms** (SLO < 3,000 ms); 100% éxito |
| **LOAD-02** | Solicitud y Decisión Concurrente de Crédito a 30 Días | `Fase3/load/k6/profiles/load-02.json` | Tasa de Aprobación | 44/44 solicitudes aprobadas tras H-21 |
| **LOAD-03** | Consulta de Estado de Órdenes (`GET /orders/:id/status`) | `Fase3/load/k6/profiles/load-03.json` | p95 Estado | **45 ms** (SLO < 5,000 ms); sin degradación |
| **LOAD-04** | Despacho Asíncrono de Cola Outbox con Polling | `Fase3/load/k6/profiles/load-04.json` | Drenaje de Trabajos | Backlog drenado a 0; 0 duplicados en outbox |
| **LOAD-05** | Doble Ruta Mixta (50% PayKlik / 50% Crédito Propio) | `Fase3/load/k6/profiles/load-05.json` | Contención de BD | Pool en 2 conexiones activas; 0 deadlocks |

---

### 2.5 Categoría 5: Pruebas de Estrés, Límites y Recuperación (5 Casos)
Encuentran puntos de quiebre, contrapresión y recuperación tras sobrecarga severa ([Fase3/docs/reporte-estres-limites-recuperacion.md](./reporte-estres-limites-recuperacion.md)):

Se ejecutan con cd Fase2\scripts\stress\run-stress.ps1 -Scenario all


| ID Caso | Escenario de Estrés | Carga Inyectada | Punto de Quiebre / Límite | Recuperación / Integridad |
| :--- | :--- | :--- | :--- | :--- |
| **STRESS-01** | Rampa Progresiva de Concurrencia | 20 → 60 → 120 → 200 c/s | p95 escaló de 17 ms a 263 ms (p99: 355 ms) | Recuperación a 11 ms en 5 s; 0 duplicados |
| **STRESS-02** | Pico Abrupto Superior a Capacidad | 300 peticiones en 514 ms | 150 peticiones rechazadas por límite de sockets | **Recuperado en 1 s (7 ms nominal); 0 duplicados** |
| **STRESS-03** | Sobrecarga Sostenida y Pool DB | 60 c/s continuos por 25 s | Pool alcanzó 22 conexiones (21 idle) | Liberado a 2 conexiones; 0 bloqueos |
| **STRESS-04** | Aislamiento ERP Lento vs PayKlik | 80 req ERP (delay) + 40 PayKlik | ERP tardó ~2.4 s en resolver crédito | **PayKlik 40/40 exitosas; no se degradó** |
| **STRESS-05** | Sobrecarga de Outbox y Drenaje | 250 eventos súbitos en Outbox | Cola alcanzó pico de 555 trabajos | Persistidos en Postgres; 0 inconsistencias |

---

## 3. Evidencias Verificables y Ubicación de Archivos

Todas las métricas y trazas presentadas cuentan con respaldo auditable en el repositorio:
* **Reporte Consolidado de Estrés:** [Fase3/docs/reporte-estres-limites-recuperacion.md]
* **Telemetría Cruda de Estrés (JSON):** [Fase3/docs/evidencia-estres/]
* **Scripts Ejecutores de Estrés:** [Fase2/scripts/stress/sgo3-16-stress.mjs] y [run-stress.ps1]
* **Harness de Carga y k6:** [Fase3/load/] y [Fase3/docs/carga-resultados.md]
* **Evidencia de Despliegue CI/CD:** [Fase3/docs/ci-cd-contrato-variables.md] y [proceso-de-release.md]
