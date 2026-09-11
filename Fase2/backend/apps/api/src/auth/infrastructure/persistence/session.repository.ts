import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { DataSource, IsNull, Repository } from 'typeorm';
import type {
  SessionMetadata,
  SessionRepositoryPort,
  SessionRotation,
} from '../../application/ports/session-repository.port.js';
import {
  InvalidSessionError,
  ReusedRefreshTokenError,
} from '../../domain/session.errors.js';
import { SessionEntity } from './session.entity.js';

type RotationResult =
  | { status: 'rotated'; userId: string }
  | { status: 'invalid' }
  | { status: 'reused' };

@Injectable()
export class SessionRepository implements SessionRepositoryPort {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(SessionEntity)
    private readonly sessions: Repository<SessionEntity>,
  ) {}

  async create(
    userId: string,
    refreshTokenHash: string,
    expiresAt: Date,
    metadata: SessionMetadata,
  ): Promise<void> {
    await this.sessions.save(
      this.sessions.create({
        userId,
        tokenFamilyId: randomUUID(),
        refreshTokenHash,
        parentSessionId: null,
        replacedBySessionId: null,
        userAgent: metadata.userAgent ?? null,
        ipAddress: metadata.ipAddress ?? null,
        expiresAt,
        lastUsedAt: null,
        revokedAt: null,
        revocationReason: null,
      }),
    );
  }

  async rotate(
    currentTokenHash: string,
    nextTokenHash: string,
    nextExpiresAt: Date,
    metadata: SessionMetadata,
  ): Promise<SessionRotation> {
    const result = await this.dataSource.transaction(
      async (manager): Promise<RotationResult> => {
        const repository = manager.getRepository(SessionEntity);
        const current = await repository.findOne({
          where: { refreshTokenHash: currentTokenHash },
          lock: { mode: 'pessimistic_write' },
        });

        if (!current) {
          return { status: 'invalid' };
        }

        const now = new Date();
        if (current.revokedAt) {
          if (
            current.replacedBySessionId ||
            current.revocationReason === 'ROTATED'
          ) {
            await repository.update(
              {
                tokenFamilyId: current.tokenFamilyId,
                revokedAt: IsNull(),
              },
              {
                revokedAt: now,
                revocationReason: 'REUSE_DETECTED',
              },
            );
            return { status: 'reused' };
          }
          return { status: 'invalid' };
        }

        if (current.expiresAt.getTime() <= now.getTime()) {
          current.revokedAt = now;
          current.revocationReason = 'EXPIRED';
          await repository.save(current);
          return { status: 'invalid' };
        }

        const replacement = await repository.save(
          repository.create({
            userId: current.userId,
            tokenFamilyId: current.tokenFamilyId,
            refreshTokenHash: nextTokenHash,
            parentSessionId: current.id,
            replacedBySessionId: null,
            userAgent: metadata.userAgent ?? current.userAgent,
            ipAddress: metadata.ipAddress ?? current.ipAddress,
            expiresAt: nextExpiresAt,
            lastUsedAt: null,
            revokedAt: null,
            revocationReason: null,
          }),
        );

        current.lastUsedAt = now;
        current.revokedAt = now;
        current.revocationReason = 'ROTATED';
        current.replacedBySessionId = replacement.id;
        await repository.save(current);

        return { status: 'rotated', userId: current.userId };
      },
    );

    if (result.status === 'reused') {
      throw new ReusedRefreshTokenError();
    }
    if (result.status === 'invalid') {
      throw new InvalidSessionError();
    }
    return { userId: result.userId };
  }

  async revokeByTokenHash(refreshTokenHash: string): Promise<void> {
    await this.sessions.update(
      { refreshTokenHash, revokedAt: IsNull() },
      {
        revokedAt: new Date(),
        revocationReason: 'LOGOUT',
      },
    );
  }
}
