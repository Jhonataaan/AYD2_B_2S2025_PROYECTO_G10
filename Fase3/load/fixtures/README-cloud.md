# Fixtures de carga en staging (Cloud Run Job)

La imagen `Dockerfile` incluye Node 24, `psql` y los scripts de Javier. Usa la
misma VPC privada que el Job de migraciones; **no** abre Cloud SQL a internet.
La imagen se despliega por digest, no por un tag mutable.

## Seguridad y responsabilidades

- `setup-db.sql` crea `sgo_load_fixture` y concede acceso solo a las tablas que
  usan `prepare.mjs` y `cleanup.mjs`. Se ejecuta una vez con la cuenta de
  migraciones; esa cuenta **no** se usa para las corridas de carga.
- La contraseña SQL del usuario de fixtures vive en Secret Manager. La cuenta
  runtime del Job solo puede leer ese secreto y el de inventario.
- `prepare` necesita `LOAD_STOCK_PASSWORD` para registrar movimientos por la
  API. `cleanup` identifica los datos por `run-id` aun si el contenedor anterior
  ya terminó y se perdió su manifest local.
- La contraseña SQL debe contener solo letras, números, `-` y `_`, porque
  `run-cloud.sh` la incorpora a una URL de conexión que nunca se imprime.
- No ejecutar las corridas de carga sin ventana y límite de costo acordados.

## Modos de la imagen

`setup` crea el rol y sus grants; requiere `DB_USER=sgo_migrate`, su secreto
`DB_PASSWORD` y `LOAD_DB_PASSWORD` (secreto del usuario de fixtures).

`prepare --run-id <id> --users <n> --throughput-iterations <n>` crea los datos
de esa corrida; requiere `DB_USER=sgo_load_fixture`, su secreto `DB_PASSWORD`,
`LOAD_STOCK_PASSWORD`, `TARGET_URL`, `LOAD_ALLOWED_HOSTS`,
`LOAD_TEST_CONFIRM` y `LOAD_TARGET_ENV=staging`.

`cleanup --run-id <id>` desactiva únicamente los datos de esa corrida.
Repetirlo es seguro; el `run-id` debe ser exactamente el de `prepare`.

El Job de staging desplegado se llama `sgo-load-fixtures-staging`. Ejemplo
desde una cuenta autorizada de GCP, tras acordar la ventana de carga:

```powershell
gcloud run jobs execute sgo-load-fixtures-staging --region=us-central1 --args='prepare,--run-id=micorrida01,--users=25,--throughput-iterations=500' --wait
gcloud run jobs execute sgo-load-fixtures-staging --region=us-central1 --args='cleanup,--run-id=micorrida01' --wait
```

La cuenta de Javier necesita permiso para **ejecutar ese Job**, o Jhonatan
puede lanzarlo por él durante la ventana acordada. No se entrega acceso SQL
directo ni la contraseña de la base.

## Acceso y control de costo acordados

- Principal autorizado: `javierandresvelasquez36@gmail.com`, cuenta encontrada
  en sus commits. Tiene `run.invoker` únicamente sobre el Job de fixtures,
  además de lectura de Cloud Run y Logging para comprobar ejecuciones. No tiene
  acceso a secretos ni acceso SQL directo.
- Ventana autorizada para las corridas de Fase 3: **13 de octubre de 2026,
  08:00–22:00, hora de Guatemala**, siempre que no haya un despliegue en curso.
- Solo una corrida de carga a la vez. `prepare` y `cleanup` tienen un timeout
  máximo de 10 minutos, una tarea, 1 CPU, 512 MiB y cero reintentos automáticos.
- Se creó el presupuesto mensual `SGO Fase3 staging USD 10`, filtrado al
  proyecto, con alertas de gasto al 50 %, 75 %, 90 % y 100 %, y una alerta de
  previsión al 100 %. **El presupuesto alerta pero no apaga recursos**.
- La corrida debe detenerse si se recibe una alerta del 90 %, si hay errores
  sostenidos que invalidan la medición o si un servicio permanece escalado
  después de terminar. El responsable ejecuta `cleanup` aun si k6 falla.

El Job configura `LOAD_USER_TEMPLATE_EMAIL=cliente.carga@megastore.com`:
la cuenta plantilla y la cuenta de inventario tienen credenciales de prueba
que deben entregarse por un canal privado, nunca en el repositorio.

En los tres modos se configuran `DB_HOST` (IP privada), `DB_PORT=5432` y
`DB_NAME=sgo`. Los secretos se inyectan como variables de Cloud Run, nunca
como flags de línea de comandos ni en los documentos del repositorio.
