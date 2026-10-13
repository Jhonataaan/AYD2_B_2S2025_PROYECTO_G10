# Despliegue de SGO-Logic en Google Cloud

Esta carpeta contiene la automatización operativa del ticket SGO3-18. El código
de negocio permanece en sus aplicaciones actuales; esta infraestructura traduce
el entorno local de `compose.yaml` a servicios administrados de Google Cloud.

## Topología objetivo

- **Artifact Registry:** imágenes inmutables de backend, frontend y simuladores.
- **Cloud Run:** frontend, API y una instancia por simulador.
- **Cloud Run Job:** migraciones de PostgreSQL ejecutadas antes de promover la API.
- **Worker Pool:** proceso continuo del Outbox, separado de las peticiones HTTP.
- **Cloud SQL para PostgreSQL:** estado durable compartido por API y worker.
- **Secret Manager:** credenciales y secretos; no se almacenan en scripts ni imágenes.
- **Cloud Logging y Monitoring:** logs estructurados, salud y trazabilidad operativa.

Los simuladores conservan estado en memoria. Durante el primer despliegue se
limitarán a una instancia para evitar estados divergentes; reiniciar una revisión
reinicia su escenario. Persistencia adicional requiere una decisión separada.

## Configuración actual

| Variable | Valor inicial |
| --- | --- |
| Proyecto | `sgo-logic-f3-g10` |
| Región | `us-central1` |
| Repositorio | `sgo-containers` |
| Entorno | `staging` |

`config.example.ps1` solo contiene valores no sensibles. Los secretos se crearán
en Secret Manager y se referenciarán por nombre.

## Red e identidades

Se usa una VPC personalizada con una subred regional para **Direct VPC egress**.
Cloud Run enviará a la VPC el tráfico de la base privada, sin un conector Serverless
VPC Access permanente. El tráfico hacia simuladores Cloud Run requiere configurar
también una ruta que su ingress reconozca como interna; `private-ranges-only` por sí
solo no enruta las URL `run.app` por la VPC. Ninguna credencial se almacena aquí.

```powershell
# Inspeccionar el plan sin crear recursos.
./Fase2/infrastructure/gcp/scripts/Initialize-NetworkAndIdentities.ps1

# Crear/verificar la red, subred y cuentas de ejecución.
./Fase2/infrastructure/gcp/scripts/Initialize-NetworkAndIdentities.ps1 -Apply
```

Las identidades separan API, worker, migraciones, frontend y simuladores. Este
paso **no concede roles**: el acceso a Cloud SQL, secretos e invocación de servicios
se otorgará solo cuando existan esos recursos y se conozca la necesidad concreta.

## PostgreSQL privado

El siguiente script reserva un rango de acceso privado, conecta Service Networking
a la VPC y crea una instancia zonal PostgreSQL 17 con IP exclusivamente privada,
backups diarios, recuperación puntual y protección frente a eliminación. **La
instancia consume crédito mientras esté encendida**; `db-f1-micro` no ofrece SLA.

```powershell
./Fase2/infrastructure/gcp/scripts/Initialize-PrivateSql.ps1
./Fase2/infrastructure/gcp/scripts/Initialize-PrivateSql.ps1 -Apply
```

La base de datos se llama `sgo`. Las credenciales de aplicación y migración se
configurarán en un bloque posterior con Secret Manager; no se usan contraseñas
fijas del entorno local ni se establece una contraseña para `postgres` en scripts.

**Estado verificado (11/10/2026):** `sgo-postgres-staging` está `RUNNABLE` en
`us-central1`, con IP privada `10.144.0.3` y sin IP pública. La base `sgo` existe;
están activos siete backups diarios, PITR, crecimiento de disco limitado a 20 GB y
protección de eliminación.

## Usuarios y secretos

El siguiente bloque crea credenciales aleatorias sin escribirlas en el
repositorio. `sgo_migrate` conserva privilegios para crear el esquema mediante
las migraciones; `sgo_app` recibe únicamente los roles predefinidos de lectura y
escritura para la API y el worker. Cada secreto concede acceso solo a las cuentas
de servicio que lo consumen.

```powershell
./Fase2/infrastructure/gcp/scripts/Initialize-SecretsAndDatabaseUsers.ps1
./Fase2/infrastructure/gcp/scripts/Initialize-SecretsAndDatabaseUsers.ps1 -Apply
```

El script es idempotente: no rota credenciales existentes. La rotación requiere
un procedimiento explícito para actualizar Cloud SQL y crear una nueva versión
del secreto sin interrumpir los servicios.

**Estado verificado (11/10/2026):** existen `sgo_app` y `sgo_migrate`, junto con
los cinco secretos regionales en `us-central1`, cada uno con una sola versión
habilitada. Los accesos `secretAccessor` se concedieron por secreto, no para todo
el proyecto. El contenido de las credenciales no se imprimió ni se guardó en el
repositorio.

## GitHub Actions y Workload Identity Federation

La identidad de despliegue para staging se configura con:

```powershell
./Fase2/infrastructure/gcp/scripts/Initialize-GitHubWorkloadIdentity.ps1
./Fase2/infrastructure/gcp/scripts/Initialize-GitHubWorkloadIdentity.ps1 -Apply
```

El modo predeterminado solo inspecciona. `-Apply` crea el pool y proveedor OIDC,
la cuenta `sgo-github-deploy-staging` y sus permisos. La confianza se limita al
repositorio `Jhonataaan/AYD2_B_2S2025_PROYECTO_G10` y a `develop`; no se permite
que un workflow de otra rama use esta identidad. No se crean claves JSON.

**Configuración verificada (12/10/2026):**

- Pool: `gha-staging-g10`.
- Proveedor: `github-g10`.
- `GCP_WORKLOAD_IDENTITY_PROVIDER`:
  `projects/705169245793/locations/global/workloadIdentityPools/gha-staging-g10/providers/github-g10`.
- `GCP_DEPLOY_SERVICE_ACCOUNT`:
  `sgo-github-deploy-staging@sgo-logic-f3-g10.iam.gserviceaccount.com`.
- Condición del proveedor: repositorio `Jhonataaan/AYD2_B_2S2025_PROYECTO_G10`
  y rama `refs/heads/develop`.

Esta identidad está creada en GCP. Se preparó `.github/workflows/gcp-wif-smoke.yml`
para comprobar, de forma no mutante, la autenticación WIF y la lectura de recursos
de Artifact Registry y Cloud Run. También se configuraron en GitHub las variables
de staging que consume el job. El smoke se ejecutó desde `develop` el 12/10/2026
y pasó: [ejecución de GitHub Actions #38](https://github.com/Jhonataaan/AYD2_B_2S2025_PROYECTO_G10/actions/runs/38295495171).
Validó la identidad federada y la lectura de recursos; no despliega imágenes ni
valida un flujo de compra. Los tokens usados por `Test-InternalSimulators.ps1`
provienen del metadata server de Cloud Run y solo autorizan llamadas internas a
simuladores; no prueban WIF de GitHub.

El rol `roles/artifactregistry.writer` se concede únicamente al repositorio
`sgo-containers`; `roles/iam.serviceAccountUser` se concede solo sobre las cuentas
runtime de staging y `roles/run.developer` en el proyecto de staging. No reutilizar
esta identidad para producción; producción debe tener su proyecto/identidad y
controles de aprobación separados.

El workflow de CI actual publica imágenes en GHCR y no despliega a GCP. Antes de
automatizar el despliegue, CI/CD debe publicar o copiar la imagen inmutable a
Artifact Registry y usar el digest probado. Los identificadores de proveedor y
cuenta que debe consumir el workflow se imprimen al terminar la configuración;
son identificadores, no secretos.

## Migraciones como Cloud Run Job

El job usa la misma imagen inmutable del backend, una identidad separada y la
contraseña exclusiva de `sgo_migrate`. Se conecta por Direct VPC egress a la IP
privada de Cloud SQL. Primero inspecciona y luego despliega/ejecuta:

```powershell
./Fase2/infrastructure/gcp/scripts/Deploy-Migrations.ps1
./Fase2/infrastructure/gcp/scripts/Deploy-Migrations.ps1 -Apply
```

`--max-retries=0` evita repetir automáticamente una migración fallida; TypeORM
ejecuta el conjunto en una transacción y una nueva ejecución explícita permite
recuperar el proceso conservando evidencia en Cloud Run y Cloud Logging.

**Estado verificado (11/10/2026):** la ejecución
`sgo-migrate-staging-q8kcp` terminó correctamente usando la imagen
`sha-0e76a53ca607bc5a02850e51c5fa8bee256d0073` y la conexión privada.

## Validación local

Desde la raíz del repositorio:

```powershell
./Fase2/infrastructure/gcp/scripts/Test-GcpPrerequisites.ps1
```

La validación comprueba cuenta/proyecto, región, facturación, APIs, Artifact
Registry y disponibilidad del motor Docker. No crea ni modifica recursos.

## Publicación inicial de imágenes

El backend, los simuladores y el frontend se construyen para `linux/amd64` y se publican con
una etiqueta derivada del SHA completo del commit:

```powershell
./Fase2/infrastructure/gcp/scripts/Publish-Images.ps1
```

También puede publicarse solo una imagen:

```powershell
./Fase2/infrastructure/gcp/scripts/Publish-Images.ps1 -Services backend
```

El script rechaza cambios rastreados sin confirmar para que una etiqueta `sha-*`
siempre represente exactamente el código del commit. Los archivos locales no
rastreados no forman parte de los contextos Docker.

## Orden de despliegue

1. Validar herramientas y proyecto.
2. Construir y publicar imágenes identificadas por el SHA de Git.
3. Crear Cloud SQL, identidades y secretos mínimos.
4. Ejecutar migraciones mediante un Job con la misma imagen del backend.
5. Desplegar simuladores, worker, API y frontend.
6. Ejecutar smoke tests y registrar la revisión desplegada.
7. Probar rollback moviendo tráfico a una revisión anterior.

### Despliegue de simuladores

`Deploy-Simulators.ps1` crea seis servicios internos con máximo una instancia,
para que el estado en memoria no se bifurque entre réplicas. Se exige tanto
ingress interno como autenticación IAM: API y worker obtienen un token OIDC
con audiencia igual al origen del servicio y lo envían en
`X-Serverless-Authorization`. Esto conserva el encabezado `Authorization`
que PayKlik utiliza para su clave de negocio. Ambas identidades reciben
`roles/run.invoker` por servicio; no se concede a `allUsers`. API y worker
usan `--vpc-egress=all-traffic` y Private Google Access para que Cloud Run
reconozca las llamadas como internas. No se exponen las URL al navegador.

Para evitar un corte, publicar primero la imagen con soporte OIDC, otorgar
`run.invoker`, desplegar API y worker con `CLOUD_RUN_SIMULATOR_IAM=true` y,
solo entonces, ejecutar `Deploy-Simulators.ps1 -Apply` para exigir IAM.

El modo de inspección valida proyecto e imagen sin cambiar recursos; `-Apply`
despliega los servicios. El estado de sus escenarios es efímero y puede perderse
si Cloud Run detiene la instancia, porque los simuladores son en memoria.

```powershell
./Fase2/infrastructure/gcp/scripts/Deploy-Simulators.ps1
./Fase2/infrastructure/gcp/scripts/Deploy-Simulators.ps1 -Apply
```

El job `Test-InternalSimulators.ps1 -Apply` obtiene tokens OIDC desde el
servidor de metadatos de Cloud Run y comprueba los seis `/health/ready` desde
la VPC. El frontend se publica con la misma etiqueta SHA y se despliega con
`Deploy-Frontend.ps1 -Apply`. Su proxy `/api/*` lee `API_INTERNAL_URL` en
tiempo de ejecución, por lo que no necesita recompilarse por entorno.

No se utiliza `latest` como referencia de promoción. Cada release debe señalar un
digest o una etiqueta derivada de un commit probado.

## Evidencia de staging (12/10/2026)

- API y frontend respondieron HTTP 200; el proxy del frontend entregó
  `/api/health/ready` desde la API sin URL fijada durante el build.
- El job `sgo-smoke-simulators-staging-h9bvf` obtuvo tokens OIDC y recibió
  HTTP 200 de los seis simuladores. Sus políticas IAM no incluyen `allUsers`.
- El job `sgo-smoke-payklik-staging-h6mln` consultó el listado de pagos usando
  simultáneamente OIDC y la clave de PayKlik desde Secret Manager; recibió
  HTTP 200 y el contrato esperado. Es una prueba de integración de lectura,
  **no** una compra completa ni una prueba de pagos con caída y reintentos.
- La seed de staging registró 22 movimientos `INBOUND`, uno por SKU activo,
  con 10 unidades en `DC-01`. No creó productos ni sobrescribió saldos; los
  jobs efímeros con la credencial técnica fueron eliminados al terminar.
- Una compra automatizada por el proxy del frontend creó una orden, obtuvo
  pago `APPROVED` y estado `PAID`. Repetir la clave de pago devolvió el mismo
  identificador y el cliente recibió una notificación
  `ORDER_STATUS_CHANGED`. La consulta de Outbox confirmó los trabajos de
  notificación y ERP en `SUCCESS` con un intento.
- `orders.order-placed.v1` quedó en `PENDING` con cero intentos: no tiene
  consumidor registrado, tal como se documenta en `docs/Worker_y_outbox.md`.
  No se debe presentar ese evento como procesado ni crear un handler vacío
  solo para ocultar el pendiente.
- Se creó una revisión de prueba de la API y otra del frontend; ambas
  respondieron HTTP 200 y se restauró el 100 % del tráfico a las revisiones
  estables `sgo-api-staging-00002-p8j` y `sgo-frontend-staging-00001-2fs`.
  No se probó rollback del worker ni del estado en memoria de los simuladores.

La revisión inicial de la API no adjuntaba OIDC. No debe usarse como objetivo
de rollback mientras los simuladores exijan IAM: el rollback seguro debe
apuntar a una revisión compatible. La prueba anterior valida el mecanismo de
tráfico, no declara listo el release ni sustituye una prueba end-to-end de
checkout y notificaciones.
