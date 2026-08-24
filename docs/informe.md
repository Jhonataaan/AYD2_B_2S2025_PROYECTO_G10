# Documento de Definición de Arquitectura

## Sistema de Gestión de Órdenes y Logística Omnicanal — SGO-Logic

**Proyecto:** Fase 1  
**Grupo:** 10  
**Curso:** Análisis y Diseño de Sistemas 2  
**Fecha:** <!-- DD/MM/AAAA -->

> Los comentarios `<!-- ... -->` indican responsables, tickets e instrucciones internas. Deben eliminarse antes de entregar el informe.

## Control del documento

| Versión | Fecha | Descripción | Autor |
|---|---|---|---|
| 0.1 | <!-- fecha --> | Creación de la estructura inicial | Equipo G10 |

## Distribución del trabajo

| Integrante | Contenido asignado | Tickets |
|---|---|---|
| Daniel Abraham Ortiz Chinchilla | Caso de negocio, CUN, contexto y revisión de la estructura final | SGO-11 a SGO-15 |
| Javier Andrés Velásquez Bonilla | Stakeholders, características, restricciones y trazabilidad | SGO-16 a SGO-21 |
| Daniel Estuardo Salvatierra Macajola | CDU de cliente, carrito, inventario y orden | SGO-22 a SGO-26 |
| Edison | CDU de pagos, facturación, ERP y logística | SGO-27 a SGO-31 |
| Jaqueline Gabriela Calanche Rodriguez | Estado de orden, escenarios de calidad y despliegue | SGO-32 a SGO-34 |
| TurtleRabbi | Componentes, bloques, decisiones, ADR y prototipo | SGO-35 a SGO-39 |

## Tabla de contenido

<!-- Generar o actualizar al exportar el Markdown. -->

## 1. Resumen ejecutivo

<!-- Integrar al final: problema, alcance, drivers decisivos, solución arquitectónica y beneficios esperados. -->

## 2. Introducción

<!-- Presentar MegaStore, el propósito del DDA, el método utilizado y la organización del documento. -->

## 3. Identificación del caso de negocio

### 3.1 Objetivo, problema, sistema de interés y alcance

#### Objetivo omnicanal

MegaStore busca ofrecer una experiencia de compra unificada e integrada. El objetivo estratégico consiste en permitir que un cliente inicie, continúe y complete una transacción de manera indistinta a través de cualquiera de los canales disponibles, tiendas físicas, sitio web, aplicación móvil o centro de atención telefónica. Para ello, el sistema debe garantizar el reconocimiento del cliente y la continuidad en la intención de compra, sin importar el punto de contacto inicial o posterior.

Como lo establece la Dirección de Comercialización, MegaStore requiere erradicar la operación fragmentada por canales independientes. Aunque la arquitectura subyacente involucre múltiples plataformas heterogéneas, la interacción percibida por el usuario debe estructurarse como un flujo único y coherente.

A partir de este imperativo estratégico surge la iniciativa SGO-Logic (Sistema de Gestión de Órdenes y Logística Omnicanal), cuyo propósito es centralizar la coordinación del ciclo de vida completo de las órdenes desde su creación hasta su entrega o devolución independientemente del canal de origen.

---

#### Problema por resolver

La infraestructura operativa actual de MegaStore se fundamenta en sistemas y procedimientos desarrollados de forma aislada, carentes de una arquitectura unificada:

- **Desconexión en el inventario y ventas locales:** Cada una de las 32 tiendas gestiona sus registros de ventas e inventario de manera independiente del canal de comercio electrónico. Ante una orden en línea, el área de logística debe realizar verificaciones telefónicas manuales tienda por tienda para confirmar existencias, lo que genera demoras operativas significativas.
- **Ineficiencia en la atención posventa:** El procesamiento de devoluciones y cambios toma hasta siete días hábiles, debido a que el personal de servicio al cliente carece de una visibilidad consolidada que integre la compra, el pago, el despacho y la entrega de cada orden.
- **Conciliación financiera manual:** El departamento de finanzas debe procesar manualmente hojas de cálculo procedentes de diversos canales y sucursales para consolidar las ventas. La identificación e investigación de discrepancias requiere intervención manual, retrasando el cierre contable y la emisión de reportes gerenciales.
- **Ausencia de visibilidad centralizada:** No existe una plataforma central que provea una vista unificada del estado de los inventarios, ubicaciones, reservas y movimientos en tiempo real a través de las 32 tiendas y los dos centros de distribución.
- **Información del cliente fragmentada:** El centro de atención telefónica carece de una herramienta consolidada para consultar el historial de compras, incidencias y devoluciones de los usuarios.

Esta fragmentación impacta negativamente tanto en la eficiencia operativa como en los ingresos. Durante el último evento de Black Friday, la indisponibilidad de la pasarela de pagos por un periodo de 45 minutos resultó en pérdidas estimadas en USD 150,000. Considerando que para el próximo evento se proyecta un incremento de demanda de hasta ocho veces el volumen habitual, SGO-Logic se plantea como la solución tecnológica para orquestar y consolidar la información de órdenes, inventario, pagos y logística entre canales, eliminando la dependencia de integraciones punto a punto entre sistemas heredados.

---

#### Sistema de interés

El sistema de interés es SGO-Logic, concebido como la capa middleware de orquestación para la gestión omnicanal de órdenes y logística. Su función principal es actuar como intermediario entre los canales de cara al cliente (sistema POS en tiendas, portal web, aplicación móvil y centro de atención) y los sistemas de soporte internos y externos de MegaStore (ERP-Core, PayKlik, LogiExpress, la SAT y el servicio de notificaciones). De este modo, SGO-Logic asegura la existencia de una única fuente de verdad para el estado de cada orden a lo largo de todo el ecosistema.

Entre sus responsabilidades clave, SGO-Logic debe:
- Mantener la persistencia unificada del carrito de compras.
- Validar y reservar existencias de inventario con carácter previo a la confirmación de la venta.
- Orquestar las transacciones de pago, incorporando mecanismos de tolerancia a fallas ante eventuales interrupciones de proveedores externos.
- Coordinar la generación y flujo de la documentación fiscal exigida.
- Asignar y gestionar el despacho desde múltiples orígenes (centro de distribución, tienda física o retiro en sucursal).
- Exponer el estado de las órdenes en tiempo real para consulta de los clientes y del personal de atención.

---

#### Alcance y límites del sistema

Para garantizar el cumplimiento de las restricciones operativas y presupuestarias definidas por la Junta Directiva de MegaStore, se establecen claramente las fronteras de responsabilidad de SGO-Logic respecto a los sistemas *legacy* y servicios de terceros:

- **ERP-Core (AS/400):** La plataforma contable y financiera no será objeto de modificación ni reemplazo. SGO-Logic se integrará con este sistema exclusivamente mediante la transmisión asíncrona por lotes (archivos CSV o XML) a intervalos de 30 minutos.
- **Sistemas POS:** Los sistemas de punto de venta desplegados en las 32 tiendas mantendrán su operación. SGO-Logic les notificará eventos y gestionará la reintentabilidad ante errores, sin sustituir la lógica de procesamiento interno de cada POS.
- **Pasarela de Pagos (PayKlik):** PayKlik se mantiene como el procesador exclusivo de pagos con tarjeta. SGO-Logic no implementará un motor de procesamiento de pagos propio; únicamente auditará y orquestará las solicitudes hacia PayKlik, aplicando políticas de resiliencia operativa.
- **Proveedor de Logística (LogiExpress):** LogiExpress conservará la responsabilidad de la logística externa, incluyendo la emisión de guías de rastreo y la gestión de entregas. SGO-Logic coordinará la transmisión de datos sin asumir operaciones de transporte directo.
- **Emisión Fiscal (SAT):** El proceso formal de facturación electrónica se mantiene bajo los esquemas regulados por la Superintendencia de Administración Tributaria (SAT). SGO-Logic preparará y transmitirá la información requerida sin alterar el flujo normativo vigente.
- **Servicios de Notificación de Terceros:** La infraestructura de envío de notificaciones (SMS, correo electrónico, mensajes push) opera de manera externa a MegaStore. Aunque SGO-Logic consumirá estos servicios para informar a los clientes, la eventual indisponibilidad del proveedor de notificaciones no afectará ni interrumpirá el ciclo de vida principal de las órdenes.


### 3.2 Diagrama de casos de uso de negocio de alto nivel

![Texto alternativo](../diagramas/exportaciones/CUN.png)
El diagrama presenta el Caso de Uso de Negocio (CUN) de alto nivel de SGO-Logic, delimitando la frontera del sistema y sus actores.

**Actores primarios** : Cliente, Centro de Atención, Logística y Finanzas.

**Actores secundarios** : PayKlik, SAT, LogiExpress y ERP-Core.

**Procesos de negocio identificados:**

- Realizar compra omnicanal (CUN-01)
- Gestionar pago de la orden (CUN-02)
- Despachar y entregar pedido (CUN-03)
- Emitir documentación fiscal (CUN-04)
- Consultar estado de orden (CUN-05)
- Gestionar devolución y reembolso (CUN-06)
- Conciliar ventas (CUN-07) — proceso interno, sin actor externo asociado.
- Gestionar inventario y disponibilidad (CUN-08) — proceso interno, sin actor externo asociado.

Estos ocho procesos constituyen el punto de partida para la primera descomposición de los CUN y para las matrices de trazabilidad del DDA.

### 3.3 Primera descomposición de los casos de uso de negocio


#### CUN-01 — Realizar compra omnicanal

![Descomposición CUN-01](../diagramas/exportaciones/CUN01.png)

**Actor:** Cliente. **Canales:** POS, web, aplicación y centro de atención.

| ID | Nombre | Relación | Relacionado con |
| --- | --- | --- | --- |
| CUN-01.1 | Reconocer cliente | include | CUN-01 |
| CUN-01.2 | Gestionar carrito omnicanal | include | CUN-01 |
| CUN-01.3 | Crear y confirmar orden | include | CUN-01 |



#### CUN-02 — Gestionar pago de la orden

![Descomposición CUN-02](../diagramas/exportaciones/CUN02.png)

**Actor:** Cliente. **Sistema externo:** PayKlik.

| ID | Nombre | Relación | Relacionado con |
| --- | --- | --- | --- |
| CUN-02.1 | Seleccionar método de pago | include | CUN-02 |
| CUN-02.2 | Procesar pago | include | CUN-02 |
| CUN-02.3 | Registrar y auditar intento | include | CUN-02 |
| CUN-02.4 | Conservar orden ante fallo | extend | CUN-02 |
| CUN-02.5 | Reintentar pago | extend | CUN-02 |

#### CUN-03 — Despachar y entregar pedido

![Descomposición CUN-03](../diagramas/exportaciones/CUN03.png)

**Actores:** Cliente, Personal de logística. **Sistema externo:** LogiExpress.

| ID | Nombre | Relación | Relacionado con |
| --- | --- | --- | --- |
| CUN-03.1 | Determinar origen de despacho | include | CUN-03 |
| CUN-03.2 | Preparar pedido | include | CUN-03 |
| CUN-03.7 | Confirmar entrega o recogida | include | CUN-03 |
| CUN-03.3 | Despachar para entrega a domicilio | include | CUN-03.5 |
| CUN-03.5 | Generar guía de envío | — | (incluido por CUN-03.3) |
| CUN-03.6 | Recibir estado de entrega | include | LogiExpress |
| CUN-03.4 | Habilitar recogida por el cliente | extend | CUN-03 |
| CUN-03.8 | Modificar método de entrega | extend | CUN-03 |

#### CUN-04 — Emitir documentación fiscal

![Descomposición CUN-04](../diagramas/exportaciones/CUN04.png)

**Actor:** Cliente. **Sistema externo:** SAT.

| ID | Nombre | Relación | Relacionado con |
| --- | --- | --- | --- |
| CUN-04.1 | Generar factura electrónica XML | include | CUN-04 |
| CUN-04.2 | Validar CUI y serie autorizada | include | CUN-04 |
| CUN-04.3 | Enviar XML a SAT | include | CUN-04 |
| CUN-04.4 | Procesar respuesta de SAT | include | CUN-04 / SAT |
| CUN-04.5 | Enviar factura al cliente | extend (si SAT autoriza) | CUN-04.4 |
| CUN-04.6 | Manejar rechazo o indisponibilidad | extend | CUN-04.4 |
| CUN-04.7 | Corregir documento fiscal | extend (si SAT rechaza) | CUN-04.4 |

#### CUN-05 — Gestionar estado de la orden

![Descomposición CUN-05](../diagramas/exportaciones/CUN05.png)

**Actores:** Cliente, Centro de atención. **Sistema externo:** Proveedor de notificaciones.

| ID | Nombre | Relación | Relacionado con |
| --- | --- | --- | --- |
| CUN-05.1 | Consultar estado de la orden | extend | CUN-05 |
| CUN-05.2 | Buscar orden | include | CUN-05.1 |
| CUN-05.3 | Mostrar historial de estados | include | CUN-05.1 |
| CUN-05.6 | Escalar consulta a soporte | extend | CUN-05.1 |
| CUN-05.4 | Notificar confirmación, preparación, tránsito y entrega | extend | CUN-05 |
| CUN-05.5 | Notificar incidencia | extend | CUN-05.4 |

#### CUN-06 — Gestionar devoluciones, cambios y reembolsos

![Descomposición CUN-06](../diagramas/exportaciones/CUN06.png)

**Actores:** Cliente, Centro de atención. **Sistema externo:** Proveedor de pagos.

| ID | Nombre | Relación | Relacionado con |
| --- | --- | --- | --- |
| CUN-06.1 | Registrar solicitud | include | CUN-06 |
| CUN-06.2 | Vincular con la venta original | include | CUN-06 |
| CUN-06.3 | Validar elegibilidad | include | CUN-06 |
| CUN-06.4 | Procesar devolución | extend | CUN-06 |
| CUN-06.5 | Procesar cambio | extend | CUN-06 |
| CUN-06.6 | Procesar reembolso | extend | CUN-06 |
| CUN-06.7 | Rechazar solicitud | extend | CUN-06 |

#### CUN-07 — Conciliar y sincronizar ventas

![Descomposición CUN-07](../diagramas/exportaciones/CUN07.png)

**Actores:** Finanzas, Planificador (cada 30 minutos). **Sistema externo:** ERP-Core.

| ID | Nombre | Relación | Relacionado con |
| --- | --- | --- | --- |
| CUN-07.1 | Consolidar ventas por canal | include | CUN-07 |
| CUN-07.2 | Generar resumen CSV o XML | include | CUN-07 |
| CUN-07.3 | Enviar resumen a ERP-Core | include | CUN-07 / ERP-Core |
| CUN-07.4 | Registrar evidencia de sincronización | include | CUN-07.7 |
| CUN-07.5 | Detectar diferencias | extend | CUN-07.3 |
| CUN-07.6 | Investigar discrepancia | extend | CUN-07.5 |
| CUN-07.7 | Manejar error y reintentar | include | CUN-07.3, CUN-07.4 |

#### CUN-08 — Gestionar inventario y disponibilidad

![Descomposición CUN-08](../diagramas/exportaciones/CUN08.png)

**Actores:** Tiendas y POS, Centros de distribución.

| ID | Nombre | Relación | Relacionado con |
| --- | --- | --- | --- |
| CUN-08.1 | Consultar existencias, ubicaciones y reservas | include | CUN-08 |
| CUN-08.2 | Registrar entradas y salidas de inventario | include | CUN-08 |
| CUN-08.3 | Reservar inventario | extend | CUN-08 |
| CUN-08.4 | Liberar inventario | extend | CUN-08.3 |

**Relación con los CDU:** cada sub-caso de uso de negocio listado en esta sección será el punto de partida para los Casos de Uso del Sistema (CDU) expandidos que se documentarán en el ticket correspondiente de otro integrante del equipo, manteniendo los mismos identificadores (CUN-0X.Y) referenciados desde el CDU respectivo.

## 4. Stakeholders y preocupaciones arquitectónicas

<!-- Responsable: Javier Andrés | Linear: SGO-16 -->

| ID | Stakeholder | Rol | Preocupación | Evidencia | Impacto arquitectónico |
|---|---|---|---|---|---|
| STK-01 | Carlos Méndez | Gerente de TI, responsable de operar la solución | Garantizar continuidad del negocio en eventos de alta demanda; rechaza modificar ERP-Core o POS; exige mantenibilidad por el equipo interno y monitoreo de sistemas externos | "Si el sistema explota en el próximo Black Friday, mi puesto está en riesgo. Necesito que esté preparado para crecer." | Impone RES-01, RES-02 y RES-09 como restricciones no negociables; exige mecanismos de escalabilidad, observabilidad y despliegue mantenible por el equipo interno |
| STK-02 | Ana Lucía Fuentes | Directora de Finanzas, con autoridad de veto | Trazabilidad completa de operaciones y cumplimiento fiscal ante auditorías de la SAT; recuperación de evidencia de cualquier transacción | Posee "autoridad de veto sobre cualquier decisión que reduzca la trazabilidad de las operaciones o comprometa el cumplimiento fiscal" | Obliga a un mecanismo de auditoría/trazabilidad (EAC-05) y de sincronización fiable con el ERP (RES-01, RES-03); condiciona cualquier decisión que toque facturación o conciliación |
| STK-03 | Roberto Quezada | Jefe de Logística | Reducir errores de despacho y contar con visibilidad oportuna de las órdenes e inventario | "Cada envío incorrecto genera un costo aproximado de USD 25... objetivo reducir estos errores en un 70%" | Requiere visibilidad consolidada de inventario multi-ubicación y mecanismos de asignación/reasignación de despacho confiables |
| STK-04 | Directora de Comercialización | Responsable comercial (sin nombre propio en el enunciado) | Experiencia de compra consistente sin silos entre canales | "Nuestro cliente compra desde el celular a las 10 pm, desde la tienda física a las 3 pm, o llama por teléfono a las 8 am. La experiencia debe ser la misma. No podemos tener silos." | Exige un carrito y una identidad de cliente unificados entre canales, sin duplicar lógica de negocio por canal |
| STK-05 | Cliente | Usuario final que compra por tienda, web, app móvil o centro de atención | Iniciar, continuar y completar una compra desde cualquier canal; conocer el estado de su orden y recibir notificaciones oportunas | La Dirección desea que el cliente "reciba una experiencia consistente sin importar el canal"; consultas de estado que superen los 5 segundos son inaceptables para la organización | Fuerza un diseño omnicanal con estado de orden consultable en tiempo real (EAC-04) y notificaciones asíncronas y tolerantes a fallos (EAC-08) |
| STK-06 | Personal de atención al cliente / Centro de contacto | Operador que resuelve consultas, devoluciones y cambios | Contar con una vista consolidada de compra, pago, despacho y entrega para resolver casos sin demoras | "Las devoluciones y los cambios pueden tardar hasta siete días hábiles porque el personal de atención no dispone de una vista consolidada de la compra, el pago, el despacho y la entrega" | Exige un historial unificado de órdenes, pagos, despachos e incidencias accesible desde un solo punto de consulta |
| STK-07 | Junta Directiva / Dirección General | Patrocinador ejecutivo de la iniciativa SGO-Logic | Proteger la inversión en sistemas legado, controlar el presupuesto y habilitar crecimiento futuro hacia la nube | Aprobó "un presupuesto total de $150,000" con tope de "$1,200 mensuales" en operación, y determinó que ERP-Core y POS "no será[n] reemplazada[s] ni modificada[s]" | Acota el alcance tecnológico y de costos de la solución (RES-06, RES-07) y exige una arquitectura on-premises con ruta de migración planificada a la nube (RES-08) |
| STK-08 | Personal de tiendas / Operadores POS | Usuarios internos del sistema POS en las 32 tiendas físicas | Recibir eventos de SGO-Logic sin que se modifique su instalación local, con manejo confiable de errores | Cada tienda "utiliza una instancia local del sistema POS... se espera que pueda recibir eventos desde SGO-Logic además de incorporar el manejo adecuado de errores y reintentos para garantizar la confiabilidad del proceso" | Exige que la integración con POS sea por eventos, asíncrona y con reintentos, sin requerir cambios en el POS existente (RES-02) |
| STK-09 | Centros de distribución | Operación de los 2 centros de distribución de MegaStore | Contar con una visión centralizada de existencias, ubicaciones, reservas, entradas y salidas para saber qué despachar y desde dónde | MegaStore "opera dos centros de distribución, pero no dispone de una capacidad centralizada que presente existencias, ubicaciones, reservas, entradas y salidas de ambos centros y de las tiendas como una sola visión" | Exige un servicio de inventario centralizado que integre ambos centros de distribución y las 32 tiendas en una sola vista |
| STK-10 | Equipo interno de desarrollo/TI | Implementadores y operadores técnicos de la solución, distintos del Gerente de TI | Trabajar con tecnologías conocidas para evitar sobrecostos de adopción y capacitación | "El equipo interno tiene experiencia principalmente en Java y .NET y conocimientos básicos de Docker. Una alternativa que requiera competencias distintas deberá incluir impacto de adopción, capacitación y operación" | Orienta la selección tecnológica hacia el stack Java/.NET y Docker básico (RES-09); cualquier alternativa distinta debe justificar su costo de adopción |
| STK-11 | SAT (Superintendencia de Administración Tributaria) | Ente regulador de facturación electrónica | Cumplimiento normativo de facturación fiscal, con CUI y serie autorizada en cada documento | "Es obligatoria la emisión de facturas que deberán ser enviadas a La SAT por medio de XML antes de finalizar la orden... exige que cada documento conserve su CUI y serie autorizada" | Impone un componente de facturación electrónica que tolere tiempos de respuesta variables del servicio de la SAT (RES-05) |
| STK-12 | PayKlik | Proveedor externo de pasarela de pagos, con contrato vigente por tres años | Mantener la relación contractual y operar bajo su interfaz REST con la latencia y disponibilidad que ofrece | "El proveedor ofrece una interfaz REST con latencia cercana a 800 milisegundos, aunque ha alcanzado cinco segundos en periodos de alta demanda" | Exige un adaptador de integración con mecanismos de resiliencia (timeout, reintento, circuit breaker) ante su latencia variable (RES-04) |
| STK-13 | LogiExpress | Proveedor externo de logística, con contrato vigente por dos años | Mantener la relación contractual y operar bajo su interfaz REST con la tasa de error que presenta | "Los registros del proveedor muestran que aproximadamente una de cada 50 solicitudes termina por timeout" | Exige que la integración con LogiExpress tolere fallos y timeouts sin bloquear el proceso de despacho (RES-04, EAC-03) |
| STK-14 | Proveedor de notificaciones (SMS/correo/push) | Proveedor externo de canales de comunicación con el cliente | Prestar el servicio de notificación sin que su disponibilidad, fuera del control de MegaStore, afecte la operación principal | "MegaStore utiliza además un proveedor externo para SMS, correo y notificaciones push; su disponibilidad se encuentra fuera del control de la organización" | Exige que el envío de notificaciones sea asíncrono y desacoplado del flujo principal de la orden (EAC-08) |

## 5. Características del sistema priorizadas

<!-- Responsable: Javier Andrés | Linear: SGO-17 -->

| ID | Característica | Evidencia | Valor de negocio | Riesgo | Urgencia | Impacto arquitectónico | Prioridad |
|---|---|---|---|---|---|---|---|
| CAR-01 | Experiencia de compra omnicanal continua | "Una compra puede iniciar en un canal y finalizar en otro"; se requiere "reconocer al cliente durante todo el proceso, conservar la continuidad de su intención de compra" | Es el objetivo estratégico central de SGO-Logic; mejora retención y conversión en cualquier canal | Persistencia de los silos actuales entre canales, con experiencia inconsistente y pérdida de intención de compra | Alta — condiciona el diseño de todas las demás características desde el inicio | Requiere identidad de cliente y estado de orden compartidos entre canales, sin lógica de negocio duplicada por canal | Alta |
| CAR-02 | Carrito de compras unificado entre canales | "Se contará con un carrito de compras unificado entre todos los canales" | Elimina la fricción de carritos separados por canal y habilita conversión cruzada | Persistencia de los silos señalados explícitamente por la Directora de Comercialización | Alta — requerido desde el lanzamiento inicial para cumplir la promesa omnicanal | Implica un servicio de carrito centralizado accesible desde tienda, web, app y centro de atención | Alta |
| CAR-03 | Verificación y reserva de inventario en tiempo real | "Debe verificarse la disponibilidad de los productos para evitar que una misma unidad sea comprometida a más de un cliente"; el inventario reservado debe liberarse si la compra no concluye | Evita sobreventa y las cancelaciones/devoluciones asociadas, protegiendo la confianza del cliente | Riesgo de negocio explícito de comprometer una misma unidad a más de un cliente | Alta — crítico ante los picos de demanda esperados en Black Friday | Exige un mecanismo de reserva con expiración/liberación automática y consulta de disponibilidad consistente entre tiendas y centros de distribución | Alta |
| CAR-04 | Procesamiento de pagos resiliente ante falla del proveedor | Durante el Black Friday "la pasarela de pagos permaneció indisponible durante 45 minutos" con pérdidas de USD 150,000; se espera demanda "hasta ocho veces superior" | Evita pérdidas de ventas como las registradas en el Black Friday anterior | Pérdida de ingresos y de órdenes si PayKlik vuelve a fallar durante un pico de demanda | Alta — Black Friday es en noviembre y la fecha comercial no puede trasladarse | Requiere no perder la orden ante falla de PayKlik, mecanismo alterno de cobro y auditoría de cada intento de pago | Alta |
| CAR-05 | Facturación electrónica y sincronización con el ERP-Core | Es "obligatoria la emisión de facturas... enviadas a la SAT por medio de XML antes de finalizar la orden"; el ERP recibe resúmenes vía CSV/XML cada 30 minutos | Garantiza cumplimiento fiscal continuo y evita interrupciones en el cierre financiero | Multas o inconsistencias fiscales por facturas no emitidas o ventas no sincronizadas con el ERP | Alta — es un requisito legal obligatorio en cada venta, sin excepción | Exige un componente de facturación fiscal y un proceso batch de sincronización compatible con la única interfaz disponible del ERP | Alta |
| CAR-06 | Trazabilidad y auditoría de operaciones | La Directora de Finanzas requiere "reconstruir quién ejecutó cada operación, cuándo ocurrió y qué cambios se realizaron" y "recuperar la evidencia de cualquier transacción en menos de un segundo" | Sustenta las auditorías anuales de la SAT y protege a la organización ante reclamos o litigios | Veto de la Directora de Finanzas sobre cualquier diseño que reduzca la trazabilidad de las operaciones | Alta — exigencia permanente de auditoría, no limitada a un evento puntual | Exige un mecanismo de auditoría con bitácora inmutable y consulta de baja latencia | Alta |
| CAR-07 | Vista consolidada de inventario multi-ubicación | MegaStore "no dispone de una capacidad centralizada que presente existencias, ubicaciones, reservas, entradas y salidas" de los 2 centros de distribución y las 32 tiendas | Elimina la conciliación telefónica manual entre logística y tiendas, reduciendo tiempo operativo | Persistencia del proceso manual actual, propenso a error y demora en la confirmación de existencia | Media — mejora estructural del proceso actual, sin una fecha límite específica | Requiere un servicio de inventario centralizado con visibilidad en tiempo real sobre todas las ubicaciones | Alta |
| CAR-08 | Gestión flexible de despacho y entrega | El despacho puede realizarse "desde un centro de distribución, una tienda física o mediante recogida por el cliente", y el método de entrega puede modificarse tras confirmar la compra | Reduce el costo de logística inversa (USD 25 por envío incorrecto) y apoya la meta de Logística de reducir errores en un 70% | Persistencia de errores de despacho y de su costo asociado si no se aborda | Media — objetivo declarado por el Jefe de Logística sin una fecha límite explícita | Exige que la orden mantenga el método de despacho como un dato mutable y que Logística conozca en tiempo real qué preparar y desde dónde | Alta |
| CAR-09 | Consulta de estado de orden multicanal en tiempo real | Clientes y personal de atención esperan consultar el estado de cualquier orden desde distintos dispositivos; "consultas que superen los cinco segundos son inaceptables" | Mejora la satisfacción y confianza del cliente y del personal de atención al consultar el estado de la orden | Incumplir el umbral de 5 segundos definido como inaceptable por la organización | Alta — umbral de rendimiento explícito definido por la organización | Exige un servicio de consulta de estado con tiempo de respuesta menor a 5 segundos, independiente del canal | Alta |
| CAR-10 | Notificaciones multicanal desacopladas del flujo principal | El cliente debe recibir notificaciones de "confirmación, preparación, tránsito, entrega o incidencias"; "una falla en los canales de comunicación no debe impedir que la operación principal continúe" | Mantiene informado al cliente en cada etapa de la orden sin comprometer la operación principal | Que una falla del proveedor de notificaciones, fuera del control de la organización, detenga el flujo principal | Media — mitigación de una dependencia externa, sin fecha límite asociada | Exige que el envío de notificaciones sea asíncrono y no bloqueante respecto al flujo de la orden | Media |
| CAR-11 | Gestión de devoluciones, cambios y reembolsos con vista consolidada | Actualmente "pueden tardar hasta siete días hábiles" por falta de vista consolidada de compra, pago, despacho y entrega; debe mantenerse "la relación entre la venta original, las devoluciones y los reembolsos" | Reduce el tiempo de resolución actual y mejora la experiencia postventa | Persistencia de tiempos de resolución largos y pérdida de trazabilidad fiscal de reembolsos | Media — mejora relevante, sin estar condicionada a una fecha límite específica | Requiere que la orden, el pago y el despacho compartan un identificador trazable de extremo a extremo | Media |
| CAR-12 | Escalabilidad elástica para eventos de alta demanda | Se espera "una demanda de hasta ocho veces superior a la de un día normal" durante el próximo Black Friday, fecha que "no puede trasladarse" | Protege la continuidad del negocio y evita pérdidas económicas cuantificadas en eventos de alta demanda | Riesgo directo para la continuidad del negocio señalado explícitamente por el Gerente de TI | Alta — Black Friday en noviembre es una fecha comercial que no puede trasladarse | Exige capacidad de escalar componentes críticos (pagos, inventario, órdenes) sin depender de ampliar permanentemente la infraestructura física | Alta |

## 6. Drivers de requisitos funcionales

Cada CDU debe derivarse de un CUN. Además del diagrama, debe contener una descripción textual con objetivo, actores, precondiciones, disparador, flujo principal, alternativas, excepciones, postcondiciones y reglas de negocio.

### 6.1 Reconocer al cliente

![Reconocer al cliente - CDU-01](../diagramas/exportaciones/CDU-01.png)

|Campo | Descripción |
|:---:|---|
| ID y nombre | CDU-01 - Reconocer al cliente|
| CUN de origen | CUN-01 - Realizar compra omnicanal |
| objetivo | Autenticar o identificar al cliente de forma precisa a través de cualquiera de los canales de atención, garantizando la continuidad de su contexto de compra en la capa middleware SGO-Logic sin duplicar perfiles. |
| Actores | Cliente, Cajero/Vendedor, Agente del centro de atención, SGO-Logic |
| Precondiciones | El canal de interacción debe tener conectividad con la API del SGO-Logic. |
| Disparador | El cliente ingresa al canal digital o proporciona sus datos de identificación al personal en tienda física o atención telefónica. |
| Flujo principal | 1. El canal de interacción envía la solicitud de identificación con las credenciales o llave única del cliente a la API de SGO-Logic. <br> 2. SGO-Logic valida la estructura y formato de los parámetros de entrada. <br> 3. SGO-Logic consulta el repositorio central de identidades omnicanal. <br> 4. SGO-Logic recupera la información de perfil. <br> 5. SGO-Logic genera un token de sesión omnicanal y lo asocia al canal de origen. <br> 6. SGO-Logic devuelve el estado autenticado y los datos del perfil al canal solicitante para habilitar la continuidad de la experiencia. |
| Flujos alternativos | A1. Identificación de cliente no registrado: En el paso 3, si el cliente no existe en la base central, SGO-Logic solicita los datos mínimos requeridos Nombre, CUI/NIT, Correo, Teléfono y crea el perfil unificado y continúa en el paso 5. <br> A2. Reconocimiento por cambio de canal: El cliente inicia la atención en un canal distinto al original, SGO-Logic localiza al cliente por su CUI/NIT y sincroniza el contexto activo que traía de otros canales. |
| Excepciones | E1. Datos de autenticación o formato inválidos: SGO-Logic notifica el error y solicita reingresar los datos de identificación. <br> E2. Indisponibilidad de conexión con SGO-Logic: El canal informa al usuario o agente que no se pudo validar la identidad de forma centralizada y permite reintentar. |
| Postcondiciones | El cliente queda identificado con su ID único omnicanal activo en SGO-Logic, permitiendo asociar su carrito unificado, órdenes y consultas posteriores sin importar el canal.|
| Reglas de negocio | - RN-01 (Identificador único): El CUI/NIT o correo actúan como llave única para asegurar las interacciones de los 3 países y 32 tiendas sin generar duplicados. <br> - RN-02 (Continuidad de intención): La identidad reconocida debe ser compartida en tiempo real entre tiendas, web, app y centro de atención. <br> - RN-03 (Protección de datos - RES-10): No se almacenan contraseñas sin cifrar ni datos financieros sensibles en el perfil del cliente.|

### 6.2 Gestionar carrito omnicanal

![Gestionar carrito omnicanal - CDU-02](../diagramas/exportaciones/CDU-02.png)

| Campo | Descripción |
|:---:|---|
| ID y nombre | CDU-02 - Gestionar carrito omnicanal |
| CUN de origen | CUN-01 - Realizar compra omnicanal  |
| Objetivo | Crear, actualizar y mantener centralizado el carrito de compras en la capa SGO-Logic, sincronizando los productos agregados, cantidades y promociones aplicables para permitir iniciar la compra en un canal y continuarla o finalizarla en cualquier otro de forma transparente. |
| Actores | Cliente, Vendedor/Cajero POS, Agente del centro de atención, SGO-Logic |
| Precondiciones | El cliente debe estar identificado (CDU-01) y los canales deben tener conectividad con SGO-Logic. |
| Disparador | El cliente o el operador agrega, modifica la cantidad o elimina productos de la selección de compra desde cualquier canal. |
| Flujo principal | 1. El canal de interacción envía la petición de agregar ítem, modificar cantidad o eliminar luego asociada al cliente_id a la API de SGO-Logic. <br> 2. SGO-Logic valida la existencia activa del carrito del cliente o inicializa uno nuevo unificado. <br> 3. SGO-Logic evalúa las reglas comerciales del canal como las promociones estacionales, combos y opciones de financiamiento a 3, 6 y 12 meses. <br> 4. SGO-Logic actualiza las líneas de detalle, subtotales e impuestos del carrito. <br> 5. SGO-Logic persiste el estado del carrito unificado en la base de datos central. <br> 6. SGO-Logic retorna el carrito actualizado con el resumen de productos, precios y promociones al canal solicitante.|
| Flujos alternativos | - A1. Recuperación de carrito en canal cruzado: El cliente ingresa desde un canal distinto y el canal solicita el carrito por cliente_id y SGO-Logic entrega el carrito activo para retomar la compra. <br> - A2. Aplicación de promociones o combos comerciales: Al agregar un conjunto de productos configurados como combo o temporada, SGO-Logic recalcula automáticamente los descuentos y condiciones de financiamiento. <br> - A3. Vaciado / Limpieza voluntaria del carrito: El cliente decide remover todos los ítems. SGO-Logic limpia el contenido conservando la sesión del cliente. |
| Excepciones | - E1. Producto no disponible o descontinuado: Si el producto no es válido para venta omnicanal, SGO-Logic rechaza la adición y notifica el motivo al canal. <br> - E2. Conflicto de versión / concurrencia: Si el carrito se actualiza simultáneamente desde dos sesiones activas, SGO-Logic aplica control de concurrencia y refresca la última versión consolidada. <br> - E3. Error de comunicación con SGO-Logic: El canal notifica que no se pudo sincronizar el cambio y conserva el estado local temporal para reintentar. |
| Postcondiciones | El carrito de compras permanece persistido y accesible en tiempo real para todos los canales de MegaStore vinculados al cliente. |
| Reglas de negocio | - RN-04 (Persistencia omnicanal): El carrito no reside de forma aislada en el navegador o terminal local, sino en el estado central de SGO-Logic. <br> - RN-05 (Reglas comerciales y financiamiento): El sistema debe soportar promociones estacionales, combos y planes de financiamiento según el canal y catálogo vigente. <br> - RN-06 (No descuento por resta simple): Agregar un producto al carrito no descuenta stock, la reserva formal se gestiona en la fase de checkout/reserva. |

### 6.3 Consultar disponibilidad de inventario

![Consultar disponibilidad de inventario - CDU-03](../diagramas/exportaciones/CDU-03.png)

| Campo | Descripción |
|:---:|---|
| ID y nombre | CDU-03 — Consultar disponibilidad de inventario |
| CUN de origen | CUN-08 — Gestionar inventario y disponibilidad (derivado de CUN-08.1: Consultar existencias consolidadas y CUN-01.1: Verificar inventario) |
| Objetivo | Proporcionar una vista centralizada, unificada y en tiempo real de las existencias, ubicaciones y reservas de productos en las 32 tiendas físicas y los dos centros de distribución para soportar las ventas omnicanal y la operación logística. |
| Actores | Cliente, Vendedor/Cajero POS, Personal Logistico, Agente del Centro de Atencion, SGO-Logic |
| Precondiciones | El catálogo de productos debe estar cargado y las fuentes de inventario sincronizadas con SGO-Logic. |
| Disparador | Un usuario ya sea cliente o personal interno visualiza un producto en un canal digital, consulta en terminal POS, o el sistema requiere validar existencias para continuar un flujo de compra. |
| Flujo principal | 1. El canal de interacción o módulo interno envía el identificador del producto y la ubicación/región a consultar hacia SGO-Logic. <br> 2. SGO-Logic consulta el estado consolidado de inventario en su base centralizada. <br> 3. SGO-Logic calcula la disponibilidad efectiva restando las unidades reservadas temporalmente del stock físico total. <br> 4. SGO-Logic desglosa las existencias por nodo logístico: tiendas físicas por país y los dos centros de distribución. <br> 5. SGO-Logic retorna el detalle de disponibilidad al canal solicitante.|
| Flujos alternativos | - A1. Consulta por radio de cercanía de tienda fisica: Si el cliente consulta desde una ubicación específica, SGO-Logic prioriza y muestra las tiendas más cercanas que cuentan con disponibilidad inmediata. <br> - A2. Consulta masiva de existencias para preparación logística: El área de logística consulta la disponibilidad consolidada de múltiples órdenes en lote para planificar la ruta y origen de despacho. |
| Excepciones | - E1. Inexistente o no válido: SGO-Logic responde indicando que el código de producto no existe en el catálogo omnicanal. <br> - E2. Disponibilidad 0: SGO-Logic notifica que el producto está agotado en la ubicación solicitada y sugiere otras tiendas o centros con existencias. <br> - E3. Timeout en la consulta de nodo local: Si un nodo presenta lentitud, SGO-Logic entrega la última información consolidada con marca de tiempo garantizando la continuidad operativa. |
| Postcondiciones | Se entrega la disponibilidad consolidada y confiable en tiempo real sin requerir llamadas ni verificaciones manuales entre tiendas. |
| Reglas de negocio | - RN-07 (Visión única centralizada): La consulta debe consolidar obligatoriamente las 32 tiendas y los 2 centros de distribución en una sola vista. <br> - RN-08 (Stock disponible vs. físico): El stock mostrado al cliente debe descontar las unidades reservadas en proceso de checkout para evitar sobreventas. <br> - RN-09 (Tiempo de respuesta ágil): La consulta debe responder en tiempo real para evitar retrasos en canales digitales y puntos de venta. |

### 6.4 Reservar y liberar inventario

![Reservar y liberar inventario - CDU-04](../diagramas/exportaciones/CDU-04.png)

| Campo | Descripción |
|---|---|
| ID y nombre | CDU-04 — Reservar, liberar y actualizar inventario |
| CUN de origen | CUN-08 — Gestionar inventario y disponibilidad (derivado de CUN-08.2: Actualizar inventario, CUN-01.2: Reservar inventario y CUN-01.4: Liberar inventario) |
| Objetivo | Controlar el ciclo de vida del inventario en tiempo real mediante el bloqueo temporal de unidades al iniciar checkout, la liberación automática si la compra no se concreta, y la actualización de existencias por entradas, salidas o eventos de POS y centros de distribución, garantizando la consistencia y evitando la sobreventa. |
| Actores | SGO-Logic, Cliente / Canal de Venta, Sistema POS, Personal de Centro de Distribución / Tienda |
| Precondiciones | Existencia del producto registrada en el catálogo central y disponibilidad confirmada previa mediante CDU-03. |
| Disparador | Un cliente pasa al checkout para pagar, expira el tiempo límite de compra, falla un pago, o una tienda/centro de distribución reporta una entrada/salida física. |
| Flujo principal | 1. El canal de venta solicita la reserva temporal de los ítems del carrito activo enviando su identificador unico, cantidad, ID de cliente y nodo de origen. <br> 2. SGO-Logic valida la disponibilidad en el nodo seleccionado. <br> 3.SGO-Logic bloquea las unidades requeridas cambiando su estado a "Reservado" e inicia un temporizador de retención. <br> 4. SGO-Logic descuenta las unidades del cálculo de disponibilidad pública y emite el ID de reserva. <br> 5. SGO-Logic confirma la reserva exitosa al canal para proceder al pago.|
| Flujos alternativos | - A1. Liberación por expiración de tiempo: Si la compra no concluye en el tiempo estipulado, el temporizador expira y SGO-Logic anula la reserva y retorna las unidades al stock disponible. <br> - A2. Liberación por pago fallido o cancelación: Si se rechaza el cobro o el cliente cancela la compra, SGO-Logic libera de inmediato el inventario bloqueado. <br> - A3. Actualización por venta en POS local: Una tienda física registra una venta presencial, el POS envía el evento a SGO-Logic y este descuenta el stock correspondiente. <br> - A4. Actualización por recepción o ajuste físico: El centro de distribución o tienda reporta ingresos/salidas, SGO-Logic actualiza los saldos.|
| Excepciones | E1. Conflicto por reserva concurrente: Si otro cliente reservó la última unidad fracciones de segundo antes, SGO-Logic rechaza la reserva y notifica la falta de stock para esa ubicación. <br> E2. Falla en la sincronización del POS local: Si el POS pierde conexión temporal, almacena el evento en cola local y SGO-Logic lo procesa al restablecer el canal aplicando control de versiones. |
| Postcondiciones | El inventario queda actualizado con exactitud en SGO-Logic, previniendo compras dobles sobre una misma unidad física. |
| Reglas de negocio | - RN-10 (Tolerancia cero a sobreventas - EAC-07): Ninguna unidad puede ser comprometida ni reservada simultáneamente a más de un cliente. <br> - RN-11 (Temporizador de liberación obligatoria): Las reservas tienen una vigencia máxima temporal, si no se registra confirmación de orden, el stock debe liberarse automáticamente. <br> - RN-12 (Consistencia eventual con POS - RES-02): El sistema debe procesar eventos asíncronos y reintentos provenientes de las 32 instancias locales de POS sin alterar la integridad del balance general. |

### 6.5 Crear y confirmar una orden omnicanal

![Crear y confirmar una orden omnicanal - CDU-05](../diagramas/exportaciones/CDU-05.png)

| Campo | Descripción |
|---|---|
| ID y nombre | CDU-05 — Crear y confirmar una orden omnicanal |
| CUN de origen | CUN-01 — Realizar compra omnicanal (orquestando CUN-01.2, CUN-01.3 y coordinando con CUN-04: Emitir documentación fiscal) |
| Objetivo | Organizar la creación y confirmación de órdenes de compra que involucran múltiples canales de venta y centros de distribución. |
| Actores | Cliente, Vendedor/Cajero POS, Agente del Centro de Atencion, SGO-Logic, PayKlik, SAT |
| Precondiciones | Cliente reconocido, carrito activo con ítems definidos e inventario reservado exitosamente.  |
| Disparador | El cliente o el operador confirma la intención de compra y presiona "Pagar / Finalizar Pedido" desde cualquier canal. |
| Flujo principal | 1. El canal de interacción envía la solicitud de creación de orden con clave, cliente_id, datos de entrega y método de pago a SGO-Logic. <br> 2. SGO-Logic verifica que exista una reserva activa y vigente de inventario. <br> 3. SGO-Logic genera la orden en estado "Pendiente de Pago" asociando el canal de origen, cliente y productos. <br> 4. SGO-Logic solicita el procesamiento del cobro a la pasarela de pagos (PayKlik) o registra el comprobante de transferencia/billetera digital. <br> 5. PayKlik retorna confirmación exitosa de la transacción. <br> 6. SGO-Logic genera el documento tributario XML con CUI/NIT y serie autorizada, y lo transmite a la SAT. <br> 7. La SAT valida y autoriza la factura electrónica. <br> 8. SGO-Logic cambia el estado de la orden a "Confirmada", anota el inventario en firme y programa la sincronización contable hacia ERP-Core. <br> 9. SGO-Logic retorna el número único de orden y confirmación al canal de venta.|
| Flujos alternativos | - A1. Continuidad por cambio de canal en checkout: El cliente inicia la orden en la web y la finaliza presencialmente en tienda o mediante el centro de atención, SGO-Logic recupera la orden pendiente y procede desde el paso 4. <br> - A2. Falla temporal de PayKlik: PayKlik no responde o está fuera de servicio, SGO-Logic conserva la orden en estado "Pendiente de Pago", mantiene la reserva de inventario protegida y permite reintentos sin descartar la compra. <br> - A3. Retraso o indisponibilidad en servicio SAT: La SAT no responde de forma inmediata, SGO-Logic encola el XML firmado para envío asíncrono con reintentos sin abortar la orden confirmada al cliente.|
| Excepciones | - E1. Solicitud duplicada: Si ingresa una petición con un token o identificador de orden ya procesado, SGO-Logic devuelve el resultado de la orden existente sin duplicar cobro ni inventario. <br> - E2. Reserva de inventario expirada: Si el tiempo límite venció antes del pago, SGO-Logic rechaza la confirmación y solicita refrescar el carrito. <br> - E3. Rechazo definitivo del pago: Si la tarjeta o medio de pago es declinado, SGO-Logic marca la orden como "Pago Rechazado", libera la reserva de stock y notifica al cliente. |
| Postcondiciones | La orden queda creada, pagada, facturada y registrada en estado "Confirmada", lista para la fase de despacho y sincronización por lotes con el ERP-Core. |
| Reglas de negocio | - RN-13 (Idempotencia y no duplicidad): Cada intento de orden debe manejar claves únicas de transacción para evitar cobros dobles o duplicación de pedidos ante reintentos de red. <br> - RN-14 (Emisión fiscal obligatoria previa a cierre): Toda orden confirmada debe estructurarse conforme a los lineamientos XML y series fiscales exigidas por la SAT. <br> - RN-15 (Persistencia ante caídas externas): La caída de servicios externos (PayKlik, SAT o notificaciones) no debe provocar la pérdida del registro de la orden ni de la intención de compra. |

### 6.6 Procesar pago
<!-- Responsable: Edison | Linear: SGO-27 -->

### 6.7 Emitir factura electrónica
<!-- Responsable: Edison | Linear: SGO-28 -->

### 6.8 Sincronizar ventas con ERP-Core
<!-- Responsable: Edison | Linear: SGO-29 -->

### 6.9 Gestionar despacho
<!-- Responsable: Edison | Linear: SGO-30 -->

### 6.10 Gestionar devoluciones, cambios y reembolsos
<!-- Responsable: Edison | Linear: SGO-31 -->

### 6.11 Consultar y comunicar el estado de una orden
<!-- Responsable: Jaqueline | Linear: SGO-32 -->

### Plantilla de descripción textual para cada CDU

| Campo | Descripción |
|---|---|
| ID y nombre | CDU-XX — Nombre |
| CUN de origen |  |
| Objetivo |  |
| Actores |  |
| Precondiciones |  |
| Disparador |  |
| Flujo principal |  |
| Flujos alternativos |  |
| Excepciones |  |
| Postcondiciones |  |
| Reglas de negocio |  |

## 7. Drivers de calidad
<!-- Responsable: Jaqueline | Linear: SGO-33 -->
<!-- Son escenarios redactados, no diagramas independientes. Sus mecanismos deben reflejarse en el despliegue. -->

<!-- Se agregaron las columnas "Prioridad y justificacion" y "Mecanismo arquitectónico relacionado" (exigidas por el formato del entregable) -->

| ID | Atributo | Fuente/estímulo | Ambiente y artefacto | Respuesta | Medida | Prioridad y justificación | Mecanismo arquitectónico relacionado |
|---|---|---|---|---|---|---|---|
| EAC-01 | Escalabilidad | Demanda de hasta 8 veces la operación normal | Pico de demanda estacional (Black Friday, noviembre); módulo de checkout/procesamiento de órdenes | El sistema procesa las órdenes sin caídas ni pérdida de ventas | Sostiene el pico de 8x sin degradar el tiempo de respuesta ni perder órdenes | **Alta** — pérdida estimada de USD 150,000 en el Black Friday anterior; fecha comercial fija | Escalamiento horizontal / balanceo de carga del checkout |
| EAC-02 | Disponibilidad | Caída de PayKlik | Picos de demanda; módulo de procesamiento de pagos | El sistema no pierde la orden aunque PayKlik falle o responda lento | Procesa pagos sin depender exclusivamente del proveedor externo; cada intento fallido queda auditado | **Alta** — 45 min de caída en Black Friday pasado, pérdida directa de USD 150,000 | Circuit breaker / cola de reintentos / medio de pago alterno |
| EAC-03 | Confiabilidad | Timeout o fallo de LogiExpress/sistema externo  | Operación normal; componentes de integración con proveedores externos | El sistema reintenta y no pierde información ante fallas transitorias | LogiExpress: 1 de cada 50 solicitudes en timeout, manejado sin pérdida de datos | **Alta** — afecta directamente despacho, facturación fiscal y ventas en tienda | Reintentos con backoff, colas de mensajes |
| EAC-04 | Rendimiento | Consulta del estado de una orden | Operación normal, cualquier canal; servicio de consulta de estado | El sistema responde con el estado consolidado de la orden | Menos de 5 segundos | **Alta** — el caso indica explícitamente que consultas mayores a 5s son inaceptables | Vista consolidada / caché de estado de orden |
| EAC-05 | Auditabilidad | Recuperación de evidencia de una transacción | Auditorías anuales de la SAT; registro de transacciones | El sistema recupera la evidencia completa de cualquier transacción | Menos de 1 segundo | **Alta** — Directora de Finanzas tiene veto sobre decisiones que reduzcan trazabilidad o cumplimiento fiscal | Log de auditoría inmutable / trazabilidad end-to-end |
| EAC-06 | Seguridad y privacidad | Acceso o exposición de datos sensibles | Operación normal; módulo de pagos y datos de cliente | No se almacenan números completos de tarjeta ni CVV; cada cobro se relaciona con orden, canal, fecha y resultado | Cumplimiento verificable de la política de no almacenar datos sensibles de tarjeta | **Alta** — política corporativa y de cumplimiento explícita, no negociable | Tokenización de pagos / registro de intentos de cobro |
| EAC-07 | Consistencia | Compra concurrente de la misma unidad | Alta concurrencia multicanal; módulo de inventario/reservas | Garantiza que una unidad no se compromete a más de un cliente; libera reservas no concluidas a tiempo | No vender dos veces la misma unidad; liberación de reserva en un tiempo acorde a la operación comercial | **Alta** — es la base del modelo omnicanal exigido por Dirección ("no podemos tener silos") | Bloqueo/reserva transaccional de inventario centralizado |
| EAC-08 | Resiliencia | Fallo del servicio de notificaciones | Operación normal; módulo de notificaciones | Una falla en notificaciones no detiene el flujo principal | No detener el flujo principal | **Media** — afecta experiencia del cliente pero no la operación crítica del negocio | Notificaciones desacopladas de forma asíncrona  |
| EAC-09 | Recuperación | Interrupción del servicio | Falla de infraestructura o de un componente crítico; sistema en general | El sistema se recupera y continúa operando sin pérdida de datos | No hay cifra propia en el caso más allá de lo cubierto en EAC-02/EAC-03 | **Media** — se solapa en gran parte con Disponibilidad (EAC-02) y Confiabilidad (EAC-03); se mantiene como fila propia solo para trazabilidad | Mismos mecanismos de EAC-02/EAC-03 (circuit breaker, reintentos, respaldo de datos) |
| EAC-10 | Mantenibilidad | Cambio realizado por el equipo interno | Operación y evolución continua del sistema; toda la arquitectura | El equipo interno (Java/.NET/Docker básico) mantiene y evoluciona la solución sin dependencia externa | No hay métrica cuantitativa en el caso; se verifica cualitativamente por el stack tecnológico elegido | **Media** — condiciona la elección tecnológica más que el comportamiento en ejecución; se relaciona con los Drivers de Restricción | Selección de tecnologías dentro del stack Java/.NET/Docker ya dominado por el equipo |
| EAC-11 | Eficiencia energética | Operación de la infraestructura | Infraestructura on-premises | Minimizar el consumo energético de la infraestructura | El caso no da umbral ni métrica concreta; no se define medida verificable | **Baja** — mencionado como intención general, sin cifra ni urgencia asociada en el caso | No se define mecanismo específico en esta fase; pendiente de mayor evidencia |


## 8. Drivers de restricción

<!-- Responsable: Javier Andrés | Linear: SGO-18 -->
<!-- Se documentan en una tabla; no requieren diagramas independientes. -->

| ID | Categoría | Restricción | Evidencia | Impacto | Decisiones/componentes afectados |
|---|---|---|---|---|---|
| RES-01 | Tecnológica | ERP-Core AS/400 no se reemplaza ni modifica | "La Junta Directiva determinó que no será reemplazada ni modificada dentro del horizonte de esta iniciativa" | SGO-Logic solo puede integrarse con el ERP a través de sus interfaces existentes (archivos), sin acceso directo a su base de datos ni cambios en su lógica | Componente de exportación/sincronización de ventas hacia el ERP; sin acoplamiento directo a AS/400 |
| RES-02 | Tecnológica | Los POS de las 32 tiendas no se reemplazan | "Estas instalaciones tampoco forman parte de un programa de reemplazo y se espera que pueda recibir eventos desde SGO-Logic además de incorporar el manejo adecuado de errores y reintentos" | La comunicación hacia cada POS debe ser por eventos, tolerante a fallos, sin modificar el software POS instalado en tienda | Gateway/adaptador de integración con POS; mecanismo de reintentos y manejo de errores |
| RES-03 | Integración | ERP recibe CSV/XML cada 30 minutos | "Su mecanismo disponible para recibir resúmenes de ventas son archivos CSV o XML con capacidad para ser procesados en intervalos de 30 minutos" | La sincronización financiera es necesariamente asíncrona por lotes, no en tiempo real | Proceso batch de generación/envío de archivos CSV/XML; componente de conciliación de ventas |
| RES-04 | Contractual | Contratos vigentes con PayKlik y LogiExpress | PayKlik "tiene un contrato vigente por tres años"; LogiExpress "mantiene un contrato vigente por dos años"; "los contratos vigentes... deben respetarse" | No es viable sustituir estos proveedores dentro del horizonte del proyecto; deben tolerarse sus limitaciones de latencia y confiabilidad (PayKlik 800 ms–5 s; LogiExpress 1 de cada 50 solicitudes en timeout) | Adaptadores de integración con PayKlik y LogiExpress; mecanismos de resiliencia (timeout, reintento, circuit breaker) |
| RES-05 | Regulatoria | Facturación electrónica obligatoria con SAT mediante XML | "Es obligatoria la emisión de facturas que deberán ser enviadas a la SAT por medio de XML antes de finalizar la orden... exige que cada documento conserve su CUI y serie autorizada" | Ninguna orden puede darse por confirmada sin completar la facturación fiscal; deben tolerarse tiempos de respuesta variables del servicio de la SAT | Componente de facturación electrónica; cola/mecanismo de reintento ante indisponibilidad de la SAT; almacenamiento de CUI y serie autorizada |
| RES-06 | Financiera | Presupuesto total de USD 150,000 | "La Gerencia aprobó un presupuesto total de $150,000" | Acota la inversión inicial en tecnología, licenciamiento e infraestructura de la Fase 1 | Selección de tecnologías de bajo costo o de código abierto; alcance de los entregables de esta fase |
| RES-07 | Financiera | Infraestructura posterior no mayor a USD 1,200 mensuales sin aprobación | "Después de la puesta en operación, la infraestructura no debe superar $1,200 mensuales sin una justificación y aprobación adicional" | Limita el dimensionamiento permanente de la infraestructura en operación estable; el crecimiento para picos debe ser temporal, no una ampliación fija | Estrategia de escalamiento elástico y no permanente; dimensionamiento de servidores/instancias |
| RES-08 | Despliegue | Despliegue inicial on-premises y migración planificada a nube | "El despliegue inicial se realizará en infraestructura local (on-premises)... la arquitectura deberá permitir una migración planificada hacia la nube conforme aumente la demanda" | La arquitectura no debe acoplarse a infraestructura local específica; debe diseñarse portable desde el inicio | Contenerización (Docker); diseño de despliegue portable sin dependencias exclusivas de infraestructura on-premises |
| RES-09 | Organizacional | Experiencia interna principal en Java, .NET y Docker básico | "El equipo interno tiene experiencia principalmente en Java y .NET y conocimientos básicos de Docker. Una alternativa que requiera competencias distintas deberá incluir impacto de adopción, capacitación y operación" | Orienta la selección tecnológica hacia el stack Java/.NET; cualquier alternativa distinta implica costo adicional de capacitación | Selección de lenguajes y frameworks de los componentes; plan de capacitación si se elige tecnología distinta |
| RES-10 | Regulatoria | No almacenar tarjeta completa ni CVV | "Por políticas corporativas y de cumplimiento, no se almacenan números completos de tarjeta ni códigos CVV" | El manejo de datos sensibles de pago debe delegarse íntegramente a la pasarela mediante tokenización | Componente de pagos; uso de tokenización/referencias de PayKlik en lugar de datos de tarjeta |
| RES-11 | Calendario | Black Friday no puede trasladarse | "El Black Friday ocurrirá en noviembre y la fecha comercial no puede trasladarse. La organización espera contar durante el primer mes con una ruta viable para proteger los procesos asociados a pagos y facturación" | Fija una fecha límite no negociable para tener operativos los mecanismos de resiliencia de pagos y facturación | Priorización del roadmap de la Fase 1 hacia pagos y facturación resilientes antes de noviembre |

## 9. Matrices de trazabilidad

### 9.1 Matriz A — Evidencia a driver
<!-- Responsable: Javier Andrés | Linear: SGO-19 -->

| Evidencia | Stakeholder | Preocupación | Driver resultante |
|---|---|---|---|
| Pasarela PayKlik indisponible 45 min en Black Friday (pérdida USD 150,000); demanda esperada 8x lo normal | STK-01 Carlos Méndez | Continuidad del negocio ante picos de demanda y fallas de terceros | CAR-04, CAR-12, RES-11, EAC-01, EAC-02 |
| Ana Lucía Fuentes posee autoridad de veto sobre decisiones que reduzcan trazabilidad o comprometan el cumplimiento fiscal | STK-02 Ana Lucía Fuentes | Trazabilidad y cumplimiento fiscal ante auditorías de la SAT | CAR-05, CAR-06, RES-05, EAC-05, EAC-06 |
| Cada envío incorrecto genera USD 25 de costo; objetivo de reducir errores de despacho en 70% | STK-03 Roberto Quezada | Reducción de errores de despacho y visibilidad de inventario | CAR-07, CAR-08 |
| "Nuestro cliente compra desde el celular a las 10 pm... No podemos tener silos" | STK-04 Directora de Comercialización | Experiencia de compra consistente sin silos entre canales | CAR-01, CAR-02 |
| No se almacenan números completos de tarjeta ni CVV por políticas de cumplimiento | STK-02 Ana Lucía Fuentes / STK-07 Junta Directiva | Cumplimiento normativo en el manejo de datos de pago | RES-10, EAC-06 |
| Consultas de estado de orden que superen los 5 segundos son inaceptables | STK-05 Cliente / STK-06 Personal de atención | Rendimiento en la consulta de estado de la orden | CAR-09, EAC-04 |
| Se debe recuperar la evidencia de cualquier transacción en menos de un segundo | STK-02 Ana Lucía Fuentes | Auditabilidad de las operaciones | CAR-06, EAC-05 |
| El Gerente de TI rechaza propuestas que requieran modificar el ERP-Core o los POS existentes | STK-01 Carlos Méndez | Continuidad operativa sin intervenir sistemas legado | RES-01, RES-02 |
| Presupuesto total de $150,000; infraestructura en operación no mayor a $1,200 mensuales sin aprobación | STK-07 Junta Directiva | Control de la inversión y del costo operativo | RES-06, RES-07 |
| El personal de atención no dispone de vista consolidada; devoluciones tardan hasta 7 días hábiles | STK-06 Personal de atención | Visibilidad consolidada de compra, pago, despacho y entrega | CAR-11, CAR-06 |
| El equipo interno tiene experiencia principalmente en Java, .NET y Docker básico | STK-01 Carlos Méndez | Mantenibilidad de la solución por el equipo interno | RES-09, EAC-10 |
| Despliegue inicial on-premises con migración planificada hacia la nube conforme aumente la demanda | STK-07 Junta Directiva / STK-01 Carlos Méndez | Control operativo inicial y elasticidad futura ante picos como Black Friday | RES-08, EAC-01, EAC-09 |
| Cada tienda utiliza una instancia local del sistema POS y se espera que pueda recibir eventos desde SGO-Logic con manejo adecuado de errores y reintentos | STK-08 Personal de tiendas / Operadores POS | Recibir eventos de SGO-Logic sin modificar su instalación local, con manejo confiable de errores | RES-02 |
| MegaStore opera dos centros de distribución sin una capacidad centralizada que presente existencias, ubicaciones, reservas, entradas y salidas de ambos centros y de las tiendas | STK-09 Centros de distribución | Contar con una visión centralizada de existencias, ubicaciones, reservas, entradas y salidas | CAR-07 |
| El equipo interno tiene experiencia principalmente en Java y .NET y conocimientos básicos de Docker; una alternativa distinta requiere impacto de adopción y capacitación | STK-10 Equipo interno de desarrollo/TI | Trabajar con tecnologías conocidas para evitar sobrecostos de adopción y capacitación | RES-09 |
| Es obligatoria la emisión de facturas enviadas a la SAT por medio de XML antes de finalizar la orden, con CUI y serie autorizada en cada documento | STK-11 SAT | Cumplimiento normativo de facturación fiscal con CUI y serie autorizada | RES-05, CAR-05 |
| PayKlik ofrece una interfaz REST con latencia cercana a 800 ms, que ha alcanzado 5 segundos en periodos de alta demanda, bajo un contrato vigente por tres años | STK-12 PayKlik | Mantener la relación contractual y operar bajo su interfaz REST con la latencia y disponibilidad que ofrece | RES-04, EAC-02 |
| Los registros de LogiExpress muestran que aproximadamente una de cada 50 solicitudes termina por timeout, bajo un contrato vigente por dos años | STK-13 LogiExpress | Mantener la relación contractual y operar bajo su interfaz REST con la tasa de error que presenta | RES-04, EAC-03 |
| MegaStore utiliza un proveedor externo para SMS, correo y notificaciones push cuya disponibilidad está fuera del control de la organización | STK-14 Proveedor de notificaciones | Prestar el servicio de notificación sin que su disponibilidad afecte la operación principal | EAC-08, CAR-10 |
| Debe verificarse la disponibilidad de los productos para evitar que una misma unidad sea comprometida a más de un cliente; el inventario reservado debe liberarse si la compra no concluye | STK-09 Centros de distribución | Evitar comprometer una misma unidad a más de un cliente y liberar oportunamente el inventario reservado | CAR-03, EAC-07 |
| La directora de Finanzas espera sincronizar las ventas con el ERP, ya que una transacción sin respaldo puede derivar en multas o inconsistencias fiscales; el ERP procesa resúmenes en intervalos de 30 minutos | STK-02 Ana Lucía Fuentes | Sincronización oportuna de las ventas con el ERP para evitar multas o inconsistencias fiscales | RES-03 |
| La organización desea minimizar el consumo energético de la infraestructura y mantener la facturación totalmente electrónica | STK-07 Junta Directiva | Minimizar el consumo energético de la infraestructura | EAC-11 |

### 9.2 Matriz B — Driver a decisión y vista
<!-- Responsable: Javier Andrés | Linear: SGO-20 -->

| Driver | Decisión o ADR | Componente/mecanismo | Diagrama o vista |
|---|---|---|---|
| RES-01 — ERP-Core no se reemplaza ni modifica | Pendiente — Sección 11/12 | Pendiente — Sección 10 | Pendiente |
| RES-02 — POS de tiendas no se reemplazan | Pendiente — Sección 11/12 | Pendiente — Sección 10 | Pendiente |
| RES-03 — ERP recibe CSV/XML cada 30 minutos | Pendiente — Sección 11/12 | Pendiente — Sección 10 | Pendiente |
| RES-04 — Contratos vigentes con PayKlik y LogiExpress | Pendiente — Sección 11/12 | Pendiente — Sección 10 | Pendiente |
| RES-05 — Facturación electrónica obligatoria con la SAT | Pendiente — Sección 11/12 | Pendiente — Sección 10 | Pendiente |
| RES-06 — Presupuesto total de USD 150,000 | Pendiente — Sección 11/12 | Pendiente — Sección 10 | Pendiente |
| RES-07 — Infraestructura posterior ≤ USD 1,200 mensuales | Pendiente — Sección 11/12 | Pendiente — Sección 10 | Pendiente |
| RES-08 — Despliegue on-premises con migración planificada a nube | Pendiente — Sección 11/12 | Pendiente — Sección 10 | Pendiente |
| RES-09 — Stack interno Java/.NET y Docker básico | Pendiente — Sección 11/12 | Pendiente — Sección 10 | Pendiente |
| RES-10 — No almacenar tarjeta completa ni CVV | Pendiente — Sección 11/12 | Pendiente — Sección 10 | Pendiente |
| RES-11 — Black Friday no puede trasladarse | Pendiente — Sección 11/12 | Pendiente — Sección 10 | Pendiente |
| EAC-01 — Escalabilidad ante demanda hasta 8x | Pendiente — Sección 11/12 | Pendiente — Sección 10 | Pendiente |
| EAC-02 — Disponibilidad ante caída de PayKlik | Pendiente — Sección 11/12 | Pendiente — Sección 10 | Pendiente |
| EAC-03 — Confiabilidad ante timeout/fallo de LogiExpress u otro externo | Pendiente — Sección 11/12 | Pendiente — Sección 10 | Pendiente |
| EAC-04 — Rendimiento en consulta de estado de orden | Pendiente — Sección 11/12 | Pendiente — Sección 10 | Pendiente |
| EAC-05 — Auditabilidad, recuperación de evidencia de transacción | Pendiente — Sección 11/12 | Pendiente — Sección 10 | Pendiente |
| EAC-06 — Seguridad y privacidad de datos sensibles | Pendiente — Sección 11/12 | Pendiente — Sección 10 | Pendiente |
| EAC-07 — Consistencia ante compra concurrente de la misma unidad | Pendiente — Sección 11/12 | Pendiente — Sección 10 | Pendiente |
| EAC-08 — Resiliencia ante fallo del servicio de notificaciones | Pendiente — Sección 11/12 | Pendiente — Sección 10 | Pendiente |
| EAC-09 — Recuperación ante interrupción del servicio | Pendiente — Sección 11/12 | Pendiente — Sección 10 | Pendiente |
| EAC-10 — Mantenibilidad por el equipo interno | Pendiente — Sección 11/12 | Pendiente — Sección 10 | Pendiente |
| EAC-11 — Eficiencia energética de la infraestructura | Pendiente — Sección 11/12 | Pendiente — Sección 10 | Pendiente |
| CAR-01 — Experiencia de compra omnicanal continua | Pendiente — Sección 11/12 | Pendiente — Sección 10 | Pendiente |
| CAR-02 — Carrito de compras unificado entre canales | Pendiente — Sección 11/12 | Pendiente — Sección 10 | Pendiente |
| CAR-03 — Verificación y reserva de inventario en tiempo real | Pendiente — Sección 11/12 | Pendiente — Sección 10 | Pendiente |
| CAR-04 — Procesamiento de pagos resiliente ante falla del proveedor | Pendiente — Sección 11/12 | Pendiente — Sección 10 | Pendiente |
| CAR-05 — Facturación electrónica y sincronización con el ERP-Core | Pendiente — Sección 11/12 | Pendiente — Sección 10 | Pendiente |
| CAR-06 — Trazabilidad y auditoría de operaciones | Pendiente — Sección 11/12 | Pendiente — Sección 10 | Pendiente |
| CAR-07 — Vista consolidada de inventario multi-ubicación | Pendiente — Sección 11/12 | Pendiente — Sección 10 | Pendiente |
| CAR-08 — Gestión flexible de despacho y entrega | Pendiente — Sección 11/12 | Pendiente — Sección 10 | Pendiente |
| CAR-09 — Consulta de estado de orden multicanal en tiempo real | Pendiente — Sección 11/12 | Pendiente — Sección 10 | Pendiente |
| CAR-10 — Notificaciones multicanal desacopladas del flujo principal | Pendiente — Sección 11/12 | Pendiente — Sección 10 | Pendiente |
| CAR-11 — Gestión de devoluciones, cambios y reembolsos | Pendiente — Sección 11/12 | Pendiente — Sección 10 | Pendiente |
| CAR-12 — Escalabilidad elástica para eventos de alta demanda | Pendiente — Sección 11/12 | Pendiente — Sección 10 | Pendiente |

### 9.3 Matriz C — Calidad a validación
<!-- Responsable: Javier Andrés | Linear: SGO-21 -->

| EAC | Mecanismo arquitectónico | Representación en despliegue | Forma de validación |
|---|---|---|---|
| EAC-01 — Escalabilidad (demanda hasta 8x) | Escalamiento horizontal y balanceo de carga en el módulo de checkout | Pendiente — Sección 10.3 (Jaqueline) | Prueba de carga escalonada (stress test) que incremente el tráfico hasta 8 veces la operación normal sobre el checkout, verificando que el escalamiento horizontal mantenga el tiempo de respuesta sin pérdida de órdenes |
| EAC-02 — Disponibilidad ante caída de PayKlik | Circuit breaker con cola de reintentos y medio de pago alterno | Pendiente — Sección 10.3 (Jaqueline) | Prueba de inyección de fallos (chaos testing) simulando la caída o lentitud de PayKlik, verificando la activación del circuit breaker, el uso del medio de pago alterno y el registro de auditoría de cada intento fallido |
| EAC-03 — Confiabilidad ante timeout/fallo de LogiExpress | Reintentos con backoff y colas de mensajes | Pendiente — Sección 10.3 (Jaqueline) | Prueba de inyección de fallos simulando la tasa de timeout observada en LogiExpress (1 de cada 50 solicitudes), verificando que los reintentos con backoff eviten la pérdida de datos |
| EAC-04 — Rendimiento en consulta de estado (&lt;5 s) | Vista consolidada con caché de estado de orden | Pendiente — Sección 10.3 (Jaqueline) | Prueba de carga cronometrada sobre la consulta de estado de orden, midiendo el percentil 95 de tiempo de respuesta bajo carga simulada y verificando que se mantenga por debajo de 5 segundos |
| EAC-05 — Auditabilidad (evidencia &lt;1 s) | Bitácora de auditoría inmutable con trazabilidad end-to-end | Pendiente — Sección 10.3 (Jaqueline) | Prueba de carga cronometrada sobre la recuperación de evidencia/bitácora de una transacción, verificando que el tiempo de respuesta se mantenga por debajo de 1 segundo |
| EAC-06 — Seguridad y privacidad de datos sensibles | Tokenización de pagos y registro de intentos de cobro | Pendiente — Sección 10.3 (Jaqueline) | Auditoría de almacenamiento (revisión de datos en reposo) verificando que no existan números de tarjeta completos ni CVV almacenados, y que cada intento de cobro quede registrado con orden, canal, fecha y resultado |
| EAC-07 — Consistencia ante compra concurrente | Bloqueo/reserva transaccional centralizada de inventario | Pendiente — Sección 10.3 (Jaqueline) | Prueba de concurrencia con solicitudes simultáneas de compra sobre la misma unidad de inventario, verificando que solo una reserva se confirme y las demás sean rechazadas |
| EAC-08 — Resiliencia ante fallo de notificaciones | Notificaciones desacopladas y asíncronas del flujo principal | Pendiente — Sección 10.3 (Jaqueline) | Prueba de inyección de fallos (chaos testing) simulando la caída del proveedor de notificaciones, verificando que el flujo principal de la orden continúe sin bloquearse |
| EAC-09 — Recuperación ante interrupción del servicio | Mismos mecanismos de disponibilidad y confiabilidad (circuit breaker, reintentos, respaldo de datos) | Pendiente — Sección 10.3 (Jaqueline) | Mismas pruebas de inyección de fallos usadas en EAC-02 y EAC-03, verificando que el sistema se recupere sin pérdida de datos tras la interrupción |
| EAC-10 — Mantenibilidad por el equipo interno | Stack tecnológico Java/.NET/Docker ya dominado por el equipo interno | Pendiente — Sección 10.3 (Jaqueline) | Revisión cualitativa (code review / walkthrough arquitectónico) confirmando que los componentes se implementan con el stack Java/.NET/Docker ya dominado, sin requerir capacitación adicional |
| EAC-11 — Eficiencia energética | Sin mecanismo definido aún (ver sección 7, EAC-11) | Pendiente — Sección 10.3 (Jaqueline) | Pendiente |

## 10. Vistas arquitectónicas

### 10.1 Diagrama de contexto
<!-- Responsable: Daniel Abraham | Linear: SGO-14 -->
<!-- Mostrar límites, usuarios, sistemas externos y flujos principales. -->

### 10.2 Diagrama de componentes
<!-- Responsable: TurtleRabbi | Linear: SGO-35 -->
<!-- Incluir catálogo, responsabilidades, relaciones e interfaces. -->

### 10.3 Diagrama de despliegue
<!-- Responsable: Jaqueline | Linear: SGO-34 -->
<!-- Mostrar nodos, conexiones y mecanismos que responden a los EAC. -->

### 10.4 Diagrama de bloques
<!-- Responsable: TurtleRabbi | Linear: SGO-36 -->
<!-- Presentar la solución de alto nivel y los estilos arquitectónicos. -->

## 11. Justificación de decisiones arquitectónicas

<!-- Responsable: TurtleRabbi | Linear: SGO-37 -->

| Decisión | Drivers | Alternativas | Elección | Consecuencias y trade-offs |
|---|---|---|---|---|
| DEC-01 |  |  |  |  |

## 12. Registros de decisiones arquitectónicas — ADR

<!-- Responsable: TurtleRabbi | Linear: SGO-38 -->
<!-- Los ADR se documentan aquí. Agregar una subsección por decisión importante. -->

### ADR-001 — <!-- Título -->

| Campo | Contenido |
|---|---|
| Estado | Propuesto / Aceptado / Reemplazado |
| Contexto |  |
| Drivers relacionados |  |
| Alternativas |  |
| Decisión |  |
| Consecuencias positivas |  |
| Consecuencias negativas |  |

## 13. Prototipo arquitectónico

<!-- Responsable: TurtleRabbi | Linear: SGO-39 -->
<!-- Integrar capturas y explicar el flujo: cliente, carrito, inventario, orden, pago, facturación, despacho y seguimiento. -->

## 14. Conclusiones y evolución

<!-- Sintetizar la coherencia de la propuesta, riesgos pendientes y ruta de evolución. -->

## 15. Referencias

<!-- Registrar el enunciado, estándares, documentación y demás fuentes consultadas. -->

## Apéndice A. Glosario

| Término | Definición |
|---|---|
| CUN | Caso de uso de negocio |
| CDU | Caso de uso |
| EAC | Escenario de atributo de calidad |
| ADR | Architecture Decision Record |

## Apéndice B. Inventario de artefactos

| ID | Artefacto | Fuente editable | Exportación | Estado |
|---|---|---|---|---|
|  |  |  |  |  |

## Revisión final de la estructura del DDA

<!-- Responsable: Daniel Abraham | Linear: SGO-15 -->

- [ ] Están todas las secciones exigidas por el enunciado.
- [ ] Cada CDU se deriva de un CUN y tiene diagrama y descripción textual.
- [ ] Los EAC se reflejan en mecanismos y en el diagrama de despliegue.
- [ ] Las restricciones están vinculadas con decisiones o componentes.
- [ ] Las matrices conservan identificadores consistentes.
- [ ] Los diagramas tienen fuente editable y exportación legible.
- [ ] Se eliminaron comentarios internos y textos pendientes.
- [ ] El índice, numeración, referencias y enlaces están actualizados.
