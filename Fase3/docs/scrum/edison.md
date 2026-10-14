# Edison Garcia — desarrollo del dominio de crédito

**Área de trabajo:** política versionada, solicitudes y obligaciones, evaluación asíncrona y pruebas unitarias. Los hitos de implementación están en commits `202200031` del 11 de octubre.

## Bitácora de seguimiento individual

### 11 de octubre — política de crédito versionada

Se implementó el dominio de la política en `Fase2/backend/libs/credit/src/domain/credit-policy.ts`. La política recibe hechos y configuración, evalúa límites de importe, historial, pagos y mora, y devuelve una decisión con motivo. Esto mantiene las reglas fuera del controlador de checkout y del simulador ERP. Los importes se representan en unidades menores para no depender del redondeo de coma flotante.

La política se pensó como una unidad que pudiera ejecutarse con entradas explícitas. Así fue posible cubrir en pruebas el importe exactamente en el límite, el cliente que todavía no alcanza las compras mínimas, la existencia de morosidad y el caso en que los datos disponibles no bastan. La versión de política acompaña el resultado para saber qué conjunto de reglas se aplicó; no se dejó el criterio escondido en condicionales repartidos por API, worker y ERP.

Una aclaración fundamental del comportamiento final fue que un cliente sin historial no queda aprobado «por inclusión». La falta de compras suficientes conduce a `INELIGIBLE / INSUFFICIENT_HISTORY`; una falla técnica al consultar ERP se procesa de manera diferente. Si se hubieran tratado ambos casos como una lista vacía de ventas, una caída del proveedor habría generado un rechazo de negocio engañoso. La distinción se conservó en el contrato del lector y en los ejemplos de pruebas.

La configuración de límites permite usar valores propios del entorno sin modificar la implementación. En la referencia de `Fase2/.env.example`, `CREDIT_MAX_AMOUNT_MINOR=5000000` significa Q50,000 y `CREDIT_MIN_ORDER_COUNT=2` exige dos compras. Las pruebas explican cómo se comporta la política alrededor de esos umbrales; el frontend no debería repetirlos como constantes independientes porque se desincronizarían al cambiar el despliegue.

**Resultado:** el equipo pudo probar casos elegibles e inelegibles sin levantar todos los servicios. La versión de política permite identificar qué reglas produjeron una decisión. El [ADR-026](../adrs/ADR-026-acceso-historial-erp-elegibilidad.md) explica por qué el ERP ofrece hechos, no una aprobación ya calculada.

### 11 de octubre — persistencia e idempotencia

Se agregó la migración de solicitudes y obligaciones de crédito en PostgreSQL y los servicios para registrar solicitudes, evaluar y aplicar una decisión. El trabajo cubrió solicitudes idempotentes y la transición de estados, de forma que repetir una petición o un trabajo no cree dos obligaciones para una sola orden. La decisión se almacena con referencias suficientes para consultar después su estado.

El modelo distingue la **solicitud** —que puede permanecer pendiente, aprobarse o rechazarse— de la **obligación** que nace solo cuando corresponde. Esta diferencia importa en una operación asíncrona: mientras ERP no responde todavía existe una solicitud consultable, pero no se debe fabricar una deuda definitiva. La migración y el store aportaron restricciones y estado durables para que una caída del proceso no obligara a reconstruir la decisión desde memoria.

La idempotencia se probó desde dos entradas. El usuario puede repetir el request inicial por un timeout del navegador; el worker puede recibir de nuevo un trabajo por entrega al menos una vez. En ambos casos el sistema debe reconocer la misma operación y no crear una segunda solicitud u obligación incompatible. La comprobación no termina en un valor de retorno: se verifica lo que quedó en PostgreSQL después de la repetición.

La persistencia resolvió una necesidad del frontend: el cliente no puede mantener abierta la pantalla esperando una llamada larga al ERP. Al tener una solicitud identificable, puede volver a consultar su resultado. También permitió a las pruebas comparar lo que se presentó al usuario con lo que quedó en la base.

**Resultado:** checkout pudo responder con una operación pendiente sin prometer aprobación inmediata. El estado final quedó ligado a la solicitud y no a una respuesta transitoria de HTTP.

### 11 de octubre — evaluación en el worker y recuperación

Se añadió el handler de evaluación asíncrona y un mecanismo de recuperación de solicitudes pendientes. El worker usa el contrato del historial ERP y aplica la política; si el proveedor falla, ese hecho no se transforma en «cliente moroso». La evaluación conserva la semántica de reintento del Outbox, por lo que el handler necesita tolerar una entrega repetida.

La secuencia comenzó en checkout: la API confirmó la creación de una orden/solicitud y dejó un trabajo en el Outbox. El worker reclamó ese trabajo, obtuvo hechos del ERP, ejecutó la política y guardó el resultado. Esta separación evitó mantener abierta la transacción de checkout esperando a un servicio HTTP externo. También permitió que la interfaz mostrara «pendiente» como un estado real mientras el trabajo avanzaba, y luego consultara la decisión persistida.

El mecanismo de recuperación cubrió las solicitudes que no alcanzaron estado final tras una falla de proceso o dependencia. No consistió en aprobarlas sin datos; las volvió a llevar al camino de evaluación respetando los límites de reintento. La transición debía ser coherente con la fila de Outbox, la orden y cualquier obligación existente. Por eso los tests del servicio y las pruebas con PostgreSQL real fueron necesarios además de las unitarias de la política.

La integración posterior del identificador canónico evidenció un límite del test aislado: la función de política puede estar correcta aunque el adaptador consulte las ventas del cliente equivocado. La revisión del [ADR-028](../adrs/ADR-028-id-canonico-cliente-credito.md) y de las pruebas con simulador permitió verificar que los hechos evaluados pertenecían al usuario autenticado y no a un UUID que el ERP no conocía.

Posteriormente se sustituyeron los adaptadores *fake* de checkout por el módulo real. Este fue el punto en que los contratos dejaron de ser una propuesta de integración y empezaron a ejercitarse con PostgreSQL y el simulador. La corrección de identidad documentada en [ADR-028](../adrs/ADR-028-id-canonico-cliente-credito.md) obligó a verificar que el usuario de la sesión se resolviera hacia el cliente ERP correcto.

**Resultado:** la evaluación se desacopló del tiempo de respuesta inicial de checkout y las solicitudes pendientes tuvieron una ruta de procesamiento y recuperación.

### 11 de octubre — pruebas de reglas e integración

Se incorporaron pruebas de dominio, servicio y E2E con PostgreSQL real, además de la suite UNIT-01 a UNIT-05 y el comando `pnpm test:unit:credit` con reporte JUnit. Los casos cubren límites de política, revalidación, vencimiento y decisiones repetidas. La integración contra adaptador y simulador ERP verifica que la política reciba hechos reales con la forma esperada, no únicamente objetos fabricados por el test.

La cobertura se organizó por niveles. La prueba de `credit-policy.ts` responde si una regla produce el motivo correcto con entradas controladas. Las pruebas de servicio responden si una solicitud pasa entre estados sin duplicar obligaciones. Las E2E con PostgreSQL responden si el store y las migraciones soportan ese recorrido. Finalmente, el test con simulador verifica que los campos y la identidad del historial llegan a la política. Una suite no reemplaza a la otra porque cada una observa una frontera distinta.

En particular, revalidación y vencimiento requieren controlar el paso del tiempo o el estado previo de la solicitud. Si un test depende de la hora local o de ventas precargadas accidentalmente, puede aprobar sin demostrar la regla. Se documentaron los casos UNIT-01 a UNIT-05 y el comando que produce el reporte para facilitar una nueva corrida cuando cambie un parámetro financiero.

**Resultado:** cambiar un umbral o código de resultado deja una regresión detectable. El [manual técnico](../manuales/manual-tecnico.md) sitúa estas pruebas dentro del flujo completo de crédito.

## Retrospectiva personal

Separar una política pura de sus adaptadores facilitó el avance: las reglas se pudieron validar antes de que toda la red de simuladores y el frontend estuvieran terminados. La parte más delicada fue la frontera con los hechos externos. «Sin historial», «historial insuficiente» e «historial no disponible» parecen similares en pantalla, pero no deben producir la misma decisión interna.

La evaluación asíncrona añadió una exigencia que no aparece en una función pura: idempotencia ante trabajos repetidos y consistencia entre solicitud, orden y obligación. La combinación de pruebas unitarias con PostgreSQL real fue necesaria para cubrir ambos planos. El aprendizaje del incremento es que una regla financiera se defiende mostrando tanto su decisión para entradas límite como la transición persistida que esa decisión causa.

El punto que más exigió coordinación fue el dato externo. La política podía estar perfectamente tipada y aun así operar con hechos de otra persona, con una venta todavía no exportada o con una venta reciente marcada como vencida. Las correcciones de identidad y de plazo obligaron a repetir integración y E2E después de cerrar inicialmente el módulo. Esto confirmó que la responsabilidad del dominio no termina al publicar una función pura: incluye verificar las invariantes que el adaptador le promete.

El resultado del trabajo fue una política explicable y versionada, con una solicitud persistente y un worker que puede continuar cuando la API ya respondió. Al cierre quedó una regla de mantenimiento clara: cada modificación de umbral debe actualizar casos límite, motivos públicos, configuración y documento de política; cada modificación del contrato ERP debe volver a ejecutar la integración antes de considerarse compatible.
