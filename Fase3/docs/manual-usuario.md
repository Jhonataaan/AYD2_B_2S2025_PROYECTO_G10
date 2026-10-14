# Manual de Usuario y Operaciones — Fase 3
## Sistema de Gestión de Órdenes (SGO-Logic) — MegaStore

---

### Metadatos del Documento
* **Proyecto:** Sistema de Gestión de Órdenes Omnicanal (SGO-Logic) — Fase 3
* **Institución:** Universidad de San Carlos de Guatemala (USAC) — Facultad de Ingeniería
* **Curso:** Análisis y Diseño de Sistemas 2 (AyD2) — 2S 2026 — Grupo 10
* **Audiencia:** Clientes finales, agentes de Call Center y Administradores de Operaciones

---

## 1. Introducción y Acceso a la Plataforma

El portal web de MegaStore permite a los clientes realizar compras de catálogo mediante dos modalidades principales de pago:
1. **Pago Tradicional con Tarjeta de Crédito/Débito:** Procesado inmediatamente a través de la pasarela **PayKlik**.
2. **Financiamiento Directo a Crédito Propio (30 Días):** Nueva facilidad que permite adquirir productos elegibles difiriendo el pago a un plazo límite de 30 días calendario sin intereses ocultos.

### 1.1 Acceso al Sistema y Cuentas de Prueba
* **URL Pública de la Tienda Web:** `http://localhost:8080/`
* **Credenciales de Demostración y Pruebas E2E:**

| Usuario | Contraseña | Perfil en ERP / Comportamiento Esperado | Rol |
| :--- | :--- | :--- | :--- |
| `qa-elegible@megastore.com` | `123456` | **Historial Favorable:** 4 compras previas pagadas. Línea pre-aprobada hasta Q5,000.00. | `CLIENT` |
| `qa-sin-historial@megastore.com` | `123456` | **Cliente Nuevo (`NO_HISTORY`):** 0 compras previas. Línea inclusiva pre-aprobada hasta Q1,500.00. | `CLIENT` |
| `qa-moroso@megastore.com` | `123456` | **Historial Riesgoso:** 1 factura vencida sin pago en ERP. Crédito bloqueado con sugerencia de PayKlik. | `CLIENT` |
| `cliente@megastore.com` | `123456` | **Cliente Semilla:** Usuario estándar de demostración. | `CLIENT` |
| `admin@megastore.com` | `123456` | **Administrador:** Acceso a consolas de simulación y auditoría Outbox. | `ADMIN` |

---

## 2. Recorrido del Cliente: Selección de Productos y Carrito

![Diagrama C4 Nivel 2: Contenedores](./images_DDA/Recorrido.png) 

### 2.1 Paso a Paso en la Tienda
1. **Inicio de Sesión:** Ingrese a `http://localhost:8080/login` con sus credenciales de cliente.
2. **Catálogo de Productos:** Navegue por la sección `/catalog`. Los productos muestran disponibilidad en tiempo real sincronizada entre sucursales y bodegas centrales.
3. **Carrito Unificado:** Al seleccionar **"Agregar al Carrito"**, el producto queda reservado temporalmente en el inventario. El carrito es omnicanal: si un agente de atención telefónica consulta su cuenta, podrá ver exactamente los mismos ítems.
![Diagrama C4 Nivel 2: Contenedores](./images_DDA/Carrito_unificado.png) 
4. **Iniciar Checkout:** En `/cart`, presione el botón **"Proceder al Pago"**.
![Diagrama C4 Nivel 2: Contenedores](./images_DDA/pago.png) 

---

## 3. Flujo de Compra a Crédito Propio (30 Días)

Al llegar a la pantalla de Checkout (`http://localhost:8080/checkout`), el sistema presenta dos opciones de pago claramente diferenciadas:



### 3.1 Cliente Elegible (Aprobación Inmediata)
Si inicia sesión como `qa-elegible@megastore.com` o `cliente@megastore.com`:
1. El sistema realiza una validación en tiempo real de su límite de crédito disponible contra el simulador ERP.
2. Al estar al día con sus pagos, la opción de crédito muestra un indicador verde **`✓ Elegible`**.
3. Si el monto total es inferior o igual a la línea disponible (hasta Q5,000.00), el sistema muestra:

4. Al presionar **"Confirmar Orden a Crédito"**, la orden transiciona a `ORDER_PLACED` y se crea formalmente la obligación financiera en el sistema.


![Diagrama C4 Nivel 2: Contenedores](./images_DDA/Credito.png) 
### 3.2 Cliente sin Historial Previo (`NO_HISTORY`)
Si inicia sesión como `qa-sin-historial@megastore.com`:
* El sistema **no rechaza** automáticamente al cliente.
* Aplica la política de inclusión financiera de MegaStore: autoriza compras de hasta **Q1,500.00**.
* Si el carrito no supera este umbral, la orden se aprueba normalmente, permitiéndole construir historial crediticio positivo.

### 3.3 Cliente No Elegible o con Mora Activa
Si inicia sesión como `qa-moroso@megastore.com`:
* El evaluador detecta la existencia de facturas vencidas sin pagar en el ERP (conforme a la regla H-21).
* La opción de crédito se deshabilita preventivamente en pantalla y muestra la causa: *"Cliente con morosidad activa en facturas previas"*.
* **Mecanismo de Recuperación:** El cliente no pierde su carrito; simplemente selecciona **Pago Inmediato con Tarjeta (PayKlik)** y completa su orden sin fricción.

---

## 4. Seguimiento en Tiempo Real y Notificaciones SSE

Una vez completada la compra a crédito, el cliente no necesita recargar la página para enterarse de la evolución de su pedido:

![Diagrama C4 Nivel 2: Contenedores](./images_DDA/Seguimiento.png) 

### 4.1 Notificaciones Visuales en Pantalla
El cliente recibe avisos reactivos en la campana de notificaciones de la barra superior:
* **"Crédito Aprobado:"** Detalle del monto financiado y fecha exacta de vencimiento a 30 días.
* **"Orden en Preparación:"** Confirmación de reserva de existencias físicas en bodega.
* **"Envío Despachado:"** Número de seguimiento logístico para rastreo con el operador.

![Diagrama C4 Nivel 2: Contenedores](./images_DDA/notificaiones.png) 

---

## 5. Manejo de Errores Recuperables y Situaciones de Excepción

| Situación de Excepción | Causa del Problema | Lo que ve el Cliente | Acción de Recuperación |
| :--- | :--- | :--- | :--- |
| **ERP Temporalmente Lento** | El simulador de ERP tarda más de 3 segundos en responder. | Mensaje: *"La consulta de crédito está tomando más tiempo del habitual. Reintentando..."* | El sistema reintenta automáticamente o sugiere cambiar a PayKlik sin perder el carrito. |
| **Doble Clic Accidental** | El cliente presiona repetidamente el botón de confirmar. | El sistema bloquea el botón y procesa una sola transacción. | La clave de idempotencia (`Idempotency-Key`) previene compras o cargos duplicados. |
| **Monto Excede Límite** | El carrito supera el límite crediticio del cliente. | *"El monto de su orden (Q6,200) supera su límite crediticio disponible (Q5,000)."* | El cliente puede ajustar los ítems del carrito o pagar la totalidad mediante PayKlik. |

---

## 6. Panel de Administración y Operaciones Técnicas

Los administradores y operadores del sistema disponen de vistas operativas y consolas técnicas para gestionar el ciclo de vida de las órdenes y simuladores.

### 6.1 Roles y Permisos en el Sistema
| Rol | Ámbito | Permisos Principales |
| :--- | :--- | :--- |
| `CLIENT` | Portal Web | Catálogo, carrito, checkout propio y consulta de mis notificaciones. |
| `INVENTORY` | Gestión de Stock | Consulta y ajuste de inventario multi-bodega y sincronización POS. |
| `LOGISTICS` | Despacho | Consulta de órdenes preparadas, asignación de guías y reportes de entrega. |
| `ADMIN` | Administración Global | Configuración de simuladores, reintento de Outbox y auditoría transaccional. |

### 6.2 Rutas Reales de Operaciones y Simuladores
* **Catálogo y Carrito:** `http://localhost:8080/catalog` y `http://localhost:8080/cart`
* **Gestión de Órdenes (Operaciones):** `http://localhost:8080/operations/orders`
* **Auditoría de Outbox Jobs (Admin):** `http://localhost:8080/admin/outbox`
  * Permite visualizar trabajos en estado `PENDING`, `COMPLETED` o `DEAD_LETTER`.
  * Permite forzar el reintento manual de trabajos fallidos ante caídas de proveedores.
* **Consola de Simuladores (Ambiente de Pruebas):**
  * *ERP Simulator:* `http://localhost:3002/health`
  * *PayKlik Simulator:* `http://localhost:3003/health`
  * *LogiExpress Simulator:* `http://localhost:3004/health`
  * *SAT Simulator:* `http://localhost:3005/health`
  * *POS Simulator:* `http://localhost:3006/health`

