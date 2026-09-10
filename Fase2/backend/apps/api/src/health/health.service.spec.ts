import { ServiceUnavailableException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { HealthService } from './health.service.js';

describe('HealthService', () => {
  const query = vi.fn();
  const service = new HealthService({ query } as unknown as DataSource);

  beforeEach(() => {
    query.mockReset();
  });

  it('reports that the API process is alive', () => {
    expect(service.live()).toMatchObject({
      status: 'ok',
      service: 'sgo-api',
    });
  });

  it('reports readiness when PostgreSQL responds', async () => {
    query.mockResolvedValue([{ result: 1 }]);

    await expect(service.ready()).resolves.toMatchObject({
      status: 'ready',
      database: 'up',
    });
  });

  it('reports unavailability when PostgreSQL fails', async () => {
    query.mockRejectedValue(new Error('connection refused'));

    await expect(service.ready()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
