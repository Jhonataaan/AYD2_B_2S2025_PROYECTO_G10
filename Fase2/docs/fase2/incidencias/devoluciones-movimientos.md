# Trazabilidad de movimientos de devolución

## Persistencia por ítem

Cada fila de `support.incident_items` conserva el ID del movimiento de inventario que reingresó ese SKU. La migración `1789004600000-add-incident-item-inventory-movement` agrega la referencia UUID opcional y su llave foránea a `inventory.inventory_movements`.

`IncidentsService.processIncident` deriva una clave idempotente estable de la incidencia y el ítem (`incident-return:<incidentId>:<itemId>`). Después de crear —o recuperar en un reintento— el movimiento, persiste su ID en la fila del ítem. Así, cada SKU puede reingresar una vez y un fallo posterior permite continuar sin repetir los movimientos ya asociados.

## Compatibilidad y datos históricos

El campo `support.incidents.inventory_movement_id` se conserva temporalmente por compatibilidad y apunta al primer movimiento; no se concatenan varios IDs en esa columna.

Si una incidencia histórica tiene ese campo poblado pero no tiene referencias por ítem, el servicio no intenta inferir ni recrear los movimientos: deja la compensación en `COMPENSATING_PENDING` y registra una advertencia para conciliación manual. Esto evita duplicar stock cuando los datos previos no permiten identificar con certeza qué ítems fueron reingresados.

## Validación del cambio

- Pruebas unitarias del servicio para varios ítems, reintento con clave estable y manejo conservador de datos históricos.
- Pruebas unitarias de asociación idempotente del movimiento al ítem.
- Pruebas de migración y validación contra PostgreSQL temporal de la columna UUID y su llave foránea.
