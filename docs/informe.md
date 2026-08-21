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
| Jaqueline Calanche | Estado de orden, escenarios de calidad y despliegue | SGO-32 a SGO-34 |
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
| STK-01 |  |  |  |  |  |

## 5. Características del sistema priorizadas

<!-- Responsable: Javier Andrés | Linear: SGO-17 -->

| ID | Característica | Evidencia | Prioridad | Justificación | Impacto arquitectónico |
|---|---|---|---|---|---|
| CAR-01 |  |  |  |  |  |

## 6. Drivers de requisitos funcionales

Cada CDU debe derivarse de un CUN. Además del diagrama, debe contener una descripción textual con objetivo, actores, precondiciones, disparador, flujo principal, alternativas, excepciones, postcondiciones y reglas de negocio.

### 6.1 Reconocer al cliente
<!-- Responsable: Daniel Estuardo | Linear: SGO-22 -->

### 6.2 Gestionar carrito omnicanal
<!-- Responsable: Daniel Estuardo | Linear: SGO-23 -->

### 6.3 Consultar disponibilidad de inventario
<!-- Responsable: Daniel Estuardo | Linear: SGO-24 -->

### 6.4 Reservar y liberar inventario
<!-- Responsable: Daniel Estuardo | Linear: SGO-25 -->

### 6.5 Crear y confirmar una orden omnicanal
<!-- Responsable: Daniel Estuardo | Linear: SGO-26 -->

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

| ID | Atributo | Fuente/estímulo | Ambiente y artefacto | Respuesta | Medida |
|---|---|---|---|---|---|
| EAC-01 | Escalabilidad | Demanda de hasta 8 veces la operación normal |  |  |  |
| EAC-02 | Disponibilidad | Caída de PayKlik |  |  |  |
| EAC-03 | Confiabilidad | Timeout o fallo de LogiExpress/sistema externo |  |  |  |
| EAC-04 | Rendimiento | Consulta del estado de una orden |  |  | Menos de 5 segundos |
| EAC-05 | Auditabilidad | Recuperación de evidencia de una transacción |  |  | Menos de 1 segundo |
| EAC-06 | Seguridad y privacidad | Acceso o exposición de datos sensibles |  |  |  |
| EAC-07 | Consistencia | Compra concurrente de la misma unidad |  |  | No vender dos veces la misma unidad |
| EAC-08 | Resiliencia | Fallo del servicio de notificaciones |  |  | No detener el flujo principal |
| EAC-09 | Recuperación | Interrupción del servicio |  |  |  |
| EAC-10 | Mantenibilidad | Cambio realizado por el equipo interno |  |  |  |
| EAC-11 | Eficiencia energética | Operación de la infraestructura |  |  |  |

## 8. Drivers de restricción

<!-- Responsable: Javier Andrés | Linear: SGO-18 -->
<!-- Se documentan en una tabla; no requieren diagramas independientes. -->

| ID | Restricción | Evidencia | Impacto | Decisiones/componentes afectados |
|---|---|---|---|---|
| RES-01 | ERP-Core AS/400 no se reemplaza ni modifica |  |  |  |
| RES-02 | Los POS de las 32 tiendas no se reemplazan |  |  |  |
| RES-03 | ERP recibe CSV/XML cada 30 minutos |  |  |  |
| RES-04 | Contratos vigentes con PayKlik y LogiExpress |  |  |  |
| RES-05 | Facturación electrónica obligatoria con SAT mediante XML |  |  |  |
| RES-06 | Presupuesto total de USD 150,000 |  |  |  |
| RES-07 | Infraestructura posterior no mayor a USD 1,200 mensuales sin aprobación |  |  |  |
| RES-08 | Despliegue inicial on-premises y migración planificada a nube |  |  |  |
| RES-09 | Experiencia interna principal en Java, .NET y Docker básico |  |  |  |
| RES-10 | No almacenar tarjeta completa ni CVV |  |  |  |
| RES-11 | Black Friday no puede trasladarse |  |  |  |

## 9. Matrices de trazabilidad

### 9.1 Matriz A — Evidencia a driver
<!-- Responsable: Javier Andrés | Linear: SGO-19 -->

| Evidencia | Stakeholder | Preocupación | Driver resultante |
|---|---|---|---|
|  |  |  |  |

### 9.2 Matriz B — Driver a decisión y vista
<!-- Responsable: Javier Andrés | Linear: SGO-20 -->

| Driver | Decisión arquitectónica | Componente/mecanismo | Vista |
|---|---|---|---|
|  |  |  |  |

### 9.3 Matriz C — Calidad a validación
<!-- Responsable: Javier Andrés | Linear: SGO-21 -->

| EAC | Mecanismo | Representación en despliegue | Validación |
|---|---|---|---|
|  |  |  |  |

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
