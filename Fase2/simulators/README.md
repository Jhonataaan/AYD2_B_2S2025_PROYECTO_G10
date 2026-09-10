# Simuladores de actores externos

Monorepo NestJS que mantiene cada actor externo como proceso y contenedor independiente:

- `payklik`: pagos.
- `logiexpress`: logística y seguimiento.
- `sat`: facturación electrónica.
- `erp`: intercambio con ERP-Core.
- `pos`: ventas e inventario provenientes de tiendas.
- `messaging`: notificaciones.
- `libs/simulator-core`: arranque y health checks compartidos; no contiene lógica particular de ningún actor.

Cada aplicación expone `GET /health`, `GET /health/live` y `GET /health/ready`. Los endpoints de negocio deben implementarse dentro de la aplicación propietaria, no en `simulator-core`.

## Comandos

Ejecutar desde `Fase2/simulators`:

```powershell
pnpm install
pnpm run typecheck
pnpm exec nest build --all
pnpm run lint
pnpm run test
pnpm run test:e2e
```

Para desarrollar un simulador específico:

```powershell
$env:PORT = "3101"
pnpm run start:payklik:dev
```

Los otros scripts disponibles siguen el formato `start:<simulador>:dev`.

## Docker

El Compose ubicado en `Fase2` levanta los seis simuladores automáticamente. No se publican sus puertos al host: API y worker los consumen mediante la red interna y estas direcciones:

| Actor | Dirección interna |
|---|---|
| PayKlik | `http://payklik:3000` |
| LogiExpress | `http://logiexpress:3000` |
| SAT | `http://sat:3000` |
| ERP-Core | `http://erp:3000` |
| POS | `http://pos:3000` |
| Messaging | `http://messaging:3000` |

Para simular la caída de un actor, por ejemplo PayKlik:

```powershell
docker compose stop payklik
docker compose start payklik
```
