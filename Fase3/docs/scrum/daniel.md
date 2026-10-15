# Daniel Abraham Ortiz Chinchilla — Product Owner y desarrollo

**Área de trabajo:** arquitectura de la ampliación, criterios de crédito, pruebas de estrés y documentación de entrega.

## Bitácora de seguimiento individual

### 6–7 de octubre — arquitectura de la Fase 3

El primer trabajo fue convertir el requisito de crédito a 30 días en límites comprensibles para checkout, ERP, worker y frontend. Se redactaron la [DDA de ampliación](../compartidos/DDA-ampliacion-credito.md) y los ADR sobre doble ruta de checkout, lectura factual del historial ERP y notificaciones event-driven. Los commits `202300641: docs: diseñar y documentar la ampliación arquitectónica...` y `... correcciones en DAA Y ADR` registran ese bloque.

La decisión principal separó el pago PayKlik del crédito propio: el primero conserva su flujo, mientras que la solicitud de crédito puede quedar pendiente de evaluación. Otra decisión evitó convertir al ERP en un «scoring» externo; suministra compras, pagos y mora, y el dominio interno aplica la política. Para notificaciones se distinguió el historial durable de la señal SSE que actualiza la vista. Estas divisiones guiaron la asignación técnica de los tickets posteriores.

La DDA ordenó la secuencia del nuevo flujo. El cliente elige una modalidad; la API crea la operación y publica el trabajo correspondiente; el worker consulta ERP; la política toma una decisión; la interfaz muestra el estado definitivo cuando ya está persistido. La respuesta inicial `202` no podía tratarse como aprobación. Este detalle era importante para los criterios de aceptación: una prueba que solo comprobara que el checkout respondió no verificaba el crédito a 30 días.

En el contrato ERP se estableció que la decisión no debía copiar un campo `approved` del simulador. Los hechos de compras y mora debían ser comprensibles y reevaluables con la versión de política registrada. Esto permitió que Edison implementara el dominio sin esperar a que Jaqueline terminara el adaptador HTTP y que Estuardo preparara checkout a través de puertos. La arquitectura también hizo explícita la contingencia: indisponibilidad del historial no equivale a un cliente moroso o inelegible.

La notificación exigió una decisión similar. Registrar un aviso en PostgreSQL es una operación durable; enviar una señal SSE es una mejora de inmediatez. Un usuario que perdió conexión puede volver a consultar el historial. Al documentarlo así se evitó construir la experiencia sobre un evento efímero que no puede recuperarse. El ADR-027 quedó como referencia para backend y frontend cuando integraron el stream con las réplicas de API.

**Resultado:** el equipo tuvo contratos antes de conectar los módulos. Las discusiones de implementación se pudieron enfocar en estados, identidad y errores concretos en vez de decidir de nuevo quién era responsable de cada regla. Los ajustes posteriores quedaron trazados en ADR-028 y en las pruebas de crédito.

### Bloque de validación — estrés y recuperación

Se preparó el harness de estrés en `Fase2/scripts/stress/` y el [reporte de límites y recuperación](../compartidos/reporte-estres-limites-recuperacion.md). El objetivo fue observar el sistema bajo ráfagas, fallas de dependencias y recuperación, no limitarse a probar que un endpoint responde en condiciones normales. Los escenarios permitieron separar rechazos esperados de negocio, errores técnicos y posibles inconsistencias de orden u obligación.

Cada escenario necesitó una condición inicial y un resultado observable. Una ráfaga de peticiones mide capacidad de atención, pero además permite comprobar que no surjan obligaciones duplicadas ni órdenes sin su trabajo de Outbox. La caída de un simulador examina aislamiento y reintentos; la recuperación posterior comprueba si los procesos pendientes alcanzan un estado final. Por ello el reporte no se escribió solo con latencias: se revisaron también errores, estados y consistencia de registros.

La ejecución mostró que una saturación del proxy local puede producir respuestas 5xx antes de que el backend procese la solicitud. Presentar ese resultado como «falló el crédito» habría ocultado el límite real. Del mismo modo, un rechazo de política por compras insuficientes es un comportamiento correcto y no un error de disponibilidad. Para interpretar las pruebas se separaron las respuestas válidas de negocio, fallos técnicos y dependencias degradadas. Esa clasificación ayudó a decidir si había que modificar infraestructura, fixtures o código.

El cierre del bloque exigió comparar una corrida con su entorno y perfil, no con un número ideal aislado. El [informe de estrés](../compartidos/reporte-estres-limites-recuperacion.md) conserva los comandos y resultados; la [matriz](../compartidos/matriz-trazabilidad-fase3.md) muestra qué requisito cubre cada escenario. Así un evaluador puede repetir el caso pertinente sin ejecutar todo el proyecto a ciegas.

La lectura del resultado exigió registrar condiciones de la corrida: carga aplicada, servicios disponibles, tiempo de recuperación y estado final de los datos. Una falla 5xx en el proxy no equivale automáticamente a un defecto del evaluador de crédito. Esta distinción se trasladó al informe para que una cifra de una corrida no se presentara como garantía permanente del sistema.

**Resultado:** el equipo pudo contrastar el comportamiento nominal con el degradado y conservar evidencia reproducible. Las conclusiones se conectaron con la [matriz de trazabilidad](../compartidos/matriz-trazabilidad-fase3.md), que ubica pruebas y requisitos.

### 14 de octubre — manuales y cierre documental

Se integraron el manual técnico, el manual de usuario, la matriz de trazabilidad y documentación Scrum. El historial del repositorio incluye los commits `202300641: docs: correcciones en manual tecnico`, `... Documentacion Scrum` y la integración de fixtures E2E tras resolver conflictos con `develop`. Los [manuales](../manuales/README.md) quedaron diferenciados: uno explica código, despliegue y operación; el otro explica el recorrido de cliente.

El manual técnico tenía que situar la Fase 3 sobre `Fase2/`: el código no se trasladó a una app nueva. Debía explicar dónde están API, worker, frontend, simuladores, migraciones y scripts de GCP, además de cómo se ejecuta el despliegue desde GitHub Actions y qué se verifica al final. El manual de usuario, por el contrario, debía mostrar cómo un cliente compra, selecciona crédito, consulta el resultado y revisa notificaciones, sin exigir que conozca Outbox o Cloud SQL.

La matriz de trazabilidad se utilizó para verificar cobertura, aunque los enlaces y resultados necesitaban cotejarse con la estructura final de carpetas y el código integrado. Esto se volvió especialmente importante al resolver conflictos con fixtures E2E: una prueba mencionada en el manual debe tener archivo ejecutable y condiciones de preparación claras. El mismo criterio se aplicó a los releases: describir el plan de `v4` no bastaba para afirmar que el tag ya existía.

El material Scrum quedó separado de los manuales porque responde otra pregunta: quién trabajó en cada parte, cómo se integró y qué se aprendió. El README de esta carpeta describe el resultado del equipo; cada ficha personal conserva un recorrido más profundo y su retrospectiva, siguiendo la organización utilizada en Fase 2.

El cierre documental obligó a cotejar ejemplos con lo finalmente implementado. En particular, la política para clientes sin historial, el importe máximo configurado y el estado real de los releases no podían describirse solo a partir de una propuesta temprana. Los enlaces hacia ADR, pruebas y CI permiten seguir esas afirmaciones hasta su evidencia.

**Resultado:** la presentación de Fase 3 reúne decisión arquitectónica, implementación, validación y operación sin repetir toda la documentación de Fase 2. Las capturas de Linear y las bitácoras personales quedaron organizadas aparte en esta carpeta Scrum.

## Retrospectiva personal

Redactar las decisiones antes del código ayudó a que el crédito no invadiera la ruta de PayKlik y a que ERP, política y notificaciones tuvieran responsabilidades separadas. El mayor retrabajo apareció cuando los documentos conservaron supuestos iniciales después de cambiar el código: una regla de elegibilidad o una cifra incorrecta puede perjudicar tanto la prueba como la explicación del proyecto.

La validación de estrés recordó que una observación solo vale con su entorno y condiciones. Para futuros incrementos, el criterio de aceptación documental debe acompañar al técnico desde el ticket: qué archivo demuestra la función, qué prueba la ejerce y qué límite sigue abierto. Esa disciplina reduce contradicciones al preparar manuales y retrospectivas al final de la iteración.

En el rol de Product Owner, el aprendizaje fue que un criterio de aceptación como «el cliente puede usar crédito» es demasiado amplio para coordinar varios módulos. Debe descomponerse en selección del método, creación de solicitud, decisión, estado visible y comportamiento ante indisponibilidad del ERP. Solo entonces cada responsable puede cerrar su parte sin asumir que la de otro ya está probada. La DDA ayudó a realizar esa descomposición, pero las pruebas integrales confirmaron dónde había quedado alguna interpretación diferente.

La retrospectiva del cierre también mostró que los documentos deben actualizarse cuando cambia una regla material, no todos juntos al final. La traducción de IDs, la mora a 30 días y el despliegue con imágenes por digest alteraron explicaciones previas. Conservar ADR, manual, matriz y reporte enlazados permitió localizar esas diferencias y corregirlas antes de la presentación. El resultado fue una historia defendible desde el requisito hasta el archivo de código y su prueba.
