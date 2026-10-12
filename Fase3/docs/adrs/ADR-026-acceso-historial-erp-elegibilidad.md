# ADR-026: Acceso al historial ERP para elegibilidad crediticia

> **Estado:** aceptado tras revisión de dos integrantes del equipo.

## 1. Contexto

La elegibilidad de crédito puede necesitar hechos comerciales existentes en ERP, como compras, pagos, devoluciones e incidencias. Antes de asignar semántica a esos datos, hay que verificar en el código qué fuentes los producen y qué significan. La Fase 3 ya contiene contratos iniciales v0 en `Fase2/backend/libs/contracts/src/credit`; esos contratos son propuestas adaptables, no reglas de negocio aprobadas.

Este ADR no inventa una ventana histórica, política de riesgo, límite monetario, meta de latencia ni disponibilidad del ERP.

## 2. Alternativas consideradas

| Alternativa | Ventajas | Costos / riesgos | Estado |
| --- | --- | --- | --- |
| Consulta on-demand del simulador ERP | Menos infraestructura y datos derivados; corresponde al tamaño actual del proyecto | El tiempo de respuesta del ERP influye en la petición de crédito | **Elegida como primera implementación** |
| Caché del historial o elegibilidad | Puede reducir consultas repetidas | TTL, invalidez, consistencia entre réplicas y almacenamiento compartido deben diseñarse y medirse | No se incluye en la primera implementación; reconsiderar si hay evidencia |
| Sincronización batch/CDC | Puede desacoplar la lectura del ERP | Complejidad e infraestructura adicional que deben justificarse | No adoptada para el alcance actual |

**Decisión aceptada:** comenzar con una consulta acotada mediante el puerto `CreditHistoryReader` y no añadir caché en la primera implementación. Agregar caché solo si las pruebas demuestran una necesidad; al existir dos réplicas, una caché local por proceso podría dar resultados distintos y una caché compartida añade infraestructura. Configurar un timeout es obligatorio; su valor y el fallback se afinan con pruebas, no se fijan como SLA en este ADR.

## 3. Contrato factual existente como borrador

El contrato actual separa hechos de decisión de crédito:

- [`credit-history.contracts.ts`](../../../Fase2/backend/libs/contracts/src/credit/credit-history.contracts.ts) modela secciones `AVAILABLE`, `NO_HISTORY` y `UNAVAILABLE` para compras, pagos, devoluciones e incidencias.
- [`credit-eligibility.contracts.ts`](../../../Fase2/backend/libs/contracts/src/credit/credit-eligibility.contracts.ts) define estados y códigos públicos iniciales; no contiene score ni umbrales.
- [`credit-application.contracts.ts`](../../../Fase2/backend/libs/contracts/src/credit/credit-application.contracts.ts) define la solicitud y estados iniciales propuestos.

Los campos, fuentes y razones se deben cotejar con el simulador ERP y los responsables de Crédito antes de declarar el contrato v1 estable. Un dato ausente no debe convertirse por sí solo en rechazo por mora; la regla para `NO_HISTORY` es del Product Owner.

## 4. Comportamiento acordado a nivel técnico

1. El adaptador obtiene solo las secciones factuales acordadas para el cliente y respeta la semántica de cada fuente.
2. El adaptador informa la fuente, el momento de observación y el estado de cada sección conforme al contrato.
3. `NO_HISTORY` significa que la fuente respondió que no tiene hechos registrados; `UNAVAILABLE` describe una falla técnica o dato de fuente inválido. Crédito decide qué efecto tienen en la evaluación.
4. Un timeout limita una dependencia colgada, pero su duración debe acordarse y verificarse con pruebas del simulador; no se fija aquí 1.500 ms como SLA.
5. La implementación debe evitar que la indisponibilidad de ERP modifique o rompa la ruta de PayKlik, y probar ese aislamiento.

## 5. Consecuencias y validación

- Una consulta on-demand es la opción inicial más pequeña para validar el contrato; la caché se deja como optimización sujeta a evidencia.
- Si se incorpora caché en memoria, las dos réplicas pueden observar valores diferentes. Si se necesita frescura compartida se debe escoger y aprobar un mecanismo compartido, evaluando su costo operativo.
- Las pruebas deben cubrir datos disponibles, ausencia de historial, fuente caída, timeout, datos inválidos, y que un fallo de ERP no interrumpa PayKlik.
- La matriz QA debe registrar los perfiles y umbrales medidos/aprobados; las cifras de borradores previos no se interpretan como SLA.

## 6. Parámetros de implementación y validación

La implementación verifica fuentes y semántica de métricas con ERP, aplica la política aprobada para `NO_HISTORY`, configura timeout/fallback, y mide los objetivos de calidad. Si la evidencia justifica una caché, se registra la elección de almacenamiento/frescura y se actualiza este ADR antes de incorporarla. El contrato v1 mantiene fuera de su alcance score o umbrales financieros no definidos por el Product Owner.
