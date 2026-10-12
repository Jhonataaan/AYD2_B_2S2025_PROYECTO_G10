import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { fetchSimulator } from '@sgo/platform';
import { createHash } from 'node:crypto';
import type {
  ErpExportPort,
  ErpExportRequest,
  ErpExportResult,
  ErpImportRecord,
} from '@sgo/contracts';
import type { OperationContext } from '@sgo/contracts';

const DEFAULT_TIMEOUT_MS = 10000;

@Injectable()
export class ErpHttpAdapter implements ErpExportPort {
  private readonly logger = new Logger(ErpHttpAdapter.name);
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(configService: ConfigService) {
    this.baseUrl = configService.get<string>('ERP_BASE_URL') ?? 'http://erp:3000';
    this.timeoutMs =
      Number(configService.get<string>('ERP_EXPORT_TIMEOUT_MS')) ||
      DEFAULT_TIMEOUT_MS;
  }

  async sendExport(
    request: ErpExportRequest,
    context: OperationContext,
  ): Promise<ErpExportResult> {
    const checksum = createHash('sha256').update(request.content).digest('hex');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    const idempotencyKey = context.idempotencyKey || checksum;

    try {
      this.logger.log(
        `[ERP] Sending ${request.format} export. Checksum: ${checksum.slice(0, 8)}... (Correlation: ${context.correlationId})`,
      );

      const response = await fetchSimulator(`${this.baseUrl}/imports/sales`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-correlation-id': context.correlationId,
          'idempotency-key': idempotencyKey,
        },
        body: JSON.stringify({
          format: request.format,
          content: request.content,
          periodStart: request.periodStart,
          periodEnd: request.periodEnd,
          declaredTotal: request.declaredTotal,
        }),
        signal: controller.signal,
      });

      const data = (await response.json().catch(() => ({}))) as any;

      if (!response.ok) {
        return {
          externalBatchId: data?.record?.importId || '',
          status: 'REJECTED',
          checksum,
          discrepancies: data?.record?.discrepancies || [data?.message || 'Rejected by ERP'],
          reason: data?.message || `HTTP ${response.status} from ERP`,
        };
      }

      return {
        externalBatchId: data.importId,
        status: data.status || 'RECEIVED',
        checksum: data.checksum || checksum,
        lineCount: data.lineCount,
        totalCalculated: data.totalCalculated,
        discrepancies: data.discrepancies || [],
      };
    } catch (error: any) {
      if (error.name === 'AbortError') {
        this.logger.error(`[ERP] Request timed out after ${this.timeoutMs}ms`);
        throw new Error(`ERP Export timed out after ${this.timeoutMs}ms`);
      }
      this.logger.error(`[ERP] Communication failed: ${error.message}`);
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  async getImportStatus(
    batchId: string,
    context: OperationContext,
  ): Promise<ErpExportResult | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetchSimulator(`${this.baseUrl}/imports/${encodeURIComponent(batchId)}`, {
        headers: {
          'x-correlation-id': context.correlationId,
        },
        signal: controller.signal,
      });

      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`HTTP ${response.status} fetching import status`);

      const data = (await response.json()) as ErpImportRecord;
      return {
        externalBatchId: data.importId,
        status: data.status,
        checksum: data.checksum,
        lineCount: data.lineCount,
        totalCalculated: data.totalCalculated,
        discrepancies: data.discrepancies,
      };
    } finally {
      clearTimeout(timer);
    }
  }
}
