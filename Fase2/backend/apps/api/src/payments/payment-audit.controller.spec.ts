import { describe, expect, it, vi } from 'vitest';
import { PaymentAuditController } from './payment-audit.controller.js';
import type { PaymentAuditService } from './application/payment-audit.service.js';
import { PaymentAuditQueryDto } from './payment-audit-query.dto.js';

describe('PaymentAuditController', () => {
  it('reenvía la paginación y los filtros al servicio', async () => {
    const page = { items: [], page: 2, pageSize: 10, totalItems: 0, totalPages: 1, pageLimitReached: false };
    const query = vi.fn().mockResolvedValue(page);
    const controller = new PaymentAuditController({
      query,
    } as unknown as PaymentAuditService);
    const dto = Object.assign(new PaymentAuditQueryDto(), {
      page: 2,
      pageSize: 10,
      channel: 'WEB',
    });

    await expect(controller.list(dto)).resolves.toBe(page);

    expect(query).toHaveBeenCalledWith({ page: 2, pageSize: 10, channel: 'WEB' });
  });
});
