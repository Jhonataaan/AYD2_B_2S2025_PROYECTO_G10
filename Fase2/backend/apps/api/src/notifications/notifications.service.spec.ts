import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Repository } from 'typeorm';
import type {
  NotificationHistoryQueryDto,
  UpdateNotificationPreferencesDto,
} from '@sgo/contracts';
import {
  NotificationHistoryEntity,
  NotificationPreferenceEntity,
} from '@sgo/notifications';
import { NotificationsService } from './notifications.service.js';

describe('NotificationsService', () => {
  let service: NotificationsService;
  let historyRepository: {
    findAndCount: ReturnType<typeof vi.fn>;
  };
  let preferenceRepository: {
    find: ReturnType<typeof vi.fn>;
    upsert: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    historyRepository = {
      findAndCount: vi.fn().mockResolvedValue([[], 0]),
    };
    preferenceRepository = {
      find: vi.fn().mockResolvedValue([]),
      upsert: vi.fn().mockResolvedValue(undefined),
    };

    service = new NotificationsService(
      historyRepository as unknown as Repository<NotificationHistoryEntity>,
      preferenceRepository as unknown as Repository<NotificationPreferenceEntity>,
    );
  });

  it('paginates notification history scoped to the authenticated user', async () => {
    const createdAt = new Date('2026-09-20T10:00:00.000Z');
    const record = {
      id: 'notification-1',
      userId: 'user-1',
      orderId: 'order-1',
      eventType: 'ORDER_CONFIRMED',
      channel: 'EMAIL',
      status: 'SENT',
      payloadVersion: 1,
      attemptCount: 1,
      sanitizedErrorCode: null,
      createdAt,
      updatedAt: createdAt,
      sentAt: createdAt,
    } as NotificationHistoryEntity;
    historyRepository.findAndCount.mockResolvedValue([[record], 1]);

    const query = {
      orderId: 'order-1',
      page: 2,
      limit: 5,
    } as NotificationHistoryQueryDto;
    const result = await service.getHistory('user-1', query);

    expect(historyRepository.findAndCount).toHaveBeenCalledWith({
      where: { userId: 'user-1', orderId: 'order-1' },
      order: { createdAt: 'DESC', id: 'DESC' },
      skip: 5,
      take: 5,
    });
    expect(result).toMatchObject({
      total: 1,
      page: 2,
      limit: 5,
      items: [{ id: 'notification-1', eventType: 'ORDER_CONFIRMED' }],
    });
    expect(result.items[0]).not.toHaveProperty('recipient');
    expect(result.items[0]).not.toHaveProperty('payload');
  });

  it('filters history by channel and status without removing user scope', async () => {
    const query = {
      channel: 'SMS',
      status: 'FAILED',
      page: 1,
      limit: 10,
    } as NotificationHistoryQueryDto;

    await service.getHistory('user-1', query);

    expect(historyRepository.findAndCount).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'user-1', channel: 'SMS', status: 'FAILED' },
      }),
    );
  });

  it('returns privacy-conscious channel defaults when no preferences exist', async () => {
    await expect(service.getPreferences('user-1')).resolves.toEqual({
      email: true,
      sms: false,
      push: false,
      updatedAt: null,
    });
    expect(preferenceRepository.find).toHaveBeenCalledWith({
      where: { userId: 'user-1' },
    });
  });

  it('upserts every channel for the authenticated user', async () => {
    const dto: UpdateNotificationPreferencesDto = {
      email: false,
      sms: true,
      push: false,
    };
    preferenceRepository.find.mockResolvedValue([
      {
        userId: 'user-1',
        channel: 'EMAIL',
        enabled: false,
        updatedAt: new Date('2026-09-20T11:00:00.000Z'),
      },
      {
        userId: 'user-1',
        channel: 'SMS',
        enabled: true,
        updatedAt: new Date('2026-09-20T11:01:00.000Z'),
      },
      {
        userId: 'user-1',
        channel: 'PUSH',
        enabled: false,
        updatedAt: new Date('2026-09-20T11:00:00.000Z'),
      },
    ]);

    await expect(service.updatePreferences('user-1', dto)).resolves.toEqual({
      email: false,
      sms: true,
      push: false,
      updatedAt: '2026-09-20T11:01:00.000Z',
    });
    expect(preferenceRepository.upsert).toHaveBeenCalledWith(
      [
        { userId: 'user-1', channel: 'EMAIL', enabled: false },
        { userId: 'user-1', channel: 'SMS', enabled: true },
        { userId: 'user-1', channel: 'PUSH', enabled: false },
      ],
      ['userId', 'channel'],
    );
  });
});
