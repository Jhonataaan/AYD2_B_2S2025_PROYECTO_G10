import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { NotificationHistoryQueryDto } from '@sgo/contracts';

describe('NotificationHistoryQueryDto filters', () => {
  it('accepts supported channel and delivery status', async () => {
    const query = plainToInstance(NotificationHistoryQueryDto, {
      channel: 'EMAIL',
      status: 'SENT',
    });

    await expect(validate(query)).resolves.toHaveLength(0);
  });

  it.each([
    ['channel', 'FAX'],
    ['status', 'DELIVERED'],
  ])('rejects unsupported %s filter values', async (property, value) => {
    const query = plainToInstance(NotificationHistoryQueryDto, {
      [property]: value,
    });

    await expect(validate(query)).resolves.toEqual(
      expect.arrayContaining([expect.objectContaining({ property })]),
    );
  });
});
