# Requisitos a SGO3-18 para SGO3-11 y SGO3-13

> **Quién pide:** Javier (202307775), responsable de SGO3-11 (CI/CD) y SGO3-13 (carga).
> **A quién:** Jhonatan, responsable de SGO3-18 (despliegue en la nube y operación).
> **Entrega final de Fase 3:** 2026-10-14.
> **Fecha de solicitud:** ____ (completar al enviarla).
>
> **Qué no poner en este documento:** contraseñas, tokens, números de proyecto, IP, cuentas de servicio ni URLs de staging. Esos valores se cargan como variables o secretos del repositorio, o se entregan por un canal privado. Aquí solo se registra el **nombre** y si ya está entregado.
>
> **Origen de lo que se afirma:** sale de leer los workflows, scripts y documentos del repositorio, no de probar contra GCP. Si algo no es correcto, corrígelo en la respuesta.

## 1. Qué depende de esto

| Ticket | Qué ya está hecho | Qué no se puede cerrar sin SGO3-18 |
| --- | --- | --- |
| **SGO3-11** (CI/CD) | CI con build, lint, typecheck, pruebas, integración e2e; publicación de imágenes; etapa de deploy a staging por digest en modo seco (`Fase3/docs/ci-cd-despliegue.md`) | Primer despliegue real, releases desplegadas en la nube (mínimo 4) y evidencia de rollback real |
| **SGO3-13** (carga) | Contrato de carga, fixtures y núcleo k6 (`Fase3/docs/carga-contrato-y-perfiles.md`) | Mediciones en un entorno representativo. Sin él, se mide en local y se documenta como límite |

## 2. Resumen

Prioridad **Alta** = bloquea algo de la entrega del 14/10.

| ID | Requisito | Ticket nuestro | Prioridad | Estado | Respuesta (fecha) |
| --- | --- | --- | --- | --- | --- |
| R1 | WIF y despliegue de releases | SGO3-11 | Alta | Pendiente | — |
| R2 | Permisos de la cuenta de deploy | SGO3-11 | Alta | Pendiente | — |
| R3 | Cargar variables de deploy y activar el interruptor | SGO3-11 | Alta | Pendiente | — |
| R4 | Registro de imágenes y alcance del deploy automático | SGO3-11 | Media | Pendiente | — |
| R5 | Environment `staging`, aprobación y presupuesto | SGO3-11 | Media | Pendiente | — |
| R6 | Identidad para producción y tags | SGO3-11 | Baja | Pendiente | — |
| R7 | Acceso a la base para los fixtures de carga | SGO3-13 | Alta | Pendiente | — |
| R8 | Credencial de inventario y stock de pruebas | SGO3-13 | Alta | Pendiente | — |
| R9 | Condiciones del ERP durante las corridas | SGO3-13 | Media | Pendiente | — |
| R10 | Autorización, ventana y tope de costo para la carga | SGO3-13 | Alta | Pendiente | — |
| R11 | Métricas de CPU y memoria | SGO3-13 | Baja | Pendiente | — |
| R12 | Quitar identificadores de los documentos del repositorio | SGO3-11 y SGO3-13 | Media | Pendiente | — |

Valores de **Estado**: Pendiente, Respondido, Entregado, Rechazado, Sin respuesta (plan alterno aplicado).

## 3. Detalle

### R1. WIF y despliegue de releases (SGO3-11)

- **Qué se pide:** confirmar que las releases se desplegarán con `workflow_dispatch` sobre `develop`, pasando el `sha` del commit etiquetado. Opcional: añadir `assertion.environment == 'staging'` a la condición del proveedor, para que la aprobación del environment sea obligatoria.
- **Por qué:** el proveedor solo confía en `refs/heads/develop`. Los tags `v*` y los pull requests no se pueden autenticar, y el enunciado exige releases desplegadas.
- **Si no hay respuesta:** se despliega siempre desde `develop`, sin exigir environment, y se documenta.

### R2. Permisos de la cuenta de deploy (SGO3-11)

- **Qué se pide:** confirmar que la cuenta de deploy puede (a) desplegar Worker Pools, (b) ejecutar Cloud Run Jobs (migraciones), (c) usar la subred (Direct VPC egress) y (d) leer Cloud SQL. Si no puede leer Cloud SQL, entregar el host como variable `STAGING_DB_HOST`.
- **Por qué:** hoy la cuenta tiene `run.developer`, `artifactregistry.writer` e `iam.serviceAccountUser`, y los scripts originales consultan la instancia de Cloud SQL.
- **Si no hay respuesta:** el primer despliegue real fallará en esos pasos, y la etapa queda en modo seco.

### R3. Variables de deploy e interruptor (SGO3-11)

- **Qué se pide:** cargar como variables de repositorio las que lista la sección 4 de `Fase3/docs/ci-cd-despliegue.md` (solo nombres en el repositorio) y aclarar los nombres que difieren entre documentos, por ejemplo el de la variable del connection name. Cuando un `workflow_dispatch` en modo seco termine en verde, activar `STAGING_DEPLOY_ENABLED=true`.
- **Por qué:** sin las variables, el deploy falla nombrándolas. El interruptor evita que cada push a `develop` quede en rojo mientras tanto.
- **Si no hay respuesta:** en push el deploy queda omitido, y `workflow_dispatch` falla con un mensaje claro.

### R4. Registro de imágenes y alcance del deploy automático (SGO3-11)

- **Qué se pide:** confirmar que (a) el CI publica el mismo build en GHCR y en Artifact Registry en pushes a `develop`, y que se despliega por `@sha256`; (b) los simuladores no entran en el deploy automático, salvo con un input explícito.
- **Por qué:** no reconstruir artefactos entre las pruebas y el despliegue. Volver a desplegar un simulador borra su estado en memoria.
- **Si no hay respuesta:** se mantiene así y queda documentado.

### R5. Environment `staging`, aprobación y presupuesto (SGO3-11)

- **Qué se pide:** decidir si se crea un environment `staging` con aprobación, quién aprueba, y quién autoriza el costo de cada despliegue real.
- **Por qué:** `apply=true` crea revisiones y consume capacidad. El contrato de variables aún tiene sin respuesta quién aprueba la promoción y el presupuesto.
- **Si no hay respuesta:** `apply=true` solo se lanza a mano y de forma explícita.

### R6. Identidad para producción y tags (SGO3-11)

- **Qué se pide:** confirmar que en Fase 3 no habrá despliegue a producción ni identidad de producción, y que el entorno cloud de entrega es staging.
- **Por qué:** el proveedor actual solo confía en `develop`.
- **Si no hay respuesta:** se documenta que el entorno de entrega es staging.

### R7. Acceso a la base para los fixtures de carga (SGO3-13)

- **Qué se pide:** una forma de ejecutar `prepare` y `cleanup` contra Cloud SQL, que solo tiene IP privada. Opciones: un Cloud Run Job dentro de la VPC (mismo patrón que migraciones y seed), Cloud SQL Auth Proxy desde un recurso dentro de la VPC, o la alternativa que prefiera. Además, un usuario de base dedicado para carga con permisos mínimos (hoy `sgo_app` tiene lectura y escritura general). **No se pide IP pública.**
- **Por qué:** los fixtures crean usuarios y SKU de prueba por SQL. Sin acceso no se pueden preparar corridas en staging.
- **Si no hay respuesta:** se mide en local (compose) y se documenta como límite.

### R8. Credencial de inventario y stock de pruebas (SGO3-13)

- **Qué se pide:** la credencial de una cuenta con rol INVENTORY, entregada **fuera del repositorio** (para `LOAD_STOCK_PASSWORD`), y confirmar que se pueden crear SKU de carga propios.
- **Por qué:** la seed de staging deja 22 movimientos de 10 unidades en DC-01, que no alcanzan para carga.
- **Si no hay respuesta:** mismo plan alterno que R7.

### R9. Condiciones del ERP durante las corridas (SGO3-13)

- **Qué se pide:** durante las corridas, ERP con `--min=1` (su historial vive en memoria y se pierde al escalar a cero), y fijar `ERP_EXPORT_INTERVAL_MS` en el deploy del worker.
- **Por qué:** sin eso, los clientes de crédito calentados se pierden. Además, en local el intervalo es de 3 minutos y en staging el valor por defecto es de 30, así que los resultados no son comparables.
- **Si no hay respuesta:** se registra el valor efectivo en cada reporte y se documenta la divergencia.

### R10. Autorización, ventana y tope de costo para la carga (SGO3-13)

- **Qué se pide:** autorización explícita para ejecutar pruebas de carga contra staging, una ventana de horario (para no coincidir con sus despliegues) y un tope de costo aceptable.
- **Por qué:** la carga consume capacidad y presupuesto compartidos. La capacidad actual es de 2 instancias de API con concurrencia 40 y 1 worker.
- **Si no hay respuesta:** no se ejecuta carga contra staging.

### R11. Métricas de CPU y memoria (SGO3-13)

- **Qué se pide:** una forma de leer CPU y memoria de los servicios durante las corridas: Cloud Monitoring en solo lectura, o exportar las gráficas de la ventana.
- **Por qué:** en local se miden con `docker stats`; en Cloud Run no existe.
- **Si no hay respuesta:** se reportan solo las métricas del cliente (latencias y errores).

### R12. Quitar identificadores de los documentos (SGO3-11 y SGO3-13)

- **Qué se pide:** sustituir por nombres de variable los identificadores escritos en los documentos del repositorio: número e ID de proyecto, ruta del proveedor WIF, cuenta de deploy, connection name, URL pública del frontend y, sobre todo, la **IP privada de Cloud SQL**. Afecta a `Fase3/docs/ci-cd-contrato-variables.md` y a `Fase2/infrastructure/gcp/README.md`.
- **Por qué:** no son secretos, pero no hace falta que estén en el repositorio.
- **Si no hay respuesta:** queda documentado.

## 4. Mensaje para enviar

```
Jhonatan, dejé en el repo la lista de lo que necesito de SGO3-18 para cerrar
SGO3-11 (deploy) y SGO3-13 (carga):
Fase3/docs/requisitos-sgo3-18.md

Cada requisito tiene su detalle y lo que haré si no hay respuesta. Los que más me
bloquean antes del 14/10 son:
- R1 y R2: cómo desplegar las releases (los tags no autentican por WIF) y los
  permisos de la cuenta de deploy.
- R3: las variables del deploy y activar STAGING_DEPLOY_ENABLED.
- R7, R8 y R10: acceso a la base para los fixtures, la credencial de inventario
  y tu autorización para la carga en staging.

Puedes responder en la tabla del §2 o en el hilo del equipo, y yo lo registro. No
pegues valores sensibles en el repo: solo nombres, y lo demás por un canal privado.
```

## 5. Bitácora de respuestas

Registrar cada respuesta con fecha, quién la dio y su efecto en el plan.

| Fecha | Quién | Requisitos | Respuesta | Efecto |
| --- | --- | --- | --- | --- |
| 2026-10-12 | Jhonatan (SGO3-18) | R1, R4, R6 | La topología de entrega es Cloud Run en staging, no VM con Compose. Para una release etiquetada, usar `workflow_dispatch` desde `develop` con el SHA del commit etiquetado; el proveedor WIF actual no admite autenticación desde el ref del tag. Las imágenes se publican en GHCR y Artifact Registry y el deploy debe usar digest. Los simuladores solo se redespliegan con el input explícito. No se planea despliegue de producción en esta fase. | Javier puede mantener ese flujo en SGO3-11; todavía falta ejecutar y verificar un `apply` del pipeline. |
| 2026-10-12 | Jhonatan (SGO3-18) | R3, R5 | Están configuradas las cinco variables básicas de GCP/WIF. Las variables adicionales de runtime, red, base y secretos de la sección 4 aún no están completas; `STAGING_DEPLOY_ENABLED` no debe activarse antes de un modo seco verde. La aprobación con environment `staging` y el responsable del costo requieren acuerdo del equipo. | El CD real sigue pendiente; no se declara listo por la existencia del workflow. |
| 2026-10-12 | Jhonatan (SGO3-18) | R2, R7 | Cloud SQL permanece en IP privada. Se desplegó `sgo-load-fixtures-staging` como Cloud Run Job con Direct VPC egress y cuenta runtime propia. El usuario SQL `sgo_load_fixture` tiene grants sobre las tablas usadas por los fixtures, no el acceso general de `sgo_app`. Se verificaron `prepare` y `cleanup` con la corrida `smoke1210` (1 cliente, 2 SKU); cleanup desactivó ambos SKU/productos y el cliente. Sigue pendiente comprobar con un primer `apply` los permisos de la cuenta de deploy del CI, especialmente Worker Pools. | Javier ya dispone de una vía reproducible para preparar y limpiar fixtures de staging; no se abrió Cloud SQL a internet. Véase `Fase3/load/fixtures/README-cloud.md`. |
| 2026-10-12 | Jhonatan (SGO3-18) | R8 | La cuenta existente `inventario@megastore.com` fue restablecida mediante un Cloud Run Job limitado a `INVENTORY`. La contraseña se entrega fuera del repositorio para `LOAD_STOCK_PASSWORD`. Se cargaron 100 unidades por SKU activo en cada una de las 34 ubicaciones físicas de staging; verificación posterior: 22 SKU, 34 ubicaciones por SKU y ningún saldo físico inferior a 100. Los SKU exclusivos de carga pueden prepararse con un `run-id` aislado y limpiarse al terminar. | Hay cuenta y stock de demostración utilizables; no registrar la contraseña en Git ni en este documento. |
| 2026-10-12 | Jhonatan (SGO3-18) | R9, R10, R11, R12 | El intervalo ERP previsto es 180000 ms y durante carga ERP necesita mínimo 1 mientras conserve historial en memoria. Las corridas pueden ejecutarse cuando el equipo lo necesite, una a la vez y sin despliegues concurrentes; el permiso IAM no tiene restricción horaria. Se creó el presupuesto mensual `SGO Fase3 staging USD 10`, con alertas 50/75/90/100 % y forecast 100 %; alerta, no corta gasto. Javier puede ejecutar el Job y leer Cloud Run/Logging, pero no secretos ni Cloud SQL. La sustitución de identificadores en los documentos señalados sigue pendiente. | R10 queda respondido para las corridas de Fase 3. Debe detenerse ante alerta de 90 %, ejecutar cleanup y reportar configuración/costo. R11 y R12 conservan trabajo pendiente. |
