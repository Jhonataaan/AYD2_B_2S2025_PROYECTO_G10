import { ConfigService } from '@nestjs/config';
import type { DataSource } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import {
  INVOICE_GENERATION_JOB_TYPE,
  type InvoiceGenerationJobPayload,
} from '@sgo/contracts';
import { OutboxJobError, type OutboxJobMessage } from '@sgo/outbox';
import { InvoiceGenerationHandler } from './invoice-generation.handler.js';

const payload: InvoiceGenerationJobPayload = {
  invoiceId: '00000000-0000-4000-8000-000000000001',
  orderId: '00000000-0000-4000-8000-000000000002',
  customerId: '00000000-0000-4000-8000-000000000003',
  taxId: 'CF',
  customerName: 'CONSUMIDOR FINAL',
  totalAmount: '100.00',
  currency: 'GTQ',
  idempotencyKey: 'invoice-1',
};

const job: OutboxJobMessage = {
  id: '00000000-0000-4000-8000-000000000004',
  jobType: INVOICE_GENERATION_JOB_TYPE,
  aggregateType: 'INVOICE',
  aggregateId: payload.invoiceId,
  payloadVersion: 1,
  payload: { ...payload },
  deduplicationKey: 'invoice-gen:1',
  correlationId: 'correlation-1',
  attemptCount: 1,
  attemptsInCycle: 1,
};

function makeHandler() {
  const dataSource = {
    query: vi.fn().mockResolvedValue([]),
  } as unknown as DataSource;
  const configService = new ConfigService({
    SAT_BASE_URL: 'http://sat:3000',
    SAT_HTTP_TIMEOUT_MS: '1000',
  });
  const handler = new InvoiceGenerationHandler(dataSource, configService);
  return { dataSource, handler };
}

describe('InvoiceGenerationHandler', () => {
  it('rechaza payloads con campos no permitidos', async () => {
    const { dataSource, handler } = makeHandler();

    await expect(
      handler.handle(
        { ...job, payload: { ...payload, secret: 'value' } },
        { signal: new AbortController().signal },
      ),
    ).rejects.toMatchObject({ code: 'INVALID_JOB_PAYLOAD' });

    expect(dataSource.query).not.toHaveBeenCalled();
  });

  it('rechaza un payload ausente sin ejecutar consultas', async () => {
    const { dataSource, handler } = makeHandler();

    await expect(
      handler.handle(
        { ...job, payload: null as never },
        { signal: new AbortController().signal },
      ),
    ).rejects.toMatchObject({ code: 'INVALID_JOB_PAYLOAD' });

    expect(dataSource.query).not.toHaveBeenCalled();
  });

  it('rechaza versiones de payload no soportadas', async () => {
    const { dataSource, handler } = makeHandler();

    await expect(
      handler.handle(
        { ...job, payloadVersion: 2 },
        { signal: new AbortController().signal },
      ),
    ).rejects.toMatchObject({ code: 'UNSUPPORTED_PAYLOAD_VERSION' });

    expect(dataSource.query).not.toHaveBeenCalled();
  });

  it('clasifica el timeout del SAT con el código de reintento del Outbox', async () => {
    const { handler } = makeHandler();
    const satAdapter = (
      handler as unknown as {
        satAdapter: { certify: (request: unknown) => Promise<unknown> };
      }
    ).satAdapter;
    vi.spyOn(satAdapter, 'certify').mockResolvedValue({
      status: 'PENDING',
      reason: 'Timeout waiting for SAT response',
    });

    await expect(
      handler.handle(job, { signal: new AbortController().signal }),
    ).rejects.toEqual(new OutboxJobError('PROVIDER_TIMEOUT'));
  });
});
