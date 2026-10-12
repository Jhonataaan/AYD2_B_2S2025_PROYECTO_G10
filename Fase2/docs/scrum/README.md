# Bitácora ágil y trazabilidad del equipo — Fase 2

## Sprint Planning y backlog arquitectónico

El equipo organizó el backlog en 30 tickets de Linear y los abordó de forma incremental: primero la base y los simuladores; después los dominios transaccionales; luego la integración de flujos; y al final las pruebas, recuperación y carga. La captura del [Backlog del equipo en Linear](../../Documentacion/Manuel.md#6-seguimiento-del-backlog-en-linear) muestra los 30 tickets en esa vista y las demás columnas vacías al momento de la captura.

La coordinación asigna a **Jhonatan Ivan Guoz Tubac** la función de Scrum Master y a **Daniel Abraham Ortiz Chinchilla** la de Product Owner. Los seis integrantes participan también en el desarrollo. En cada bitácora individual se conserva un registro por ticket con el propósito, el trabajo técnico, las decisiones relevantes, las fechas de movimiento registradas por Linear, el resultado y los riesgos. El orden de las anotaciones sigue la progresión observada del backlog; no se presenta como transcripción literal de conversaciones.

| Bloque | Tickets | Resultado esperado |
| --- | --- | --- |
| Base y simuladores | SGO2-1, 4, 18, 25, 23, 10, 24 | Contratos, autenticación, contenedores y proveedores simulados. |
| Núcleo transaccional | SGO2-3, 2, 8, 13, 5, 9, 19 | Outbox, catálogo, inventario, órdenes, carrito, reservas y pagos. |
| Integración de flujos | SGO2-14, 7, 11, 20, 21, 26, 16, 27, 29, 15 | Checkout, POS, contingencia, finanzas, facturación, despacho, ERP, notificaciones e incidencias. |
| Validación y operación | SGO2-6, 12, 22, 28, 17, 30 | Pruebas integrales, seguridad, recuperación y carga 8x. |

## Equipo y responsabilidades

| Ficha | Integrante | Rol | Área técnica |
| --- | --- | --- | --- |
| [Jhonatan](./jhonatan.md) | Jhonatan Ivan Guoz Tubac | Scrum Master y desarrollo | Infraestructura y asincronía |
| [Daniel](./daniel.md) | Daniel Abraham Ortiz Chinchilla | Product Owner y desarrollo | Identidad y experiencia omnicanal |
| [Edison](./edison.md) | Edison Garcia | Desarrollo | Pagos y finanzas |
| [Javier](./javier.md) | Javier Andrés Velásquez Bonilla | Desarrollo | Inventario y POS |
| [Jaqueline](./jaqueline.md) | Jaqueline Calanche | Desarrollo | Integraciones e incidencias |
| [Estuardo](./estuardo.md) | Daniel Estuardo Salvatierra Macajola | Desarrollo | Órdenes, checkout y logística |

## Cómo trabajamos

En la planificación se agruparon las tareas por dependencias y por su contribución a los atributos de calidad. El equipo refinó el backlog conforme se desbloquearon contratos y servicios, registró el trabajo por ticket en Linear y validó las integraciones antes del cierre. El ciclo de seguimiento consideró tres preguntas: **qué resultado técnico quedó materializado**, **qué parte del flujo o diseño tocaba abordar después**, y **qué bloqueo o riesgo podía comprometer consistencia, disponibilidad, seguridad o rendimiento**.

Las bitácoras individuales desglosan los cinco tickets asignados a cada persona. En vez de repetir la descripción del ticket, explican su papel dentro del flujo mayor y las dependencias con otros módulos. Las fechas que aparecen se tomaron de los cambios de estado e historial del ticket en Linear.

## Retrospectiva técnica consolidada

- **Patrones consolidados:** PostgreSQL transaccional para Outbox y reservas; workers asíncronos e idempotencia en integraciones; simuladores para ejercitar fallas sin proveedores externos.
- **Ajustes durante la integración:** los límites transaccionales entre dominios requirieron revisar productores y consumidores del Outbox; checkout y carga obligaron a ajustar liberación de conexiones y generación de números de orden.
- **Mantenibilidad:** conservar contratos explícitos entre módulos, pruebas de integración y E2E por flujo, y volver a ejecutar escenarios de fallas tras cambios en dependencias compartidas.
- **Cierre y evidencia:** la evolución de estados de los tickets queda en Linear. La validación de carga y recuperación tiene evidencia adicional en `Fase2/docs/fase2/evidencia/` y en el manual.
