import { describe, expect, it, vi } from 'vitest';
import { OutboxHandlerRegistry } from './outbox-handler.registry.js';

describe('OutboxHandlerRegistry', () => {
  it('indexes handlers by their stable job type', () => {
    const handler = { jobType: ' payment.capture ', handle: vi.fn() };
    const registry = new OutboxHandlerRegistry();
    registry.register(handler);

    expect(registry.registeredJobTypes).toEqual(['payment.capture']);
    expect(registry.get('payment.capture')).toBe(handler);
    expect(registry.get('unknown.job')).toBeUndefined();
  });

  it('rejects duplicate and blank job types at startup', () => {
    expect(() => {
      const registry = new OutboxHandlerRegistry();
      registry.register({ jobType: 'payment.capture', handle: vi.fn() });
      registry.register({ jobType: 'payment.capture', handle: vi.fn() });
    }).toThrow('Duplicate Outbox handler registered for "payment.capture".');

    expect(() => {
      const registry = new OutboxHandlerRegistry();
      registry.register({ jobType: '  ', handle: vi.fn() });
    }).toThrow('Outbox handlers must declare a non-empty job type.');
  });

  it('seals the registry once application startup has completed', () => {
    const registry = new OutboxHandlerRegistry();
    registry.onApplicationBootstrap();

    expect(() =>
      registry.register({ jobType: 'late.job', handle: vi.fn() }),
    ).toThrow('Outbox handlers cannot be registered after startup.');
  });
});
