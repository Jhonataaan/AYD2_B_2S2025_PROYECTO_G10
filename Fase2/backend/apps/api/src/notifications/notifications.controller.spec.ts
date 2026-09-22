import { describe, expect, it, vi } from 'vitest';
import type {
  AuthUserContext,
  NotificationHistoryQueryDto,
  UpdateNotificationPreferencesDto,
} from '@sgo/contracts';
import { NotificationsController } from './notifications.controller.js';
import type { NotificationsService } from './notifications.service.js';

describe('NotificationsController', () => {
  const user: AuthUserContext = {
    id: 'user-1',
    email: 'cliente@example.com',
    fullName: 'Cliente de prueba',
    roles: ['CLIENT'],
    channel: 'WEB',
  };

  it('always scopes history to the authenticated user', async () => {
    const service = { getHistory: vi.fn().mockResolvedValue({ items: [] }) };
    const controller = new NotificationsController(
      service as unknown as NotificationsService,
    );
    const query = { page: 1, limit: 10 } as NotificationHistoryQueryDto;

    await controller.getHistory(user, query);

    expect(service.getHistory).toHaveBeenCalledWith(user.id, query);
  });

  it('uses the authenticated user for preference updates, not client input', async () => {
    const service = {
      updatePreferences: vi.fn().mockResolvedValue({
        email: true,
        sms: false,
        push: false,
        updatedAt: null,
      }),
    };
    const controller = new NotificationsController(
      service as unknown as NotificationsService,
    );
    const dto: UpdateNotificationPreferencesDto = {
      email: true,
      sms: false,
      push: false,
    };

    await controller.updatePreferences(user, dto);

    expect(service.updatePreferences).toHaveBeenCalledWith(user.id, dto);
  });
});
