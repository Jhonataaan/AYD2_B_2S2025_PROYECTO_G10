# Solicitudes y dependencias de SGO3-13 (carga)

> Registro de lo que se pidió al equipo para el ticket SGO3-13, con su estado y el plan alterno si no hay respuesta.
> Contrato de carga: [`carga-contrato-y-perfiles.md`](./carga-contrato-y-perfiles.md).
> Responsable del ticket: Javier (202307775). Solicitud enviada: **2026-10-11**.
> Fecha de entrega final de Fase 3: **2026-10-14**.

## 1. Mensaje enviado al equipo

```
Hola equipo, subí a mi rama el contrato de carga de SGO3-13 (perfiles LOAD-01..05,
SLO propuestos y diseño del harness):
https://github.com/Jhonataaan/AYD2_B_2S2025_PROYECTO_G10/blob/202307775/sgo3-13-perfiles-de-carga/Fase3/docs/carga-contrato-y-perfiles.md

Ningún valor está aprobado y el ticket pide fijar los SLO antes de declarar éxito.
Necesito, idealmente hoy o mañana:

1. Todos: aprobar o corregir los SLO "por aprobar" (estado < 5 s, operaciones < 3 s)
   y definir los "a definir por el equipo": p99, tasa máxima de errores, throughput
   y proporción crédito/tradicional.
2. Daniel (SGO3-16): confirmar que k6 (imagen grafana/k6) y la estructura
   Fase3/load/ te sirven para estrés. Lo vas a reutilizar con perfiles stress-*.json.
3. Dueños de SGO3-9 y SGO3-15: hoy la solicitud de crédito vive en memoria de cada
   réplica y el adaptador del ERP (PR #31) no está conectado a la elegibilidad. Por
   eso no puedo verificar la coherencia pedido/crédito (C10 a C12). ¿Van a persistirla
   o conectarlo antes del 14/10?
4. Jhonatan (SGO3-18): ¿habrá entorno cloud de pruebas con URL y forma de crear
   fixtures (acceso a la BD o túnel)? Sigue pendiente también la topología del deploy
   (VM con compose + Nginx o Cloud Run), que afecta a SGO3-11.
```

## 2. Seguimiento

Plazo de respuesta propuesto: **lunes 2026-10-12, por la tarde**. Pasado ese plazo se continúa con el plan alterno de cada fila.

| # | A quién | Qué se pidió | Estado | Respuesta (fecha) | Plan alterno si no hay respuesta |
|---|---|---|---|---|---|
| 1 | Todo el equipo | Aprobar o corregir los SLO "por aprobar" y definir los "a definir por el equipo" (p99, tasa máxima de errores, throughput, proporción crédito/tradicional) | Pendiente | — | Se mide con los valores propuestos y se reportan los números **sin declarar éxito**, indicando que la aprobación está pendiente |
| 2 | Daniel Chinchilla (SGO3-16) | Confirmar que k6 y `Fase3/load/` sirven como harness de estrés compartido | Pendiente | — | Se continúa; cualquier objeción debe llegar **antes** de construir el núcleo k6, donde se fija la herramienta |
| 3 | Dueños de SGO3-9 y SGO3-15 (por confirmar) | Persistir la solicitud de crédito o conectar el adaptador ERP antes del 14/10 | Pendiente | — | Las verificaciones C10 a C12 se reportan como **no verificables hoy** y se documenta como límite conocido |
| 4 | Jhonatan (SGO3-18) | Entorno cloud de pruebas (URL), forma de crear fixtures (acceso a la BD o túnel) y topología del deploy | Pendiente | — | Se mide solo en local y se documenta la diferencia local vs. entorno representativo como límite. La topología sigue bloqueando el cierre real de SGO3-11 |

Valores posibles de **Estado**: Pendiente, Respondido, Aprobado, Rechazado, Sin respuesta (plan alterno aplicado).

## 3. Trabajo que continúa sin esperar respuestas

Nada de lo siguiente depende de las solicitudes anteriores:

- Acceso SQL configurable para fixtures (`Fase3/load/fixtures/lib/db.mjs`).
- Preparación de usuarios, SKU y stock aislados por corrida (`prepare.mjs`, con manifest por run-id).
- Limpieza idempotente por run-id (`cleanup.mjs`).
- Salvaguardas de destino: lista de hosts permitidos y confirmación igual al hostname.

Con las respuestas pendientes se retoma:

- Núcleo k6 y flujos de compra: tras la confirmación de Daniel (fila 2).
- Verificación de consistencia C10 a C12: tras la respuesta sobre SGO3-9 y SGO3-15 (fila 3).
- Mediciones finales: tras entorno y SLO (filas 1 y 4).

## 4. Límites que quedan documentados si no hay respuesta

- Las mediciones locales usan adaptadores de crédito **fake**: miden la ruta como línea base, no la decisión de crédito real.
- La coherencia entre pedido y solicitud de crédito no se puede verificar mientras la solicitud viva en memoria de cada réplica.
- Sin umbrales aprobados, el reporte presenta resultados pero no declara éxito de ningún perfil.
- Sin entorno cloud, no hay medición en un entorno representativo.

## 5. Bitácora de respuestas

Registrar aquí cada respuesta con fecha, quién la dio y su efecto en el contrato.

| Fecha | Quién | Respuesta | Efecto en el contrato o en el plan |
|---|---|---|---|
| — | — | — | — |
