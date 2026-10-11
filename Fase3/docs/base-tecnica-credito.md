# Base técnica para crédito — SGO3-6

## Ubicación del trabajo

La Fase 3 amplía la aplicación existente en `Fase2`; no se copia el código a otra aplicación. Backend, frontend y simuladores conservan sus rutas y comandos. `Fase3/docs` contiene la documentación y evidencia de la ampliación. Esta organización no cambia la arquitectura de ejecución ni requiere nuevos contenedores.

## Inventario inicial verificado

Rutas relativas a la raíz del repositorio, revisadas el 6 de octubre de 2026. Este inventario es una inspección estática, no una certificación de funcionamiento.

| Capacidad | Base existente | Incremento / responsable |
| --- | --- | --- |
| Contratos compartidos | `Fase2/backend/libs/contracts/src/index.ts`, contratos por dominio y `common/operation-context.ts` | Jhonatan consolida contratos de crédito sin duplicar el contexto común. Actualmente no hay carpeta `credit` en esta biblioteca. |
| Checkout | `Fase2/backend/apps/api/src/checkout/application/checkout.service.ts`, `libs/contracts/src/orders/checkout.contracts.ts` | Salvatierra integra la modalidad de crédito y las vistas; conservar pedido, reservas, snapshot e idempotencia existentes. El servicio actual contiene `PENDING_PAYMENT`, `ORDER_PLACED` y enqueue. |
| Pago tradicional | `Fase2/backend/libs/contracts/src/payments/payment-provider.port.ts`, `Fase2/backend/apps/worker/src/payments` | Reutilizar puertos y procesamiento existente; este bloque no cambia PayKlik ni su política de reintentos. |
| Historial ERP | `Fase2/simulators/apps/erp/src/erp.controller.ts`, `Fase2/backend/libs/contracts/src/erp/erp-export.port.ts` | Jaqueline identifica fuentes y añade solo acceso faltante al historial. Importaciones de ventas/exportación no equivalen a un contrato de historial crediticio. |
| Crédito | No hay dominio `credit` en el índice actual de contratos | Edison implementa política, solicitudes, decisiones, obligaciones e idempotencia. Los valores de elegibilidad deben evaluarse y acordarse; no se deducen de ejemplos. |
| Outbox y avisos | `Fase2/backend/libs/outbox`, `Fase2/backend/apps/worker/src/notifications` y `src/outbox` | Jhonatan añade contratos/eventos y consumo pertinentes; no otra cola ni reconstrucción del worker. |
| Infraestructura | `Fase2/compose.yaml`, Dockerfiles y configuración Nginx existentes | Javier automatiza CI/CD; Jhonatan prepara cloud tras aprobación de servicios/costos. |

## Primeros contratos a acordar

1. Historial: identidad del cliente, fuente de cada señal, moneda/unidad, fechas y frescura. Ausencia de datos explícita, no convertida automáticamente en buen/mal comportamiento.
2. Elegibilidad: importe/contexto, versión de política y resultado público separado de datos internos; distinguir no elegible de no evaluable.
3. Solicitud/resultado: cliente/pedido, clave idempotente, monto del snapshot, estado y consulta de resultado. Elegibilidad preliminar no autoriza por sí sola una obligación.
4. Evento: identidad/versionado, pedido/solicitud, contexto de operación y datos públicos mínimos. Productor en la transición real; consumidor reutiliza notificaciones.

Estos puntos son alcance del borrador, no rutas/estados aprobados. Jhonatan coordina las interfaces; cada responsable aporta su contrato de dominio. Daniel Chinchilla registra las decisiones de arquitectura. No bloquear todo el desarrollo esperando un documento completo: compartir ejemplos y una interfaz mínima temprano.

## Límites de este bloque

- No implementar scoring, crédito financiero ni modificar el checkout todavía.
- No migrar ni copiar carpetas de la aplicación por el nombre de la fase.
- No elegir un nuevo estilo arquitectónico sin la revisión correspondiente.
- No considerar pruebas con fakes como integración real al cerrar un ticket.
- No afirmar que el ticket SGO3-6 está terminado por este inventario.

## Avance de SGO3-6 — contratos v0

El 6 de octubre de 2026 se agregaron tipos compartidos preliminares a `Fase2/backend/libs/contracts/src/credit`: `credit-history.contracts.ts`, `credit-eligibility.contracts.ts`, `credit-application.contracts.ts` y `credit-events.contracts.ts`. La biblioteca raíz exporta únicamente estos contratos. Fixtures y `FakeCreditHistoryReader` se ubican en `Fase2/backend/libs/contracts/test-support/credit`, fuera del barrel y del árbol fuente de producción. La política de crédito no se calcula aquí; el historial distingue datos disponibles, ausencia de registros e indisponibilidad.

La revisión estática confirmó que el simulador ERP tiene importaciones y consultas de importación existentes, pero no una consulta de historial crediticio. Hay entidades propias de incidentes y no existe un contrato/agregado común de historial de crédito en `libs/contracts`. Debe verificarse con Jaqueline la fuente real de cada métrica (compras, pagos, devoluciones e incidencias); los datos de ejemplo no prueban que todas esas fuentes ya existan o estén pobladas. Las rutas y detalles de agregación quedan sujetos a esa revisión.

Los contratos son **v0 para desarrollo paralelo**, no una aprobación de política final: estado de aplicación, códigos públicos, agregación/señales, ventanas/frescura y vencimiento deben revisarse con responsables/PO antes de activar el flujo financiero. No se fija score ni umbral. La identidad del cliente y el monto confiable se resuelven en backend; la entrada pública preliminar de solicitud solo identifica la orden.

### Matriz preliminar de datos y errores

| Dato/decisión | Fuente de verdad o responsable | Cómo se representa ahora | Revisión pendiente |
| --- | --- | --- | --- |
| Identidad dueña de la orden y monto | Pedido autenticado/snapshot; módulo checkout | La solicitud pública lleva `orderId`; la consulta interna usa `customerId` y `Money` | Salvatierra confirma el modo de derivación y contrato final |
| Compras/pagos/devoluciones/incidencias | Fuentes actuales de cada módulo y ERP; Jaqueline mapea y conecta | Métricas factual-tipadas y por sección | Confirmar disponibilidad real, cardinalidad, moneda, ventanas y frescura; las fixtures son sintéticas |
| Decisión y versión de política | Módulo crediticio; Edison | `CreditEligibilityResultV1` diferencia elegible, no elegible e indeterminado | PO/equipo aprueban reglas y estados antes de activar |
| Correlación e idempotencia | Contexto común y operación solicitante | `OperationContext`; comando interno exige clave idempotente | Definir retención/alcance de clave en diseño de persistencia |
| Notificación de decisión | Evento de dominio y Outbox; Jhonatan | Evento v1 incluye orden/solicitud, decisión, razones públicas y correlación | Integrar desde transición real; no producir desde UI |

| Condición | Representación explícita | No debe interpretarse como |
| --- | --- | --- |
| Sin registros | `NO_HISTORY` | Puntaje bueno, malo ni rechazo automático |
| Fuente no disponible, timeout o datos inválidos | `UNAVAILABLE` con razón técnica | Rechazo de negocio ni autorización automática |
| Datos antiguos | `observedAt` | Política de frescura ya aprobada; el tratamiento se decide en ADR/política |
| Rechazo de política | `INELIGIBLE` más código público permitido | Indisponibilidad técnica |

## Validación ejecutada

Desde `Fase2/backend`, con pnpm:

```powershell
pnpm exec vitest run libs/contracts/test-support/credit/credit.contracts.spec.ts
pnpm exec oxlint libs/contracts/src/credit libs/contracts/test-support/credit
pnpm typecheck
```

Resultado observado: 4 pruebas de contrato pasan, Oxlint informa 0 advertencias/errores y `pnpm typecheck` finaliza correctamente. Estas verificaciones no prueban integración ERP/PostgreSQL, reglas de negocio, Docker o despliegue. No se ejecutaron dichas pruebas.



## Mapeo de Fuentes, Semántica y Contrato de Historial ERP (SGO3-7)

En cumplimiento de la revisión pendiente de fuentes y señales para la evaluación de crédito en checkout ("Compra ahora, paga en 30 días"), se formaliza la especificación técnica de integración con el ERP-Core heredado.

### 1. Matriz de Fuentes y Mapeo Semántico

| Bloque / Señal | Origen / Fuente de verdad | Representación técnica | Ventana temporal | Tratamiento de ausencia / indisponibilidad |
| :--- | :--- | :--- | :--- | :--- |
| **Purchases** (`orderCount`, `totalAmount`) | **ERP-Core** | `CreditHistoryPurchasesV1` (`amountMinor`, `currency: 'GTQ'`) | Ventana fija de 6 meses (`HISTORY_PERIOD`) | Si el cliente no existe en ERP: `status: 'NO_HISTORY'`. No se interpreta como buen/mal comprador. |
| **Payments** (`dueCount`, `paidOnTimeCount`, `paidLateCount`, `unpaidCount`) | **ERP-Core** (Módulo facturas/cuentas por cobrar) | `CreditHistoryPaymentsV1` | Ventana fija de 6 meses (`HISTORY_PERIOD`) | Si no hay registros de pago: `status: 'NO_HISTORY'`. |
| **Returns** (`returnCount`, `returnedAmount`) | **ERP-Core** (Devoluciones históricas) | `CreditHistoryReturnsV1` (`amountMinor`, `currency: 'GTQ'`) | Ventana fija de 6 meses (`HISTORY_PERIOD`) | Si no hay devoluciones: `status: 'NO_HISTORY'`. |
| **Incidents** (`incidentCount`) | **SGO-Logic** (Tabla local de incidencias de Fase 2) | `CreditHistoryIncidentsV1` | Ventana activa local | Se resuelve directamente en la plataforma SGO; no se solicita al ERP. Ausencia de incidentes reporta `incidentCount: 0` con `status: 'AVAILABLE'`. |

---

### 2. Contrato de Integración HTTP (ERP-Core Simulator)

* **Ruta de consulta:** `GET /customers/:customerId/credit-history`
* **Método:** `GET` (idempotente y de solo lectura)
* **Headers requeridos:** `x-correlation-id` (opcional, para trazabilidad con `OperationContext`)

#### Ejemplo de respuesta exitosa (`200 OK` — Cliente con historial):
```json
{
  "customerId": "customer-fixture-001",
  "hasHistory": true,
  "observedAt": "2026-10-01T12:00:00.000Z",
  "period": {
    "from": "2026-04-01T00:00:00.000Z",
    "to": "2026-10-01T00:00:00.000Z"
  },
  "purchases": {
    "orderCount": 4,
    "totalAmount": { "amountMinor": 120000, "currency": "GTQ" }
  },
  "payments": {
    "dueCount": 4,
    "paidOnTimeCount": 3,
    "paidLateCount": 1,
    "unpaidCount": 0
  },
  "returns": {
    "returnCount": 1,
    "returnedAmount": { "amountMinor": 10000, "currency": "GTQ" }
  }
}

```

#### Ejemplo de cliente nuevo (`200 OK` — Sin historial previo):

```json
{
  "customerId": "customer-fixture-no-history",
  "hasHistory": false,
  "observedAt": "2026-10-01T12:00:00.000Z",
  "period": {
    "from": "2026-04-01T00:00:00.000Z",
    "to": "2026-10-01T00:00:00.000Z"
  }
}

```

---

### 3. Fixtures Deterministas para Desarrollo Paralelo

Ubicados en `Fase2/backend/libs/contracts/test-support/credit/erp-simulator-credit.fixtures.ts`:

* **`customer-fixture-001` (Elegible):** Historial con 4 órdenes (1,200.00 GTQ), 3 pagos a tiempo, 1 atraso menor y 1 devolución. Permite probar evaluación favorable.
* **`customer-fixture-no-history` (Sin Historial):** Cliente reconocido en SGO pero sin antecedentes en ERP (`hasHistory: false`). Valida la política neutral para usuarios nuevos.
* **`customer-fixture-risky` (Mal Comportamiento):** Registro con múltiples pagos vencidos (`unpaidCount: 2`) y tasa elevada de devoluciones. Permite validar el rechazo financiero por política.
* **`customer-fixture-500` (Falla de Servidor):** Fuerza respuesta `HTTP 500 Internal Server Error` en el simulador para validar degradación elegante.
* **`customer-fixture-timeout` (Latencia / Timeout):** El simulador aplica una demora superior a 3500 ms para probar la cancelación por timeout (límite configurado en 3000 ms).

---

### 4. Decisiones de Diseño y Límites de Seguridad

1. **Consulta bajo demanda vs. Read Model:** Se adopta la consulta directa vía `GET` sincronizado bajo demanda con timeout estricto (3000 ms). Se descarta sincronización por réplica de base de datos en esta fase debido a que el ERP es un sistema externo simulado y la tasa de checkout actual no justifica duplicar almacenamiento local.
2. **Aislamiento transaccional:** La llamada HTTP al ERP en el adaptador se realiza **fuera de transacciones abiertas de PostgreSQL**. Si el ERP se degrada o experimenta latencia, no se retienen bloqueos de conexión en la base de datos de órdenes.
3. **Seguridad y privacidad:** Este payload es de uso interno del backend (`SGO-Logic`). El DTO expuesto hacia el frontend en el checkout solo recibe la decisión (`ELIGIBLE`, `INELIGIBLE`) y códigos públicos generales; ningún detalle crudo del ERP ni saldos del cliente se transmiten al navegador.


## Pendientes para cierre completo de SGO3-6

1. Recibir revisión de contratos de Jaqueline (fuentes/semántica de señales), Edison (requisitos de evaluación/solicitud) y Salvatierra (pedido/checkout), y acordar versión compatible sin fijar valores de política no aprobados.
2. Resolver o dejar explícitamente identificadas las decisiones de arquitectura compartidas con SGO3-5; no retrasar el uso de interfaces v0 compatibles.
3. Incorporar los cambios aceptados a los contratos y fixtures, y repetir pnpm test/lint/typecheck.
4. Integrar el cambio por Gitflow a `develop` y compartir evidencia para considerar el ticket Done, según el criterio común del equipo.
