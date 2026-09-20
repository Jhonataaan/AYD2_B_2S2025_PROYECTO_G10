import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type {
  NotificationChannelName,
  NotificationHistoryItemDto,
  NotificationHistoryQueryDto,
  NotificationHistoryResultDto,
  NotificationPreferencesDto,
  UpdateNotificationPreferencesDto,
} from '@sgo/contracts';
import { NOTIFICATION_CHANNELS } from '@sgo/contracts';
import type { FindOptionsWhere, Repository } from 'typeorm';
import { NotificationHistoryEntity } from './infrastructure/persistence/notification-history.entity.js';
import { NotificationPreferenceEntity } from './infrastructure/persistence/notification-preference.entity.js';

// El correo transaccional está habilitado; SMS y push requieren consentimiento explícito.
const DEFAULT_PREFERENCES: Record<NotificationChannelName, boolean> = {
  EMAIL: true,
  SMS: false,
  PUSH: false,
};

@Injectable()
export class NotificationsService {
  constructor(
    @InjectRepository(NotificationHistoryEntity)
    private readonly historyRepository: Repository<NotificationHistoryEntity>,
    @InjectRepository(NotificationPreferenceEntity)
    private readonly preferenceRepository: Repository<NotificationPreferenceEntity>,
  ) {}

  async getHistory(
    userId: string,
    query: NotificationHistoryQueryDto,
  ): Promise<NotificationHistoryResultDto> {
    const page =
      Number.isInteger(query.page) && query.page > 0 ? query.page : 1;
    const limit =
      Number.isInteger(query.limit) && query.limit > 0
        ? Math.min(query.limit, 50)
        : 10;
    const where: FindOptionsWhere<NotificationHistoryEntity> = { userId };

    if (query.orderId) {
      where.orderId = query.orderId;
    }

    const [records, total] = await this.historyRepository.findAndCount({
      where,
      order: { createdAt: 'DESC', id: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });

    return {
      items: records.map((record) => this.toHistoryItem(record)),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async getPreferences(userId: string): Promise<NotificationPreferencesDto> {
    const preferences = await this.preferenceRepository.find({
      where: { userId },
    });
    const values = { ...DEFAULT_PREFERENCES };

    for (const preference of preferences) {
      values[preference.channel] = preference.enabled;
    }

    const updatedAt = preferences.reduce<Date | null>(
      (latest, preference) =>
        latest === null || preference.updatedAt > latest
          ? preference.updatedAt
          : latest,
      null,
    );

    return {
      email: values.EMAIL,
      sms: values.SMS,
      push: values.PUSH,
      updatedAt: updatedAt?.toISOString() ?? null,
    };
  }

  async updatePreferences(
    userId: string,
    dto: UpdateNotificationPreferencesDto,
  ): Promise<NotificationPreferencesDto> {
    const enabledByChannel: Record<NotificationChannelName, boolean> = {
      EMAIL: dto.email,
      SMS: dto.sms,
      PUSH: dto.push,
    };

    await this.preferenceRepository.upsert(
      NOTIFICATION_CHANNELS.map((channel) => ({
        userId,
        channel,
        enabled: enabledByChannel[channel],
      })),
      ['userId', 'channel'],
    );

    return this.getPreferences(userId);
  }

  private toHistoryItem(
    record: NotificationHistoryEntity,
  ): NotificationHistoryItemDto {
    return {
      id: record.id,
      orderId: record.orderId ?? undefined,
      eventType: record.eventType,
      channel: record.channel,
      status: record.status,
      payloadVersion: record.payloadVersion,
      attemptCount: record.attemptCount,
      sanitizedErrorCode: record.sanitizedErrorCode ?? undefined,
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
      sentAt: record.sentAt?.toISOString(),
    };
  }
}
