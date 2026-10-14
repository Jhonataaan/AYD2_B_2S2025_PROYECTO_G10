# Proceso de release — Fase 3

> Responsable del documento: Javier (202307775), SGO3-11. Infraestructura y valores del entorno: Jhonatan (SGO3-18).
> Complementa [`ci-cd-despliegue.md`](./ci-cd-despliegue.md) (flujo del workflow, despliegue por digest, smoke y rollback) y [`recuperacion-staging.md`](./recuperacion-staging.md) (ensayo de reversión y restauración).
> Sin identificadores de GCP: servicio, proyecto y región se escriben como `<servicio>`, `<proyecto>` y `<región>`.

## 1. Procedimiento

1. **Preparar la release en `develop`.** Todo lo que entra a la release ya está fusionado en `develop` por PR, y el último `push` a `develop` tiene el CI en verde, incluido el job `images`. Ese `push` publica las imágenes en GHCR y en Artifact Registry con la etiqueta `sha-<commit>` y el mismo digest. Anotar el **commit completo** de `develop` que se libera (`git rev-parse origin/develop`).
2. **PR de `develop` a `main`.** Abrir un PR con base `main`. El CI del PR construye sin publicar. Fusionar con *merge commit*, sin *squash*, para que el commit de `develop` siga siendo ancestro de `main`.
3. **Tag `vN`.** Crear un tag anotado sobre el commit fusionado en `main`, con un mensaje que diga qué contiene (`Release N - Fase 3: <resumen>`), y subirlo. El `push` del tag publica las imágenes **solo en GHCR**, con el nombre del tag, porque la identidad WIF de staging no confía en tags (`ci-cd-despliegue.md`, sección 1).
4. **Desplegar a staging.** Lanzar `workflow_dispatch` del workflow `CI` **sobre `develop`**, con `apply=true` y `sha=<commit completo de develop del paso 1>`. Agregar `deploy_simulators=true` si cambió el código de los simuladores o sus variables; **en `v4` es obligatorio**, para que staging tome el cambio del ERP (solo cuenta como impaga la venta vencida). **No sirve el commit de merge de `main`:** no está en `develop` y no tiene imagen en Artifact Registry.
5. **Verificar.** El job aplica migraciones, worker, API y frontend por `@sha256`, y después ejecuta el smoke (`GET <frontend>/api/health/ready`). Registrar el identificador de la ejecución en la sección 7 de `ci-cd-despliegue.md`.

## 2. Cómo volver atrás

| Situación | Acción |
| --- | --- |
| El smoke del despliegue falla | Automático: el job devuelve el 100 % del tráfico de API y frontend a la revisión anterior y termina en rojo (`ci-cd-despliegue.md`, pasos 6 y 7). |
| La release desplegada tiene un defecto, pero las migraciones son compatibles hacia atrás | Volver a lanzar el paso 4 con el `sha` de `develop` de la **release anterior**. Despliega también el worker, que no tiene traslado de tráfico. |
| Hace falta revertir rápido solo el tráfico de API o frontend | `gcloud run services update-traffic <servicio> --project=<proyecto> --region=<región> --to-revisions=<revisión anterior>=100`, como en el ensayo de [`recuperacion-staging.md`](./recuperacion-staging.md). |
| Hubo daño en los datos | Las migraciones son hacia adelante y no se revierten. Detener a los escritores, conservar la evidencia y seguir la restauración de la base de `recuperacion-staging.md`. El rollback de Cloud Run no la sustituye. |

## 3. Mapa de releases

Sacado de `git tag` y `git log` (consulta del 14/10/2026). El contenido resume los mensajes de los commits entre tags; no agrega nada que no esté en ellos.

| Tag | Commit | Fecha del tag | Etiquetó | Mensaje del tag | ¿En `main`? | ¿En `develop`? |
| --- | --- | --- | --- | --- | --- | --- |
| `v1` | `cf55ff3` (merge del PR #38 a `main`) | 12/10/2026 | 202300503 | Release 1 - Fase 3 | Sí | **No** |
| `v2` | `bd26841` (merge de `guoztubacc/fix-erp-export-interval-3m` en `develop`) | 12/10/2026 | 202300503 | Release 2 - Fase 3 | Sí | Sí |
| `v3` | `5b4076a` (merge de `develop` en `guoztubacc/sgo3-v3-release`) | 13/10/2026 | 202300503 | Release 3 - Fase 3: checkout y notificaciones | Sí (es la punta de `main`) | **No** |
| `v4` | — | — | — | — | — | **Pendiente** |

Los tags de Fase 2 (`v1.0.0`, `v1.1.0`, `v1.2.0` y `v1.2.1`) también existen y no forman parte de este mapa.

**Contenido según `git log`** (commits sin merge entre tags):

- **`v1`** (`v1.2.1..v1`, 50 commits):
  - Workflow de CI con pruebas e imágenes en GHCR.
  - Contratos, dominio, solicitudes, decisión y migraciones del crédito propio.
  - Historial crediticio del simulador ERP y su adaptador.
  - Orquestación del crédito en el checkout.
  - Primer despliegue a Google Cloud (red privada, Cloud SQL, migraciones privadas y simuladores autenticados).
  - Documentación de arquitectura de Fase 3.
- **`v2`** (`v1..v2`, 37 commits):
  - Etapa de deploy a staging en modo seco, con smoke y rollback.
  - Imágenes en Artifact Registry por digest.
  - Identidad WIF y su smoke.
  - Harness de carga: fixtures, núcleo k6, LOAD-01 y calentamiento.
  - Decisiones de crédito y notificaciones SSE.
  - Carga de inventario e intervalo de exportación al ERP.
- **`v3`** (`v2..v3`, 15 commits):
  - Política de crédito v1.1 con pagos ERP.
  - Historial ERP persistente.
  - Flujo k6 de crédito, LOAD-03 a LOAD-05 y verificación post-carga.
  - Documentación de la prueba ERP y del ensayo de rollback en staging.
  - Aunque el mensaje del tag dice "checkout y notificaciones", las notificaciones SSE entraron en `v2`.
- **Pendiente para `v4`** (`v3..origin/develop`, 16 commits a la fecha):
  - Correcciones y pruebas de seguridad del crédito (SGO3-14).
  - Id canónico del crédito (ADR-028) e impagas solo vencidas en el ERP.
  - E2E de experiencia de compra.
  - Documentación de la restauración aislada de Cloud SQL.

## 4. Limitaciones conocidas

- **`v1` y `v3` no están en `develop`.** Sus commits son merges que solo existen en `main` o en una rama de release. Por eso **no tienen imagen en Artifact Registry con ese `sha`** (Artifact Registry solo recibe `push` a `develop`), y el paso 4 no puede desplegarlos tal cual.
  - Para reproducirlos en staging habría que desplegar el commit de `develop` con el mismo contenido. Por ejemplo, el de `v3` contiene el árbol de `develop` fusionado en ese momento.
  - Tienen imágenes en GHCR con el nombre del tag solo si el job `images` terminó bien al subir el tag; este documento no lo verificó.
- **`v2` sí está en `develop`.** No se verificó desde este equipo si su `push` publicó la imagen en Artifact Registry.
- **Las releases `v1` a `v3` no corresponden a hitos distintos:** son cortes acumulativos de días consecutivos, y su contenido se solapa con lo planificado para cada release del curso.
- **`v4` está pendiente.** Requiere el PR de `develop` a `main`, el tag y su despliegue con `workflow_dispatch` sobre `develop`, `apply=true`, el `sha` del commit de `develop` y `deploy_simulators=true`. Hasta entonces, staging corre una versión anterior a las correcciones de SGO3-14: los dos despliegues reales por CI son del 12 y 13/10 (`ci-cd-despliegue.md`, sección 7.2).
