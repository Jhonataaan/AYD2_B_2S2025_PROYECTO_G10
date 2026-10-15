# Javier Andrés Velásquez Bonilla — CI/CD, seguridad y carga

**Área de trabajo:** pipeline de GitHub Actions, imágenes, despliegue controlado, pruebas de seguridad y perfiles de carga.

## Bitácora de seguimiento individual

### 12 de octubre — automatización del despliegue

El workflow `.github/workflows/ci.yml` se amplió para publicar imágenes también en Artifact Registry por digest, además de GHCR. Se agregó una etapa de staging que primero produce un plan en modo seco; la aplicación real exige una ejecución controlada desde `develop`. Los commits `202307775: publica imágenes también en Artifact Registry por digest`, `... agrega etapa de deploy a staging en modo seco` y `... agrega smoke y rollback del deploy a staging` muestran esa secuencia.

La separación entre build y despliegue respondió a una necesidad concreta del equipo: los cambios llegaban a `develop` mientras infraestructura, secretos y simuladores todavía se preparaban. Publicar una imagen no debía mover automáticamente tráfico de usuarios de staging. El modo seco comprobó variables, resolvió digests y produjo un plan sin escribir en GCP. La aplicación con `workflow_dispatch` dejó una acción explícita, trazable al SHA elegido, para pasar una revisión a servicio.

El uso de digest evitó que una etiqueta mutable apuntara a un binario distinto entre lo probado y lo desplegado. El workflow construye, verifica y publica las imágenes; el script de despliegue recibe referencias `@sha256` y configura Cloud Run. El smoke comprueba `/api/health/ready` a través del frontend y, si falla, la verificación mueve el tráfico de API/frontend a revisiones anteriores. Esta reversión limitada quedó documentada: ni migraciones ni worker ni escenarios en memoria de simuladores se restauran automáticamente.

Para que el pipeline funcionara, hubo que identificar qué valores pertenecían a GitHub Actions y cuáles eran recursos provisionados en GCP. WIF permite obtener credenciales temporales, pero no crea por sí solo Cloud SQL, cuentas runtime, permisos de invocación o secretos. El contrato de variables asignó nombres y funciones para que una ejecución fallida indicara qué faltaba en vez de desplazar el problema a un error críptico de Cloud Run.

El orden de ejecución protege el entorno: migraciones antes de servicios que usan tablas nuevas, simuladores solo cuando se solicitan, worker, API, frontend y smoke al final. El rollback automático devuelve tráfico de API/frontend a sus revisiones previas si falla el smoke; no deshace migraciones ni revierte automáticamente un Worker Pool. El contrato de variables separó la infraestructura que preparó Jhonatan de las identidades y digests que consume el pipeline.

**Resultado:** una imagen desplegada se pudo asociar con el SHA que pasó CI. El [documento de CI/CD](../compartidos/ci-cd-despliegue.md) conserva los eventos, variables y resultados de ejecuciones reales.

### 12–13 de octubre — harness de carga y fixtures

Se construyó el arnés de [Fase3/load](../../load/README.md) con flujo PayKlik y flujo de crédito, perfiles LOAD-01 a LOAD-05, usuarios y stock por corrida. El proceso prepara fixtures, ejecuta k6, espera decisiones asíncronas y verifica consistencia antes de limpiar. El `run-id` delimita los datos que se pueden borrar; las salvaguardas obligan a confirmar host y entorno.

El camino PayKlik termina de forma diferente al crédito. En el segundo, una respuesta de checkout indica que comenzó una evaluación; medir solo ese HTTP subestimaría el trabajo real del sistema y podría declarar éxito antes de que el worker decidiera. Por eso el harness añadió espera de decisiones y comprobación SQL posterior. La medición considera el resultado técnico, rechazos válidos por política y la carga pendiente del Outbox por separado.

Los fixtures debían generar una cantidad de datos proporcional a los usuarios virtuales y a la duración del perfil. Si todos los VU consumían el mismo SKU con stock insuficiente, una prueba de rendimiento terminaba midiendo agotamiento de inventario. `prepare` calculó y creó usuarios, productos y stock de la corrida; el manifest conservó identificadores para que `cleanup` eliminara únicamente lo generado por ese `run-id`. Esa delimitación fue esencial al usar un staging compartido.

El acceso a staging requería una ruta controlada a la base para preparar y verificar datos. Se agregó el modo de fixtures externos y se documentaron las variables del Job de carga. Las salvaguardas de host y entorno exigieron una confirmación concreta del destino; no se permitió usar `production` como valor de prueba. Estas restricciones protegieron datos y costes, y además hicieron más fácil reconstruir dónde se ejecutó cada perfil.

Los perfiles LOAD-01 a LOAD-05 no se leyeron como cinco números independientes. Cada corrida quedó asociada a su perfil, condiciones del simulador, límites/SLO aprobados y verificación de consistencia. Una caída parcial o rechazo de crédito se clasificó antes de calcular conclusiones. El [reporte de resultados](../compartidos/carga-resultados.md) describe esa lectura y el [contrato](../compartidos/carga-contrato-y-perfiles.md) fija lo que se mide.

La carga reveló una dependencia que una petición aislada no muestra: si se consume el stock o se comprueba el resultado de crédito antes de que el worker termine, la medición se contamina. Se ajustaron la preparación de datos y la espera de decisiones, se incorporó un modo de fixtures externos para staging y se registraron resultados por perfil. Los commits del 13 de octubre sobre LOAD-03 a LOAD-05 y verificación poscarga documentan la evolución.

**Resultado:** cada corrida puede relacionarse con perfil, manifest, entorno y comprobaciones posteriores. El [contrato de carga](../compartidos/carga-contrato-y-perfiles.md) y los [resultados](../compartidos/carga-resultados.md) permiten interpretar las cifras sin confundir rechazos válidos de crédito con errores técnicos.

### 13 de octubre — amenazas de seguridad y correcciones

Se elaboró un modelo de amenazas y se agregaron pruebas SEC1–SEC5. Una carrera de idempotencia en `createPayment` se corrigió para evitar resultados divergentes ante solicitudes simultáneas. El caso H-02 mostró que el dominio usa `users.id` y ERP identifica clientes por `customers.id`; la consulta con el ID equivocado podía producir historial vacío. Se unificó la resolución y se documentó en [ADR-028](../adrs/ADR-028-id-canonico-cliente-credito.md).

El modelo de amenazas convirtió preocupaciones generales en casos reproducibles: acceso cruzado a la solicitud de otro usuario, manipulación del identificador de cliente, respuestas repetidas de pagos y estados de error del ERP. Los tests SEC1–SEC5 se añadieron para que una corrección de seguridad no dependiera solo de una revisión manual. La carrera de `createPayment` era distinta de un permiso incorrecto: dos peticiones concurrentes podían atravesar comprobaciones iniciales y producir efectos que una prueba secuencial no veía. La solución debía resistir simultaneidad y conservar idempotencia.

H-02 se presentó como historial ausente en una operación donde el cliente sí tenía ventas. La causa no era la política ni el tiempo de exportación, sino el ID con que se pedían los datos. Traducir en el borde evitó propagar `customers.id` por todo el dominio. Se registró en ADR-028 para que una modificación posterior del adaptador no repitiera la confusión. Las pruebas de seguridad también verifican que esa traducción no permita consultar datos de otro cliente.

También se corrigió H-21: una venta sin pagar se considera morosa únicamente al vencer su plazo, no inmediatamente al registrarse. La corrección requirió ejemplos de venta reciente y venta vencida; de otro modo una segunda compra podía rechazarse aunque el cliente todavía estuviera dentro de los 30 días. El [informe de seguridad](../compartidos/seguridad-credito-informe.md) enlaza pruebas y reproducción.

La regla H-21 tuvo un impacto directo en la demostración funcional: dos compras válidas hechas el mismo día debían construir historial sin que la primera se transformara de inmediato en una mora. La verificación de ventas vencidas se realizó con fechas controladas para no depender del reloj accidental de una corrida. Así el informe de seguridad enlazó una amenaza o defecto con su reproducción, código cambiado y prueba de regresión.

**Resultado:** las regresiones de identidad, tiempo e idempotencia quedaron cubiertas a nivel de código y pruebas, no solo mencionadas en la documentación.

### 14 de octubre — evidencia de CI, carga y entregas

Se registraron ejecuciones reales del pipeline, el entorno representativo de carga, la comparación con SLO aprobados y una comprobación de interfaz y panel administrativo. También se precisó cómo desplegar simuladores cuando la versión lo requiere y se documentó el mapa de releases. El [expediente](../compartidos/expediente-releases-fase3.md) relaciona esa evidencia con entregas concretas.

Un run de GitHub Actions verde demuestra que sus jobs configurados terminaron satisfactoriamente para un SHA; no demuestra por sí solo que una persona haya completado una compra en la interfaz. Por ello se registró una comprobación manual de frontend y panel, y la evidencia de carga señaló el entorno en que se midió. Del mismo modo, un push a `develop` publica imágenes, pero el despliegue real requiere aplicar el workflow. Estas distinciones impiden que la documentación de releases adelante un resultado que todavía no se verificó en staging.

La decisión de incluir simuladores en un despliegue también tiene efecto observable: una nueva revisión reinicia estados de escenario mantenidos en memoria. El workflow expuso `deploy_simulators` como entrada separada para no causar ese reinicio cada vez que cambia API o frontend. El historial ERP persistido en PostgreSQL queda fuera de esa pérdida de memoria, diferencia importante para las pruebas de crédito.

**Resultado:** el informe de carga y el procedimiento de deploy quedaron reproducibles para otra persona del equipo. Una descripción de release se contrasta con tag, SHA y pipeline; no se usa como sustituto de ellos.

## Retrospectiva personal

El acierto principal fue separar build, publicación y aplicación: permitió continuar integrando cambios sin actualizar staging automáticamente cada vez. El mayor esfuerzo estuvo en que la prueba de carga representara un flujo válido. Preparar usuarios, stock y espera del worker resultó tan importante como la configuración de k6; sin ello, el número de errores no habría medido el rendimiento del sistema.

Las correcciones H-02 y H-21 demostraron que una falla observada en carga puede nacer de identidad o semántica de negocio, no de capacidad de CPU. Documentar la reproducción antes del fix y dejar una prueba de regresión después facilitó atribuir la causa. Al cierre, la combinación de CI, seguridad y carga dio una forma verificable de pasar de «funciona en mi entorno» a un incremento identificado, desplegado y medido.

El esfuerzo más grande fue lograr que las mediciones fueran comparables. Cambiar usuarios, stock, perfil, escenario del simulador o tiempo de espera del worker altera el resultado tanto como cambiar el código. El manifest, los perfiles versionados y la verificación posterior hicieron explícitas esas condiciones. Esto permitió defender por qué una corrida cumplió o no los SLO acordados sin reducir todo a una cifra de latencia.

El pipeline y las pruebas de seguridad dejaron otra lección: un flujo financiero no se protege en una sola capa. IAM controla llamadas entre servicios, autorización de API controla acceso por usuario, idempotencia protege repeticiones y los tests de carga descubren carreras que la ejecución secuencial oculta. La evidencia final tuvo valor precisamente porque cubrió esos límites de forma distinta y rastreable al mismo incremento de código.
