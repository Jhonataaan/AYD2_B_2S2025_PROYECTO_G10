import { describe, expect, it } from 'vitest';
import { validate } from 'class-validator';
import { ProcessIncidentDto } from './incident.contracts.js';

describe('ProcessIncidentDto', () => {
  it('acepta códigos de ubicación usados por inventario', async () => {
    const dto = Object.assign(new ProcessIncidentDto(), {
      locationId: 'STORE-20',
    });

    await expect(validate(dto)).resolves.toEqual([]);
  });

  it('rechaza códigos de ubicación que exceden el límite de la base de datos', async () => {
    const dto = Object.assign(new ProcessIncidentDto(), {
      locationId: 'STORE-LOCATION-20',
    });

    const errors = await validate(dto);

    expect(errors).toHaveLength(1);
    expect(errors[0]?.property).toBe('locationId');
  });
});
