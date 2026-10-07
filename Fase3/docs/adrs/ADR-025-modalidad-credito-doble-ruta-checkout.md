# ADR-025: Modalidad de Crédito Propio ("Compra ahora, paga en 30 días") y Doble Ruta de Pago en Checkout


---

## 1. Contexto y Problema

MegaStore requiere lanzar una nueva línea de negocio antes de finalizar el trimestre: la campaña comercial **"Compra ahora, paga en 30 días"** (Crédito Propio). El objetivo comercial es incrementar el ticket promedio en un 40% ofreciendo una alternativa de financiamiento directo al cliente en la etapa de checkout.

### Restricciones del Negocio y Técnicas:
1. **No interferencia**: La ruta tradicional de pago mediante la pasarela **PayKlik** no debe verse afectada, degradada ni alterada por la incorporación del crédito.
2. **No congelar el Checkout**: La decisión de elegibilidad y evaluación crediticia debe responder en milisegundos o resolverse de forma asíncrona no bloqueante. Bajo ninguna circunstancia el hilo HTTP del usuario debe quedar suspendido esperando respuestas lentas del ERP heredado o del motor de crédito.
3. **Aislamiento de Fallas**: Si el servicio de evaluación crediticia o el ERP experimentan indisponibilidad o timeout, el sistema debe degradar suavemente deshabilitando la opción de crédito propio (`UNAVAILABLE`) y garantizando que el usuario pueda completar su compra vía **PayKlik**.
4. **Idempotencia y Auditoría Financiera**: Toda solicitud de crédito debe estar protegida contra duplicados (`idempotencyKey`) y contar con trazabilidad auditable de la decisión de negocio.

---

## 2. Alternativas Evaluadas

### Opción A: Evaluación Sincronizada Bloqueante en Checkout (Descartada)
* **Descripción**: Al momento de procesar el checkout, la API realiza una llamada HTTP síncrona al ERP para obtener el historial, calcula la elegibilidad en el mismo request y procesa el crédito antes de retornar respuesta al cliente.
* **Desventajas**:
  * Si el ERP tarda 3-5 segundos, el checkout se congela.
  * Si el ERP cae, el checkout falla por completo, afectando también las compras con PayKlik.
  * Violación directa de los escenarios de calidad de latencia y resiliencia.

### Opción B: Modelo de Pasarela Única / Migración Total (Descartada)
* **Descripción**: Reemplazar la pasarela PayKlik por un orquestador unificado que maneje internamente ambas modalidades bajo una misma interfaz rígida.
* **Desventajas**:
  * Requiere refactorizar el módulo de checkout existente de la Fase 2, violando la regla de preservar lo construido.
  * Incrementa el acoplamiento y el riesgo de regresiones en la ruta de PayKlik ya validada.

### Opción C: Doble Ruta Independiente en Checkout con Pre-Elegibilidad y Transición de Estado No Bloqueante
* **Descripción**: El checkout expone explícitamente dos rutas independientes:
  1. **Ruta A (Pago Tradicional - PayKlik)**: Flujo síncrono/asíncrono directo existente (`PENDING_PAYMENT` -> Pasarela PayKlik -> `PAYMENT_COMPLETED`).
  2. **Ruta B (Crédito Propio)**: 
     - **Pre-elegibilidad al cargar el checkout**: Consulta ligera acotada con caché que determina si el botón "Crédito a 30 días" se muestra activado (`ELIGIBLE`), desactivado (`INELIGIBLE`) u oculto/deshabilitado con aviso (`UNAVAILABLE`).
     - **Solicitud de Crédito al Confirmar**: Al seleccionar crédito, el checkout genera la orden en estado `CREDIT_PENDING` emitiendo la solicitud con clave de idempotencia (`idempotencyKey`). La solicitud se evalúa de manera asíncrona/no bloqueante, confirmando la orden (`PAYMENT_COMPLETED` / `CREDIT_GRANTED`) o rechazando la solicitud (`REJECTED`).
* **Ventajas**:
  * **Cero congelamiento**: La experiencia de usuario es fluida y predecible.
  * **Aislamiento total**: PayKlik sigue funcionando al 100% aun si el módulo de crédito o ERP sufren caídas.
  * **Compatibilidad completa con Fase 2**: Reutiliza la estructura existente de pedidos (`libs/contracts/src/orders`) y el patrón Outbox.

---

## 3. Decisión Aceptada

Se aprueba la **Opción C: Doble Ruta Independiente en Checkout con Pre-Elegibilidad y Transición de Estado No Bloqueante**.

### Máquina de Estados y Autoridad de Datos:

1. **Estado del Pedido (`OrderState`)**:
   - `PENDING_PAYMENT`: Creado para la ruta PayKlik.
   - `CREDIT_PENDING`: Creado para la ruta de Crédito Propio mientras se valida la autorización formal de la obligación.
   - `PAYMENT_COMPLETED`: Orden confirmada y pagada (ya sea por autorización PayKlik o aprobación de crédito).
   - `CANCELLED`: Orden cancelada por rechazo de pago, rechazo de crédito o expiración.

2. **Estado de la Solicitud de Crédito (`CreditApplicationState`)**:
   - `SUBMITTED`: Solicitud recibida en el checkout con `orderId`, `customerId` y `snapshot`.
   - `EVALUATING`: Proceso de verificación de historial y reglas de negocio.
   - `APPROVED`: Crédito autorizado. Genera la obligación financiera a 30 días.
   - `REJECTED`: Crédito denegado por política de riesgo (no elegible, mora previa o límite superado).
   - `UNAVAILABLE`: Imposibilidad técnica de evaluar por falla en ERP/servicios. No genera deuda.

---

## 4. Diagramas de Secuencia UML 2.5 (Código Mermaid)


### Ruta A: Pago Tradicional (PayKlik)
![Ruta de Pago Tradicional (PayKlik)](./images/Ruta_A.png)


### Ruta B: Crédito Propio ("Compra ahora, paga en 30 días")
![Ruta de Crédito Propio ("Compra ahora, paga en 30 días")](./images/Ruta_B.png)

---

## 5. Consecuencias y Verificación

### Consecuencias Positivas:
* Cumple estrictamente con la independencia de ambas rutas de pago.
* La falla de la infraestructura crediticia o del ERP no bloquea las ventas tradicionales por PayKlik.
* Trazabilidad total de la decisión crediticia con códigos de razón pública (`INSUFFICIENT_HISTORY`, `CREDIT_LIMIT_EXCEEDED`, `UNAVAILABLE`).

### Verificación y Evidencia:
* **Pruebas de Contrato en `libs/contracts/src/credit`**: Validación de tipos e interfaces de request/response.
* **Pruebas de Integración con `FakeCreditHistoryReader`**: Simulación de casos de éxito, rechazo e indisponibilidad.
