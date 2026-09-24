import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { OutboxJobEntity } from '../infrastructure/persistence/outbox-job.entity.js';
import { OutboxJobReprocessEntity } from '../infrastructure/persistence/outbox-job-reprocess.entity.js';

export interface OutboxReprocessReceipt {
  jobId: string;
  requestId: string;
  requestedAt: Date;
}

@Injectable()
export class OutboxReprocessService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async reprocessDeadLetter(
    jobId: string,
    idempotencyKey: string,
    requestedBy: string,
  ): Promise<OutboxReprocessReceipt> {
    return this.dataSource.transaction(async (manager) => {
      const reprocesses = manager.getRepository(OutboxJobReprocessEntity);
      const jobs = manager.getRepository(OutboxJobEntity);
      const where = { jobId, idempotencyKey };

      const existingRequest = await reprocesses.findOne({
        select: { id: true, requestedAt: true },
        where,
      });
      if (existingRequest) {
        return toReceipt(jobId, existingRequest);
      }

      const result = await jobs
        .createQueryBuilder()
        .update(OutboxJobEntity)
        .set({
          status: 'PENDING',
          attemptsInCycle: 0,
          nextAttemptAt: () => 'clock_timestamp()',
          leaseToken: null,
          leaseExpiresAt: null,
          processedAt: null,
          updatedAt: () => 'clock_timestamp()',
        })
        .where('"id" = :jobId AND "status" = :deadLetter', {
          jobId,
          deadLetter: 'DEAD_LETTER',
        })
        .returning(['id'])
        .execute();

      if (result.affected !== 1) {
        const requestAfterRace = await reprocesses.findOne({
          select: { id: true, requestedAt: true },
          where,
        });
        if (requestAfterRace) {
          return toReceipt(jobId, requestAfterRace);
        }

        const job = await jobs.findOne({
          select: { id: true, status: true },
          where: { id: jobId },
        });
        if (!job) {
          throw new NotFoundException(`Outbox job '${jobId}' was not found.`);
        }
        throw new ConflictException(
          `Only DEAD_LETTER Outbox jobs can be reprocessed; current state is ${job.status}.`,
        );
      }

      const request = await reprocesses.save(
        reprocesses.create({ jobId, idempotencyKey, requestedBy }),
      );

      return toReceipt(jobId, request);
    });
  }
}

function toReceipt(
  jobId: string,
  request: Pick<OutboxJobReprocessEntity, 'id' | 'requestedAt'>,
): OutboxReprocessReceipt {
  return {
    jobId,
    requestId: request.id,
    requestedAt: request.requestedAt,
  };
}
