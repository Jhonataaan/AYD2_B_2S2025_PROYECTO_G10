# Documentación de Pruebas E2E: Experiencia de Compra, Crédito Propio y Contingencia

> **Documento:** Especificación y trazabilidad de pruebas de extremo a extremo (E2E) con Playwright.  
> **Archivo de pruebas:** [`Fase2/E2E/tests/02-experiencia-compra-credito.spec.js`] 
> **Soporte de Fixtures:** [`Fase2/E2E/tests/fixtures-setup.js`], [`Fase2/E2E/tests/credentials.js`]
> **Resultado de ejecución:** 5/5 pruebas aprobadas (100% Passing).

---

## 1. Resumen Ejecutivo y Propósito

El conjunto de pruebas automatizadas **E2E-01 a E2E-05** valida de manera integral el ciclo de vida de compras en MegaStore, cubriendo la nueva modalidad de **Crédito Propio a 30 días**, la pasarela de pagos existente (**PayKlik**), la tolerancia a fallos del evaluador crediticio/ERP y la garantía de idempotencia en PostgreSQL.

Las pruebas están diseñadas con **usuarios y datos deterministas aislados**, lo que permite su ejecución reproducible e independiente en cualquier ambiente local o de integración continua (CI/CD) sin requerir modificaciones en contenedores Docker de producción.

---

## 2. Matriz de Usuarios y Fixtures Deterministas

Para asegurar que las pruebas no colisionen con datos existentes ni dependan de estados manuales, se definieron usuarios dedicados con identificadores UUID estables y perfiles precargados:

| Usuario / Correo | Contraseña | Rol | Perfil y Condición Crediticia | Propósito en Pruebas |
|---|---|---|---|---|
| `qa-elegible@megastore.com` | `123456` | `CLIENT` | 4 compras pagadas en tiempo en simulador ERP. Monto minor: 100,000 GTQ c/u. Sin mora. | **E2E-01, E2E-04**: Camino feliz de Crédito Propio y prueba de resiliencia ERP. |
| `qa-sin-historial@megastore.com` | `123456` | `CLIENT` | 0 compras en ERP. Historial vacío (`NO_HISTORY`). | **E2E-02**: Rechazo no discriminatorio por falta de historial y fallback a PayKlik. |
| `qa-moroso@megastore.com` | `123456` | `CLIENT` | 4 compras registradas en ERP: 3 pagadas y 1 impaga activa. | **E2E-03**: Rechazo fundamentado en política crediticia por deuda pendiente. |
| `qa-admin@megastore.com` | `123456` | `ADMIN` | Usuario interno de administración técnica. | Manipulación de escenarios de falla en el simulador ERP (`setScenario`). |

### Sincronización Automática de Estado (`beforeEach`)
En cada ejecución de prueba, la función `ensureFixturesState()` ejecuta las siguientes acciones automáticas en PostgreSQL:
1. **Garantía de identidades y roles:** Inserta o actualiza los 4 usuarios dedicados con sus contraseñas en Argon2id y roles correspondientes.
2. **Perfiles de cliente:** Crea los registros en `identity.customers` vinculados a sus respectivos UUIDs.
3. **Limpieza de carritos:** Elimina carritos y reservas residuales para garantizar aislamiento absoluto entre ejecuciones.
4. **Siembra de ventas y pagos ERP:** Registra los hechos crediticios en `erp_simulator.customer_sales` y `erp_simulator.customer_payments`.
5. **Garantía de stock físico:** Restablece saldos en `inventory.inventory_balances` para todos los SKUs del catálogo con al menos 100 unidades físicas disponibles y 0 reservadas en `DC-01`, `DC-02` y `STORE-01`, evitando falsos negativos por `INSUFFICIENT_STOCK`.

---

## 3. Detalle de los 5 Escenarios de Prueba

```mermaid
flowchart TD
    Start([Inicio Checkout /checkout/review]) --> CheckEligibility{Consulta Elegibilidad ERP}
    CheckEligibility -->|Elegible: Historial OK| OptCredit[E2E-01: Opción Crédito Habilitada]
    OptCredit --> ConfirmCredit[Confirmar Compra a 30 Días]
    ConfirmCredit --> ObligationCreated[(PostgreSQL: credit_obligations Creada)]

    CheckEligibility -->|Sin Historial| OptIneligible[E2E-02: Crédito Inhabilitado]
    OptIneligible --> PayWithPayKlik[Pago Tradicional PayKlik con Tarjeta]
    PayWithPayKlik --> OrderConfirmedPayKlik[(PostgreSQL: orders.orders CONFIRMED)]

    CheckEligibility -->|Mora Activa| OptRejected[E2E-03: Rechazo por Política Crediticia]
    OptRejected --> VerifyNoObligation[(PostgreSQL: 0 Obligaciones de Crédito)]

    CheckEligibility -->|ERP Simula HTTP 500| OptDegraded[E2E-04: Degradación Elegante]
    OptDegraded --> NoticeMaintenance[Aviso Servicio en Mantenimiento]
    NoticeMaintenance --> PayWithPayKlikFallback[Completar con PayKlik sin Bloqueo]

    ConfirmCredit -.->|Doble Clic / Reintento| IdempotencyCheck{E2E-05: Idempotency-Key}
    IdempotencyCheck --> UniqueOrder[(Garantía: 1 Pedido y 1 Obligación en BD)]
```

---

### E2E-01: Cliente elegible selecciona crédito, confirma compra, ve resultado en vivo y notificación

- **Identificador:** `E2E-01`
- **Driver / Requisito:** RF1, RF2, RF3 (Modalidad Crédito Propio y Event-Driven Outbox).
- **Usuario:** `qa-elegible@megastore.com`
- **Flujo:**
  1. Inicia sesión en la tienda web con cliente elegible.
  2. Selecciona un producto disponible del catálogo y lo añade al carrito.
  3. Completa los datos de envío en el paso 1 de entrega (`/checkout`).
  4. En la pantalla de revisión (`/checkout/review`), verifica que el radio button `CREDIT_30_DAYS` está habilitado con el badge positivo `✓ Elegible`.
  5. Selecciona la modalidad de Crédito Propio a 30 días y hace clic en "Confirmar y Solicitar Crédito".
  6. Es redirigido exitosamente a la pantalla de detalle de la orden (`/orders/[orderId]`).
  7. Comprueba en vivo que el estado de la solicitud de crédito se muestra aprobado (`APROBADO` o `PENDIENTE_EVALUACION`).
  8. Verifica en la campana de notificaciones de la barra superior que se generó una alerta en tiempo real asociada a la orden.
  9. **Aserción en Base de Datos:** Consulta `credit.credit_obligations` para confirmar que se persistió exactamente una obligación de crédito para el cliente.

---

### E2E-02: Cliente no elegible no ve crédito y puede completar PayKlik

- **Identificador:** `E2E-02`
- **Driver / Requisito:** RF1, RF2, AR1 (Aislamiento y no regresión de PayKlik).
- **Usuario:** `qa-sin-historial@megastore.com`
- **Flujo:**
  1. Inicia sesión como cliente nuevo sin compras registradas.
  2. Añade un producto al carrito y avanza a la pantalla de entrega y revisión.
  3. En `/checkout/review`, verifica que la opción de crédito está inhabilitada y muestra la razón de negocio oficial (`No disponible para esta orden` o `Se requiere mayor cantidad de compras previas completadas`).
  4. Comprueba que la opción predeterminada seleccionada es `PAYKLIK` (tarjeta).
  5. Hace clic en "Confirmar y Proceder al Pago" y es redirigido a la pasarela de pagos demo (`/orders/[orderId]/payment`).
  6. Introduce datos de tarjeta válidos y presiona "Pagar".
  7. **Aserciones en Base de Datos:**
     - La orden se encuentra en estado `CONFIRMED` en `orders.orders`.
     - El contador de registros en `credit.credit_applications` para esta orden es estrictamente `0`.

---

### E2E-03: Decisión rechazada muestra razón permitida y estado correcto sin confirmar crédito

- **Identificador:** `E2E-03`
- **Driver / Requisito:** RF2, AR1 (Rechazo fundamentado por política crediticia y prevención de obligaciones espurias).
- **Usuario:** `qa-moroso@megastore.com`
- **Flujo:**
  1. Inicia sesión como cliente con facturas vencidas impagas en el simulador ERP.
  2. Añade producto al carrito y navega hasta la pantalla de revisión.
  3. Comprueba que el sistema rechaza la solicitud de crédito fundamentándose en la política (`Tu historial de compras y pagos no cumple con los criterios de la política actual` o `No disponible para esta orden`).
  4. Confirma que el input radio `CREDIT_30_DAYS` no existe o tiene conteo 0 seleccionable.
  5. **Aserción en Base de Datos:** Verifica en PostgreSQL que el cliente posee `0` obligaciones de crédito en `credit.credit_obligations`.

---

### E2E-04: ERP/evaluador lento o caído no congela navegación ni impide ruta tradicional

- **Identificador:** `E2E-04`
- **Driver / Requisito:** AR1, QA-02 (Degradación elegante ante fallas externas).
- **Usuario:** `qa-elegible@megastore.com`
- **Flujo:**
  1. Configura el simulador ERP en modo de falla técnica `HTTP_500` mediante la API de administración.
  2. Inicia sesión con el cliente elegible y procede al checkout.
  3. Verifica que la interfaz no se bloquea ni genera pantallas en blanco.
  4. Comprueba que la modalidad de crédito se desactiva de forma segura mostrando `No disponible para esta orden` o `Servicio en mantenimiento`.
  5. El usuario puede seleccionar PayKlik sin fricción, confirmar la orden y pagar satisfactoriamente en la pasarela.
  6. Restablece el simulador ERP a su estado normal (`ACCEPTED`).

---

### E2E-05: Doble clic/recarga/reintento conserva un solo pedido y una sola obligación de crédito (idempotencia en PostgreSQL)

- **Identificador:** `E2E-05`
- **Driver / Requisito:** RF1, QA-03 (Idempotencia de órdenes y obligaciones).
- **Usuario:** `qa-elegible@megastore.com`
- **Flujo:**
  1. Configura el carrito con entrega y selecciona Crédito Propio a 30 días.
  2. Simula un envío rápido duplicado (doble submit / doble clic en el botón de confirmación) utilizando la misma clave de idempotencia o reintento de red.
  3. Espera la confirmación de la orden en `/orders/[orderId]`.
  4. Realiza una recarga de la página (`page.reload()`) simulando la acción del usuario al impacientarse.
  5. **Aserciones en Base de Datos:**
     - Verifica que en `orders.orders` exista **exactamente una única orden** creada bajo ese checkout.
     - Verifica que en `credit.credit_obligations` exista **exactamente una sola obligación de crédito** vinculada a esa orden, demostrando protección contra duplicados a nivel de transacciones en base de datos.

---

## 4. Guía de Ejecución y Diagnóstico

### Requisitos previos
Estar dentro del directorio de pruebas E2E con dependencias instaladas:
```powershell
cd Fase2/E2E
pnpm install
```

### Ejecutar las 5 pruebas de crédito
```powershell
pnpm exec playwright test tests/02-experiencia-compra-credito.spec.js
```

### Ejecutar en modo visual con navegador visible (Headed)
```powershell
pnpm exec playwright test tests/02-experiencia-compra-credito.spec.js --headed
```

### Visualizar el reporte interactivo HTML con capturas y videos
```powershell
pnpm exec playwright show-report
```
### Captura de pantalla
![prueba](../images_DDA/Pruebase2e-compra.png)
---

## 5. Trazabilidad con Requisitos de Calidad de Fase 3

| Prueba E2E | Escenario de Calidad | Criterio de Aceptación Verificado |
|---|---|---|
| **E2E-01** | QA-01 / RF1 / RF3 | Cliente elegible accede a crédito, se crea obligación en PostgreSQL y se emite notificación en vivo. |
| **E2E-02** | QA-05 / RF1 / AR1 | Cliente sin historial no es evaluado como moroso arbitrario; PayKlik sigue operando sin regresión. |
| **E2E-03** | RF2 / AR1 | Clientes con incumplimientos no obtienen financiamiento y la razón pública no filtra datos sensibles. |
| **E2E-04** | QA-02 / AR1 | Falla en ERP (HTTP 500) degrada a ruta tradicional sin bloquear el checkout ni congelar la UX. |
| **E2E-05** | QA-03 / RF1 | Idempotencia garantizada: reintentos de red o doble clic nunca generan órdenes ni deudas duplicadas. |
