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

<!-- Responsable: Daniel Abraham | Linear: SGO-11 -->

### 3.2 Diagrama de casos de uso de negocio de alto nivel

<!-- Responsable: Daniel Abraham | Linear: SGO-12 -->
<!-- Insertar imagen desde ../diagramas/exportaciones/ y explicar actores y procesos. -->

### 3.3 Primera descomposición de los casos de uso de negocio

<!-- Responsable: Daniel Abraham | Linear: SGO-13 -->
<!-- Insertar el diagrama y explicar la relación entre CUN y CDU. -->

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
