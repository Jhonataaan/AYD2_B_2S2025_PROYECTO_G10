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
| **RF1: Crédito Propio y Doble Ruta** | SGO3-1 / SGO3-6 (Orden 1, 6) | `apps/api/src/checkout/`, `libs/credit/` | [ADR-025](./adrs/ADR-025-modalidad-credito-doble-ruta-checkout.md) | E2E, Estrés | **Cumplido** |
| **RF2: Elegibilidad Factual con ERP** | SGO3-2 / SGO3-15 (Orden 2, 3) | `libs/erp-credit-history/`, `simulators/erp/` | [ADR-026](./adrs/ADR-026-acceso-historial-erp-elegibilidad.md) | Integración, Unitarias | **Cumplido** |
| **RF3: Notificaciones SSE y Outbox** | SGO3-5 / SGO3-13 (Orden 4, 11) | `apps/api/src/notifications/`, `apps/worker/` | [ADR-027](./adrs/ADR-027-estilo-event-driven-notificaciones-outbox.md) | E2E, Estrés | **Cumplido** |
| **AR1: Aislamiento de Fallas (Bulkhead)** | SGO3-16 (Orden 14) | `libs/payments/`, `libs/contracts/` | [ADR-025](./adrs/ADR-025-modalidad-credito-doble-ruta-checkout.md), [ADR-026](./adrs/ADR-026-acceso-historial-erp-elegibilidad.md) | Estrés (STRESS-04) | **Cumplido** |
| **DOC1: Trazabilidad y Decisiones** | SGO3-8 (Orden 8) | `Fase3/docs/`, diagramas editables | [DDA Ampliación Crédito](./DDA-ampliacion-credito.md) | Revisión de pares | **Cumplido** |
| **DOC2: Manuales de Fase 3** | SGO3-17 (Orden 15) | [manual-tecnico.md](./manual-tecnico.md), [manual-usuario.md](./manual-usuario.md) | Estándares IEEE / USAC | Documental | **Cumplido** |
| **OPS3: CI/CD y Cloud Staging** | SGO3-18 (Orden 13) | `.github/workflows/`, GCP WIF | [ci-cd-contrato-variables.md](./ci-cd-contrato-variables.md) | Smoke Tests WIF | **Cumplido** |
| **TEAM1: Coordinación y Gitflow** | Todos los tickets | Commits `carnet: mensaje`, PRs a develop | Contrato de trabajo AyD2 | Auditoría Git | **Cumplido** |

---

## 2. Batería de Pruebas: 25 Casos Identificables por Categoría

Se consolidan formalmente cinco categorías de pruebas con un mínimo de cinco casos identificables por categoría (25 casos en total), verificables con archivos, comandos y evidencias en el repositorio:

```mermaid
flowchart TD
    subgraph Pruebas_Fase3["Cobertura Integral de Pruebas (25 Casos Identificables)"]
        U["5 Casos Unitarios<br/>(Reglas de Negocio y Políticas)"]
        I["5 Casos de Integración<br/>(Adaptadores, Persistencia y Outbox)"]
        E["5 Casos E2E<br/>(Flujos Omnicanal y Transacciones)"]
        L["5 Casos de Carga<br/>(Concurrencia Nominal y Rendimiento)"]
        S["5 Casos de Estrés<br/>(Puntos de Quiebre y Recuperación)"]
    end
```

### 2.1 Categoría 1: Pruebas Unitarias (5 Casos)
Validan la lógica pura de negocio, reglas de dominio y transformación de datos sin dependencias externas:

| ID Caso | Módulo Evaluado | Archivo de Prueba | Comando de Ejecución | Resultado Verificado |
| :--- | :--- | :--- | :--- | :--- |
| **UNIT-01** | Reglas de Política Crediticia (Score, Monto Máx) | [credit-policy.spec.ts] | `pnpm --filter @sgo/credit test` | Pasa (Límite Q5,000 y rechazo por morosidad activa) |
| **UNIT-02** | Servicio de Elegibilidad de Crédito | [credit-eligibility.service.spec.ts] | `pnpm --filter @sgo/credit test` | Pasa (Tratamiento inclusivo de `NO_HISTORY`) |
| **UNIT-03** | Servicio de Decisión y Compromiso Financiero | [credit-decision.service.spec.ts] | `pnpm --filter @sgo/credit test` | Pasa (Generación de fecha límite exacta a 30 días) |
| **UNIT-04** | Escáner y Sanitización de Datos Sensibles PAN/CVV | [pan-cvv-scanner.spec.ts] | `pnpm --filter @sgo/security test` | Pasa (Enmascaramiento PCI de tarjetas de crédito) |
| **UNIT-05** | Handler de Registro de Ventas a ERP | [erp-sale-registration.handler.spec.ts] | `pnpm --filter @sgo/worker test` | Pasa (Construcción correcta del payload de venta) |

---

### 2.2 Categoría 2: Pruebas de Integración (5 Casos)
Validan la comunicación entre adaptadores, bases de datos PostgreSQL y simuladores HTTP externos:

| ID Caso | Módulo Evaluado | Archivo de Prueba | Comando de Ejecución | Resultado Verificado |
| :--- | :--- | :--- | :--- | :--- |
| **INT-01** | Adaptador HTTP de Historial ERP | [erp-credit-history-http.adapter.spec.ts] | `pnpm --filter @sgo/erp-credit-history test` | Pasa (Parsing de hechos y manejo de HTTP 404/500) |
| **INT-02** | Adaptador HTTP de Pasarela PayKlik | [payklik-http.adapter.spec.ts] | `pnpm --filter @sgo/payments test` | Pasa (Autorización de transacciones y capturas) |
| **INT-03** | Worker Asíncrono de Transactional Outbox | [outbox-worker.service.spec.ts] | `pnpm --filter @sgo/worker test` | Pasa (Polling con bloqueo pesimista `SKIP LOCKED`) |
| **INT-04** | Almacenamiento y Registro de Notificaciones | [notification-delivery.store.spec.ts] | `pnpm --filter @sgo/notifications test` | Pasa (Persistencia de eventos y actualización de entrega) |
| **INT-05** | Adaptador de Sincronización de Entregas POS | [pos-delivery-http.adapter.spec.ts] | `pnpm --filter @sgo/pos-integration test` | Pasa (Envío y recepción de acks de inventario físico) |

---

### 2.3 Categoría 3: Pruebas de Extremo a Extremo (E2E) (5 Casos)
Verifican flujos transaccionales completos a través de la API, proxies Nginx y persistencia en PostgreSQL:

| ID Caso | Flujo E2E Evaluado | Archivo de Prueba | Comando de Ejecución | Resultado Verificado |
| :--- | :--- | :--- | :--- | :--- |
| **E2E-01** | Checkout Completo con Reserva de Stock | [checkout.e2e-spec.ts] | `pnpm --filter @sgo/api test:e2e` | Pasa (Transición de carrito a orden confirmada) |
| **E2E-02** | Contrato de Integración con Pasarela PayKlik | [payklik-contract.e2e-spec.ts] | `pnpm --filter @sgo/payments test:e2e` | Pasa (Ciclo de autorización, captura y reversión) |
| **E2E-03** | Persistencia y Concurrencia de Outbox en Postgres | [outbox-postgres.e2e-spec.ts] | `pnpm --filter @sgo/outbox test:e2e` | Pasa (Cero pérdida de eventos en commits concurrentes) |
| **E2E-04** | Entrega de Notificaciones y Mensajería | [notifications-messaging.e2e-spec.ts] | `pnpm --filter @sgo/api test:e2e` | Pasa (Disparo de avisos ante cambios de estado de orden) |
| **E2E-05** | Conciliación y Recuperación de Pagos | [payment-reconciliation.e2e-spec.ts] | `pnpm --filter @sgo/api test:e2e` | Pasa (Resolución de pagos huérfanos o desfasados) |

---

### 2.4 Categoría 4: Pruebas de Carga Nominal (5 Casos)
Miden el rendimiento bajo carga esperada y condiciones operativas nominales (SGO2-30):

| ID Caso | Perfil de Carga Evaluado | Herramienta / Script | Métrica Clave | Resultado Observado |
| :--- | :--- | :--- | :--- | :--- |
| **LOAD-01** | Checkout Concurrente Nominal (20 clientes/s) | [sgo2-30-load.mjs] | Latencia p95 | 17 ms promedio; sin saturación de CPU |
| **LOAD-02** | Reservas Concurrente de Stock Multi-sucursal | `node sgo2-30-load.mjs` | Integridad de existencias | 100% consistencia; cero sobreventas de stock |
| **LOAD-03** | Despacho de Cola Outbox con Polling Continuo | Script de carga de Worker | Throughput de drenaje | 45 trabajos/segundo procesados sin rezago |
| **LOAD-04** | Balanceo Round-Robin en Doble Réplica API | Nginx Access Logs | Distribución de peticiones | 50% tráfico a `api` y 50% tráfico a `api-2` |
| **LOAD-05** | Contención del Pool de PostgreSQL (Nominal) | Consulta `pg_stat_activity` | Conexiones activas | Máximo 2 conexiones activas durante operación |

---

### 2.5 Categoría 5: Pruebas de Estrés, Límites y Recuperación (5 Casos)
Encuentran puntos de quiebre, contrapresión y recuperación tras sobrecarga severa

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
* **Scripts Ejecutores del Arnés:** [Fase2/scripts/stress/sgo3-16-stress.mjs] y [run-stress.ps1]
* **Evidencia de Despliegue CI/CD:** [Fase3/docs/ci-cd-contrato-variables.md]
