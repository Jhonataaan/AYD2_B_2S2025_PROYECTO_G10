import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DataSource, EntityManager, Repository } from 'typeorm';
import { IncidentEntity } from './incident.entity.js';
import { IncidentItemEntity } from './incident-item.entity.js';
import { IncidentsRepository } from './incidents.repository.js';

describe('IncidentsRepository', () => {
  let repository: IncidentsRepository;
  let itemRepo: {
    update: ReturnType<typeof vi.fn>;
    findOneBy: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    itemRepo = {
      update: vi.fn(),
      findOneBy: vi.fn(),
    };
    repository = new IncidentsRepository(
      {} as DataSource,
      {} as Repository<IncidentEntity>,
      itemRepo as unknown as Repository<IncidentItemEntity>,
    );
  });

  it('asocia el movimiento cuando el ítem todavía no tenía uno', async () => {
    itemRepo.update.mockResolvedValue({ affected: 1 });

    await repository.linkInventoryMovementToItem('item-1', 'movement-1');

    expect(itemRepo.update).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'item-1' }),
      { inventoryMovementId: 'movement-1' },
    );
    expect(itemRepo.findOneBy).not.toHaveBeenCalled();
  });

  it('acepta el mismo movimiento si otra ejecución ganó primero la carrera', async () => {
    itemRepo.update.mockResolvedValue({ affected: 0 });
    itemRepo.findOneBy.mockResolvedValue({
      id: 'item-1',
      inventoryMovementId: 'movement-1',
    });

    await expect(
      repository.linkInventoryMovementToItem('item-1', 'movement-1'),
    ).resolves.toBeUndefined();
  });

  it('rechaza asociar un segundo movimiento distinto al mismo ítem', async () => {
    itemRepo.update.mockResolvedValue({ affected: 0 });
    itemRepo.findOneBy.mockResolvedValue({
      id: 'item-1',
      inventoryMovementId: 'movement-existing',
    });

    await expect(
      repository.linkInventoryMovementToItem('item-1', 'movement-new'),
    ).rejects.toThrow('No se pudo asociar el movimiento movement-new');
  });

  it('serializa la generación de números dentro de la transacción anual', async () => {
    const manager = {
      query: vi
        .fn()
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce([{ count: '4' }]),
    };
    const year = new Date().getFullYear();

    await expect(
      repository.generateNextIncidentNumber(
        manager as unknown as EntityManager,
      ),
    ).resolves.toBe(`INC-${year}-00005`);

    expect(manager.query).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('pg_advisory_xact_lock'),
      [year],
    );
    expect(manager.query).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('COUNT(id)'),
      [`INC-${year}-%`],
    );
  });
});
