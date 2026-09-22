import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { PaymentAuditQueryDto } from './payment-audit-query.dto.js';

describe('PaymentAuditQueryDto', () => {
  it('acepta filtros vacíos con la paginación por defecto', async () => {
    const query = plainToInstance(PaymentAuditQueryDto, {});

    await expect(validate(query)).resolves.toHaveLength(0);
    expect(query.page).toBe(1);
    expect(query.pageSize).toBe(20);
  });

  it('acepta todos los filtros válidos', async () => {
    const query = plainToInstance(PaymentAuditQueryDto, {
      orderId: '11111111-1111-4111-8111-111111111111',
      orderNumber: 'ORD-0001',
      channel: 'WEB',
      kind: 'CHARGE',
      result: 'APPROVED',
      createdFrom: '2026-09-20T00:00:00-06:00',
      createdBefore: '2026-09-21T06:00:00.000Z',
    });

    await expect(validate(query)).resolves.toHaveLength(0);
  });

  it.each([
    ['channel', 'FAX'],
    ['kind', 'UNKNOWN_KIND'],
    ['result', 'DECLINED'],
    ['orderId', 'no-es-uuid'],
  ])('rechaza un %s inválido', async (field, value) => {
    const query = plainToInstance(PaymentAuditQueryDto, { [field]: value });

    await expect(validate(query)).resolves.toEqual(
      expect.arrayContaining([expect.objectContaining({ property: field })]),
    );
  });

  it.each([
    '2026-09-20T00:00:00',
    'not-a-timestamp',
    '2026-09-20T00:00:00+25:00',
  ])(
    'rechaza createdFrom sin una zona horaria explícita válida: %s',
    async (value) => {
      const query = plainToInstance(PaymentAuditQueryDto, {
        createdFrom: value,
      });

      await expect(validate(query)).resolves.toEqual(
        expect.arrayContaining([
          expect.objectContaining({ property: 'createdFrom' }),
        ]),
      );
    },
  );
});
