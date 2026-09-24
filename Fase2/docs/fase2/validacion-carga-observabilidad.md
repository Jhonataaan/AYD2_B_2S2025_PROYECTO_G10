# SGO2-30 — Validación de carga, observabilidad y fallas

## Ejecución

Desde la raíz del repositorio, con Docker Compose de `Fase2/` ya levantado y migrado:

```powershell
$env:SGO2_LOAD_TEST_CONFIRM = 'YES'
pnpm --dir .\Fase2\backend run load:sgo2-30
```

El arnés solo acepta `localhost`/`127.0.0.1` para evitar enviar carga o crear datos en un servicio remoto por accidente. También requiere confirmación explícita porque crea cuentas de cliente, movimientos de inventario, carritos, órdenes y pagos de prueba en la base conectada. Ejecutarlo sobre una base local desechable o respaldada. No borra esos registros al terminar: conservan trazabilidad y algunos tienen relaciones de negocio.

Variables opcionales:

| Variable | Predeterminado | Uso |
| --- | --- | --- |
| `SGO_BASE_URL` | `http://localhost:8080/api` | URL local de la API detrás de Nginx. |
| `SGO_SEED_PASSWORD` | `123456` | Contraseña de la cuenta semilla copiada a clientes únicos de prueba. |
| `SGO2_LOAD_LOCATION` | `STORE-01` | Ubicación existente para cargar el stock de prueba. |
| `SGO2_LOAD_RAMP_MS` | `0` | Rampa distribuida de inicio; cero inicia cada fase en ráfaga. |
| `SGO2_LOAD_REQUEST_TIMEOUT_MS` | `20000` | Timeout cliente por petición. |

## Escenarios ejecutados

El script usa la API real publicada por Nginx, PostgreSQL del Compose local y el simulador PayKlik. Genera SKU/precio aislados por corrida y clientes únicos autenticados; correlaciona cada flujo con `X-Correlation-Id` y crea llaves de idempotencia distintas para checkout y pago. Como preparación, inserta 200 identidades de prueba a partir del hash de la cuenta cliente semilla (asignando su rol y perfil cliente) y luego cada sesión se inicia por el endpoint HTTP de login de forma secuencial; se reporta esa latencia por separado para que el costo del hash no impida medir el checkout. Cada cliente valida su sesión (`/auth/me`) concurrentemente dentro de cada flujo. Este atajo de fixture solo debe usarse sobre base local desechable o respaldada.

1. **Base normal**: 25 clientes concurrentes; login → detalle de catálogo → carrito → checkout/reserva → pago → consulta de estado y pagos.
2. **Carga 8x**: 200 clientes concurrentes con el mismo flujo de punta a punta.
3. **Degradación de API**: repite 25 flujos deteniendo temporalmente `api-2`; el arnés siempre intenta levantarla y espera estado `healthy`.
4. **PayKlik lento/caído**: 5 flujos con respuesta demorada y 5 con `TIMEOUT_BEFORE_PROCESSING`; restaura el escenario original aun si falla el proceso.
5. **Contención de inventario**: 100 clientes distintos compiten por 10 unidades. Se comprueba que no se acepten más de 10 checkouts y que el saldo reservado no sobrepase el físico.

El arranque predeterminado es una ráfaga (`SGO2_LOAD_RAMP_MS=0`) para probar concurrencia, no una prueba sostenida. El arnés reporta el tamaño efectivo de las fases; para estudiar rampas se puede repetirlo con un valor explícito y comparar los reportes.

## Métricas y criterios automatizados

El reporte incluye por fase y endpoint: p50/p95/p99/máximo, solicitudes por segundo, errores HTTP/red, flujos completos y pagos aprobados. `GET /orders/:id/status` y la consulta de pagos son las mediciones de auditoría de lectura. También captura muestras de CPU/memoria de los contenedores durante cada fase, conexiones abiertas en `pg_stat_activity`, antigüedad/estados/intentos del Outbox (consulta técnica y panel administrativo), pagos completados, no sobreventa y ejemplos `orderId`↔`correlationId`.

Se marcan los umbrales del ticket: p95 checkout < 5 s, p95 de auditoría < 1 s, cero dobles cobros aprobados y cero sobreventa. Las respuestas esperadas de falta de stock en la prueba de 100/10 no se cuentan como errores de protocolo.

El resultado JSON se guarda en `docs/fase2/evidencia/sgo2-30/` con un nombre por corrida y como `sgo2-30-latest.json`. Contiene el host/recursos disponibles reportados por Docker, configuración, duración, rampa, datos del dataset, métricas, muestras de correlación y fallas. Antes de un commit, decidir explícitamente si se incluye la evidencia generada.

## Hallazgos / límites de observabilidad

- La implementación actual no expone un componente/endpoint de circuit breaker, por lo que el reporte lo declara explícitamente como no disponible. Los escenarios de latencia y timeout de PayKlik sí se ejecutan; no se inventa un estado de breaker ni se modifica producción para añadir uno dentro de una validación. Si la arquitectura aprobada requiere ese componente y su métrica, debe incorporarse en su ticket de resiliencia antes de poder reportar ese indicador.
- Las muestras de CPU/memoria proceden de `docker stats` durante las fases y representan los recursos de los contenedores, no un perfilador de aplicación.
- El test es una validación de carga funcional con solicitudes concurrentes en ráfaga; no sustituye una campaña sostenida con k6/JMeter, múltiples hosts generadores ni observabilidad histórica (Prometheus/Grafana).
- El comando no cambia el escenario configurado originalmente para PayKlik de forma permanente y restaura la segunda réplica al terminar. Verificar en Docker que `api-2` esté `healthy` si el host interrumpe el proceso a la fuerza.

## Reproducibilidad y evidencia

Registrar junto al reporte: versión/commit probado, configuración de límites del Compose, fecha, tamaño del dataset inicial y el JSON generado. Comparar únicamente corridas sobre la misma configuración de hardware/límites; de otro modo, tratar CPU, memoria y latencias como observaciones no comparables. El reporte se genera en la máquina que ejecuta Docker y no debe interpretarse como rendimiento de producción.

## Hallazgos corregidos y corrida validada

La carga inicial detectó dos defectos reales en checkout:

1. La limpieza del carrito abría otra transacción mientras la transacción de checkout aún retenía su `QueryRunner`. Bajo concurrencia, esto podía agotar el pool de PostgreSQL. La limpieza ahora se ejecuta después del `commit` y la liberación del `QueryRunner`, como operación best-effort; una prueba unitaria verifica el orden `commit → release → clearCart`.
2. El número de orden se generaba con un sufijo aleatorio de solo cuatro dígitos (9,000 valores posibles por día). La carga produjo colisiones y `duplicate key ... orders_order_number_key`; el checkout respondía 500 y una reserva ya hecha podía quedar desalineada con el resultado HTTP. Ahora el sufijo usa 12 caracteres hexadecimales de un UUID, manteniendo el índice único como última protección.

Después de ambos arreglos se reconstruyeron `api` y `api-2` y se ejecutó de nuevo todo el arnés el 23/09/2026 (hora de Guatemala). Duró 118 segundos y terminó con `PASS`, cero errores HTTP en las fases y todos los checks automáticos en `true`:

| Escenario | Resultado observado |
| --- | --- |
| Base normal, 25 clientes | 25 órdenes pagadas; p95 checkout 1,290.7 ms |
| Carga 8x, 200 clientes | 200 órdenes pagadas; p95 checkout 4,755.1 ms (límite < 5 s) |
| Una réplica API detenida, 25 clientes | 25 órdenes pagadas; p95 checkout 785.6 ms; `api-2` restaurada `healthy` |
| PayKlik `TIMEOUT_AFTER_PROCESSING` y `TIMEOUT_BEFORE_PROCESSING` | 5 flujos por caso; cero errores HTTP; sin órdenes pagadas, resultado esperado para los timeouts |
| Contención: 100 clientes / 10 unidades | 10 reservas, 90 conflictos de stock, cero errores HTTP; reserva final 10/10, sin sobreventa |

También pasaron las verificaciones de p95 de lectura de estado (< 1 s), ausencia de dobles cobros aprobados, ausencia de transacciones idle-in-transaction y presencia de correlación orden↔request. El snapshot de observabilidad registró Outbox SQL: 538 jobs activos, 0 en dead letter, máximo 1 intento; el worker estaba procesando jobs durante la corrida. Ese backlog se registra como dato observado, no como umbral automatizado del ticket.

Salida resumida obtenida de la corrida real:

```text
baseline-25: 25 clientes, 25 órdenes pagadas, 0 errores HTTP, p95 checkout 1290.7 ms
carga-8x-200: 200 clientes, 200 órdenes pagadas, 0 errores HTTP, p95 checkout 4755.1 ms
una-replica-api-25: 25 clientes, 25 órdenes pagadas, 0 errores HTTP, p95 checkout 785.6 ms
contencion-100-clientes-10-unidades: 100 clientes, 0 órdenes pagadas, 0 errores HTTP, 10 reservas, 90 conflictos
Resultado SGO2-30: PASS
```

El JSON completo se generó localmente en `docs/fase2/evidencia/sgo2-30/sgo2-30-20260924054947e8b557.json` y aún no está agregado a un commit. Para repetir y guardar también la salida de consola para una captura/transcripción:

```powershell
$env:SGO2_LOAD_TEST_CONFIRM = 'YES'
pnpm --dir .\Fase2\backend run load:sgo2-30
```

Al terminar, se puede abrir el JSON indicado por el mensaje `Resultado SGO2-30` y tomar una captura de esa salida; no es necesario pegar credenciales ni modificar el código. El arnés crea datos persistentes de prueba, así que solo debe ejecutarse en la base local desechable o respaldada descrita arriba.

**Pendiente de alcance, no falseado por el PASS:** la implementación no expone un circuit breaker/estado consultable. Los dos escenarios de timeout de PayKlik sí se probaron, pero no se puede afirmar una validación del estado del breaker. Si el criterio del ticket exige esa métrica, se requiere acordar e implementar ese componente por separado antes de declarar ese punto cubierto.
