# Gestión Scrum y retrospectiva — Fase 3

**Proyecto:** SGO-Logic / MegaStore · **Equipo:** Grupo 10 · **Iteración:** ampliación de crédito, operación cloud y validación final.

## Organización del equipo

La Fase 3 se planificó como un incremento sobre la solución de Fase 2. El backlog se organizó en Linear y los cambios se integraron progresivamente en Git. El trabajo cubrió arquitectura de crédito, simulador y adaptador ERP, checkout, notificaciones, infraestructura GCP, CI/CD, seguridad, pruebas y documentación. La [carpeta de Linear](./linear/README.md) reúne el enlace al tablero y las capturas; la [matriz de trazabilidad](../compartidos/matriz-trazabilidad-fase3.md) conecta requisitos con pruebas.

| Integrante | Rol | Área trabajada | Bitácora y retrospectiva personal |
| --- | --- | --- | --- |
| Jhonatan Ivan Guoz Tubac | Scrum Master y desarrollo | GCP, integración ERP, recuperación | [jhonatan.md](./jhonatan.md) |
| Daniel Abraham Ortiz Chinchilla | Product Owner y desarrollo | DDA, ADR, estrés y manuales | [daniel.md](./daniel.md) |
| Edison Garcia | Desarrollo | Dominio de crédito y pruebas unitarias | [edison.md](./edison.md) |
| Daniel Estuardo Salvatierra Macajola | Desarrollo | Checkout, persistencia, ERP y E2E | [estuardo.md](./estuardo.md) |
| Jaqueline Gabriela Calanche Rodriguez | Desarrollo | Puerto, adaptador y simulador ERP | [jaqueline.md](./jaqueline.md) |
| Javier Andrés Velásquez Bonilla | Desarrollo, DevOps y QA | CI/CD, seguridad y carga | [javier.md](./javier.md) |

## Planificación del incremento

El primer bloque fijó la separación de responsabilidades: el checkout mantiene pago tradicional y ofrece crédito diferido; el ERP aporta hechos de compras y mora; el dominio de crédito decide; Outbox y worker procesan efectos posteriores. Estas decisiones se documentaron en la [DDA](../compartidos/DDA-ampliacion-credito.md) y los [ADR de Fase 3](../adrs/). Permitieron que el contrato del simulador, la lógica de crédito y el frontend se desarrollaran en paralelo sin convertir la respuesta HTTP inicial en una aprobación definitiva.

El segundo bloque integró código y datos: solicitudes y obligaciones en PostgreSQL, evaluación asíncrona, exportación de ventas al ERP, historial consultable y notificaciones. En paralelo se preparó staging en Cloud Run con Cloud SQL, red y cuentas de servicio. La integración hizo visibles dependencias que no se observaban en cada módulo por separado: stock para completar una compra, exportación ERP para que exista historial, identidad comercial para consultar ese historial y estados pendientes para representar la decisión en la interfaz.

El tercer bloque se dedicó a validación y entrega. Pruebas unitarias, de integración, E2E, seguridad, carga y estrés verificaron diferentes niveles. El pipeline de GitHub Actions publicó imágenes por digest y permitió aplicar staging de forma controlada. Manuales, diagramas y reportes conservaron el resultado del incremento. El [expediente de releases](../compartidos/expediente-releases-fase3.md) reúne la secuencia de entregas; cada versión se comprueba además con sus tags y ejecuciones de CI.

## Seguimiento del backlog e impedimentos

Linear se usó para asignación y seguimiento de tickets; los commits muestran qué se integró en cada bloque. Las seis bitácoras individuales registran el propósito, lo implementado, las validaciones y el impedimento que condicionó cada parte. Las capturas del tablero son evidencia de la organización del backlog, no reemplazo del historial de cambios de cada ticket.

| Impedimento transversal | Efecto en el proyecto | Resolución integrada |
| --- | --- | --- |
| Diferencia entre `users.id` y `customers.id` | Una consulta ERP podía encontrar historial vacío para un usuario con compras. | Traducción en el borde de integración y [ADR-028](../adrs/ADR-028-id-canonico-cliente-credito.md). |
| Venta reciente interpretada como mora | Una segunda solicitud podía rechazarse antes de vencer el plazo de pago. | Regla ERP basada en vencimiento y pruebas de regresión. |
| Datos insuficientes para pruebas | Checkout o carga fallaban por stock, usuarios o exportación pendientes. | Fixtures, preparación de stock, espera de decisiones y verificación poscarga. |
| Diferencias entre entorno local y staging | Una prueba local no ejercitaba WIF, IAM, red o revisiones Cloud Run. | Smoke y pruebas de integración en staging, con [runbook de recuperación](../compartidos/recuperacion-staging.md). |
| Archivos compartidos de CI y E2E | La integración de ramas exigió resolver conflictos y estabilizar dependencias. | Ajustes a fixtures, lockfiles y ejecución del pipeline sobre el código integrado. |

## Retrospectiva del equipo

### Qué funcionó bien

**Decisiones de arquitectura compartidas.** La DDA y los ADR evitaron que la aprobación de crédito, el historial del ERP y la entrega de notificaciones se implementaran como un único flujo síncrono. La separación hizo posible probar la política sin red y ejercitar el adaptador ERP sin duplicar las reglas de negocio.

**Persistencia y procesamiento asíncrono.** La orden, la solicitud de crédito y los trabajos diferidos conservaron estados observables. Esto permitió estudiar los casos de dependencia caída, reintento y resultado posterior sin perder el recorrido del usuario.

**Pruebas en distintos niveles.** Las unitarias cubrieron reglas; la integración comprobó PostgreSQL y simuladores; las E2E recorrieron la interfaz; carga y estrés mostraron límites de la aplicación desplegada o local bajo condiciones documentadas. Los reportes se enlazan desde la [matriz](../compartidos/matriz-trazabilidad-fase3.md).

**Entrega rastreable.** Digests de imágenes, SHA, revisiones de Cloud Run y smoke permitieron asociar una validación con una versión concreta. La [guía de CI/CD](../compartidos/ci-cd-despliegue.md) documenta el procedimiento y el alcance del rollback automático.

### Qué costó más y cómo se resolvió

La primera dificultad fue **integrar datos entre sistemas**, no escribir la regla de crédito aislada. La identidad que usa la sesión web no era la clave comercial con la que el ERP consultaba ventas. Una vez corregida esa frontera, se revisó la semántica del dato: una venta impaga dentro de su plazo tampoco representa mora vencida. Ambos ajustes requirieron pruebas de regresión y documentación para que no reaparecieran al modificar fixtures o adaptadores.

La segunda dificultad fue **preparar pruebas reproducibles**. Una prueba de crédito depende de compras previas, estado de pagos, stock e intervalo de exportación; una prueba de carga añade cantidad de usuarios y capacidad para todo el perfil. Se terminó incorporando preparación, manifest, espera de trabajos y limpieza, lo que permite explicar por qué un caso pasó o falló sin atribuir al dominio problemas de datos iniciales.

La tercera fue **pasar de Docker a GCP**. IAM/OIDC, servicios internos, Cloud SQL, variables del workflow y revisiones introdujeron condiciones que el Compose no reproduce. El equipo separó despliegue, smoke, rollback de tráfico y restauración de datos. El [runbook](../compartidos/recuperacion-staging.md) documenta qué se verificó en cada ensayo y qué procedimiento corresponde cuando falla uno de esos niveles.

La cuarta fue **mantener coherente la documentación** mientras evolucionaba el código. Manuales, diagramas, matrices y reportes necesitaban referirse a las reglas y rutas finalmente integradas. Esta revisión organizó los [manuales](../manuales/README.md), la evidencia de Linear y las fichas personales en rutas distintas para que cada documento tenga un propósito claro.

### Aprendizajes y cierre

1. Un contrato de integración debe incluir **identidad, tiempo y errores**, no solo forma JSON. Los fallos más significativos de ERP aparecieron precisamente en esos tres aspectos.
2. Las pruebas de flujos asíncronos deben esperar un **estado verificable** y revisar consistencia posterior; una respuesta `202` solo confirma que comenzó el proceso.
3. El resultado de carga o recuperación siempre necesita versión, entorno y condiciones. Sin ellos, no sirve para comparar iteraciones.
4. Los documentos de entrega son parte del incremento: deben permitir reproducir comandos y localizar evidencia, no limitarse a declarar que un ticket fue completado.

El producto de la iteración quedó descrito en los [manuales técnico y de usuario](../manuales/README.md), la [DDA](../compartidos/DDA-ampliacion-credito.md), los reportes de pruebas y las bitácoras enlazadas arriba. La publicación y validación de cada release se consulta en su expediente y en GitHub.

## Linear

- [Tablero SGO-Fase3](https://linear.app/r-ayd2/team/SGO3/all)
- [Capturas, alcance y lectura de las vistas](./linear/README.md)
- [Matriz de requisitos, tickets y pruebas](../compartidos/matriz-trazabilidad-fase3.md)
