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
| 1 | Todo el equipo | Aprobar o corregir los SLO "por aprobar" y definir los "a definir por el equipo" (p99, tasa máxima de errores, throughput, proporción crédito/tradicional) | **Aprobado en parte** | 2026-10-13, 20:00 (hora de Guatemala): aprobó todo el equipo (comunicado por Javier, sin acta). Aprobados los tres SLO que tenían valor: p95 de consulta de estado < 5 s, p95 de operaciones de usuario < 3 s y p95 de consulta de pagos < 1 s. Los demás quedan **sin valor definido** | Los tres SLO aprobados se comparan con las corridas reducidas como "cumple en esta muestra local" (`carga-resultados.md`, sección 2.3); los que no tienen valor definido no se evalúan |
| 2 | Daniel Chinchilla (SGO3-16) | Confirmar que k6 y `Fase3/load/` sirven como harness de estrés compartido | Pendiente | — | Se continúa; cualquier objeción debe llegar **antes** de construir el núcleo k6, donde se fija la herramienta |
| 3 | Daniel Estuardo Salvatierra (SGO3-9) y Edison Garcia (SGO3-3) | **Respondido en parte por el código:** la persistencia de solicitudes y la conexión con el ERP llegaron en develop (PR #33 y #35). **Nueva pregunta:** ¿se corrigen antes del 14/10 los dos defectos del checkout de crédito? (a) **id del cliente:** `customerId = user.customerId \|\| user.id` (`checkout.service.ts:112`) mientras la orden usa `users.id` (`:218`); `createApplication` con `customers.id` (`:373-375`) choca con la FK a `identity.users` y el `catch {}` lo oculta (`:382`); `GET .../credit-application` compara con `customers.id` (`:455`). Efecto observado en la sonda del 12/10: 0 solicitudes al hacer el checkout; la solicitud la crea el barrido de recuperación a los 139.9 s, y el `GET` devuelve `null` incluso con la solicitud aprobada. (b) **reserva retenida:** el checkout reserva (`:131`) antes de evaluar la elegibilidad (`:166-186`), así que un `400` de crédito deja la reserva `ACTIVE` hasta el TTL (900 s) | Respondido en parte | 2026-10-11 (PR #33 y #35, por código); defectos pendientes | Se mide con los defectos documentados como límite: C10 se verifica por SQL tras el barrido; el tiempo hasta la decisión se reporta por SQL separando espera y evaluación; el stock de crédito se sobredimensiona |
| 4 | Jhonatan (SGO3-18) | Entorno cloud de pruebas (URL), forma de crear fixtures (acceso a la BD o túnel), **credencial del usuario de stock** (usuario INVENTORY o ADMIN y su contraseña, entregada fuera del repositorio para `LOAD_STOCK_PASSWORD`) y topología del deploy | Respondido; **staging no medido** | 2026-10-12: staging está desplegado en Cloud Run y la URL pública del frontend ya existe; solicitarla por el canal del equipo o usar la variable del entorno, sin copiarla a este documento. Cloud SQL usa IP privada. El Job `sgo-load-fixtures-staging` ejecuta `prepare` y `cleanup` mediante Direct VPC egress con usuario SQL `sgo_load_fixture` de permisos limitados; la corrida `smoke1210` creó y limpió 1 cliente y 2 SKU. La cuenta `inventario@megastore.com` funciona; su contraseña se entrega fuera del repositorio. Hay 100 unidades por SKU activo en cada ubicación física (22 SKU × 34 ubicaciones, verificado). Javier ya puede ejecutar el Job y leer su estado/logs. Las corridas pueden ejecutarse cuando el equipo lo necesite, una a la vez y sin despliegues concurrentes; el permiso no tiene restricción horaria. Existe un presupuesto mensual de alerta de USD 10. Instrucciones en `../load/fixtures/README-cloud.md`. **2026-10-14:** no se midió staging; el equipo aceptó como entorno representativo el stack local de Docker Compose (comunicado por Javier, sin acta). | La topología, el acceso a fixtures, el stock, los permisos y la autorización operativa ya no bloquean. El presupuesto genera alertas y no constituye un corte automático. Por la decisión del 14/10/2026, el acceso a la base del entorno y la credencial del usuario de inventario quedan **no requeridos por esta decisión** (se conservan como registro de lo pedido y respondido). |
| 5 | Dueños del simulador ERP (202100204, 202202768) | Una forma reproducible de tener clientes elegibles para crédito | **Flujo E2E local y fixture de carga validados** | 2026-10-13: sonda, fixture y limpieza completos | Dos checkouts PayKlik sin pagar ya no vuelven elegible al cliente. La sonda `backend/scripts/verify-erp-credit-flow.mjs` registró un cliente nuevo, cargó stock por API, realizó 2 compras pagadas, verificó 4 jobs ERP en `SUCCESS` y obtuvo historial 2 compras/2 pagos y elegibilidad `ELIGIBLE` v1.1 en 30 s. También pasó el `prepare.mjs` real con `--credit-users 1 --credit-warmup 2`: 2 ventas y 2 pagos ERP en `SUCCESS`, cliente `ELIGIBLE`; las ventas tardaron 86,3 s y los pagos 6,2 s por reintentos reales. Pasó `cleanup.mjs` del mismo run. El historial ERP sigue en memoria y se pierde al reiniciar. |
| 6 | Equipo (cambio introducido por 202202768 en PR #36) | Decidir el intervalo de exportación al ERP: `ERP_EXPORT_INTERVAL_MS`, 180000 (3 min) por defecto en `compose.yaml:37` frente a 1800000 (30 min) en el código (`erp-export.sweeper.ts:37-40`); no figura en `.env.example`. Registrar la decisión en un ADR | Pendiente | — | Cada corrida fija el valor explícitamente y lo anota en su reporte; solo se comparan corridas con el mismo intervalo |
| 7 | Javier (SGO3-14), con copia a los dueños del ERP y de crédito | **Hallazgo de seguridad: compras sin pagar contaban para elegibilidad.** `record-sale` suma una compra por checkout; la política anterior aceptaba cero pagos. Agravante independiente: el módulo de crédito no tiene tope por cliente (solicitudes abiertas, obligaciones vigentes o monto acumulado). | **Mitigado en la política v1.1; límites por cliente pendientes** | 2026-10-13 | La política exige al menos tantos pagos realizados como compras mínimas. El calentamiento ahora paga las órdenes y espera la confirmación en ERP. La sonda E2E y el fixture real pasaron en compose local. |

Valores posibles de **Estado**: Pendiente, Respondido, Respondido en parte, Resuelto (indicando cómo), Aprobado, Rechazado, Sin respuesta (plan alterno aplicado).

## 3. Trabajo que continúa sin esperar respuestas

Nada de lo siguiente depende de las solicitudes anteriores:

- Acceso SQL configurable para fixtures (`Fase3/load/fixtures/lib/db.mjs`). **Hecho.**
- Preparación de usuarios, SKU y stock aislados por corrida (`prepare.mjs`, con manifest por run-id). **Hecho.**
- Limpieza idempotente por run-id (`cleanup.mjs`), con desactivación de usuarios. **Hecho.**
- Salvaguardas de destino: lista de hosts permitidos y confirmación igual al hostname. **Hecho.**
- Calentamiento de clientes de crédito (`--credit-warmup`, fila 5): propuesto, pendiente de aprobación.

Con las respuestas pendientes se retoma:

- Núcleo k6 y flujos de compra: tras la confirmación de Daniel (fila 2).
- Verificación de consistencia C10 a C12: ya verificable por SQL; su interpretación depende de la fila 3.
- Mediciones finales: tras entorno, SLO e intervalo del ERP (filas 1, 4 y 6).

## 4. Límites que quedan documentados si no hay respuesta

- Si los defectos de la fila 3 siguen: la solicitud de crédito se crea en el barrido de recuperación, el tiempo hasta la decisión incluye esa espera (unos 120 s más el barrido) y la decisión no se puede consultar por la API.
- Los créditos rechazados retienen su reserva hasta el TTL; las compras pagadas de calentamiento consumen stock del SKU dedicado.
- Los clientes elegibles dependen del historial en memoria del simulador ERP; una revisión o reinicio obliga a repetir el calentamiento.
- Sin umbrales aprobados, el reporte presenta resultados pero no declara éxito de ningún perfil.
- Sin entorno cloud, no hay medición en un entorno representativo.

## 5. Bitácora de respuestas

Registrar aquí cada respuesta con fecha, quién la dio y su efecto en el contrato.

| Fecha | Quién | Respuesta | Efecto en el contrato o en el plan |
|---|---|---|---|
| 2026-10-11 | Código de develop (PR #33 y #35) | Solicitudes y obligaciones persistidas en `credit.*`; elegibilidad con la política v1 y el historial del simulador ERP | Desaparecen los fakes; C10–C12 pasan a ser verificables por SQL. Fila 3 respondida en parte; se detectan los defectos del id y de la reserva |
| 2026-10-11 | Código de develop (PR #36) | `record-sale` en cada checkout; `ERP_EXPORT_INTERVAL_MS` en 3 min por defecto en compose | Clientes elegibles por calentamiento (fila 5); nuevas filas 6 (intervalo) y 7 (hallazgo de seguridad) |
| 2026-10-12 | Sonda propia en un compose aislado | Confirmó el calentamiento (`ELIGIBLE` tras 2 checkouts sin pagar), el defecto del id (0 solicitudes en el checkout, `APPROVED` a los 139.9 s vía recuperación, `GET` en `null`) y la retención de stock | Contrato actualizado: medición de la decisión por SQL, nuevas métricas de crédito y límites conocidos |
| 2026-10-13, 20:00 | Todo el equipo (comunicado por Javier, sin acta) | Aprueba los tres SLO con valor: p95 de consulta de estado < 5 s, p95 de operaciones de usuario < 3 s y p95 de consulta de pagos < 1 s; los demás quedan sin valor definido | Fila 1 aprobada en parte. Los tres umbrales se comparan con las corridas reducidas (`carga-resultados.md`, sección 2.3) |
| 2026-10-14 | Todo el equipo (comunicado por Javier, sin acta) | Acepta como entorno representativo de SGO3-13 el stack local de Docker Compose (topología on-premises de la Fase 1), con corridas reducidas de 2 a 3 minutos, hardware de un portátil, staging no medido y resultados no comparables con staging | Fila 4: staging no medido; acceso a la base y credencial de inventario, no requeridos por esta decisión. Contrato (sección 1.5) y resultados (sección 1.1) actualizados |
