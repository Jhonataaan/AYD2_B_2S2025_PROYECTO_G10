import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { OutboxJobsQueryDto } from './outbox-jobs-query.dto.js';

describe('OutboxJobsQueryDto date range', () => {
  it('accepts ISO timestamps with an explicit timezone offset', async () => {
    const query = plainToInstance(OutboxJobsQueryDto, {
      createdFrom: '2026-09-20T00:00:00-06:00',
      createdBefore: '2026-09-21T06:00:00.000Z',
    });

    await expect(validate(query)).resolves.toHaveLength(0);
  });

  it.each([
    '2026-09-20T00:00:00',
    'not-a-timestamp',
    '2026-09-20T00:00:00+25:00',
  ])(
    'rejects a timestamp without a valid explicit offset: %s',
    async (value) => {
      const query = plainToInstance(OutboxJobsQueryDto, { createdFrom: value });

      await expect(validate(query)).resolves.toEqual(
        expect.arrayContaining([
          expect.objectContaining({ property: 'createdFrom' }),
        ]),
      );
    },
  );
});
