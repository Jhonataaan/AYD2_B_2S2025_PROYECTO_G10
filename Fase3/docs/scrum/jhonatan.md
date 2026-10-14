# Jhonatan Ivan Guoz Tubac — Scrum Master y desarrollo

**Área de trabajo:** despliegue cloud, integración ERP, recuperación y documentación de la infraestructura.

## Bitácora de seguimiento individual

### Primer incremento — preparación del entorno GCP

La plataforma de Fase 2 funcionaba en Compose, pero la Fase 3 necesitaba un entorno de staging donde el mismo flujo de compra y crédito pudiera atravesar frontend, API, worker, simuladores y PostgreSQL. Se creó la base de despliegue en GCP: red privada, Cloud SQL, servicios Cloud Run, cuentas separadas y secretos. La API y los simuladores no quedaron planteados como endpoints públicos equivalentes al frontend. Se revisó la autenticación IAM/OIDC entre componentes para que el acceso interno no descansara únicamente en la ubicación de red.

El recorrido de una compra exige más que arrancar contenedores: el navegador llega al frontend; el frontend proxifica `/api`; la API escribe en Cloud SQL y publica trabajos; el worker consume esos trabajos y llama a los simuladores internos. Cada salto necesitó una identidad, una ruta de red y una variable de configuración. Por eso el despliegue separó la cuenta de ejecución del frontend, de API, worker y simuladores, y entregó contraseñas mediante Secret Manager. WIF permitió que GitHub Actions solicitara credenciales temporales sin almacenar una llave JSON permanente en el repositorio.

La dificultad principal del primer despliegue fue que un servicio podía responder sano de forma aislada y, aun así, rechazar la siguiente llamada por permisos IAM o por URL construida para Docker. Se verificaron las invocaciones internas con tokens OIDC y el proxy del frontend con `API_INTERNAL_URL` en tiempo de ejecución. Así la imagen no dependía de la dirección de API fijada durante `next build`, y el mismo artefacto podía usarse en un entorno distinto. El smoke a través de `/api/health/ready` quedó como verificación del camino público completo, no solo de un proceso escuchando un puerto.

**Resultado:** staging quedó como un entorno ejecutable y no solo como un diagrama. La [arquitectura interactiva](../arquitectura-interactivo.html) muestra las conexiones y el [manual técnico](../manuales/manual-tecnico.md) describe cómo observar y actualizar el despliegue. La configuración inicial permitió a los demás integrantes validar integraciones contra servicios reales sin esperar al cierre de todos los tickets.

### 12 de octubre — datos para pruebas y exportación ERP

Las pruebas de checkout y crédito requerían inventario en la ubicación de compra y ventas exportadas al ERP. Se agregó carga de inventario en todas las ubicaciones, se documentó esa preparación y se habilitaron fixtures de carga para staging. También se redujo el intervalo de exportación ERP configurado para facilitar la observación del historial durante las pruebas. Estos cambios aparecen en los commits `202300503 feat: carga inventario en todas las ubicaciones`, `... habilita fixtures de carga en staging` y `... configura intervalo de exportación ERP`.

El problema era visible desde la tienda: había catálogo, pero una compra fallaba porque el saldo de inventario para el SKU y la ubicación seleccionada era insuficiente. Añadir unidades únicamente en un centro de distribución no reproducía las compras desde sucursales. La carga pasó a cubrir las ubicaciones necesarias; los fixtures de carga generaron datos delimitados por corrida para que una prueba automatizada no reutilizara los mismos productos hasta agotarlos. Esta preparación formó parte del entorno, no de una modificación manual que cada evaluador tuviera que repetir.

El historial ERP introducía otro tiempo de espera. Registrar una orden no significa que el ERP ya haya exportado la venta. El intervalo de exportación se redujo a tres minutos en la configuración correspondiente, de modo que la demostración pudiera observar la transición sin esperar media hora. Aun así, la prueba correcta no fue «dormir tres minutos» a ciegas: había que comprobar que la venta efectivamente apareciera, y recién entonces consultar de nuevo la elegibilidad. Esto permitió distinguir falta de sincronización de un rechazo legítimo de política.

**Resultado:** los casos dejaron de depender de insertar stock manualmente antes de cada recorrido. Se pudo diferenciar una falta de datos de una falla del evaluador de crédito. El entorno de carga tuvo usuarios y productos controlados para ejecutar los perfiles sin consumir accidentalmente el inventario de una sesión ajena.

### 13 de octubre — cierre del flujo ERP y elegibilidad

Una compra completada debía pasar por registro de venta, exportación y posterior consulta de hechos para la siguiente solicitud de crédito. Se ajustó el registro de pagos ERP y la elegibilidad; el historial del simulador se persistió en PostgreSQL para que las dos réplicas consultaran los mismos datos y un reinicio no borrara ventas. También se corrigió el enrutamiento de webhooks internos y se preparó la base ERP en el entorno de integración CI.

La memoria local del proceso era insuficiente para este dato. Con dos réplicas, la consulta podía ir a una instancia distinta de la que recibió el registro; reiniciar una revisión de Cloud Run podía borrar todo el historial que la evaluación necesitaba. Persistir ventas y pagos en PostgreSQL cambió el modelo del simulador en esta área concreta: los escenarios de fallo podían seguir siendo efímeros, pero los hechos históricos usados por crédito debían sobrevivir a reinicios y ser comunes entre réplicas. La migración y el usuario SQL específico del ERP acompañaron el cambio para no utilizar la identidad general de API.

Se revisó también el tramo de pago: la venta registrada se considera abierta hasta que un pago se refleja en ERP. Si el webhook interno no llega o usa una ruta incorrecta, la próxima evaluación consulta un saldo desactualizado aunque PayKlik haya respondido satisfactoriamente. La corrección del enrutamiento y la prueba integral en staging cubrieron esa conexión. El resultado se verificó de extremo a extremo, desde una operación del cliente hasta la actualización de los hechos que el adaptador de crédito consulta.

**Validación:** se ajustó la prueba del controlador ERP y se registró una prueba integral en staging. La verificación no terminó al recibir un HTTP 200: se observó que la venta y el pago llegaran al historial usado por crédito. Este bloque conectó el trabajo del simulador, del adaptador de historial y de checkout. La regla de venta vencida fue completada en la integración de seguridad y quedó descrita en [ADR-028](../adrs/ADR-028-id-canonico-cliente-credito.md).

### 13–14 de octubre — recuperación y representación del despliegue

Se ensayó una reversión de tráfico a revisiones anteriores de API/frontend y una restauración de Cloud SQL a una instancia aislada. Se registraron comandos, resultado y alcance en el [runbook de recuperación](../compartidos/recuperacion-staging.md). No se confundió el rollback de una revisión con deshacer una migración ni con restaurar datos. Después se agregaron y completaron las conexiones del [diagrama de despliegue](../arquitectura-interactivo.html), para que red, servicios, base y pipeline quedaran representados de forma consistente.

En el rollback, la pregunta fue si el tráfico podía volver a una revisión conocida después de publicar otra. El pipeline conserva la revisión previa de API y frontend y, cuando falla la verificación, mueve el tráfico hacia ella. Eso no elimina las tablas nuevas ni revierte el worker; por tal motivo una migración debe mantener compatibilidad con la aplicación anterior. La prueba aislada de Cloud SQL contestó una pregunta distinta: si el respaldo podía materializarse en otra instancia sin sobrescribir staging. Se documentó exactamente qué se consultó en esa instancia.

El diagrama se corrigió después de contrastarlo con la infraestructura efectiva: no bastaba mostrar Cloud Run y una base conectados por líneas genéricas. Había que representar quién publica imágenes, quién despliega, qué componente consume secretos, qué servicios están detrás de acceso interno y dónde se ubica Cloud SQL. Las conexiones del SVG y del HTML interactivo facilitaron explicar el despliegue junto al runbook, manteniendo los scripts como fuente ejecutable.

**Resultado:** el equipo dispuso de una ruta de respuesta ante una revisión defectuosa y de evidencia de que el respaldo puede restaurarse en aislamiento. La restauración realizada no incluyó una comparación exhaustiva de cada registro ni el arranque de toda la aplicación sobre la instancia restaurada; esa diferencia permanece explícita en el runbook.

## Retrospectiva personal

La coordinación fue más efectiva cuando se trató cada bloqueo como un recorrido entre módulos. Por ejemplo, una solicitud de crédito sin historial podía deberse a identidad, falta de exportación, datos que no sobrevivían al reinicio o una regla de morosidad; revisar solo el endpoint final habría producido una corrección equivocada. Preparar staging temprano permitió encontrar problemas de IAM y webhooks que Docker local no mostraba.

La mayor dificultad fue mantener alineados infraestructura, pipeline y datos de prueba mientras otras ramas cambiaban la aplicación. El trabajo mejoró al registrar qué variable o servicio pertenecía a la infraestructura y qué paso consumía el workflow de CI/CD. Para el cierre quedó una lección operativa: cada release se defiende con su SHA, imagen, smoke y procedimiento de reversión; «dos réplicas» o «hay backup» no bastan por sí solos para afirmar disponibilidad o recuperación completa.

La persistencia del ERP fue el aprendizaje más claro de arquitectura: **no todo simulador tiene que persistir cada escenario**, pero un historial que condiciona decisiones financieras sí debe conservarse entre instancias. Resolverlo exigió esquema, permisos, migración, configuración de réplicas y prueba de integración; no solo sustituir un `Map` por una consulta SQL. Del mismo modo, la autenticación interna no quedó resuelta por elegir ingress privado: cada adaptador necesitó presentar identidad válida al servicio destino.

El resultado final de mi parte fue una plataforma desplegable y verificable, con datos de prueba suficientes, recuperación documentada y una arquitectura visual que corresponde al flujo real. Como Scrum Master, la conclusión fue hacer visibles las dependencias de datos y operación antes de que aparezcan como errores de otro ticket: una evaluación «incorrecta» podía originarse en stock, exportación, identidad, pago o red. Registrar ese recorrido redujo pruebas repetidas sin causa identificada.
