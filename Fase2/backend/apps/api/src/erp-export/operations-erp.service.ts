import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import {
  ERP_EXPORT_PORT,
  type ErpExportPort,
} from '@sgo/contracts';
import {
  type ErpBatchDetail,
  type ErpBatchRecord,
  ErpExportStore,
} from '@sgo/erp-export';

@Injectable()
export class OperationsErpService {
  private readonly intervalMs: number;

  constructor(
    private readonly store: ErpExportStore,
    @Inject(ERP_EXPORT_PORT)
    private readonly erpPort: ErpExportPort,
    config: ConfigService,
  ) {
    this.intervalMs = config.get<number>(
      'ERP_EXPORT_INTERVAL_MS',
      1_800_000,
    );
  }

  async listBatches(
    page = 1,
    limit = 10,
  ): Promise<{ items: ErpBatchRecord[]; total: number; page: number; limit: number }> {
    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.max(1, Math.min(100, Number(limit) || 10));
    const result = await this.store.listBatches(pageNum, limitNum);
    return {
      ...result,
      page: pageNum,
      limit: limitNum,
    };
  }

  async getBatchDetail(batchId: string): Promise<ErpBatchDetail> {
    const detail = await this.store.findBatchDetail(batchId);
    if (!detail) {
      throw new NotFoundException(`Lote de exportación ${batchId} no encontrado`);
    }
    return detail;
  }

  async getBatchDownload(
    batchId: string,
  ): Promise<{ filename: string; mimeType: string; content: string }> {
    const detail = await this.store.findBatchDetail(batchId);
    if (!detail) {
      throw new NotFoundException(`Lote de exportación ${batchId} no encontrado`);
    }

    const extension = detail.format.toLowerCase();
    const filename = `erp-export-${detail.id.slice(0, 8)}.${extension}`;
    const mimeType =
      detail.format === 'XML'
        ? 'application/xml; charset=utf-8'
        : 'text/csv; charset=utf-8';

    return {
      filename,
      mimeType,
      content: detail.payloadContent,
    };
  }

  async retryBatch(
    batchId: string,
  ): Promise<{ message: string; batch: ErpBatchDetail }> {
    const current = await this.store.findBatchDetail(batchId);
    if (!current) {
      throw new NotFoundException(`Lote de exportación ${batchId} no encontrado`);
    }

    if (current.status === 'ACCEPTED') {
      throw new BadRequestException(
        'No se puede reintentar un lote que ya ha sido ACEPTADO por el receptor',
      );
    }

    const batch = await this.store.incrementBatchAttempts(batchId);
    if (!batch) {
      throw new BadRequestException(
        'El lote no se encuentra en un estado reintentable (FAILED o REJECTED)',
      );
    }

    try {
      const result = await this.erpPort.sendExport(
        {
          periodStart: batch.periodStart.toISOString(),
          periodEnd: batch.periodEnd.toISOString(),
          format: batch.format,
          content: batch.payloadContent,
          declaredTotal: Number(batch.totalAmount),
        },
        {
          idempotencyKey: batch.idempotencyKey,
          correlationId: randomUUID(),
        },
      );

      if (result.status === 'RECEIVED') {
        await this.store.markBatchAccepted(batchId, result.externalBatchId, {
          ...result,
        });
      } else {
        const reason =
          result.reason ??
          result.discrepancies?.join('; ') ??
          'Rechazado por validación de formato';
        await this.store.markBatchFailed(batchId, 'REJECTED', reason, {
          ...result,
        });
      }
    } catch (err: any) {
      await this.store.markBatchFailed(
        batchId,
        'FAILED',
        err?.message || 'Error de comunicación con ERP Simulator',
      );
    }

    const updated = await this.store.findBatchDetail(batchId);
    return {
      message:
        updated?.status === 'ACCEPTED'
          ? 'Lote retransmitido y aceptado exitosamente'
          : 'Reintento ejecutado con observaciones',
      batch: updated!,
    };
  }

  getSchedule(): { intervalMs: number; intervalMinutes: number } {
    return {
      intervalMs: this.intervalMs,
      intervalMinutes: Math.round(this.intervalMs / 60000),
    };
  }
}