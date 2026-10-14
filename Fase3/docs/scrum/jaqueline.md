# Jaqueline Gabriela Calanche Rodriguez — integración ERP

**Área de trabajo:** puerto de historial, simulador ERP, adaptador HTTP y pruebas de integración.

## Bitácora de seguimiento individual

### 10 de octubre — contrato de historial crediticio

Se definieron el puerto y los tipos con que el dominio de crédito consulta el historial del ERP. El objetivo era entregar hechos sobre compras, pagos y mora sin acoplar la política a HTTP ni dejar que el simulador aprobara solicitudes. También se preparó el historial para pruebas. Los commits `202100204: feat: implementacion de ERP credit history port y puerto` y `... ERP credit history para pruebas` registran el punto de partida.

El puerto ofreció un lenguaje común a Edison y al módulo que llamaría al simulador. El primero necesitaba datos de dominio que pudiera evaluar; el segundo debía transformar una respuesta externa sin filtrar a la política detalles como URL, códigos HTTP o estructura interna de la base ERP. Esto permitió escribir pruebas de elegibilidad con un proveedor falso y, a la vez, preparar pruebas de contrato sobre el endpoint real.

El diseño de escenarios incluyó el historial suficiente, la ausencia de compras, las obligaciones vencidas y el fallo del proveedor. No se representaron todos como un arreglo vacío. Un 404 esperado para un cliente sin registro, una respuesta 500 y un timeout tienen consecuencias distintas: los dos últimos dicen que los hechos no pudieron obtenerse. Esa distinción se trasladó a los errores del adaptador para que el worker no registrara un rechazo crediticio injustificado.

El simulador siguió siendo un proveedor de hechos. Su contrato no debía recibir desde la API una instrucción de «aprobar» ni devolver la decisión final. El [ADR-026](../adrs/ADR-026-acceso-historial-erp-elegibilidad.md) ayudó a conservar esta separación al integrarse posteriormente la política y el checkout.

El contrato tuvo que contemplar algo más que un caso elegible. Un cliente sin historial, uno con pagos vencidos y un proveedor que no responde requieren comportamientos diferentes. La distinción permite que el dominio no trate un timeout como si fuera morosidad. El [ADR-026](../adrs/ADR-026-acceso-historial-erp-elegibilidad.md) recoge esta frontera entre hechos externos y regla interna.

**Resultado:** el módulo de crédito dispuso de una interfaz estable para avanzar mientras el endpoint y sus fixtures se desarrollaban.

### 11 de octubre — endpoint y adaptador HTTP

Se agregó el endpoint GET de historial al simulador ERP, con fixtures que cubren escenarios de consulta. En backend se implementó el adaptador HTTP y su módulo en `Fase2/backend/libs/erp-credit-history`. El adaptador traduce una respuesta de red a los tipos del puerto; no crea una decisión de negocio propia.

El endpoint necesitaba responder con hechos que el dominio pudiera interpretar y con casos conocidos para reproducir la integración. El adaptador se encargó de armar la petición, leer la respuesta y mapear ausencia y fallos controlados. Si la forma del JSON o el código de respuesta cambiaba sin actualizar ambos lados, la prueba del contrato debía fallar. Mantener esos campos en un módulo evitó que varios servicios del backend hicieran cada uno su propio `fetch` al ERP con interpretaciones diferentes.

El problema del identificador se hizo visible al unir la autenticación de MegaStore con los datos comerciales del ERP. El token identifica a `identity.users.id`, mientras que el ERP organiza las ventas por cliente. El adaptador no debía asumir que son el mismo UUID ni permitir que el navegador eligiera libremente a qué cliente consultar. La traducción final quedó documentada en [ADR-028](../adrs/ADR-028-id-canonico-cliente-credito.md) y se revalidó con la integración inicial.

La disponibilidad del ERP también cambió cómo se presenta el resultado: un fallo temporal de red no prueba que el usuario no tenga compras. El adaptador devuelve una condición de indisponibilidad que el worker puede gestionar con la política de reintentos. Esa semántica es tan importante como mapear correctamente una respuesta exitosa.

La integración entre módulos expuso una dependencia concreta: el cliente autenticado en la API y el cliente comercial del ERP no comparten necesariamente el mismo identificador. La resolución final se documentó más tarde en [ADR-028](../adrs/ADR-028-id-canonico-cliente-credito.md). El trabajo inicial de adaptador y simulador quedó preparado para ser revalidado cuando se integró esa traducción.

**Resultado:** la evaluación pudo consultar hechos por HTTP en vez de operar únicamente con objetos *fake* del checkout. La frontera quedó localizada en un adaptador comprobable.

### 11 de octubre — pruebas de extremo a extremo del historial

Se añadieron pruebas E2E de integración ERP y se incorporó el servicio ERP a las dependencias de `backend-tests` en Compose. Esto permitió reproducir el mismo contrato de red en CI y en desarrollo. Los escenarios verifican interpretación de respuestas, datos esperados y fallos controlados, además de la mera existencia del endpoint.

La incorporación a Compose resolvió una dificultad habitual de pruebas de integración: un test que depende de un ERP levantado manualmente puede pasar en una máquina y fallar en CI sin que haya cambiado el código. Al declarar el servicio como dependencia del contenedor de pruebas, se pudo establecer el mismo nombre de host, puerto y secuencia de arranque para las ejecuciones del equipo. La prueba ejercitó HTTP de verdad y no solo la clase adaptadora con un objeto construido en memoria.

Los casos de integración ayudaron a localizar fallos por capa. Una conexión rechazada apunta al entorno; una respuesta JSON incompleta apunta al contrato; historial de otro cliente apunta a identidad; un rechazo con hechos válidos apunta a política. Esta clasificación permitió corregir la causa apropiada y no modificar el fixture del simulador cada vez que un E2E aparecía en rojo.

La suite también preparó la revisión de las fechas. Una venta todavía dentro del plazo y una venta vencida pueden estar ambas impagas, pero no tienen la misma implicación crediticia. Al introducir el ajuste posterior de H-21, se volvieron a ejecutar los recorridos ERP para comprobar que el contrato aún entregaba los hechos necesarios.

El valor de esa prueba fue identificar dónde se rompe un recorrido: si el contenedor no responde, es entorno; si cambia la forma JSON, es contrato; si el usuario llega con un ID no reconocido, es identidad; si los hechos son correctos pero la solicitud se rechaza, se revisa la política. No se resolvió todo alterando el fixture hasta que pasara la prueba.

**Resultado:** el simulador, el adaptador y el contrato quedaron ejercitados conjuntamente. Se facilitó la integración posterior con el worker de crédito y la revisión de morosidad de ventas recientes.

### Integración final con reglas de identidad y vencimiento

Después de los primeros commits, el equipo corrigió dos aspectos del flujo completo: la traducción `users.id` → `customers.id` para la consulta ERP y la clasificación de venta impaga solo cuando ya venció el plazo. Esas correcciones se verificaron nuevamente contra la integración original. Una venta recién exportada no debía impedir automáticamente una segunda solicitud por «mora»; una venta vencida sí podía afectar la evaluación.

La corrección de identidad no cambió únicamente un parámetro de URL. Hubo que verificar cómo se obtiene el perfil comercial, qué pasa si el usuario todavía no tiene perfil y cómo se impide consultar ventas de otro cliente. La prueba de autorización de API y la prueba de contrato ERP cubren fronteras distintas: una impide acceso cruzado; la otra comprueba que se encuentran los hechos correctos. El [informe de seguridad](../compartidos/seguridad-credito-informe.md) relaciona esos escenarios.

La corrección temporal exigió conservar la fecha de la venta y el plazo configurado. Contar toda venta sin pago como morosa era sencillo de implementar, pero erróneo para un crédito a 30 días. El caso de regresión compara venta reciente con venta vencida para impedir que un cambio posterior vuelva a colapsar ambos estados en una sola bandera.

**Resultado:** las pruebas de historial conservaron utilidad aun después de cambiar la identidad y la interpretación temporal de los hechos. El [informe de seguridad](../compartidos/seguridad-credito-informe.md) explica ambas correcciones de integración.

## Retrospectiva personal

Trabajar con un puerto explícito permitió construir el adaptador sin trasladar al ERP decisiones que corresponden al dominio de crédito. La mayor dificultad apareció en los detalles que no se ven en un esquema JSON: qué identificador se usa, cuándo una venta se considera vencida y cómo distinguir dato ausente de falla técnica. Esos casos necesitaron pruebas con el simulador levantado, no solo tests con respuestas fabricadas.

El aprendizaje para integraciones similares es conservar pruebas de contrato para respuesta normal, ausencia, error y casos temporales. Cuando cambia la política o el modelo de identidad, ejecutar de nuevo esas pruebas y un checkout completo muestra si el límite entre sistemas sigue funcionando como fue diseñado.

El trabajo también mostró que un simulador útil no consiste solo en devolver un JSON fijo. Debe permitir construir estados que revelen las diferencias del negocio: pago a tiempo, ausencia de historial, deuda vigente no vencida y mora real. Con esos ejemplos se pudo revisar la política de forma más justa y detectar errores que un fixture «cliente aprobado» nunca habría mostrado.

Al cierre, el puerto y el adaptador mantuvieron al dominio independiente del transporte; la suite contra ERP confirmó que esa abstracción correspondía a un servicio ejecutable. La lección más importante fue validar no solo los campos que cruzan la frontera, sino **a quién pertenecen** y **a qué momento se refieren**. Identidad y tiempo fueron los dos factores que más cambiaron el resultado de crédito durante la integración.
