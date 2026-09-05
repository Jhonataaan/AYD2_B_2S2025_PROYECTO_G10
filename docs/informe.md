# Documento de Definición de Arquitectura

## Sistema de Gestión de Órdenes y Logística Omnicanal — SGO-Logic
**Proyecto:** Fase 1  
**Grupo:** 10  
**Curso:** Análisis y Diseño de Sistemas 2  
**Fecha:** 26/08/2026

## Control del documento

| Versión | Fecha | Descripción | Autor |
|---|---|---|---|
| 0.1 | 12/08/2026 | Creación de la estructura inicial | Equipo G10 |
| 1.0 | 26/08/2026 | Versión final de Fase 1: vistas, prototipo, conclusiones, referencias, apéndices y revisión del DDA | Equipo G10 |

## Distribución del trabajo

| Integrante | Contenido asignado | Tickets |
|---|---|---|
| Daniel Abraham Ortiz Chinchilla | Caso de negocio, CUN, contexto y revisión de la estructura final | SGO-11 a SGO-15 |
| Javier Andrés Velásquez Bonilla | Stakeholders, características, restricciones y trazabilidad | SGO-16 a SGO-21 |
| Daniel Estuardo Salvatierra Macajola | CDU de cliente, carrito, inventario y orden | SGO-22 a SGO-26 |
| Edison | CDU de pagos, facturación, ERP y logística | SGO-27 a SGO-31 |
| Jaqueline Gabriela Calanche Rodriguez | Estado de orden, escenarios de calidad y despliegue | SGO-32 a SGO-34 |
| Jhonatan Ivan Guoz Tubac | Componentes, bloques, decisiones, ADR y prototipo | SGO-35 a SGO-39 |

## Tabla de contenido

- [1. Resumen ejecutivo](#1-resumen-ejecutivo)
- [2. Introducción](#2-introducción)
- [3. Identificación del caso de negocio](#3-identificación-del-caso-de-negocio)
  - [3.1 Objetivo, problema, sistema de interés y alcance](#31-objetivo-problema-sistema-de-interés-y-alcance)
  - [3.2 Diagrama de casos de uso de negocio de alto nivel](#32-diagrama-de-casos-de-uso-de-negocio-de-alto-nivel)
  - [3.3 Primera descomposición de los casos de uso de negocio](#33-primera-descomposición-de-los-casos-de-uso-de-negocio)
- [4. Stakeholders y preocupaciones arquitectónicas](#4-stakeholders-y-preocupaciones-arquitectónicas)
- [5. Características del sistema priorizadas](#5-características-del-sistema-priorizadas)
- [6. Drivers de requisitos funcionales](#6-drivers-de-requisitos-funcionales)
  - [6.1 Reconocer al cliente](#61-reconocer-al-cliente)
  - [6.2 Gestionar carrito omnicanal](#62-gestionar-carrito-omnicanal)
  - [6.3 Consultar disponibilidad de inventario](#63-consultar-disponibilidad-de-inventario)
  - [6.4 Reservar y liberar inventario](#64-reservar-y-liberar-inventario)
  - [6.5 Crear y confirmar una orden omnicanal](#65-crear-y-confirmar-una-orden-omnicanal)
  - [6.6 Procesar pago](#66-procesar-pago)
  - [6.7 Emitir factura electrónica](#67-emitir-factura-electrónica)
  - [6.8 Sincronizar ventas con ERP-Core](#68-sincronizar-ventas-con-erp-core)
  - [6.9 Gestionar despacho](#69-gestionar-despacho)
  - [6.10 Gestionar devoluciones, cambios y reembolsos](#610-gestionar-devoluciones-cambios-y-reembolsos)
  - [6.11 Consultar y comunicar el estado de una orden](#611-consultar-y-comunicar-el-estado-de-una-orden)
- [7. Drivers de calidad](#7-drivers-de-calidad)
- [8. Drivers de restricción](#8-drivers-de-restricción)
- [9. Matrices de trazabilidad](#9-matrices-de-trazabilidad)
  - [9.1 Matriz A: evidencia a driver](#91-matriz-a--evidencia-a-driver)
  - [9.2 Matriz B: driver a decisión y vista](#92-matriz-b--driver-a-decisión-y-vista)
  - [9.3 Matriz C: calidad a validación](#93-matriz-c--calidad-a-validación)
- [10. Vistas arquitectónicas](#10-vistas-arquitectónicas)
  - [10.1 Diagrama de contexto](#101-diagrama-de-contexto)
  - [10.2 Diagrama de componentes](#102-diagrama-de-componentes)
  - [10.3 Diagrama de despliegue](#103-diagrama-de-despliegue)
  - [10.4 Diagrama de bloques](#104-diagrama-de-bloques)
- [11. Justificación de decisiones arquitectónicas](#11-justificación-de-decisiones-arquitectónicas)
  - [11.1 Línea base tecnológica](#111-línea-base-tecnológica)
  - [11.2 Riesgos arquitectónicos](#112-riesgos-arquitectónicos)
- [12. Registros de decisiones arquitectónicas — ADR](#12-registros-de-decisiones-arquitectónicas--adr)
  - [ADR-001: arquitectura modular evolutiva](#adr-001--adoptar-una-arquitectura-modular-evolutiva-con-trabajadores-asíncronos)
  - [ADR-002: adaptadores y cola durable](#adr-002--integrar-sistemas-externos-mediante-adaptadores-y-una-cola-durable-en-postgresql)
  - [ADR-003: máquina de estados de la orden](#adr-003--orquestar-el-ciclo-de-la-orden-mediante-una-máquina-de-estados)
  - [ADR-004: fuente relacional con consistencia fuerte](#adr-004--mantener-órdenes-e-inventario-en-una-fuente-relacional-con-consistencia-fuerte)
  - [ADR-005: auditoría, seguridad y observabilidad](#adr-005--implementar-auditoría-append-only-seguridad-por-diseño-y-observabilidad-transversal)
  - [ADR-006: contenedores portables on-premises](#adr-006--desplegar-contenedores-portables-on-premises-con-escalamiento-horizontal)
  - [ADR-007: stack TypeScript con NestJS y Next.js](#adr-007--adoptar-un-stack-typescript-con-nestjs-y-nextjs)
- [13. Prototipo arquitectónico](#13-prototipo-arquitectónico)
  - [13.1 Flujo principal del sistema](#131-flujo-principal-del-sistema)
  - [13.2 Exploración e identificación](#132-exploración-e-identificación)
  - [13.3 Carrito, disponibilidad y reserva](#133-carrito-disponibilidad-y-reserva)
  - [13.4 Confirmación, pago y facturación](#134-confirmación-pago-y-facturación)
  - [13.5 Consulta, despacho y seguimiento](#135-consulta-despacho-y-seguimiento)
  - [13.6 Trazabilidad del prototipo](#136-trazabilidad-del-prototipo)
- [14. Conclusiones y evolución](#14-conclusiones-y-evolución)
- [15. Referencias](#15-referencias)
- [Apéndice A. Glosario](#apéndice-a-glosario)
- [Apéndice B. Inventario de artefactos](#apéndice-b-inventario-de-artefactos)
- [Revisión final de la estructura del DDA](#revisión-final-de-la-estructura-del-dda)
- [Tablero](#Tablero-utilizado)


## 1. Resumen ejecutivo

MegaStore necesita unificar la operación de compras, inventario, pagos, facturación y logística entre su sitio web, aplicación móvil, 32 tiendas, POS y centro de atención. La situación actual genera silos de información, verificaciones manuales de inventario, demoras en devoluciones y cambios, conciliación financiera manual y pérdidas durante interrupciones de proveedores externos.

SGO-Logic se define como una capa de orquestación omnicanal con un núcleo transaccional modular, PostgreSQL como fuente central de órdenes e inventario, Transactional Outbox y workers asíncronos para trabajos diferibles, y puertos y adaptadores para PayKlik, SAT, LogiExpress, POS, ERP-Core y notificaciones. El despliegue inicial utiliza contenedores Docker on-premises, Nginx para entrada y balanceo, y una ruta documentada de migración hacia GCP.

La propuesta atiende los drivers principales del negocio: continuidad ante la demanda de Black Friday de hasta 8x, conservación de órdenes ante fallas de PayKlik, consistencia para evitar vender dos veces la misma unidad, facturación XML ante la SAT, sincronización CSV/XML con ERP-Core, auditabilidad menor a un segundo, consulta de estado menor a cinco segundos, seguridad de datos de pago y mantenibilidad por el equipo interno.

## 2. Introducción

Este Documento de Definición de Arquitectura (DDA) presenta la línea base arquitectónica de SGO-Logic para la Fase 1 del proyecto de MegaStore. El documento parte del caso de negocio y sus restricciones, identifica stakeholders y drivers, desarrolla los CUN y CDU, establece escenarios de calidad, documenta la trazabilidad y justifica las decisiones arquitectónicas mediante ADR.

La solución se comunica mediante las vistas de contexto, componentes, despliegue y bloques, además de un prototipo arquitectónico no funcional. Cada vista mantiene correspondencia con los requisitos funcionales, los drivers de calidad, las restricciones y los mecanismos de integración. Las fuentes editables y exportaciones de los diagramas se encuentran en las carpetas `diagramas/fuentes/` y `diagramas/exportaciones/`.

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

### 3.2.1 Diagrama de casos de uso de negocio de alto nivel
![Diagrama de casos de uso de negocio de alto nivel](../diagramas/exportaciones/cun/CUN00.png)
### 3.2.2 Diagrama de Primera desocmposición

![Diagrama de casos de uso de negocio de alto nivel](../diagramas/exportaciones/cun/CUN.png)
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

![Descomposición CUN-01](../diagramas/exportaciones/cun/CUN01.png)

**Actor:** Cliente. **Canales:** POS, web, aplicación y centro de atención.

| ID | Nombre | Relación | Relacionado con |
| --- | --- | --- | --- |
| CUN-01.1 | Reconocer cliente | include | CUN-01 |
| CUN-01.2 | Gestionar carrito omnicanal | include | CUN-01 |
| CUN-01.3 | Crear y confirmar orden | include | CUN-01 |



#### CUN-02 — Gestionar pago de la orden

![Descomposición CUN-02](../diagramas/exportaciones/cun/CUN02.png)

**Actor:** Cliente. **Sistema externo:** PayKlik.

| ID | Nombre | Relación | Relacionado con |
| --- | --- | --- | --- |
| CUN-02.1 | Seleccionar método de pago | include | CUN-02 |
| CUN-02.2 | Procesar pago | include | CUN-02 |
| CUN-02.3 | Registrar y auditar intento | include | CUN-02 |
| CUN-02.4 | Conservar orden ante fallo | extend | CUN-02 |
| CUN-02.5 | Reintentar pago | extend | CUN-02 |

#### CUN-03 — Despachar y entregar pedido

![Descomposición CUN-03](../diagramas/exportaciones/cun/CUN03.png)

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

![Descomposición CUN-04](../diagramas/exportaciones/cun/CUN04.png)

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

![Descomposición CUN-05](../diagramas/exportaciones/cun/CUN05.png)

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

![Descomposición CUN-06](../diagramas/exportaciones/cun/CUN06.png)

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

![Descomposición CUN-07](../diagramas/exportaciones/cun/CUN07.png)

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

![Descomposición CUN-08](../diagramas/exportaciones/cun/CUN08.png)

**Actores:** Tiendas y POS, Centros de distribución.

| ID | Nombre | Relación | Relacionado con |
| --- | --- | --- | --- |
| CUN-08.1 | Consultar existencias, ubicaciones y reservas | include | CUN-08 |
| CUN-08.2 | Registrar entradas y salidas de inventario | include | CUN-08 |
| CUN-08.3 | Reservar inventario | extend | CUN-08 |
| CUN-08.4 | Liberar inventario | extend | CUN-08.3 |

**Relación con los CDU:** cada sub-caso de uso de negocio listado en esta sección será el punto de partida para los Casos de Uso del Sistema (CDU) expandidos que se documentarán en el ticket correspondiente de otro integrante del equipo, manteniendo los mismos identificadores (CUN-0X.Y) referenciados desde el CDU respectivo.

## 4. Stakeholders y preocupaciones arquitectónicas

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

![Reconocer al cliente - CDU-01](../diagramas/exportaciones/cdu-drivers/CDU-01.png)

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

![Gestionar carrito omnicanal - CDU-02](../diagramas/exportaciones/cdu-drivers/CDU-02.png)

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

![Consultar disponibilidad de inventario - CDU-03](../diagramas/exportaciones/cdu-drivers/CDU-03.png)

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

![Reservar y liberar inventario - CDU-04](../diagramas/exportaciones/cdu-drivers/CDU-04.png)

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

![Crear y confirmar una orden omnicanal - CDU-05](../diagramas/exportaciones/cdu-drivers/CDU-05.png)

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

![Procesar pago - CDU-06](../diagramas/exportaciones/cdu-drivers/CDU-06.png)

| Campo | Descripción |
|---|---|
| ID y nombre | CDU-06 — Procesar pago |
| CUN de origen | CUN-02 — Gestionar pago de la orden (incluye CUN-02.1: Seleccionar método de pago, CUN-02.2: Procesar pago y CUN-02.3: Registrar y auditar intento; extendido por CUN-02.4: Conservar orden ante fallo y CUN-02.5: Reintentar pago) |
| Objetivo | Procesar el cobro de una orden mediante el método de pago seleccionado por el cliente (tarjeta a través de PayKlik, transferencia bancaria o billetera digital), considerando financiamiento a 3, 6 o 12 meses cuando aplique, registrando y auditando cada intento sin almacenar datos sensibles de tarjeta, y conservando la orden cuando el proveedor externo falle. |
| Actores | Cliente, Orquestador de Órdenes (SGO-Logic), Componente de Pagos, Adaptador PayKlik, Adaptador de Transferencias/Billeteras, Finanzas (conciliación posterior) |
| Precondiciones | La orden existe en estado "Pendiente de Pago" (creada en CDU-05) con la reserva de inventario vigente. El cliente está identificado y seleccionó el método de pago y, si aplica, el plan de financiamiento. |
| Disparador | El Orquestador de Órdenes invoca al Componente de Pagos inmediatamente después de crear la orden en estado "Pendiente de Pago", o el cliente reintenta el pago de una orden pendiente existente. |
| Flujo principal | 1. El Componente de Pagos recibe la solicitud de cobro con orden_id, monto, método de pago y una clave de idempotencia. <br> 2. Si el método es tarjeta de crédito o débito, el Adaptador PayKlik traduce la solicitud al contrato REST de PayKlik e incluye el plan de financiamiento (3, 6 o 12 meses) cuando el cliente lo seleccionó. <br> 3. PayKlik autoriza el cobro y retorna un identificador de transacción y el estado aprobado. <br> 4. El Componente de Pagos registra el intento (orden, canal, fecha, monto, método, resultado) en la auditoría append-only, conservando únicamente el token o referencia que retorna PayKlik, nunca el número completo de tarjeta ni el CVV. <br> 5. El Componente de Pagos publica el evento "Pago aprobado" en el Transactional Outbox. <br> 6. El Orquestador de Órdenes recibe el evento y continúa el flujo hacia CDU-07 (Emitir factura electrónica). |
| Flujos alternativos | A1. Transferencia bancaria (CUN-02.1): el cliente adjunta el comprobante o número de referencia; el Componente de Pagos registra el intento como "Pendiente de conciliación" y permite que la orden continúe; Finanzas concilia el comprobante contra el estado de cuenta durante el proceso batch (CDU-08) y confirma o rechaza el pago. <br> A2. Billetera digital (CUN-02.1): el Adaptador de Transferencias/Billeteras redirige al cliente al proveedor correspondiente; al recibir la confirmación asíncrona, el Componente de Pagos registra el resultado con el mismo tratamiento que un pago con tarjeta. <br> A3. Reintento tras fallo temporal (CUN-02.5): el cliente o el sistema reintenta el cobro usando la misma clave de idempotencia; si PayKlik ya procesó el intento original, el Componente de Pagos retorna ese resultado sin generar un cobro duplicado. |
| Excepciones | E1. Timeout o indisponibilidad de PayKlik (hasta 5 segundos en picos de demanda): el circuit breaker del Adaptador PayKlik interrumpe el intento; el Componente de Pagos registra el resultado como "Fallo temporal" y el Orquestador conserva la orden en "Pendiente de Pago" (CUN-02.4) sin liberar la reserva de inventario, habilitando un reintento posterior. <br> E2. Rechazo del cobro: PayKlik declina la transacción (fondos insuficientes, tarjeta inválida); el Componente de Pagos registra el resultado como "Rechazado", el Orquestador marca la orden como "Pago Rechazado" y libera la reserva de inventario; se notifica al cliente para intentar con otro método. <br> E3. Solicitud duplicada: si la clave de idempotencia ya fue procesada, el Componente de Pagos retorna el resultado del intento original sin duplicar el cobro. <br> E4. Caída prolongada de PayKlik (evento tipo Black Friday): al superarse el umbral de fallos consecutivos, el circuit breaker abre el circuito y el Componente de Pagos ofrece al cliente continuar mediante transferencia o billetera digital en lugar de depender exclusivamente de PayKlik. |
| Postcondiciones | El intento de pago queda registrado y auditado (aprobado, rechazado o pendiente de conciliación) junto con su orden, canal, fecha y resultado. Ningún dato sensible de tarjeta persiste en SGO-Logic. La orden avanza hacia la facturación si el pago fue aprobado, o se conserva sin pérdida si el proveedor externo falló. |
| Reglas de negocio | - RN-20 (No almacenamiento de datos sensibles): SGO-Logic nunca almacena el número completo de tarjeta ni el código CVV; únicamente conserva el token o referencia que retorna PayKlik. <br> - RN-21 (Idempotencia de cobro): cada intento de pago debe asociarse a una clave de idempotencia única por orden para impedir cobros duplicados ante reintentos de red o del cliente. <br> - RN-22 (Auditoría de intentos): todo intento de cobro, exitoso o fallido, debe quedar registrado con orden, canal, fecha, monto, método y resultado, sin excepción. <br> - RN-23 (Conservación de la orden ante fallo externo): una falla o indisponibilidad de PayKlik no debe provocar la pérdida ni el descarte automático de la orden; esta permanece en "Pendiente de Pago" hasta resolver el intento. <br> - RN-24 (Financiamiento condicionado): el financiamiento a 3, 6 o 12 meses solo aplica a pagos con tarjeta autorizados por PayKlik y debe registrarse como parte del detalle del intento. |

### 6.7 Emitir factura electrónica

![Emitir factura electrónica - CDU-07](../diagramas/exportaciones/cdu-drivers/CDU-07.png)

| Campo | Descripción |
|---|---|
| ID y nombre | CDU-07 — Emitir factura electrónica |
| CUN de origen | CUN-04 — Emitir documentación fiscal (incluye CUN-04.1: Generar factura electrónica XML, CUN-04.2: Validar CUI y serie autorizada, CUN-04.3: Enviar XML a SAT y CUN-04.4: Procesar respuesta de SAT; extendido por CUN-04.5: Enviar factura al cliente, CUN-04.6: Manejar rechazo o indisponibilidad y CUN-04.7: Corregir documento fiscal) |
| Objetivo | Generar, transmitir y obtener la autorización del documento tributario electrónico ante la SAT antes de finalizar la orden, conservando el CUI y la serie autorizada, gestionando reintentos ante indisponibilidad del servicio, y manteniendo la relación del documento con la venta original para su uso posterior en devoluciones y reembolsos. |
| Actores | Cliente, Orquestador de Órdenes (SGO-Logic), Componente de Facturación Electrónica, Adaptador SAT, Finanzas (revisión manual) |
| Precondiciones | La orden cuenta con el pago aprobado o registrado según CDU-06. El cliente y sus datos fiscales están disponibles. Existe una serie autorizada vigente con folios disponibles. |
| Disparador | El Orquestador de Órdenes invoca al Componente de Facturación Electrónica inmediatamente después de recibir la confirmación de pago aprobado. |
| Flujo principal | 1. El Componente de Facturación recibe orden_id, datos del cliente, detalle de productos y monto. <br> 2. Genera el documento XML conforme a los lineamientos de la SAT, asignando el CUI y la serie autorizada correspondiente. <br> 3. Valida que el CUI y la serie estén vigentes y dentro del rango autorizado. <br> 4. El Adaptador SAT transmite el XML firmado al servicio de la SAT. <br> 5. La SAT valida y autoriza el documento, retornando el número de autorización. <br> 6. El Componente de Facturación conserva el documento autorizado y lo asocia de forma permanente a la orden. <br> 7. Se publica el evento "Factura emitida" en el Transactional Outbox. <br> 8. El Orquestador de Órdenes recibe el evento y envía la factura electrónica al cliente por el canal correspondiente. |
| Flujos alternativos | A1. Indisponibilidad temporal de la SAT (CUN-04.6): si la SAT no responde de inmediato, el Componente de Facturación encola el XML para envío asíncrono con reintentos según la política configurada, sin bloquear la confirmación de la orden al cliente. <br> A2. Reenvío de factura al cliente (CUN-04.5): el cliente solicita nuevamente su factura desde "Mis pedidos"; el Componente de Facturación retorna el documento ya autorizado sin generar una nueva solicitud a la SAT. |
| Excepciones | E1. Rechazo de la SAT (CUN-04.7): la SAT rechaza el documento por datos inválidos; el Componente de Facturación registra el rechazo, corrige el documento según el motivo indicado y reintenta el envío; si el error no es corregible automáticamente, se notifica a Finanzas para revisión manual. <br> E2. Timeout del servicio de la SAT: el Adaptador SAT agota el tiempo de espera; el documento queda en estado "Pendiente de autorización" con reintentos activos, sin impedir que el cliente reciba la confirmación de su compra. <br> E3. Serie o CUI fuera de rango: si la serie autorizada se agotó o el CUI no es válido, el Componente de Facturación bloquea la emisión y notifica a Finanzas para asignar una nueva serie antes de reintentar. |
| Postcondiciones | La orden cuenta con un documento fiscal autorizado por la SAT, o pendiente de autorización con reintentos activos, vinculado de forma permanente a la orden original para su referencia en devoluciones, cambios y reembolsos (CDU-10). |
| Reglas de negocio | - RN-25 (Emisión previa al cierre): toda orden confirmada debe generar su documento fiscal en XML con CUI y serie autorizada antes de finalizarse. <br> - RN-26 (Persistencia ante indisponibilidad de la SAT): una falla o demora del servicio de la SAT no debe impedir la confirmación de la orden al cliente; el documento se conserva pendiente y se reintenta. <br> - RN-27 (Vínculo con devoluciones y reembolsos): cada documento fiscal autorizado debe mantener su relación con la orden original para poder referenciarse en devoluciones, cambios y reembolsos. <br> - RN-28 (Serie y CUI vigentes): no debe emitirse ningún documento fiscal con una serie agotada o un CUI fuera del rango autorizado. |

### 6.8 Sincronizar ventas con ERP-Core

![Sincronizar ventas con ERP-Core - CDU-08](../diagramas/exportaciones/cdu-drivers/CDU-08.png)

| Campo | Descripción |
|---|---|
| ID y nombre | CDU-08 — Sincronizar ventas con ERP-Core |
| CUN de origen | CUN-07 — Conciliar y sincronizar ventas (incluye CUN-07.1: Consolidar ventas por canal, CUN-07.2: Generar resumen CSV o XML, CUN-07.3: Enviar resumen a ERP-Core, CUN-07.4: Registrar evidencia de sincronización y CUN-07.7: Manejar error y reintentar; extendido por CUN-07.5: Detectar diferencias y CUN-07.6: Investigar discrepancia) |
| Objetivo | Consolidar las ventas confirmadas de todos los canales y tiendas, generar el resumen periódico en CSV o XML, transmitirlo a ERP-Core en intervalos no mayores a 30 minutos sin modificar el sistema heredado, y garantizar evidencia de cada sincronización mediante manejo de errores y reintentos, permitiendo detectar e investigar discrepancias. |
| Actores | Planificador (proceso programado cada 30 minutos), Proceso ERP (SGO-Logic), Adaptador ERP-Core, Finanzas (investigación de discrepancias) |
| Precondiciones | Existen órdenes confirmadas con pago aprobado y factura emitida desde la última sincronización exitosa. ERP-Core está operativo para recibir archivos en el intervalo programado. |
| Disparador | El Planificador activa automáticamente el Proceso ERP según el intervalo programado (cada 30 minutos), o Finanzas solicita una sincronización manual extraordinaria. |
| Flujo principal | 1. El Planificador activa el Proceso ERP según el intervalo programado. <br> 2. El Proceso ERP consolida las ventas confirmadas de todos los canales y tiendas desde la última sincronización exitosa. <br> 3. Genera el resumen en formato CSV o XML conforme al formato aceptado por ERP-Core. <br> 4. El Adaptador ERP-Core transmite el archivo a ERP-Core. <br> 5. ERP-Core procesa el archivo y confirma la recepción. <br> 6. El Proceso ERP registra la evidencia de la sincronización (fecha, cantidad de registros y resultado) en la auditoría append-only. <br> 7. Se publica el evento "Sincronización completada" en el Transactional Outbox. |
| Flujos alternativos | A1. Sincronización manual extraordinaria: Finanzas solicita ejecutar el Proceso ERP fuera del intervalo programado para adelantar el cierre de un periodo. <br> A2. Reintento controlado (CUN-07.7): ante un error de transmisión, el Proceso ERP reintenta automáticamente en el siguiente intervalo sin descartar el resumen generado. |
| Excepciones | E1. ERP-Core no disponible o timeout: el Adaptador ERP-Core no logra completar la transmisión; el Proceso ERP conserva el resumen sin descartarlo y reintenta en el siguiente intervalo programado. <br> E2. Formato rechazado por ERP-Core: si ERP-Core rechaza el archivo por formato inválido, el Proceso ERP registra el error, corrige el formato conforme a los lineamientos y reintenta sin modificar el sistema heredado. <br> E3. Diferencias detectadas (CUN-07.5): al comparar el resumen enviado contra el registro contable posterior, el Proceso ERP detecta diferencias y las marca como "Pendiente de investigación"; Finanzas consulta el detalle de las ventas involucradas y determina la causa mediante la vista consolidada de auditoría (CUN-07.6). <br> E4. Ventana de sincronización superpuesta: si un nuevo intervalo se activa antes de que finalice el anterior, el Proceso ERP evita procesar el mismo lote de ventas dos veces mediante control de idempotencia por rango de fecha. |
| Postcondiciones | Las ventas confirmadas quedan reflejadas en ERP-Core dentro del intervalo de 30 minutos establecido, con evidencia de la sincronización registrada. Las discrepancias detectadas quedan disponibles para que Finanzas las investigue sin bloquear el cierre. |
| Reglas de negocio | - RN-29 (Periodicidad obligatoria): la sincronización de ventas con ERP-Core debe ejecutarse en intervalos no mayores a 30 minutos. <br> - RN-30 (No modificación del sistema heredado): el mecanismo de sincronización no debe requerir cambios en ERP-Core; debe adaptarse a su formato de recepción CSV/XML existente. <br> - RN-31 (Evidencia de sincronización): cada ejecución del Proceso ERP, exitosa o fallida, debe quedar registrada con fecha, cantidad de registros y resultado, para respaldar las auditorías fiscales de la SAT. <br> - RN-32 (No duplicidad por reintento): un reintento de sincronización no debe generar registros duplicados en ERP-Core para el mismo rango de ventas. |

### 6.9 Gestionar despacho

![Gestionar despacho - CDU-09](../diagramas/exportaciones/cdu-drivers/CDU-09.png)

| Campo | Descripción |
|---|---|
| ID y nombre | CDU-09 — Gestionar despacho |
| CUN de origen | CUN-03 — Despachar y entregar pedido (incluye CUN-03.1: Determinar origen de despacho, CUN-03.2: Preparar pedido, CUN-03.3: Despachar para entrega a domicilio, CUN-03.5: Generar guía de envío, CUN-03.6: Recibir estado de entrega y CUN-03.7: Confirmar entrega o recogida; extendido por CUN-03.4: Habilitar recogida por el cliente y CUN-03.8: Modificar método de entrega) |
| Objetivo | Determinar el origen de despacho (centro de distribución o tienda), preparar el pedido, gestionar la entrega a domicilio mediante LogiExpress o la recogida por el cliente, permitir modificar el método de entrega después de confirmada la compra, recibir y registrar los estados de entrega, y confirmar la entrega o recogida final, reduciendo los errores de despacho mediante trazabilidad completa. |
| Actores | Cliente, Personal de logística, Orquestador de Órdenes (SGO-Logic), Componente de Logística y Postventa, Adaptador LogiExpress |
| Precondiciones | La orden está confirmada con pago aprobado y factura emitida (CDU-06, CDU-07). Existe disponibilidad de inventario reservada para el pedido. |
| Disparador | El Orquestador de Órdenes invoca al Componente de Logística inmediatamente después de confirmar la orden, o el cliente/personal de logística actualiza el método de entrega o el estado de un pedido en preparación. |
| Flujo principal | 1. El Componente de Logística recibe la orden confirmada y determina el origen de despacho (centro de distribución más cercano o tienda con existencia) según la disponibilidad consultada. <br> 2. Genera la instrucción de preparación indicando qué pedido preparar, desde qué ubicación y a quién entregarlo. <br> 3. El personal de logística o de tienda prepara el pedido y actualiza su estado a "Listo para despacho". <br> 4. Si el método es entrega a domicilio, el Adaptador LogiExpress genera la guía de envío y la asocia a la orden. <br> 5. LogiExpress despacha el envío y transmite los estados de entrega (en tránsito, entregado, incidencia) al Adaptador LogiExpress. <br> 6. El Componente de Logística registra cada estado recibido y lo pone a disposición de CDU-11 (Consultar y comunicar el estado de la orden). <br> 7. Al confirmarse la entrega o la recogida, el Componente de Logística marca la orden como "Entregada" y notifica al Orquestador de Órdenes. |
| Flujos alternativos | A1. Recogida por el cliente (CUN-03.4): el cliente selecciona recoger el pedido en tienda o centro de distribución; el Componente de Logística omite la generación de guía y espera la confirmación presencial de entrega. <br> A2. Modificación del método de entrega (CUN-03.8): después de confirmada la compra, el cliente o el personal de atención cambia el método de entrega (domicilio a recogida o viceversa); el Componente de Logística ajusta la preparación y, si ya existía una guía generada, la cancela antes de generar una nueva si aplica. |
| Excepciones | E1. Timeout o error de LogiExpress al generar la guía: el circuit breaker interrumpe el intento; el Componente de Logística conserva el pedido en estado "Pendiente de guía" y reintenta según la política configurada, sin bloquear la preparación física del pedido. <br> E2. Estado de entrega no recibido: si LogiExpress no confirma el estado dentro del tiempo esperado (aproximadamente 1 de cada 50 solicitudes), el Componente de Logística marca el evento como "Pendiente de confirmación" y reintenta la consulta sin detener el flujo principal. <br> E3. Inventario insuficiente en el origen seleccionado: si el origen de despacho ya no cuenta con existencia al momento de preparar, el Componente de Logística reevalúa un origen alternativo (otro centro de distribución o tienda) sin cancelar la orden. |
| Postcondiciones | El pedido queda despachado y entregado o recogido, con todos sus estados de entrega registrados y disponibles para consulta. El origen de despacho y el método de entrega quedan trazados para respaldar la meta de reducción de errores de despacho. |
| Reglas de negocio | - RN-33 (Trazabilidad de despacho): cada cambio de origen, preparación, guía y estado de entrega debe quedar registrado para respaldar la reducción de errores de despacho. <br> - RN-34 (Modificación posterior permitida): el método de entrega puede modificarse incluso después de confirmada la compra, mientras el pedido no haya sido despachado. <br> - RN-35 (Persistencia ante fallo de LogiExpress): una falla o timeout de LogiExpress no debe impedir la preparación física del pedido ni la confirmación de la orden. <br> - RN-36 (Verificación de origen): antes de asignar el origen de despacho debe verificarse la disponibilidad real de inventario en esa ubicación. |

### 6.10 Gestionar devoluciones, cambios y reembolsos

![Gestionar devoluciones, cambios y reembolsos - CDU-10](../diagramas/exportaciones/cdu-drivers/CDU-10.png)

| Campo | Descripción |
|---|---|
| ID y nombre | CDU-10 — Gestionar devoluciones, cambios y reembolsos |
| CUN de origen | CUN-06 — Gestionar devoluciones, cambios y reembolsos (incluye CUN-06.1: Registrar solicitud y CUN-06.2: Vincular con la venta original, y CUN-06.3: Validar elegibilidad; extendido por CUN-06.4: Procesar devolución, CUN-06.5: Procesar cambio, CUN-06.6: Procesar reembolso y CUN-06.7: Rechazar solicitud) |
| Objetivo | Registrar y gestionar solicitudes de devolución, cambio o reembolso de una orden, vinculándolas con la venta, el pago, la factura y el despacho originales, validando su elegibilidad y procesando el resultado correspondiente sin perder la trazabilidad fiscal ni contable. |
| Actores | Cliente, Agente del Centro de Atención, Orquestador de Órdenes (SGO-Logic), Componente de Logística y Postventa, Adaptador PayKlik, Componente de Facturación Electrónica |
| Precondiciones | La orden existe, está confirmada y entregada (o parcialmente entregada), y cuenta con pago aprobado y factura emitida (CDU-06, CDU-07) vinculados. |
| Disparador | El cliente o el agente del centro de atención registra una solicitud de devolución, cambio o reembolso sobre una orden existente. |
| Flujo principal | 1. El Componente de Logística y Postventa recibe la solicitud con orden_id, motivo y tipo (devolución, cambio o reembolso). <br> 2. Vincula la solicitud con la venta, el pago, la factura y el despacho originales de la orden. <br> 3. Valida la elegibilidad de la solicitud (plazo permitido, estado de la orden, condición del producto). <br> 4. Si es elegible, procesa el tipo de solicitud correspondiente (devolución, cambio o reembolso). <br> 5. Si involucra reembolso, el Adaptador PayKlik ejecuta la devolución del cobro original o genera la referencia de reembolso según el método de pago. <br> 6. El Componente de Facturación Electrónica emite la nota de crédito correspondiente vinculada a la factura original. <br> 7. El Componente de Logística registra el resultado y actualiza el estado de la orden para que sea visible en CDU-11 (Consultar y comunicar el estado de la orden). |
| Flujos alternativos | A1. Procesar devolución (CUN-06.4): el cliente entrega el producto; el Componente de Logística confirma la recepción y libera el inventario correspondiente. <br> A2. Procesar cambio (CUN-06.5): el cliente cambia el producto por otro; el Componente de Logística verifica disponibilidad del nuevo producto (CDU-03/CDU-04) y ajusta la diferencia de precio si aplica. <br> A3. Procesar reembolso (CUN-06.6): se ejecuta el reembolso total o parcial del pago original sin necesidad de devolver un producto físico. |
| Excepciones | E1. Solicitud no elegible (CUN-06.7): si la solicitud no cumple el plazo o las condiciones establecidas, el Componente de Logística rechaza la solicitud y notifica al cliente con el motivo. <br> E2. Falla o indisponibilidad de PayKlik al reembolsar: el Adaptador PayKlik no logra completar el reembolso; el Componente de Logística conserva la solicitud como "Reembolso pendiente" y reintenta según la política configurada, sin perder el registro de la solicitud. <br> E3. Producto sin existencia para el cambio: si el producto solicitado en un cambio no tiene disponibilidad, el Componente de Logística informa al cliente las alternativas disponibles o sugiere convertir la solicitud en devolución o reembolso. |
| Postcondiciones | La solicitud queda registrada, vinculada a la venta original y resuelta (procesada o rechazada), con la nota de crédito emitida cuando corresponde, y el inventario o el pago ajustados según el tipo de solicitud. |
| Reglas de negocio | - RN-37 (Vínculo obligatorio con la venta original): toda solicitud de devolución, cambio o reembolso debe vincularse con la venta, el pago, la factura y el despacho originales. <br> - RN-38 (Elegibilidad previa): ninguna solicitud puede procesarse sin validar previamente su elegibilidad según plazo y condición del producto. <br> - RN-39 (Nota de crédito obligatoria): todo reembolso o devolución que afecte el monto facturado debe generar la nota de crédito fiscal correspondiente. <br> - RN-40 (Persistencia ante fallo del proveedor de pagos): una falla del proveedor de pagos al ejecutar un reembolso no debe provocar la pérdida de la solicitud; esta se conserva pendiente hasta resolverse. |

### 6.11 Consultar y comunicar el estado de una orden

![Consultar y comunicar el estado de una orden - CDU-11](../diagramas/exportaciones/cdu-drivers/CDU-11.png)

| Campo | Descripción |
|---|---|
| ID y nombre | CDU-11 — Consultar y comunicar el estado de una orden |
| CUN de origen | CUN-05 — Consultar estado de orden |
| Objetivo | Proveer al cliente y al personal del centro de atención una vista consolidada y actualizada del estado e historial de una orden (compra, pago, despacho, entrega, devoluciones e incidencias), y comunicar de forma proactiva los cambios de estado por SMS, correo y notificación push, sin que una falla del proveedor de notificaciones interrumpa la operación principal. |
| Actores | Cliente, Agente del Centro de Atención, SGO-Logic, Proveedor de Notificaciones (SMS/correo/push) |
| Precondiciones | La orden debe existir y estar registrada en SGO-Logic con un identificador válido. El cliente debe estar identificado (CDU-01) o el agente debe contar con permisos de consulta. El canal de interacción debe tener conectividad con la API de SGO-Logic. |
| Disparador | El cliente o el agente del centro de atención solicita el estado de una orden desde cualquier dispositivo o canal; o bien, el estado de una orden cambia internamente (confirmación, preparación, tránsito, entrega o incidencia) y debe comunicarse. |
| Flujo principal | 1. El canal de interacción envía la solicitud de consulta de estado indicando el ID de orden a la API de SGO-Logic. <br> 2. SGO-Logic valida que la orden exista y que el solicitante tenga permiso de consulta sobre ella. <br> 3. SGO-Logic recupera el estado consolidado de la orden (compra, pago, despacho, entrega, devoluciones e incidencias) desde la vista consolidada indexada de estado de orden. <br> 4. SGO-Logic construye el historial de cambios de estado, ordenado cronológicamente. <br> 5. SGO-Logic retorna el estado actual y el historial completo al canal solicitante en menos de 5 segundos, según el EAC de rendimiento |
| Flujos alternativos | A1. Comunicación proactiva de cambio de estado: cuando el estado de una orden cambia (confirmación, preparación, tránsito, entrega, incidencia), SGO-Logic genera el evento automáticamente y lo envía al Adaptador de Notificaciones para comunicarlo al cliente por SMS, correo o push. <br> A2. Consulta consolidada por el centro de atención: el agente consulta con criterio extendido por cliente (no solo por orden) y SGO-Logic retorna la vista consolidada de compras, pagos, despachos, entregas, devoluciones e incidencias del cliente. <br> A3. Reintento de notificación fallida: si el envío inicial de una notificación falla, SGO-Logic reintenta según la política de reintentos configurada y registra cada intento realizado. |
| Excepciones | E1. Orden inexistente: SGO-Logic notifica que la orden no existe o que el identificador proporcionado es inválido. <br> E2. Falla del proveedor de notificaciones: si el proveedor de SMS/correo/push no está disponible, SGO-Logic registra la notificación como pendiente y continúa la operación principal sin bloquearse. <br> E3. Timeout en la recuperación del estado: si la consulta no se completa en el tiempo esperado, SGO-Logic retorna la última información consolidada disponible junto con su marca de tiempo. |
| Postcondiciones | El cliente o el agente obtiene el estado y el historial completo de la orden. Cada notificación enviada, exitosa o fallida, queda registrada para trazabilidad. El flujo principal del negocio no se ve interrumpido por fallas en los canales de comunicación. |
| Reglas de negocio | - RN-16: la consulta de estado debe responder en menos de 5 segundos. <br> - RN-17: una falla del proveedor de notificaciones no debe impedir la continuidad del flujo principal de la orden. <br> - RN-18 (Registro de resultado de notificación): cada envío de notificación, exitoso o fallido, debe quedar registrado con su canal, resultado y marca de tiempo. <br> - RN-19 (Vista consolidada para atención): el centro de atención debe poder consultar compras, pagos, despachos, entregas, devoluciones e incidencias de un cliente en una sola vista. |



## 7. Drivers de calidad
| ID | Atributo | Fuente/estímulo | Ambiente y artefacto | Respuesta | Medida | Prioridad y justificación | Mecanismo arquitectónico relacionado |
|---|---|---|---|---|---|---|---|
| EAC-01 | Escalabilidad | Demanda de hasta 8 veces la operación normal | Pico de demanda estacional (Black Friday, noviembre); módulo de checkout/procesamiento de órdenes | El sistema procesa las órdenes sin caídas ni pérdida de ventas | Sostiene el pico de 8x sin degradar el tiempo de respuesta ni perder órdenes | **Alta** — pérdida estimada de USD 150,000 en el Black Friday anterior; fecha comercial fija | Escalamiento horizontal / balanceo de carga del checkout |
| EAC-02 | Disponibilidad | Caída de PayKlik | Picos de demanda; módulo de procesamiento de pagos | El sistema conserva la orden y registra el intento aunque PayKlik falle o responda lento | Cada intento queda auditado y la orden permanece en un estado explícito de pago pendiente o fallido, sin duplicar cobros | **Alta** — 45 min de caída en Black Friday pasado, pérdida directa de USD 150,000 | Timeout, circuit breaker, Transactional Outbox, reintentos idempotentes y estado explícito de pago |
| EAC-03 | Confiabilidad | Timeout o fallo de LogiExpress/sistema externo  | Operación normal; componentes de integración con proveedores externos | El sistema reintenta y no pierde información ante fallas transitorias | LogiExpress: 1 de cada 50 solicitudes en timeout, manejado sin pérdida de datos | **Alta** — afecta directamente despacho, facturación fiscal y ventas en tienda | Transactional Outbox, reintentos con backoff, vencimiento e idempotencia |
| EAC-04 | Rendimiento | Consulta del estado de una orden | Operación normal, cualquier canal; servicio de consulta de estado | El sistema responde con el estado consolidado de la orden | Menos de 5 segundos | **Alta** — el caso indica explícitamente que consultas mayores a 5s son inaceptables | Vista consolidada indexada de estado de orden |
| EAC-05 | Auditabilidad | Recuperación de evidencia de una transacción | Auditorías anuales de la SAT; registro de transacciones | El sistema recupera la evidencia completa de cualquier transacción | Menos de 1 segundo | **Alta** — Directora de Finanzas tiene veto sobre decisiones que reduzcan trazabilidad o cumplimiento fiscal | Log de auditoría inmutable / trazabilidad end-to-end |
| EAC-06 | Seguridad y privacidad | Acceso o exposición de datos sensibles | Operación normal; módulo de pagos y datos de cliente | No se almacenan números completos de tarjeta ni CVV; cada cobro se relaciona con orden, canal, fecha y resultado | Cumplimiento verificable de la política de no almacenar datos sensibles de tarjeta | **Alta** — política corporativa y de cumplimiento explícita, no negociable | Tokenización de pagos / registro de intentos de cobro |
| EAC-07 | Consistencia | Compra concurrente de la misma unidad | Alta concurrencia multicanal; módulo de inventario/reservas | Garantiza que una unidad no se compromete a más de un cliente; libera reservas no concluidas a tiempo | No vender dos veces la misma unidad; liberación de reserva en un tiempo acorde a la operación comercial | **Alta** — es la base del modelo omnicanal exigido por Dirección ("no podemos tener silos") | Bloqueo/reserva transaccional de inventario centralizado |
| EAC-08 | Resiliencia | Fallo del servicio de notificaciones | Operación normal; módulo de notificaciones | Una falla en notificaciones no detiene el flujo principal | No detener el flujo principal | **Media** — afecta experiencia del cliente pero no la operación crítica del negocio | Notificaciones desacopladas de forma asíncrona  |
| EAC-09 | Recuperación | Interrupción del servicio | Falla de infraestructura o de un componente crítico; sistema en general | El sistema se recupera y continúa operando sin pérdida de datos | No hay cifra propia en el caso más allá de lo cubierto en EAC-02/EAC-03 | **Media** — se solapa en gran parte con Disponibilidad (EAC-02) y Confiabilidad (EAC-03); se mantiene como fila propia solo para trazabilidad | Mismos mecanismos de EAC-02/EAC-03 (circuit breaker, reintentos, respaldo de datos) |
| EAC-10 | Mantenibilidad | Cambio realizado por el equipo interno | Operación y evolución continua del sistema; toda la arquitectura | El equipo interno mantiene y evoluciona la solución sin dependencia permanente del equipo de entrega | No hay métrica cuantitativa en el caso; se valida mediante un ejercicio de modificación, prueba, diagnóstico y despliegue ejecutado por personal interno después de la capacitación | **Media** — condiciona la elección tecnológica más que el comportamiento en ejecución; se relaciona con los Drivers de Restricción | Stack unificado TypeScript, documentación y pruebas automatizadas, más un plan de capacitación y transferencia para atender la diferencia respecto a Java/.NET indicada en RES-09 |
| EAC-11 | Eficiencia energética | Operación de la infraestructura | Infraestructura on-premises | Minimizar el consumo energético de la infraestructura | Medir utilización y consumo por periodo; mantener apagadas las réplicas no necesarias fuera de los picos y evitar capacidad fija sobredimensionada | **Baja** — mencionado como intención general, sin cifra ni urgencia asociada en el caso | Escalamiento temporal y planificado de réplicas Docker para API y workers, con reducción de capacidad después del pico |
| EAC-12 | Observabilidad | Necesidad de monitoreo constante de sistemas externos (PayKlik, SAT, LogiExpress, POS) | Operación continua, especialmente en picos de demanda | El equipo interno detecta fallas o degradación antes de que impacten al negocio | Monitoreo activo con alertas ante caídas o latencias anómalas de los proveedores | **Media** — preocupación explícita de Carlos Méndez, Gerente de TI, responsable de operar la solución | Monitoreo/observabilidad centralizada de integraciones externas |

## 8. Drivers de restricción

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
| Driver | Decisión o ADR | Componente/mecanismo | Diagrama o vista |
|---|---|---|---|
| RES-01 — ERP-Core no se reemplaza ni modifica | DEC-02 / ADR-002 | Adaptador ERP-Core y Proceso ERP | Componentes y despliegue |
| RES-02 — POS de tiendas no se reemplazan | DEC-02 / ADR-002; DEC-04 / ADR-004 | Adaptador POS | Componentes y despliegue |
| RES-03 — ERP recibe CSV/XML cada 30 minutos | DEC-02 / ADR-002 | Proceso ERP | Componentes y despliegue |
| RES-04 — Contratos vigentes con PayKlik y LogiExpress | DEC-02 / ADR-002; DEC-03 / ADR-003 | Adaptadores PayKlik y LogiExpress | Bloques, componentes y despliegue |
| RES-05 — Facturación electrónica obligatoria con la SAT | DEC-02 / ADR-002; DEC-03 / ADR-003 | Adaptador SAT y Facturación electrónica | Bloques, componentes y despliegue |
| RES-06 — Presupuesto total de USD 150,000 | DEC-01 / ADR-001; DEC-04 / ADR-004; DEC-06 / ADR-006; DEC-07 / ADR-007 | Núcleo modular + PostgreSQL + stack NestJS/Next.js (línea base tecnológica de bajo costo) | Bloques, componentes, despliegue y prototipo |
| RES-07 — Infraestructura posterior ≤ USD 1,200 mensuales | DEC-01 / ADR-001; DEC-04 / ADR-004; DEC-06 / ADR-006; DEC-07 / ADR-007 | Réplicas escalables temporalmente + PostgreSQL (dimensionamiento acotado) | Bloques, componentes, despliegue y prototipo |
| RES-08 — Despliegue on-premises con migración planificada a nube | DEC-06 / ADR-006; DEC-07 / ADR-007 | Contenedores Docker on-premises con ruta a GCP | Bloques, componentes, despliegue y prototipo |
| RES-09 — Stack interno Java/.NET y Docker básico | DEC-01 / ADR-001; DEC-06 / ADR-006; DEC-07 / ADR-007 | Selección de stack NestJS/Next.js sobre Docker | Bloques, componentes, despliegue y prototipo |
| RES-10 — No almacenar tarjeta completa ni CVV | DEC-03 / ADR-003; DEC-05 / ADR-005 | Pagos (tokenización) y Auditoría append-only | Bloques, componentes y despliegue |
| RES-11 — Black Friday no puede trasladarse | DEC-01 / ADR-001; DEC-03 / ADR-003; DEC-06 / ADR-006 | Réplicas horizontales y Orquestador de órdenes | Bloques, componentes y despliegue |
| EAC-01 — Escalabilidad ante demanda hasta 8x | DEC-01 / ADR-001; DEC-06 / ADR-006 | Réplicas stateless de API/núcleo y workers escalables | Bloques, componentes y despliegue |
| EAC-02 — Disponibilidad ante caída de PayKlik | DEC-02 / ADR-002; DEC-03 / ADR-003; DEC-06 / ADR-006 | Adaptador PayKlik (circuit breaker, Outbox) | Bloques, componentes y despliegue |
| EAC-03 — Confiabilidad ante timeout/fallo de LogiExpress u otro externo | DEC-02 / ADR-002; DEC-06 / ADR-006 | Adaptador LogiExpress (reintentos con backoff, Outbox) | Bloques, componentes y despliegue |
| EAC-04 — Rendimiento en consulta de estado de orden | DEC-04 / ADR-004; DEC-05 / ADR-005 | Estado de orden (vista consolidada indexada) | Componentes y despliegue |
| EAC-05 — Auditabilidad, recuperación de evidencia de transacción | DEC-03 / ADR-003; DEC-04 / ADR-004; DEC-05 / ADR-005 | Auditoría append-only (índices por orden/actor/fecha) | Bloques, componentes y despliegue |
| EAC-06 — Seguridad y privacidad de datos sensibles | DEC-03 / ADR-003; DEC-05 / ADR-005 | Pagos (tokenización) y seguridad por diseño en Auditoría | Bloques, componentes y despliegue |
| EAC-07 — Consistencia ante compra concurrente de la misma unidad | DEC-03 / ADR-003; DEC-04 / ADR-004 | Inventario y reservas (transacción atómica en PostgreSQL) | Bloques, componentes y despliegue |
| EAC-08 — Resiliencia ante fallo del servicio de notificaciones | DEC-02 / ADR-002; DEC-05 / ADR-005 | Worker asíncrono (adaptador de notificaciones) | Componentes y despliegue |
| EAC-09 — Recuperación ante interrupción del servicio | DEC-02 / ADR-002; DEC-03 / ADR-003; DEC-04 / ADR-004; DEC-06 / ADR-006 | Transactional Outbox y PostgreSQL con réplica en espera | Bloques, componentes y despliegue |
| EAC-10 — Mantenibilidad por el equipo interno | DEC-01 / ADR-001; DEC-06 / ADR-006; DEC-07 / ADR-007 | Selección de stack NestJS/Next.js (línea base tecnológica) | Bloques, componentes, despliegue y prototipo |
| EAC-11 — Eficiencia energética de la infraestructura | DEC-06 / ADR-006 | Escalamiento temporal de réplicas on-premises | Bloques, componentes y despliegue |
| CAR-01 — Experiencia de compra omnicanal continua | DEC-01 / ADR-001 | API omnicanal e Identidad y cliente | Bloques, componentes y despliegue |
| CAR-02 — Carrito de compras unificado entre canales | DEC-01 / ADR-001 | Carrito omnicanal | Bloques, componentes y despliegue |
| CAR-03 — Verificación y reserva de inventario en tiempo real | DEC-01 / ADR-001; DEC-03 / ADR-003; DEC-04 / ADR-004 | Inventario y reservas | Bloques, componentes y despliegue |
| CAR-04 — Procesamiento de pagos resiliente ante falla del proveedor | DEC-01 / ADR-001; DEC-03 / ADR-003 | Pagos (adaptador PayKlik) | Bloques, componentes y despliegue |
| CAR-05 — Facturación electrónica y sincronización con el ERP-Core | DEC-02 / ADR-002; DEC-03 / ADR-003 | Facturación electrónica (adaptador SAT) y Proceso ERP | Bloques, componentes y despliegue |
| CAR-06 — Trazabilidad y auditoría de operaciones | DEC-02 / ADR-002; DEC-03 / ADR-003; DEC-04 / ADR-004; DEC-05 / ADR-005 | Auditoría append-only; Transactional Outbox y adaptadores externos (registro de intentos e idempotencia) | Bloques, componentes y despliegue |
| CAR-07 — Vista consolidada de inventario multi-ubicación | DEC-04 / ADR-004 | Inventario y reservas | Componentes y despliegue |
| CAR-08 — Gestión flexible de despacho y entrega | DEC-03 / ADR-003 | Logística y postventa | Bloques, componentes y despliegue |
| CAR-09 — Consulta de estado de orden multicanal en tiempo real | DEC-04 / ADR-004; DEC-05 / ADR-005 | Estado de orden | Componentes y despliegue |
| CAR-10 — Notificaciones multicanal desacopladas del flujo principal | DEC-02 / ADR-002; DEC-05 / ADR-005 | Worker asíncrono (adaptador de notificaciones) | Componentes y despliegue |
| CAR-11 — Gestión de devoluciones, cambios y reembolsos | DEC-03 / ADR-003 | Logística y postventa | Bloques, componentes y despliegue |
| CAR-12 — Escalabilidad elástica para eventos de alta demanda | DEC-01 / ADR-001; DEC-06 / ADR-006 | Réplicas stateless y workers escalables | Bloques, componentes y despliegue |

### 9.3 Matriz C — Calidad a validación
| EAC | Mecanismo arquitectónico | Representación en despliegue | Forma de validación |
|---|---|---|---|
| EAC-01 — Escalabilidad (demanda hasta 8x) | Escalamiento horizontal de réplicas stateless y balanceo mediante Nginx | Nodo "Balanceador de Carga" implementado por Nginx y etiquetado «EAC-01 Escalabilidad» dentro del Data Center On-Premises, ubicado antes de las réplicas de la API SGO-Logic | Prueba de carga escalonada (stress test) que incremente el tráfico hasta 8 veces la operación normal sobre el checkout, verificando que Nginx distribuya las solicitudes entre réplicas saludables sin pérdida de órdenes |
| EAC-02 — Disponibilidad ante caída de PayKlik | Timeout, circuit breaker, Transactional Outbox, reintentos idempotentes y estado explícito de pago pendiente o fallido | Nodo "Payment Adapter" etiquetado «EAC-02 Disponibilidad» «circuit breaker» «tokenización, EAC-06», con enlace REST hacia PayKlik anotado «EAC-02, timeout~800ms-5s»; la API conserva la orden y el Outbox registra el trabajo pendiente | Prueba de inyección de fallos simulando la caída o lentitud de PayKlik, verificando que el circuito se abra, que no se duplique el cobro y que cada intento quede auditado |
| EAC-03 — Confiabilidad ante timeout/fallo de LogiExpress | Transactional Outbox, reintentos con backoff, vencimiento e idempotencia | Nodo "Integration Adapter" etiquetado «EAC-03 Confiabilidad» «timeout + retry + idempotencia», con enlaces hacia POS y LogiExpress; el Worker asíncrono lee trabajos persistidos en PostgreSQL y ejecuta los reintentos | Prueba de inyección de fallos simulando la tasa de timeout observada en LogiExpress (1 de cada 50 solicitudes), verificando que los reintentos con backoff eviten la pérdida de datos y terminen en un estado controlado al vencer |
| EAC-04 — Rendimiento en consulta de estado (&lt;5 s) | Vista consolidada indexada de estado de orden | Nodo "Vista consolidada de estado de orden" etiquetado «EAC-04 Rendimiento» «respuesta &lt; 5 s», consultado por la API y respaldado por PostgreSQL | Prueba de carga cronometrada sobre la consulta de estado de orden, midiendo el percentil 95 bajo carga simulada y verificando que se mantenga por debajo de 5 segundos |
| EAC-05 — Auditabilidad (evidencia &lt;1 s) | Bitácora de auditoría inmutable con trazabilidad end-to-end | Nodo "Audit / Log Service" etiquetado «EAC-05 Auditabilidad» dentro del servidor de aplicaciones, que escribe hacia el nodo externo "Log de Auditoría (inmutable)" etiquetado «EAC-05», el cual tiene respaldo periódico hacia el "Servidor de Backup / Recuperación" | Prueba de carga cronometrada sobre la recuperación de evidencia/bitácora de una transacción, verificando que el tiempo de respuesta se mantenga por debajo de 1 segundo |
| EAC-06 — Seguridad y privacidad de datos sensibles | Tokenización de pagos y registro de intentos de cobro | Doble anotación en el diagrama: "API Gateway" etiquetado «TLS / cifrado en tránsito» «EAC-06 Seguridad» en el perímetro, y "Payment Adapter" etiquetado «tokenización, EAC-06» para los datos de pago | Auditoría de almacenamiento (revisión de datos en reposo) verificando que no existan números de tarjeta completos ni CVV almacenados, y que cada intento de cobro quede registrado con orden, canal, fecha y resultado |
| EAC-07 — Consistencia ante compra concurrente | Bloqueo/reserva transaccional centralizada de inventario | Nodo "Inventory Service" etiquetado «EAC-07 Consistencia», conectado al "Order Service" y a la "Base de Datos - Ordenes / Inventario" | Prueba de concurrencia con solicitudes simultáneas de compra sobre la misma unidad de inventario, verificando que solo una reserva se confirme y las demás sean rechazadas |
| EAC-08 — Resiliencia ante fallo de notificaciones | Notificaciones desacopladas y asíncronas del flujo principal mediante Outbox y Worker | Nodo "Notification Adapter" etiquetado «EAC-08 Resiliencia» «async / Outbox», conectado al Worker asíncrono y al proveedor externo mediante el enlace «EAC-08, no bloqueante» | Prueba de inyección de fallos simulando la caída del proveedor de notificaciones, verificando que el flujo principal de la orden continúe sin bloquearse y que el trabajo quede pendiente para reintento |
| EAC-09 — Recuperación ante interrupción del servicio | Mismos mecanismos de disponibilidad y confiabilidad (circuit breaker, reintentos, respaldo de datos) | Nodo "Base de Datos - Ordenes / Inventario" etiquetado «replicada, EAC-09» y nodo "Servidor de Backup / Recuperación" etiquetado «EAC-09 Recuperación» «respaldo periódico + réplica», con flechas de respaldo periódico desde la base de datos y desde el Log de Auditoría; una nota adicional junto a la "Nube Pública" (fuera del despliegue inicial) vincula la futura migración con EAC-01/EAC-09 mediante respaldo externo (disaster recovery) | Mismas pruebas de inyección de fallos usadas en EAC-02 y EAC-03, verificando que el sistema se recupere sin pérdida de datos tras la interrupción |
| EAC-10 — Mantenibilidad por el equipo interno | Stack unificado NestJS/Next.js con TypeScript, estándares, documentación y transferencia de conocimiento | La línea base tecnológica, las imágenes Docker y la documentación del DDA representan el mecanismo; la mantenibilidad se valida como práctica operativa, no como un nodo adicional | Ejercicio de mantenibilidad: personal interno modifica una regla controlada, ejecuta pruebas, diagnostica un fallo simulado y despliega los contenedores usando únicamente la documentación del proyecto |
| EAC-11 — Eficiencia energética | Escalamiento temporal y planificado de réplicas Docker para API y workers | El despliegue muestra réplicas planificadas en el servidor de aplicaciones; la capacidad se reduce después del pico y no se mantiene sobredimensionada permanentemente | Medición de utilización y consumo por periodo, verificando la reducción de réplicas no necesarias fuera de Black Friday y la ausencia de capacidad fija sobredimensionada |

## 10. Vistas arquitectónicas

### 10.1 Diagrama de contexto
![Diagrama de contexto](../diagramas/exportaciones/Contexto/Contexto.png)

### 10.2 Diagrama de componentes

La Figura 10-2 descompone SGO-Logic en componentes de software, responsabilidades e interfaces. Los canales consumen una API común; el núcleo transaccional concentra las reglas del negocio; los trabajos diferibles se conservan en el Transactional Outbox y son ejecutados por trabajadores independientes; y toda comunicación con sistemas externos se realiza mediante adaptadores. La interfaz web comprende tanto la tienda en línea como las vistas operativas protegidas por roles para atención, logística, centros de distribución, tiendas y Finanzas.

![Diagrama de componentes UML de SGO-Logic](../diagramas/exportaciones/componentes/Diagrama%20de%20componentes.png)

**Figura 10-2. Diagrama de componentes UML 2.5.1 de SGO-Logic.** La figura de componente representa una unidad de software; el círculo representa una interfaz ofrecida y el semicírculo una interfaz requerida. La unión de ambos símbolos, `(○`, constituye un conector de ensamblaje y se ubica sobre la conexión entre el componente consumidor y el proveedor. Las flechas discontinuas `«use»` se reservan para dependencias sin una interfaz explícita, mientras que las líneas continuas sin flecha representan asociaciones con sistemas externos o persistencia. El límite `«subsystem»` separa los componentes administrados por SGO-Logic de los canales, plataformas y sistemas externos.

#### Catálogo de componentes

| Grupo | Componente | Responsabilidad e interfaz principal |
|---|---|---|
| Acceso | API omnicanal | Expone `IAPIOmnicanal` mediante REST/OpenAPI y dirige las solicitudes de web, móvil, POS y centro de atención hacia el núcleo. |
| Núcleo transaccional | Identidad y cliente | Reconoce al cliente y conserva su identidad entre canales; proporciona `IClientes`. |
| Núcleo transaccional | Carrito omnicanal | Mantiene la intención de compra compartida entre canales; proporciona `ICarrito`. |
| Núcleo transaccional | Inventario y reservas | Consolida existencias, realiza reservas atómicas y libera unidades vencidas; proporciona `IInventario`. |
| Núcleo transaccional | Orquestador de órdenes | Controla la máquina de estados y coordina inventario, pago, facturación, logística y estado; proporciona `IOrdenes`. |
| Núcleo transaccional | Pagos | Registra intentos, resultados e idempotencia sin almacenar tarjeta completa ni CVV; proporciona `IPagos`. |
| Núcleo transaccional | Facturación electrónica | Genera el XML fiscal y conserva CUI, serie y respuesta de SAT; proporciona `IFacturacionFiscal`. |
| Núcleo transaccional | Logística y postventa | Gestiona preparación, despacho, entrega, cambios, devoluciones y reembolsos; proporciona `ILogistica`. |
| Núcleo transaccional | Estado de orden | Construye la consulta consolidada y solicita notificaciones; proporciona `IEstadoOrden`. |
| Procesamiento asíncrono | Transactional Outbox | Conserva en PostgreSQL eventos y trabajos pendientes dentro de la misma transacción que modifica el negocio. |
| Procesamiento asíncrono | Worker asíncrono | Reclama trabajos del Outbox, ejecuta reintentos con idempotencia y libera reservas expiradas. |
| Procesamiento programado | Proceso ERP | Consolida ventas confirmadas y genera CSV/XML para ERP-Core cada 30 minutos. |
| Servicio transversal | Auditoría append-only | Registra actor, canal, fecha, orden, cambio y resultado sin alterar evidencia anterior. |
| Servicio transversal | OpenTelemetry | Emite métricas, logs y trazas para detectar latencia, timeouts, reintentos y acumulación de trabajos. No sustituye la auditoría funcional. |
| Persistencia | PostgreSQL | Mantiene esquemas por módulo para clientes, carritos, inventario, órdenes, auditoría y Outbox con consistencia fuerte. |

#### Integraciones externas

| Adaptador | Sistema integrado | Contrato representado |
|---|---|---|
| PayKlik | PayKlik | Procesamiento de tarjetas por HTTPS/REST, con timeout, idempotencia y circuit breaker. |
| SAT | SAT | Envío y respuesta del XML fiscal antes de finalizar la orden. |
| LogiExpress | LogiExpress | Generación de guías y recepción de estados de entrega por REST. |
| Notificaciones | Proveedor de SMS, correo y push | Envíos asíncronos cuya falla no detiene el flujo principal. |
| POS | 32 instancias POS | Entrega confiable de eventos mediante Outbox, reintentos e identificadores idempotentes; el ingreso de ventas locales se trata como flujo de sincronización compatible con la interfaz existente. |
| ERP-Core | ERP-Core AS/400 | Entrega de resúmenes de ventas en CSV/XML cada 30 minutos, sin modificar el sistema heredado. |

La interacción con los proveedores utiliza puertos definidos por SGO-Logic y adaptadores que traducen cada contrato externo. De esta manera, los módulos del núcleo no dependen de formatos propios de PayKlik, SAT, LogiExpress, POS o ERP-Core. Las operaciones asíncronas ofrecen entrega de al menos una vez; por ello, cada consumidor aplica idempotencia para impedir cobros, facturas, notificaciones o movimientos duplicados.

### 10.3 Diagrama de despliegue

![Diagrama de despliegue](../diagramas/exportaciones/Despliegue/diagrama-despliegue.svg)

### 10.4 Diagrama de bloques

La Figura 10-4 presenta SGO-Logic como una vista lógica de alto nivel orientada a stakeholders. Los bloques representan responsabilidades arquitectónicas y no tecnologías concretas; el stack seleccionado se documenta en DEC-07 y ADR-007. El núcleo reúne las capacidades transaccionales del negocio, mientras el procesamiento asíncrono atiende trabajos diferibles y reintentos. La persistencia central conserva órdenes, inventario, reservas, auditoría y el Transactional Outbox. Las integraciones externas se aíslan mediante puertos y adaptadores.

> **Notación:** UML 2.5.1 no define un tipo formal denominado “diagrama de bloques”; por ello, el diagrama utiliza una notación complementaria para representar esta vista. La exportación de Draw.io conserva los mismos elementos y relaciones, representa las unidades de software mediante componentes UML y distingue los demás elementos con estereotipos como `<<database>>`, `<<external system>>` y `<<channel>>`, acompañados de una leyenda.

![Diagrama de bloques de SGO-Logic](../diagramas/exportaciones/bloques/Diagrama%20de%20bloques.drawio.png)


**Figura 10-4. Diagrama de bloques de SGO-Logic.** Las flechas continuas representan colaboración interna y acceso transaccional; las flechas punteadas dentro de SGO-Logic representan responsabilidades asíncronas o transversales; las flechas punteadas hacia sistemas externos representan integraciones aisladas sujetas a timeout, reintento e idempotencia. El POS cumple una doble función: es canal de tienda y sistema heredado receptor de eventos.

#### Responsabilidad de cada bloque

| Bloque | Responsabilidad arquitectónica |
|---|---|
| Canales de MegaStore | Iniciar, continuar y consultar compras desde web, aplicación móvil, centro de atención o tienda. El POS también recibe eventos desde SGO-Logic como sistema heredado. |
| Acceso omnicanal | Proporcionar una entrada uniforme a las capacidades de SGO-Logic sin duplicar reglas de negocio en cada canal. |
| Cliente y carrito omnicanal | Reconocer al cliente y conservar su intención de compra al cambiar de canal. |
| Gestión y orquestación de órdenes | Controlar el ciclo completo de la orden, sus estados, cambios de entrega, devoluciones, reembolsos y compensaciones. |
| Inventario y reservas | Consolidar existencias, reservar unidades de forma atómica y liberar reservas vencidas. |
| Pagos y facturación | Registrar intentos de pago y garantizar el envío fiscal XML antes de confirmar la orden. |
| Despacho, seguimiento y devoluciones | Coordinar preparación, entrega, seguimiento, cambios y logística inversa. |
| Integración y conciliación | Traducir contratos y aislar fallas de POS, PayKlik, SAT, LogiExpress, notificaciones y ERP-Core. |
| Procesamiento asíncrono | Ejecutar trabajos diferibles, reintentos, notificaciones y vencimientos sin bloquear el flujo principal. |
| Persistencia central | Ser la fuente de verdad de órdenes e inventario, garantizar reservas consistentes y conservar auditoría y trabajos del Transactional Outbox. |
| Servicios transversales | Aplicar seguridad, correlación, auditoría y observabilidad a todas las capacidades. |

#### Estilos y patrones expresados

| Estilo o patrón | Evidencia en la figura |
|---|---|
| Arquitectura modular evolutiva | Las capacidades de dominio mantienen límites explícitos y pueden extraerse sólo cuando nueva evidencia lo justifique. |
| Monolito modular | Las capacidades principales y operativas se despliegan inicialmente como una unidad, pero conservan responsabilidades y contratos internos. |
| Web-Queue-Worker | El flujo transaccional registra trabajos en el Outbox de la persistencia central y el bloque asíncrono los procesa independientemente. |
| Puertos y adaptadores | Todos los sistemas externos se comunican mediante adaptadores; ninguno accede directamente a las tablas del núcleo. |
| Procesamiento dirigido por eventos | Los cambios confirmados generan trabajos/eventos durables para notificaciones, POS y demás acciones diferibles. |
| Persistencia central con consistencia fuerte | La persistencia central protege las transacciones de órdenes, inventario y reservas, evitando vender dos veces la misma unidad. |


## 11. Justificación de decisiones arquitectónicas

Las decisiones se derivan de los drivers priorizados y no de una lista predeterminada de tecnologías. Cada elección conserva trazabilidad hacia el ADR que registra su contexto completo y hacia las vistas que la representan. La línea base privilegia continuidad, consistencia y mantenibilidad dentro de las restricciones de costo, tiempo y experiencia interna; una alternativa descartada se reconsidera cuando aparece nueva evidencia.

| ID | Decisión y drivers | Alternativas evaluadas | Elección y justificación | Consecuencias y trade-offs | ADR y vistas afectadas |
|---|---|---|---|---|---|
| DEC-01 | Definir el estilo estructural. CAR-01, CAR-02, CAR-03, CAR-04, CAR-12; EAC-01, EAC-10; RES-06, RES-07, RES-09, RES-11. | Monolito por capas; microservicios; arquitectura modular evolutiva con trabajadores. | **Arquitectura modular evolutiva:** el núcleo se despliega inicialmente como monolito modular y los trabajos diferibles se separan en workers. Mantiene simples las transacciones y deja límites que pueden extraerse si las mediciones lo justifican. | Reduce costo y complejidad, pero el núcleo se publica como una unidad y no permite escalar cada módulo por separado. | ADR-001; bloques, componentes y despliegue. |
| DEC-02 | Aislar ERP-Core, POS, PayKlik, SAT, LogiExpress y notificaciones. CAR-05, CAR-06, CAR-10; EAC-02, EAC-03, EAC-08, EAC-09; RES-01 a RES-05. | Llamadas síncronas directas; RabbitMQ desde el inicio; puertos/adaptadores con Outbox y cola PostgreSQL. | **Puertos/adaptadores + Transactional Outbox:** permite conservar trabajos y reintentarlos sin operar un broker adicional. Workers idempotentes procesan la cola durable. | Introduce consistencia eventual y crecimiento del Outbox, pero evita que una caída externa detenga procesos que admiten espera. | ADR-002; componentes y despliegue. |
| DEC-03 | Controlar el ciclo de vida completo de la orden. CAR-03 a CAR-06, CAR-08, CAR-11; EAC-02, EAC-05, EAC-06, EAC-07, EAC-09; RES-04, RES-05, RES-10, RES-11. | Transacción síncrona distribuida; coreografía; orquestación con máquina de estados. | **Orquestación persistida:** el módulo de órdenes gobierna transiciones, reintentos, cambio de entrega, devolución y compensaciones. Una orden pagada no se confirma hasta enviar el XML a SAT. | Aumenta la lógica del orquestador, pero evita estados ambiguos, doble cobro, doble factura, despachos incoherentes y pérdida de relación con la venta original. | ADR-003; bloques, componentes y despliegue. |
| DEC-04 | Proteger inventario y proporcionar consulta consolidada. CAR-03, CAR-06, CAR-07, CAR-09; EAC-04, EAC-05, EAC-07, EAC-09; RES-02, RES-06, RES-07. | Datos distribuidos eventualmente consistentes; bloqueo distribuido; base relacional central. | **PostgreSQL con consistencia fuerte:** reservas atómicas, restricciones e índices garantizan una única venta por unidad. Se utiliza una vista consolidada indexada antes de introducir caché. | PostgreSQL se vuelve crítico y puede sufrir contención; a cambio se evita otro coordinador y la invalidación de caché. | ADR-004; componentes y despliegue. |
| DEC-05 | Garantizar evidencia, privacidad y monitoreo. CAR-06, CAR-09, CAR-10; EAC-04, EAC-05, EAC-06, EAC-08; RES-10. | Logs técnicos como evidencia; auditoría mezclada en cada tabla; bitácora append-only correlacionada. | **Auditoría append-only + seguridad por diseño + OpenTelemetry:** separa evidencia funcional de telemetría técnica, evita almacenar tarjeta completa/CVV y permite monitorear integraciones. | Consume almacenamiento y exige controles de retención y enmascaramiento; a cambio permite reconstrucción e investigación confiable. | ADR-005; componentes y despliegue. |
| DEC-06 | Cumplir despliegue on-premises, demanda 8x, recuperación, costo y evolución a nube. CAR-12; EAC-01, EAC-02, EAC-03, EAC-09, EAC-10, EAC-11; RES-06 a RES-09, RES-11. | Instalación directa; Kubernetes inicial; Docker on-premises con reverse proxy/balanceador. | **Contenedores Docker on-premises, Nginx y ruta a GCP:** Nginx termina TLS y distribuye tráfico entre réplicas stateless de la API; los workers escalan por separado y PostgreSQL utiliza réplica en espera. Posteriormente se emplean Cloud Run, Cloud SQL y Pub/Sub cuando el costo y la escala lo justifican. | La operación inicial requiere escalamiento planificado y redundancia del punto de entrada; a cambio evita Kubernetes y conserva portabilidad de las imágenes. | ADR-006; despliegue, componentes y bloques. |
| DEC-07 | Elegir un stack productivo y transferible al equipo interno. EAC-10; RES-06, RES-07, RES-08, RES-09. | Java/Spring Boot; .NET/ASP.NET Core; TypeScript con NestJS/Next.js; varios backends por módulo. | **NestJS + TypeScript para API y workers; Next.js + TypeScript para la interfaz web.** Unifica el lenguaje y las herramientas, aprovecha la experiencia del equipo de entrega y mantiene desacoplado el frontend mediante REST/OpenAPI. La diferencia respecto a Java/.NET se acepta con capacitación y transferencia verificable. | Reduce cambios de contexto y diversidad de runtimes, pero introduce una curva de adopción para el equipo interno de MegaStore. Se acepta ese costo a cambio de productividad inicial y uniformidad, sin crear dependencia permanente. | ADR-007; componentes, despliegue y prototipo. |

### 11.1 Línea base tecnológica

Esta selección concreta las decisiones sin convertir cada biblioteca en una restricción arquitectónica. Las versiones exactas corresponden a ediciones LTS con soporte vigente al momento de la implementación.

| Área | Tecnología seleccionada | Alcance y motivo |
|---|---|---|
| API y núcleo modular | Node.js LTS + NestJS + TypeScript | Implementa módulos de cliente, carrito, órdenes, inventario, pagos, facturación y logística con una estructura modular uniforme y conocida por el equipo de entrega. |
| Trabajadores asíncronos | Node.js LTS + NestJS + TypeScript, reutilizando módulos y contratos del núcleo | Procesa Outbox, reintentos, notificaciones, sincronización POS, expiración de reservas y generación ERP sin incorporar otro lenguaje o framework. |
| Interfaz web | Next.js + TypeScript | Implementa la experiencia web y el portal operativo como cliente independiente de la API. No contiene reglas transaccionales ni accede directamente a PostgreSQL. |
| Contratos síncronos | REST/JSON documentado con OpenAPI | Proporciona contratos versionados para web, móvil, centro de atención e integraciones que admiten HTTP. |
| Intercambio heredado y fiscal | CSV/XML para ERP-Core y XML para SAT | Respeta los formatos impuestos por los sistemas y la normativa existente. |
| Persistencia | PostgreSQL | Mantiene órdenes, inventario, reservas, auditoría y Outbox con transacciones, restricciones e índices. |
| Procesamiento durable inicial | Transactional Outbox y cola de trabajos en PostgreSQL | Evita RabbitMQ en la Fase 1 y garantiza que el cambio de negocio y el trabajo pendiente se confirmen juntos. |
| Resiliencia | Timeouts, circuit breaker, backoff e idempotencia implementados en los adaptadores | Limita la propagación de fallas de PayKlik, SAT, LogiExpress, ERP y POS. No requiere service mesh. |
| Observabilidad | OpenTelemetry y plataforma central mínima | Estandariza métricas, logs y trazas sin imponer una suite pesada de productos. |
| Empaquetado inicial | Docker | Produce imágenes portables para API, frontend, workers y proceso ERP. |
| Entrada y balanceo on-premises | Nginx | Funciona como reverse proxy, termina TLS, enruta el frontend y `/api`, y distribuye solicitudes entre las réplicas stateless de SGO-Logic. Docker crea las réplicas de forma planificada; Nginx no realiza autoescalamiento. |
| Plataforma futura | Google Cloud Platform | Artifact Registry, Cloud Run, Cloud Run Jobs/Worker Pool, Cloud Scheduler, Cloud SQL, Pub/Sub, Secret Manager, Cloud Storage y Cloud Logging/Monitoring según ADR-006. |

No se seleccionan inicialmente Kubernetes, RabbitMQ, Redis, ESB, service mesh, motor externo de workflows ni bases separadas por módulo. Tampoco se prescribe un ORM, una biblioteca de interfaz o una herramienta CI/CD concreta porque esas elecciones no alteran todavía los drivers ni las estructuras arquitectónicas de esta fase.

### 11.2 Riesgos arquitectónicos

| ID | Riesgo | Evidencia | Probabilidad | Impacto | Mitigación | Riesgo residual | ADR/diagrama relacionado |
|---|---|---|---|---|---|---|---|
| R-01 | La infraestructura no soporta el pico de Black Friday. | Demanda prevista de hasta 8 veces la normal y fecha comercial inamovible. | **Alta:** el pico está confirmado. | Interrupción de ventas e ingresos. | API stateless, réplicas horizontales, workers escalables, prueba de carga 8x y reserva previa de capacidad. | El límite físico on-premises puede agotarse si la estimación es menor que la demanda real. | ADR-001, ADR-006; despliegue y bloques. |
| R-02 | PayKlik, SAT o LogiExpress presenta indisponibilidad o timeout. | El caso exige conservar la orden, reintentar integraciones y no detener notificaciones. | **Alta:** son dependencias remotas fuera del control de MegaStore. | Órdenes pendientes, retrasos fiscales o logísticos. | Adaptadores, timeouts, circuit breaker, Outbox, backoff, idempotencia y estados pendientes explícitos. | Una interrupción prolongada mantiene trabajo acumulado y exige intervención operativa. | ADR-002, ADR-003; componentes y despliegue. |
| R-03 | Dos canales venden o reservan la misma unidad. | Inventario fragmentado entre 32 tiendas y 2 centros. | **Alta:** existen actualizaciones concurrentes y tardías. | Venta incumplida, devolución y daño reputacional. | Transacción atómica, actualización condicional, restricción única y vencimiento de reservas. | Eventos POS tardíos pueden requerir conciliación manual. | ADR-004; componentes. |
| R-04 | Un reintento genera doble cobro, factura o despacho. | Pago, SAT y logística requieren reintentos ante fallas. | **Media:** depende de una falla en un punto específico, pero es posible. | Pérdida financiera, incumplimiento fiscal y afectación al cliente. | Claves de idempotencia, restricciones únicas, máquina de estados y correlación por transacción. | Un proveedor que no respete idempotencia requiere conciliación y compensación. | ADR-002, ADR-003, ADR-005; componentes. |
| R-05 | PostgreSQL se convierte en punto único de falla o cuello de botella. | Órdenes, inventario, auditoría y Outbox comparten la fuente central. | **Media:** el diseño concentra persistencia, aunque permite dimensionamiento. | Caída general o aumento de latencia. | Réplica en espera, respaldos probados, índices, transacciones breves, monitoreo y planificación de capacidad. | La conmutación inicial puede requerir intervención y producir una ventana corta de indisponibilidad. | ADR-004, ADR-006; despliegue. |
| R-06 | El Outbox acumula trabajos más rápido de lo que los workers procesan. | Notificaciones, ERP, POS, reintentos y reservas comparten procesamiento durable. | **Media:** aumenta durante fallas externas y picos. | Retrasos, crecimiento de almacenamiento y presión sobre PostgreSQL. | Índices, lotes, `SKIP LOCKED`, escalamiento de workers, retención, alertas de antigüedad y estado `DEAD`. | Una caída externa prolongada seguirá generando backlog hasta aplicar límites operativos. | ADR-002, ADR-006; despliegue. |
| R-07 | Los formatos o ritmos de ERP-Core y POS producen datos inconsistentes. | ERP sólo recibe CSV/XML cada 30 minutos y los POS no se reemplazan. | **Alta:** la integración heredada es obligatoria y no inmediata. | Conciliaciones tardías y diferencias de inventario/ventas. | Adaptadores anticorrupción, validación de esquema, número de lote, checksum, reintento y conciliación auditable. | La consistencia con ERP seguirá siendo eventual por la ventana obligatoria de 30 minutos. | ADR-002, ADR-005; contexto, componentes y despliegue. |
| R-08 | Se filtran datos personales o de pago. | Normativa de protección de datos y prohibición de almacenar tarjeta completa/CVV. | **Media:** existen múltiples canales e integraciones. | Sanción, fraude y pérdida de confianza. | Tokenización en PayKlik, TLS, mínimo privilegio, secretos externos, enmascaramiento y bitácora sin datos prohibidos. | Tokens, datos personales y evidencias continúan siendo información sensible que debe protegerse. | ADR-005; componentes y despliegue. |
| R-09 | La auditoría no responde en menos de un segundo o puede alterarse. | Finanzas requiere reconstrucción confiable y consulta de evidencia menor a un segundo. | **Media:** el volumen crece continuamente. | Incapacidad de investigar o demostrar cumplimiento. | Bitácora append-only, permisos sólo de inserción, índices por orden/transacción/actor/fecha, particionamiento y respaldo. | Consultas históricas extensas pueden requerir archivado y capacidad adicional. | ADR-004, ADR-005; componentes. |
| R-10 | El equipo interno no logra mantener el stack TypeScript seleccionado. | El caso declara experiencia interna principal en Java/.NET y Docker básico, mientras que la solución utiliza NestJS y Next.js. | **Media:** existe una brecha explícita, aunque el equipo de entrega domina el stack y puede realizar transferencia. | Dependencia externa, errores operativos y retrasos en cambios o recuperación. | Capacitación en TypeScript/Node.js/NestJS, estándares modulares, OpenAPI, pruebas automatizadas, manuales operativos, sesiones prácticas y ejercicio final de modificación, diagnóstico y despliegue por el equipo interno. | Permanece aprendizaje de PostgreSQL HA, observabilidad y servicios GCP; si el ejercicio de transferencia falla, la adopción debe extenderse antes del traspaso operativo. | ADR-001, ADR-006, ADR-007; componentes y despliegue. |
| R-11 | El costo operativo supera USD 1,200 mensuales. | Límite explícito sin aprobación adicional. | **Media:** réplicas, almacenamiento y telemetría consumen capacidad. | Rechazo financiero o reducción forzada de disponibilidad. | Software abierto, escalamiento temporal, retención diferenciada, medición de consumo y revisión de costo antes de migrar servicios a GCP. | Una demanda sostenida superior a la prevista requerirá aprobación y redimensionamiento. | ADR-001, ADR-005, ADR-006; despliegue. |
| R-12 | Las imágenes son portables, pero la aplicación conserva dependencias locales que bloquean GCP. | El despliegue inicia on-premises y debe permitir migración planificada. | **Media:** configuración, archivos y secretos suelen acoplarse al host. | Retrabajo, demora y costo de migración. | Procesos stateless, configuración/secretos externos, almacenamiento abstraído, contratos de mensajería y pruebas de las imágenes fuera del host original. | La migración de datos y el cambio operativo seguirán necesitando una ventana y un plan de transición. | ADR-006, ADR-007; despliegue. |

## 12. Registros de decisiones arquitectónicas — ADR

Los siguientes ADR registran las decisiones arquitectónicas iniciales adoptadas para SGO-Logic. Su estado es **Aceptado** dentro de la línea base de la Fase 1. Si nueva evidencia obliga a cambiar una decisión, el ADR afectado no se elimina: se marca como reemplazado y se crea un nuevo registro que conserve la trazabilidad.

| ADR | Decisión resumida |
|---|---|
| ADR-001 | Arquitectura modular evolutiva: núcleo transaccional modular y trabajadores asíncronos. |
| ADR-002 | Integraciones aisladas mediante puertos/adaptadores y una cola durable basada en PostgreSQL Outbox, sin broker inicial. |
| ADR-003 | Ciclo de la orden controlado por una máquina de estados orquestada. |
| ADR-004 | Inventario y órdenes persistidos en una fuente relacional central con consistencia fuerte. |
| ADR-005 | Auditoría append-only, seguridad por diseño y observabilidad transversal. |
| ADR-006 | Despliegue inicial en contenedores Docker on-premises, con Nginx como reverse proxy/balanceador y escalamiento horizontal planificado. |
| ADR-007 | Stack TypeScript unificado con NestJS para el núcleo y los workers, y Next.js para la interfaz web. |

### ADR-001 — Adoptar una arquitectura modular evolutiva con trabajadores asíncronos

| Campo | Contenido |
|---|---|
| Estado | **Aceptado** |
| Contexto y evidencia | SGO-Logic debe coordinar un flujo transaccional estrechamente relacionado —cliente, carrito, inventario, orden, pago y facturación—, soportar una demanda de hasta 8 veces la normal y mantenerse dentro de USD 150,000 y USD 1,200 mensuales de infraestructura. El equipo domina principalmente Java, .NET y Docker básico, por lo que una plataforma distribuida compleja elevaría el costo operativo y el riesgo de entrega antes de Black Friday. |
| Drivers relacionados | CAR-01, CAR-02, CAR-03, CAR-04, CAR-12; EAC-01, EAC-10; RES-06, RES-07, RES-08, RES-09, RES-11. |
| Alternativas consideradas | **Monolito por capas:** menor costo inicial, pero facilita acoplamiento y límites difusos. **Microservicios:** permite despliegue y escalamiento independiente, pero exige mayor madurez en operación distribuida, observabilidad, seguridad y consistencia. **Arquitectura modular evolutiva con trabajadores asíncronos:** conserva transacciones simples en el núcleo, define límites extraíbles y separa los procesos lentos o tolerantes a demora. |
| Decisión | La solución adopta una **arquitectura modular evolutiva** cuyo núcleo transaccional se despliega inicialmente como un monolito modular, con módulos de dominio y contratos internos explícitos. El proceso HTTP es stateless y admite múltiples réplicas. La sincronización con ERP/POS, notificaciones, reintentos y demás trabajos diferibles se ejecuta mediante uno o más **trabajadores asíncronos** desplegables y escalables independientemente. La arquitectura no permite acceso directo entre tablas de módulos como mecanismo de integración; la colaboración se realiza mediante servicios de aplicación, contratos internos y eventos. Un módulo se extrae como servicio independiente únicamente cuando las mediciones de carga, disponibilidad o ritmo de cambios lo justifican. |
| Consecuencias positivas | Reduce costo y complejidad operacional; facilita transacciones consistentes; limita la cantidad de procesos desplegables; permite entregar primero pagos y facturación; conserva límites que posteriormente permiten extraer módulos críticos. |
| Consecuencias negativas | El núcleo se despliega como una unidad; un cambio puede requerir publicar nuevamente toda la aplicación; el escalamiento fino por módulo es limitado y la base de datos central puede convertirse en cuello de botella. |
| Trade-offs | Se sacrifica independencia total de despliegue a cambio de simplicidad, costo controlado y menor riesgo operativo. Los trabajadores separan la carga asíncrona sin asumir desde el inicio el costo completo de microservicios. |
| Riesgos y mitigación | **Riesgo:** degradación del núcleo en Black Friday. **Mitigación:** proceso stateless, réplicas horizontales, pruebas a 8x, límites de módulos e índices de datos. **Riesgo:** evolución hacia un monolito acoplado. **Mitigación:** prohibir dependencias cíclicas y revisar contratos entre módulos. |
| Componentes y vistas afectadas | Acceso omnicanal, identidad/cliente, carrito, órdenes, inventario, pagos, facturación, logística y trabajadores asíncronos; diagramas de bloques, componentes y despliegue. |

### ADR-002 — Integrar sistemas externos mediante adaptadores y una cola durable en PostgreSQL

| Campo | Contenido |
|---|---|
| Estado | **Aceptado** |
| Contexto y evidencia | ERP-Core y los POS no pueden reemplazarse ni modificarse. ERP-Core sólo procesa CSV/XML cada 30 minutos. PayKlik y LogiExpress mantienen contratos vigentes y presentan latencia, indisponibilidad o timeouts. Las notificaciones no deben detener la orden. Acoplar el núcleo directamente a cada protocolo trasladaría esas fallas al negocio. |
| Drivers relacionados | CAR-05, CAR-06, CAR-10; EAC-02, EAC-03, EAC-08, EAC-09; RES-01, RES-02, RES-03, RES-04, RES-05. |
| Alternativas consideradas | **Integración directa síncrona:** sencilla, pero acopla disponibilidad y formatos externos al núcleo. **RabbitMQ desde la Fase 1:** ofrece enrutamiento y consumo distribuido, pero agrega infraestructura y conocimiento operativo que todavía no exige el volumen demostrado. **Puertos/adaptadores con Transactional Outbox y cola de trabajos en PostgreSQL:** desacopla los procesos diferibles utilizando la base ya requerida y conserva una ruta de evolución hacia un broker administrado. |
| Decisión | La solución aplica **puertos y adaptadores** para PayKlik, SAT, LogiExpress, POS, ERP-Core y notificaciones. La Fase 1 no instala un broker. La misma transacción que modifica una orden, reserva o pago inserta el evento/trabajo correspondiente en un **Transactional Outbox de PostgreSQL**. Los trabajadores reclaman registros pendientes de forma concurrente y segura, los procesan fuera de la transacción de reclamación y registran `DONE`, `RETRY` o `DEAD` con número de intentos y próximo intento. Cada operación externa es idempotente. Los adaptadores aplican timeout explícito, circuit breaker y reintentos limitados con backoff; los trabajos agotados quedan disponibles para inspección y reproceso. ERP-Core recibe lotes CSV/XML cada 30 minutos y los POS no tienen acceso directo a la base central. La publicación y el consumo permanecen detrás de contratos internos que permiten usar Pub/Sub en GCP sin modificar la lógica de negocio. |
| Consecuencias positivas | Las fallas externas no bloquean innecesariamente el núcleo; se conservan mensajes durante interrupciones; cada proveedor queda aislado; las integraciones pueden probarse o sustituirse sin modificar la lógica de negocio. |
| Consecuencias negativas | El Outbox aumenta el volumen y la actividad de PostgreSQL; la cola basada en tablas ofrece menos capacidades de enrutamiento que un broker; los reintentos pueden duplicar operaciones si un trabajador no respeta la idempotencia; se requieren políticas de retención, limpieza y reproceso. |
| Trade-offs | Se acepta consistencia eventual en notificaciones, ERP, POS y actualizaciones externas a cambio de resiliencia. Pago y facturación mantienen reglas de finalización más estrictas definidas en ADR-003. |
| Riesgos y mitigación | **Riesgo:** tormenta de reintentos. **Mitigación:** backoff, límite de intentos, circuit breaker y estado `DEAD`. **Riesgo:** pérdida o duplicación. **Mitigación:** transacción Outbox, claves de idempotencia, restricciones únicas y correlación por orden/transacción. **Riesgo:** contención o crecimiento de la tabla. **Mitigación:** índices por estado/próximo intento, procesamiento por lotes, bloqueo con `FOR UPDATE SKIP LOCKED`, archivado y métricas de antigüedad/profundidad. |
| Componentes y vistas afectadas | Adaptadores externos, repositorio Outbox/cola de trabajos, trabajadores, sincronizador ERP, notificaciones y adaptador POS; componentes y despliegue. |

### ADR-003 — Orquestar el ciclo de la orden mediante una máquina de estados

| Campo | Contenido |
|---|---|
| Estado | **Aceptado** |
| Contexto y evidencia | La orden debe conservarse cuando PayKlik no responda, todos los intentos de pago deben auditarse y el XML fiscal debe enviarse a la SAT antes de finalizar la orden. Cambiar de canal, usar transferencia o billetera y reintentar servicios externos no debe producir cobros, facturas ni pedidos duplicados. |
| Drivers relacionados | CAR-03, CAR-04, CAR-05, CAR-06, CAR-08, CAR-11; EAC-02, EAC-05, EAC-06, EAC-07, EAC-09; RES-04, RES-05, RES-10, RES-11. |
| Alternativas consideradas | **Transacción síncrona única:** simple conceptualmente, pero no puede abarcar proveedores remotos y frágiles. **Coreografía de eventos:** desacopla participantes, pero dificulta conocer quién controla el flujo y reconstruir fallas. **Orquestación con máquina de estados:** centraliza reglas de transición, compensación y evidencia. |
| Decisión | El módulo de órdenes será el **orquestador** y persistirá una máquina de estados explícita: Borrador, Inventario reservado, Pendiente de pago, Pagada, Pendiente fiscal, Confirmada, En preparación, En tránsito, Entregada, Cancelada y Reembolsada. Una caída de PayKlik conserva la orden en Pendiente de pago y permite reintentar o elegir transferencia/billetera; nunca cambia el medio sin autorización del cliente. Una orden pagada sólo pasa a Confirmada cuando el XML fiscal se haya generado y enviado a la SAT. Si SAT no está disponible, permanece en Pendiente fiscal y se reintenta sin perder el pago ni generar otra factura. Cada comando usa una clave de idempotencia y cada transición produce evidencia auditable. |
| Consecuencias positivas | Evita estados ambiguos, pérdida de órdenes y duplicación; hace visible la responsabilidad sobre pagos y facturación; simplifica consulta, soporte y auditoría; permite retomar el flujo desde otro canal. |
| Consecuencias negativas | La máquina de estados y las compensaciones elevan la complejidad del módulo de órdenes; una transición mal diseñada puede detener casos legítimos; se deben mantener reservas mientras se resuelven ciertos fallos. |
| Trade-offs | Se privilegia control y trazabilidad sobre una coreografía totalmente desacoplada. Se conserva la intención de compra, pero las reservas tienen vencimiento y no retienen inventario indefinidamente. |
| Riesgos y mitigación | **Riesgo:** pago aprobado con factura pendiente. **Mitigación:** estado Pendiente fiscal, reintento idempotente y alerta operativa. **Riesgo:** reserva retenida demasiado tiempo. **Mitigación:** vencimiento configurable y liberación/compensación auditada. **Riesgo:** doble cobro o factura. **Mitigación:** claves idempotentes y restricciones únicas. |
| Componentes y vistas afectadas | Orquestador de órdenes, pagos, facturación SAT, inventario/reservas, auditoría, consulta de estado y devoluciones; bloques, componentes y despliegue. |

### ADR-004 — Mantener órdenes e inventario en una fuente relacional con consistencia fuerte

| Campo | Contenido |
|---|---|
| Estado | **Aceptado** |
| Contexto y evidencia | MegaStore necesita una vista central de 32 tiendas y 2 centros de distribución, impedir que dos clientes comprometan la misma unidad y liberar reservas no concluidas. A la vez, la consulta consolidada de una orden debe responder en menos de 5 segundos y su evidencia en menos de 1 segundo. |
| Drivers relacionados | CAR-03, CAR-06, CAR-07, CAR-09; EAC-04, EAC-05, EAC-07, EAC-09; RES-02, RES-06, RES-07. |
| Alternativas consideradas | **Datos distribuidos con consistencia eventual:** escala por dominio, pero complica la reserva de una misma unidad. **Bloqueo distribuido externo:** coordina nodos, pero incorpora otro punto crítico. **Base relacional central con operaciones atómicas:** proporciona restricciones, transacciones e índices con menor complejidad. |
| Decisión | **PostgreSQL** funciona como fuente de verdad de clientes, carritos, órdenes, inventario, reservas y Outbox, con esquemas y propiedad de datos separados por módulo. La reserva se realiza mediante una transacción atómica y actualización condicional de existencias/versiones; una restricción impide confirmar dos reservas sobre la misma unidad. Las reservas incluyen vencimiento y un trabajador libera las expiradas. Los eventos tardíos de POS se concilian, pero nunca omiten la validación central al confirmar una venta omnicanal. Las consultas utilizan una vista consolidada indexada del estado de la orden; la caché sólo se incorpora cuando las pruebas demuestran que los índices no cumplen los 5 segundos. |
| Consecuencias positivas | Proporciona consistencia fuerte, integridad referencial, consultas auditables y operación conocida; evita introducir un coordinador distribuido; facilita recuperación y respaldo. |
| Consecuencias negativas | PostgreSQL se convierte en recurso crítico; escritura y almacenamiento se concentran; la separación por esquemas no equivale a independencia física; requiere controlar el crecimiento de auditoría y Outbox. |
| Trade-offs | Se prioriza integridad y simplicidad sobre escalamiento independiente de cada almacén. La caché no se adopta inicialmente para evitar invalidación y datos obsoletos sin evidencia de necesidad. |
| Riesgos y mitigación | **Riesgo:** contención en inventario durante picos. **Mitigación:** transacciones breves, índices, actualización condicional y pruebas concurrentes. **Riesgo:** punto único de falla. **Mitigación:** réplica en espera, respaldos y recuperación definidos en ADR-006. |
| Componentes y vistas afectadas | Repositorio PostgreSQL, inventario/reservas, órdenes, consulta de estado, Outbox y trabajador de expiración; componentes y despliegue. |

### ADR-005 — Implementar auditoría append-only, seguridad por diseño y observabilidad transversal

| Campo | Contenido |
|---|---|
| Estado | **Aceptado** |
| Contexto y evidencia | Finanzas debe reconstruir quién ejecutó cada operación, cuándo ocurrió y qué cambió, y recuperar evidencia en menos de un segundo. No se pueden almacenar números completos de tarjeta ni CVV. TI exige monitoreo constante de sistemas externos y las fallas de notificaciones no deben ocultar el estado real de la orden. |
| Drivers relacionados | CAR-06, CAR-09, CAR-10; EAC-04, EAC-05, EAC-06, EAC-08; RES-10; preocupación de STK-01 sobre monitoreo externo. |
| Alternativas consideradas | **Logs técnicos como auditoría:** baratos, pero mutables y difíciles de consultar por transacción. **Auditoría en cada tabla:** conserva cambios, pero mezcla responsabilidades. **Bitácora append-only correlacionada:** separa evidencia funcional de logs técnicos y permite índices específicos. Para observabilidad se consideró monitoreo propietario por proveedor frente a instrumentación estándar centralizada. |
| Decisión | Cada operación significativa se registra en una **bitácora append-only** con actor, canal, fecha, orden, transacción, estado anterior/nuevo, resultado y correlation ID. La aplicación sólo inserta; las correcciones se registran como nuevos eventos. La bitácora se indexa por orden, transacción, actor y fecha. Todas las solicitudes propagan correlation ID y emiten métricas, logs estructurados y trazas mediante instrumentación compatible con **OpenTelemetry** hacia una plataforma central on-premises. Las integraciones exponen latencia, timeout, reintentos, circuit breaker y tamaño de colas. La solución utiliza TLS, control de acceso por rol y gestión externa de secretos; PayKlik maneja los datos completos de tarjeta y SGO-Logic conserva únicamente token/referencia y resultado, nunca CVV. |
| Consecuencias positivas | Cumple trazabilidad fiscal, acelera investigación de incidentes, permite detectar proveedores degradados y evita almacenar datos prohibidos; el estándar de telemetría reduce acoplamiento a una herramienta. |
| Consecuencias negativas | Aumenta volumen de almacenamiento y tráfico de telemetría; se deben proteger los propios registros; una instrumentación excesiva puede afectar rendimiento o exponer datos personales. |
| Trade-offs | Se acepta almacenamiento adicional a cambio de evidencia completa. La retención, particionamiento y nivel de detalle se ajustarán para cumplir costo y rendimiento sin eliminar trazabilidad exigida. |
| Riesgos y mitigación | **Riesgo:** alteración o borrado de evidencia. **Mitigación:** permisos append-only, respaldo y alertas de integridad. **Riesgo:** datos sensibles en logs. **Mitigación:** enmascaramiento, listas permitidas de campos y pruebas de seguridad. **Riesgo:** costo de telemetría. **Mitigación:** retención diferenciada y muestreo sólo para trazas técnicas, nunca para auditoría funcional. |
| Componentes y vistas afectadas | Auditoría, identidad/acceso, pagos, observabilidad, todos los adaptadores y repositorio de evidencia; componentes y despliegue. |

### ADR-006 — Desplegar contenedores portables on-premises con escalamiento horizontal

| Campo | Contenido |
|---|---|
| Estado | **Aceptado** |
| Contexto y evidencia | El despliegue inicial debe ser on-premises, permitir migración planificada a nube, soportar hasta 8 veces la demanda normal, recuperarse de fallas y mantenerse dentro del costo operativo aprobado. El equipo tiene conocimientos básicos de Docker, pero no se declara experiencia operando Kubernetes. También se desea minimizar consumo energético. |
| Drivers relacionados | CAR-12; EAC-01, EAC-02, EAC-03, EAC-09, EAC-10, EAC-11; RES-06, RES-07, RES-08, RES-09, RES-11. |
| Alternativas consideradas | **Instalación directa en máquinas virtuales:** conocida, pero menos portable y reproducible. **Kubernetes desde el inicio:** ofrece orquestación y autoescalamiento, pero aumenta costo y curva operativa. **Docker con Nginx:** mantiene contenedores portables, permite crear réplicas de forma planificada y utiliza un reverse proxy liviano para TLS, enrutamiento y balanceo, con menor complejidad inicial. |
| Decisión | La API/núcleo, la interfaz Next.js, los trabajadores y el proceso programado de integración ERP se empaquetan en **contenedores Docker** configurados externamente. **Nginx** funciona como punto de entrada on-premises: termina TLS, enruta la interfaz y `/api`, y distribuye solicitudes entre al menos dos réplicas stateless de la API. Docker Compose crea o reduce las réplicas de API y workers de forma manual y planificada; Nginx balancea las réplicas existentes, pero no las crea ni realiza autoescalamiento. Los workers escalan independientemente según la profundidad y antigüedad del Outbox. PostgreSQL utiliza réplica en espera, respaldos automáticos y pruebas periódicas de restauración; no se replica mediante `docker compose --scale`. La capacidad aumenta temporalmente para Black Friday y se reduce después del pico. La Fase 1 no adopta Kubernetes ni RabbitMQ. En el escenario objetivo de **Google Cloud Platform**, las mismas imágenes se almacenan en Artifact Registry; Cloud Run Services ejecuta la API y los consumidores activados por eventos; un Cloud Run Worker Pool ejecuta el publicador continuo del Outbox; Cloud Run Jobs y Cloud Scheduler ejecutan el lote ERP; Cloud SQL for PostgreSQL aloja los datos y el Outbox; Pub/Sub distribuye eventos; Secret Manager custodia secretos; Cloud Storage almacena archivos de intercambio y exportaciones de respaldo cuando corresponde; y Cloud Logging/Monitoring recibe la telemetría. El Outbox se conserva en GCP para garantizar atomicidad antes de publicar a Pub/Sub. Estos servicios pertenecen al escenario de migración condicionado por escala y costo, no al despliegue on-premises inicial. |
| Consecuencias positivas | Satisface el despliegue on-premises, centraliza TLS y enrutamiento, distribuye carga entre réplicas, reduce diferencias entre ambientes y define una ruta concreta hacia GCP sin reescribir los módulos; evita introducir Kubernetes y un broker autogestionado antes de que el equipo pueda operarlos. |
| Consecuencias negativas | El escalamiento y la recuperación requieren procedimientos operativos; Nginx se convierte en un punto de entrada crítico si existe una sola instancia; las réplicas y respaldos consumen infraestructura; Docker y Nginx por sí solos no proporcionan alta disponibilidad entre servidores físicos. |
| Trade-offs | Se elige una plataforma más simple y económica ahora, aceptando automatización limitada. La portabilidad de imágenes y la externalización de estado preservan la evolución futura. El escalamiento temporal y el apagado de réplicas no necesarias reducen costo y consumo energético. |
| Riesgos y mitigación | **Riesgo:** capacidad insuficiente en Black Friday. **Mitigación:** prueba 8x, reserva de capacidad y ensayo de escalamiento antes del evento. **Riesgo:** caída de la única instancia Nginx. **Mitigación:** dos instancias Nginx detrás de una IP virtual o del balanceador existente de MegaStore; health checks y procedimiento de conmutación probado. **Riesgo:** falla del nodo de datos. **Mitigación:** réplica, persistencia durable, respaldo y procedimiento probado. **Riesgo:** saturación del Outbox. **Mitigación:** escalamiento de trabajadores, índices, lotes, alertas y política de retención. **Riesgo:** migración falsa por dependencias locales. **Mitigación:** configuración externa, almacenamiento abstraído, contratos de mensajería y prohibición de rutas/servicios exclusivos del host. |
| Componentes y vistas afectadas | Nginx, réplicas de API/núcleo, interfaz Next.js, trabajadores, proceso ERP programado, PostgreSQL primario/réplica, Outbox, almacenamiento de respaldos y plataforma de observabilidad; en GCP: Artifact Registry, Cloud Run Services/Worker Pool/Jobs, Cloud Scheduler, Cloud SQL, Pub/Sub, Secret Manager, Cloud Storage y Cloud Logging/Monitoring; despliegue, componentes y bloques. |

### ADR-007 — Adoptar un stack TypeScript con NestJS y Next.js

| Campo | Contenido |
|---|---|
| Estado | **Aceptado** |
| Contexto y evidencia | El equipo interno de MegaStore debe mantener la solución y posee experiencia principalmente en Java y .NET, además de conocimientos básicos de Docker. El equipo responsable de la entrega posee experiencia en NestJS, Next.js y TypeScript. La solución necesita una API omnicanal, trabajadores asíncronos y una interfaz web desacoplada. Adoptar una tecnología diferente de Java/.NET exige controlar capacitación, transferencia, operación y costo; utilizar varios stacks en el backend duplicaría herramientas y conocimiento sin un driver que lo justifique. |
| Drivers relacionados | EAC-10; RES-06, RES-07, RES-08, RES-09; STK-01 y STK-10. |
| Alternativas consideradas | **Java LTS con Spring Boot:** se alinea directamente con la experiencia interna y ofrece un ecosistema empresarial maduro, pero obliga al equipo de entrega a trabajar con un stack distinto del que domina y mantiene dos lenguajes junto al frontend. **.NET con ASP.NET Core:** también se alinea con la experiencia interna, pero presenta la misma separación de lenguaje respecto a Next.js. **NestJS y Next.js con TypeScript:** unifica lenguaje, herramientas, validación y conocimiento del equipo de entrega, aunque requiere adopción formal por parte del equipo interno. **Varios backends por módulo:** permite elegir tecnología por caso, pero multiplica operación, capacitación e imágenes sin evidencia que lo justifique. |
| Decisión | La API, el núcleo modular y los workers utilizan una versión **Node.js LTS**, **NestJS** y **TypeScript**. La interfaz web utiliza **Next.js y TypeScript** y consume contratos REST/JSON documentados con OpenAPI; el frontend no contiene reglas transaccionales ni accede a PostgreSQL. Los tipos del cliente se generan desde OpenAPI y no mediante importación directa de clases internas del backend. PostgreSQL, OpenTelemetry y Docker permanecen como tecnologías transversales ya decididas. El núcleo inicial no combina NestJS con backends Java/.NET. La adopción incluye capacitación, documentación, prácticas guiadas y una validación de mantenimiento ejecutada por personal interno antes del traspaso operativo. Las versiones menores y bibliotecas internas corresponden a la implementación y no constituyen por sí solas una decisión arquitectónica. |
| Consecuencias positivas | Unifica frontend, backend y workers bajo TypeScript y Node.js; reduce cambios de contexto, diversidad de runtimes y duplicación de herramientas; aprovecha la experiencia del equipo de entrega; permite reutilizar módulos entre API y workers; mantiene el frontend sustituible mediante OpenAPI; y conserva portabilidad mediante contenedores on-premises y GCP. |
| Consecuencias negativas | El equipo interno debe aprender TypeScript, Node.js, NestJS y Next.js; durante la transición existe dependencia temporal del equipo de entrega; el ecosistema de paquetes requiere controlar versiones, procedencia y vulnerabilidades. |
| Trade-offs | Se acepta una curva de adopción frente a la alineación inmediata de Java/.NET, a cambio de un solo lenguaje, mayor productividad inicial y menor diversidad operativa. La elección sólo es válida si se financia y verifica la transferencia de conocimiento; si el equipo interno no supera el ejercicio de mantenimiento, la adopción se amplía antes del traspaso. |
| Riesgos y mitigación | **Riesgo:** dependencia permanente del equipo que conoce NestJS. **Mitigación:** capacitación, documentación, sesiones prácticas y validación de cambio/diagnóstico/despliegue por personal interno. **Riesgo:** acoplamiento entre frontend y backend por compartir TypeScript. **Mitigación:** OpenAPI versionado; no compartir entidades ni clases internas. **Riesgo:** dependencia excesiva de paquetes. **Mitigación:** dependencias mínimas, versiones bloqueadas, análisis de vulnerabilidades y actualización planificada sobre Node.js LTS. **Riesgo:** fragmentación futura con Java/.NET. **Mitigación:** NestJS es el único backend inicial; cualquier excepción requiere un nuevo ADR sustentado en evidencia. |
| Componentes y vistas afectadas | API/acceso omnicanal, módulos del núcleo, workers, interfaz web, imágenes Docker, contratos OpenAPI y despliegue on-premises/GCP; componentes, despliegue y prototipo. |

## 13. Prototipo arquitectónico

El prototipo presenta la experiencia de compra omnicanal de SGO-Logic mediante mockups de alto nivel no funcionales. Las pantallas muestran la continuidad entre la tienda en línea, la identificación del cliente, el carrito, la reserva de productos, la confirmación de la orden y su seguimiento posterior. Su propósito es validar el recorrido y su correspondencia con las capacidades arquitectónicas, no implementar comportamiento ni lógica ejecutable.

### 13.1 Flujo principal del sistema

```mermaid
flowchart LR
    tienda["Explorar tienda"] --> producto["Consultar producto"]
    producto --> cliente["Identificar al cliente"]
    cliente --> carrito["Gestionar carrito"]
    carrito --> disponibilidad["Consultar disponibilidad"]
    disponibilidad --> reserva["Reservar productos"]
    reserva --> orden["Confirmar orden"]
    orden --> pago["Procesar pago"]
    pago --> factura["Emitir factura"]
    factura --> pedidos["Consultar Mis pedidos"]
    pedidos --> despacho["Preparar y despachar"]
    despacho --> seguimiento["Seguir la orden"]
```

El cliente explora el catálogo y consulta el detalle de un producto. Al continuar con la compra se identifica para recuperar su contexto omnicanal, administra el carrito y consulta la disponibilidad consolidada. SGO-Logic reserva las unidades seleccionadas, crea la orden, procesa el pago y presenta la factura electrónica. La orden queda disponible en **Mis pedidos**, desde donde el cliente consulta su preparación y seguimiento.

### 13.2 Exploración e identificación

![Tienda en línea de MegaStore](../diagramas/exportaciones/mockups/00a-tienda-en-linea.png)

**Figura 13-1. Tienda en línea.** Presenta el catálogo, las categorías y las opciones de disponibilidad omnicanal que conducen al detalle de un producto.

![Detalle de un producto](../diagramas/exportaciones/mockups/00b-detalle-producto.png)

**Figura 13-2. Detalle del producto.** Permite consultar información, disponibilidad inicial y agregar el producto al carrito.

![Inicio de sesión](../diagramas/exportaciones/mockups/01-inicio-sesion.png)

**Figura 13-3. Identificación del cliente.** Reconoce al cliente y recupera su contexto de compra entre canales, de acuerdo con CDU-01.

### 13.3 Carrito, disponibilidad y reserva

![Carrito omnicanal](../diagramas/exportaciones/mockups/02-carrito-omnicanal.png)

**Figura 13-4. Carrito omnicanal.** Consolida los productos seleccionados y permite continuar la compra desde cualquier canal, de acuerdo con CDU-02.

![Disponibilidad de productos](../diagramas/exportaciones/mockups/03-disponibilidad-productos.png)

**Figura 13-5. Disponibilidad de productos.** Presenta existencias y opciones de preparación por ubicación, de acuerdo con CDU-03.

![Productos reservados](../diagramas/exportaciones/mockups/04-productos-reservados.png)

**Figura 13-6. Productos reservados.** Confirma la reserva temporal y permite seleccionar el método de entrega, de acuerdo con CDU-04.

### 13.4 Confirmación, pago y facturación

![Confirmación de la orden](../diagramas/exportaciones/mockups/05-confirmacion-orden.png)

**Figura 13-7. Confirmación de la orden.** Resume cliente, entrega, reserva y total antes de crear la orden, de acuerdo con CDU-05.

![Pago de la orden](../diagramas/exportaciones/mockups/06-pago-orden.png)

**Figura 13-8. Pago de la orden.** Presenta los medios de pago, la protección de datos sensibles y la contingencia ante una falla de PayKlik, en correspondencia con CDU-06.

![Facturación electrónica](../diagramas/exportaciones/mockups/07-facturacion-electronica.png)

**Figura 13-9. Facturación electrónica.** Muestra el documento fiscal, su certificación ante la SAT y las opciones de descarga, en correspondencia con CDU-07.

### 13.5 Consulta, despacho y seguimiento

![Listado de pedidos](../diagramas/exportaciones/mockups/10-mis-pedidos.png)

**Figura 13-10. Mis pedidos.** Centraliza las órdenes del cliente y proporciona acceso a su estado, factura y acciones postventa, en correspondencia con CDU-10 y CDU-11.

![Detalle del pedido en preparación](../diagramas/exportaciones/mockups/08-detalle-pedido-preparacion.png)

**Figura 13-11. Pedido en preparación.** Presenta el origen de despacho, sus etapas y la condición para modificar el método de entrega, en correspondencia con CDU-09.

![Seguimiento de la orden](../diagramas/exportaciones/mockups/09-seguimiento-orden.png)

**Figura 13-12. Seguimiento de la orden.** Muestra el estado consolidado, los eventos logísticos y las notificaciones sin bloquear el flujo principal, de acuerdo con CDU-11.

### 13.6 Trazabilidad del prototipo

| Pantalla | Capacidad representada | CDU relacionado | Continuación principal |
|---|---|---|---|
| Tienda en línea | Explorar catálogo y localizar productos | CDU-02 y CDU-03 | Detalle del producto |
| Detalle del producto | Consultar disponibilidad y agregar al carrito | CDU-02 y CDU-03 | Identificación del cliente |
| Inicio de sesión | Reconocer al cliente y recuperar su contexto | CDU-01 | Carrito omnicanal |
| Carrito omnicanal | Mantener la intención de compra entre canales | CDU-02 | Disponibilidad de productos |
| Disponibilidad de productos | Consultar existencias consolidadas | CDU-03 | Productos reservados |
| Productos reservados | Reservar unidades y seleccionar entrega | CDU-04 | Confirmación de la orden |
| Confirmación de la orden | Crear la orden en estado pendiente de pago | CDU-05 | Pago de la orden |
| Pago de la orden | Procesar y auditar el intento de pago | CDU-06 | Facturación electrónica |
| Facturación electrónica | Emitir y certificar el XML fiscal | CDU-07 | Mis pedidos |
| Mis pedidos | Consultar órdenes y acceder a acciones postventa | CDU-10 y CDU-11 | Detalle del pedido |
| Detalle del pedido | Consultar preparación y condiciones de entrega | CDU-09 y CDU-11 | Seguimiento de la orden |
| Seguimiento de la orden | Consultar estados, eventos y notificaciones | CDU-11 | Entrega de la orden |

## 14. Conclusiones y evolución

SGO-Logic responde al problema central de MegaStore: la operación fragmentada entre canales, tiendas, sistemas heredados y proveedores externos. La propuesta establece una fuente central de verdad para órdenes, inventario y reservas; conserva la continuidad del carrito y del cliente; y permite consultar el estado consolidado desde web, móvil, POS y centro de atención.

La arquitectura modular evolutiva mantiene el núcleo transaccional como un monolito modular y separa únicamente los trabajos que pueden esperar mediante el Transactional Outbox y workers asíncronos. Esta decisión reduce la complejidad operativa inicial, conserva las transacciones críticas en PostgreSQL y permite manejar reintentos, vencimientos, notificaciones, eventos POS y sincronización ERP sin bloquear la compra.

Los puertos y adaptadores aíslan a PayKlik, SAT, LogiExpress, POS, ERP-Core y el proveedor de notificaciones. Los timeouts, circuit breakers, idempotencia y estados explícitos evitan que una falla externa se convierta en pérdida de la orden, doble cobro, factura duplicada o despacho inconsistente. La facturación XML se mantiene como condición del flujo fiscal y la sincronización con ERP-Core conserva el intervalo obligatorio de 30 minutos.

Los drivers de calidad quedan vinculados con mecanismos y vistas: réplicas stateless y Nginx para la demanda de hasta 8x; PostgreSQL para consistencia de inventario; auditoría append-only y OpenTelemetry para evidencia y observabilidad; tokenización y TLS para seguridad; y escalamiento temporal para controlar costo y consumo energético. El despliegue inicial on-premises conserva portabilidad mediante Docker y una ruta documentada hacia GCP, sin introducir Kubernetes ni RabbitMQ en esta fase.

La principal concesión es aceptar consistencia eventual en integraciones externas y sincronización ERP, mientras las órdenes, reservas e inventario mantienen consistencia fuerte. También se acepta una etapa de transferencia de conocimiento para que el equipo interno opere NestJS, Next.js, TypeScript, Docker, PostgreSQL y la observabilidad definida. Estas concesiones son explícitas, medibles y están registradas en los ADR.

La evolución se guía por evidencia operativa: pruebas de carga de 8x, inyección de fallos, verificación de idempotencia, consultas de estado menores de 5 segundos, recuperación de auditoría menor de 1 segundo, medición de backlog del Outbox y control de consumo. La extracción de módulos, la incorporación de caché o broker y la migración efectiva a GCP sólo se justifican cuando esas mediciones demuestran que la línea base dejó de ser suficiente.

## 15. Referencias

1. MegaStore. *Proyecto Fase 1: Sistema de Gestión de Órdenes y Logística Omnicanal*. Enunciado entregado para el curso Análisis y Diseño de Sistemas 2, archivo `Proyecto Fase 1.pdf`.
2. Object Management Group. *OMG Unified Modeling Language (UML), Version 2.5.1*. 2017. [Especificación UML 2.5.1](https://www.omg.org/spec/UML/2.5.1/PDF).
3. Docker. *Docker Compose Documentation*. [Documentación oficial](https://docs.docker.com/compose/).
4. OpenTelemetry. *Documentation*. [Documentación oficial](https://opentelemetry.io/docs/).
5. PostgreSQL Global Development Group. *PostgreSQL Documentation*. [Documentación oficial](https://www.postgresql.org/docs/).
6. NestJS. *NestJS Documentation*. [Documentación oficial](https://docs.nestjs.com/).
7. Vercel. *Next.js Documentation*. [Documentación oficial](https://nextjs.org/docs).
8. NGINX. *HTTP Load Balancing*. [Documentación oficial](https://nginx.org/en/docs/http/load_balancing.html).
9. Google Cloud. *What is Cloud Run?* [Documentación oficial](https://docs.cloud.google.com/run/docs/overview/what-is-cloud-run).

## Apéndice A. Glosario

| Término | Definición |
|---|---|
| ADR | *Architecture Decision Record*: registro de contexto, alternativas, decisión y consecuencias arquitectónicas. |
| API | Interfaz mediante la cual un sistema expone operaciones a otros consumidores. |
| CDU | Caso de uso del sistema; describe una capacidad funcional de SGO-Logic con actores, flujos y reglas. |
| CUN | Caso de uso de negocio; representa un proceso de negocio de MegaStore y su primera descomposición. |
| DDA | Documento de Definición de Arquitectura. |
| EAC | Escenario de atributo de calidad, con estímulo, ambiente, respuesta y medida verificable. |
| ERP-Core | Sistema financiero/contable AS/400 que permanece como legado y recibe resúmenes CSV/XML. |
| Idempotencia | Propiedad que permite repetir una solicitud sin producir cobros, facturas, movimientos o eventos duplicados. |
| Outbox transaccional | Registro persistido en PostgreSQL dentro de la misma transacción de negocio para conservar trabajos pendientes. |
| POS | Sistema de punto de venta instalado en las 32 tiendas de MegaStore. |
| Worker asíncrono | Proceso que reclama trabajos del Outbox y ejecuta operaciones diferibles con reintentos y vencimientos. |
| Puertos y adaptadores | Patrón que separa el núcleo de negocio de los contratos y formatos de sistemas externos. |
| Circuit breaker | Mecanismo que interrumpe temporalmente llamadas a un proveedor degradado y evita propagar la falla. |
| OpenTelemetry | Instrumentación estándar para emitir métricas, logs y trazas correlacionadas. |
| Nginx | Reverse proxy y balanceador de entrada para las réplicas de la API en el despliegue on-premises. |
| GCP | Google Cloud Platform, destino de migración planificada para el escenario de crecimiento. |

## Apéndice B. Inventario de artefactos

| ID | Artefacto | Fuente editable | Exportación o evidencia | Estado |
|---|---|---|---|---|
| ART-01 | Documento de Definición de Arquitectura | [`docs/informe.md`](informe.md) | Este documento | Completo |
| ART-02 | Diagrama de contexto | [`Diagrama_Contexto.drawio`](../diagramas/fuentes/Diagrama_Contexto.drawio) | [`Contexto.png`](../diagramas/exportaciones/Contexto/Contexto.png) | Completo |
| ART-03 | CUN de alto nivel y primera descomposición | Fuente editable mantenida por el equipo | `diagramas/exportaciones/cun/CUN.png` y `CUN01.png`–`CUN08.png` | Completo |
| ART-04 | CDU y drivers funcionales | Fuentes `.drawio` en `diagramas/fuentes/` | `diagramas/exportaciones/cdu-drivers/CDU-01.png`–`CDU-11.png` | Completo |
| ART-05 | Diagrama de componentes | [`diagrama-componentes-sgo-logic.drawio`](../diagramas/fuentes/diagrama-componentes-sgo-logic.drawio) | [`Diagrama de componentes.png`](../diagramas/exportaciones/componentes/Diagrama%20de%20componentes.png) | Completo |
| ART-06 | Diagrama de despliegue | [`diagrama-despliegue-sgo-logic.drawio`](../diagramas/fuentes/diagrama-despliegue-sgo-logic.drawio) | `diagramas/exportaciones/Despliegue/diagrama-despliegue.png` y `.svg` | Completo |
| ART-07 | Diagrama de bloques | Fuente editable conservada por el equipo | `diagramas/exportaciones/bloques/Diagrama de bloques.drawio.png` | Completo |
| ART-08 | Mockups y flujo principal | [`mockups.pen`](../diagramas/fuentes/mockups.pen) | `diagramas/exportaciones/mockups/00a`–`10` | Completo |
| ART-09 | Justificación y ADR-001–ADR-007 | Sección 11 y sección 12 de este documento | Matrices y vistas vinculadas | Completo |


## Tablero

Tablero utlizado-[Linear](https://linear.app/r-ayd2/team/SGO/all).
