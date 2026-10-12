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

## Validación local

Desde la raíz del repositorio:

```powershell
./Fase2/infrastructure/gcp/scripts/Test-GcpPrerequisites.ps1
```

La validación comprueba cuenta/proyecto, región, facturación, APIs, Artifact
Registry y disponibilidad del motor Docker. No crea ni modifica recursos.

## Publicación inicial de imágenes

El backend y los simuladores se construyen para `linux/amd64` y se publican con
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

No se utiliza `latest` como referencia de promoción. Cada release debe señalar un
digest o una etiqueta derivada de un commit probado.
