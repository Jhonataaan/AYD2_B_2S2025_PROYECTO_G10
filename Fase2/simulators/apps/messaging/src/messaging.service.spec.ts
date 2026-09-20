import { ConflictException, ServiceUnavailableException } from '@nestjs/common';
import { MessagingAdminService } from './messaging-admin.service.js';
import { MessagingService } from './messaging.service.js';
import { MessagingStoreRepository } from './infrastructure/messaging-store.repository.js';

describe('MessagingService', () => {
  let repository: MessagingStoreRepository;
  let messagingService: MessagingService;
  let adminService: MessagingAdminService;

  const message = {
    channel: 'EMAIL',
    recipient: 'test@example.com',
    template: 'order.confirmed.v1',
    variables: { orderId: 'order-123' },
  };

  beforeEach(() => {
    repository = new MessagingStoreRepository();
    messagingService = new MessagingService(repository);
    adminService = new MessagingAdminService(repository);
  });

  it('exige llave de idempotencia y un canal permitido', async () => {
    await expect(
      messagingService.sendMessage(message, undefined),
    ).rejects.toMatchObject({
      status: 400,
    });
    await expect(
      messagingService.sendMessage({ ...message, channel: 'FAX' }, 'key-1'),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('deduplica reenvíos y no expone destinatario ni variables en el historial', async () => {
    const first = await messagingService.sendMessage(message, 'key-1');
    const duplicate = await messagingService.sendMessage(message, 'key-1');
    const history = messagingService.listMessages({});

    expect(duplicate).toEqual(first);
    expect(history.data).toHaveLength(1);
    expect(history.data[0]).toMatchObject({
      channel: 'EMAIL',
      idempotencyKey: 'key-1',
      status: 'SENT',
      attempts: 1,
    });
    expect(JSON.stringify(history.data[0])).not.toContain('test@example.com');
    expect(JSON.stringify(history.data[0])).not.toContain('order-123');
  });

  it('rechaza reutilizar la llave con contenido distinto', async () => {
    await messagingService.sendMessage(message, 'key-1');

    await expect(
      messagingService.sendMessage(
        { ...message, variables: { orderId: 'order-456' } },
        'key-1',
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('trata Idempotency-Key como única para el endpoint entre canales', async () => {
    await messagingService.sendMessage(message, 'key-global');

    await expect(
      messagingService.sendMessage(
        { ...message, channel: 'SMS' },
        'key-global',
      ),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(messagingService.listMessages({}).meta.total).toBe(1);
  });

  it('falla las primeras N solicitudes y recupera la misma llave al agotar el contador', async () => {
    adminService.setScenario({
      channel: 'SMS',
      scenario: 'FAIL_FIRST_N',
      failFirstN: 2,
    });
    const smsMessage = { ...message, channel: 'SMS' };

    await expect(
      messagingService.sendMessage(smsMessage, 'retry-key'),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(
      messagingService.sendMessage(smsMessage, 'retry-key'),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);

    const delivered = await messagingService.sendMessage(
      smsMessage,
      'retry-key',
    );

    expect(delivered).toMatchObject({
      status: 'SENT',
      attempts: 3,
      sanitizedErrors: ['TRANSIENT_FAILURE', 'TRANSIENT_FAILURE'],
    });
    expect(await messagingService.sendMessage(smsMessage, 'retry-key')).toEqual(
      delivered,
    );
    expect(messagingService.listMessages({ channel: 'SMS' }).meta.total).toBe(
      1,
    );
  });

  it.each([
    ['HTTP_500', 'PROVIDER_HTTP_500', 500],
    ['TIMEOUT', 'PROVIDER_TIMEOUT', 408],
    ['CHANNEL_DOWN', 'CHANNEL_UNAVAILABLE', 503],
  ] as const)(
    'registra error sanitizado para el escenario %s',
    async (scenario, errorCode, status) => {
      adminService.setScenario({
        channel: 'EMAIL',
        scenario,
        ...(scenario === 'TIMEOUT' ? { delayMs: 1 } : {}),
      });

      await expect(
        messagingService.sendMessage(message, `key-${scenario}`),
      ).rejects.toMatchObject({
        status,
      });
      expect(messagingService.listMessages({}).data[0]).toMatchObject({
        status: 'FAILED',
        attempts: 1,
        sanitizedErrors: [errorCode],
      });
    },
  );

  it('espera el delay configurado antes de simular un timeout', async () => {
    adminService.setScenario({
      channel: 'EMAIL',
      scenario: 'TIMEOUT',
      delayMs: 20,
    });
    const startedAt = Date.now();

    await expect(
      messagingService.sendMessage(message, 'timeout-key'),
    ).rejects.toMatchObject({ status: 408 });

    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(15);
  });

  it('no interpreta un canal vacío en reset como reset global', () => {
    expect(() => adminService.reset({ channel: '' })).toThrow(
      'channel debe ser uno de: EMAIL, SMS, PUSH.',
    );
  });
});
