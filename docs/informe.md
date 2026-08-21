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
| EAC-01 — Escalabilidad (demanda hasta 8x) | Pendiente — Sección 10.3 (Jaqueline) | Pendiente — Sección 10.3 | Pendiente |
| EAC-02 — Disponibilidad ante caída de PayKlik | Pendiente — Sección 10.3 (Jaqueline) | Pendiente — Sección 10.3 | Pendiente |
| EAC-03 — Confiabilidad ante timeout/fallo de LogiExpress | Pendiente — Sección 10.3 (Jaqueline) | Pendiente — Sección 10.3 | Pendiente |
| EAC-04 — Rendimiento en consulta de estado (&lt;5 s) | Pendiente — Sección 10.3 (Jaqueline) | Pendiente — Sección 10.3 | Prueba de carga cronometrada sobre la consulta de estado de orden, midiendo el percentil 95 de tiempo de respuesta bajo carga simulada y verificando que se mantenga por debajo de 5 segundos |
| EAC-05 — Auditabilidad (evidencia &lt;1 s) | Pendiente — Sección 10.3 (Jaqueline) | Pendiente — Sección 10.3 | Prueba de carga cronometrada sobre la recuperación de evidencia/bitácora de una transacción, verificando que el tiempo de respuesta se mantenga por debajo de 1 segundo |
| EAC-06 — Seguridad y privacidad de datos sensibles | Pendiente — Sección 10.3 (Jaqueline) | Pendiente — Sección 10.3 | Pendiente |
| EAC-07 — Consistencia ante compra concurrente | Pendiente — Sección 10.3 (Jaqueline) | Pendiente — Sección 10.3 | Prueba de concurrencia con solicitudes simultáneas de compra sobre la misma unidad de inventario, verificando que solo una reserva se confirme y las demás sean rechazadas |
| EAC-08 — Resiliencia ante fallo de notificaciones | Pendiente — Sección 10.3 (Jaqueline) | Pendiente — Sección 10.3 | Prueba de inyección de fallos (chaos testing) simulando la caída del proveedor de notificaciones, verificando que el flujo principal de la orden continúe sin bloquearse |
| EAC-09 — Recuperación ante interrupción del servicio | Pendiente — Sección 10.3 (Jaqueline) | Pendiente — Sección 10.3 | Pendiente |
| EAC-10 — Mantenibilidad por el equipo interno | Pendiente — Sección 10.3 (Jaqueline) | Pendiente — Sección 10.3 | Pendiente |
| EAC-11 — Eficiencia energética | Pendiente — Sección 10.3 (Jaqueline) | Pendiente — Sección 10.3 | Pendiente |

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
