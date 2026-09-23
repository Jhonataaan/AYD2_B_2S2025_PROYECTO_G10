import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import {
  ERP_EXPORT_PORT,
  type ErpExportPort,
} from '@sgo/contracts';
import {
  ErpExportFormatter,
  ErpExportStore,
} from '@sgo/erp-export';

@Injectable()
export class ErpExportSweeper
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(ErpExportSweeper.name);
  private readonly intervalMs: number;
  private readonly format: 'CSV' | 'XML';
  private timer?: NodeJS.Timeout;
  private running = false;
  private lastExecutedAt: Date | null = null;

  constructor(
    private readonly store: ErpExportStore,
    @Inject(ERP_EXPORT_PORT)
    private readonly erpPort: ErpExportPort,
    config: ConfigService,
  ) {
    // 30 minutos por defecto (1,800,000 ms) 
    this.intervalMs = config.get<number>(
      'ERP_EXPORT_INTERVAL_MS',
      1_800_000,
    );
    this.format = config.get<'CSV' | 'XML'>('ERP_EXPORT_FORMAT', 'CSV');
  }

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => void this.runCycle(), this.intervalMs);
    this.logger.log(
      `Job de exportación ERP configurado cada ${this.intervalMs} ms (formato: ${this.format}).`,
    );
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  getScheduleInfo(): { intervalMs: number; lastExecutedAt: Date | null; nextExecutionAt: Date | null } {
    const nextExecutionAt = this.lastExecutedAt
      ? new Date(this.lastExecutedAt.getTime() + this.intervalMs)
      : new Date(Date.now() + this.intervalMs);
    return {
      intervalMs: this.intervalMs,
      lastExecutedAt: this.lastExecutedAt,
      nextExecutionAt,
    };
  }

  /**
   * Ejecuta un ciclo de consolidacion y transmision periodica hacia el ERP Simulator.
   */
  async runCycle(): Promise<string | null> {
    if (this.running) {
      this.logger.warn('Ciclo de exportación ERP ya en ejecución, saltando pasada.');
      return null;
    }
    this.running = true;
    this.lastExecutedAt = new Date();

    try {
      const sales = await this.store.findUnexportedSales();
      if (sales.length === 0) {
        this.logger.debug('No hay ventas confirmadas pendientes de exportación contable.');
        return null;
      }

      this.logger.log(`Consolidando lote ERP con ${sales.length} venta(s)...`);

      // Determinar rango de fechas
      const periodStart = sales.reduce(
        (min, s) => (s.confirmedAt < min ? s.confirmedAt : min),
        sales[0].confirmedAt,
      );
      const periodEnd = sales.reduce(
        (max, s) => (s.confirmedAt > max ? s.confirmedAt : max),
        sales[0].confirmedAt,
      );

      // Generar archivo determinista
      const formatted =
        this.format === 'XML'
          ? ErpExportFormatter.formatXml(sales)
          : ErpExportFormatter.formatCsv(sales);

      const idempotencyKey = `erp-batch-${Date.now()}-${randomUUID().slice(0, 8)}`;

      // Persistir lote previo al envio
      const batchId = await this.store.createBatch({
        periodStart,
        periodEnd,
        format: this.format,
        sales,
        payloadContent: formatted.content,
        checksum: formatted.checksum,
        totalAmount: formatted.totalAmount,
        idempotencyKey,
      });

      // Transmision con ErpExportPort
      try {
        const result = await this.erpPort.sendExport(
          {
            periodStart: periodStart.toISOString(),
            periodEnd: periodEnd.toISOString(),
            format: this.format,
            content: formatted.content,
            declaredTotal: Number(formatted.totalAmount),
          },
          {
            idempotencyKey,
            correlationId: randomUUID(),
          },
        );

        if (result.status === 'RECEIVED') {
          await this.store.markBatchAccepted(batchId, result.externalBatchId, {
            ...result,
          });
          this.logger.log(
            `Lote ERP ${batchId} aceptado exitosamente por ERP Simulator (External ID: ${result.externalBatchId}).`,
          );
        } else {
          const reason = result.reason ?? result.discrepancies?.join('; ') ?? 'Rechazado por validación de formato';
          await this.store.markBatchFailed(batchId, 'REJECTED', reason, {
            ...result,
          });
          this.logger.warn(`Lote ERP ${batchId} rechazado por el simulador: ${reason}`);
        }
      } catch (err: any) {
        const errorMsg = err?.message || 'Error de conexión / timeout con ERP Core';
        await this.store.markBatchFailed(batchId, 'FAILED', errorMsg);
        this.logger.error(`Falla en transmisión de lote ERP ${batchId}: ${errorMsg}`);
      }

      return batchId;
    } catch (err: any) {
      this.logger.error(`Error en ciclo del sweeper ERP: ${err?.message}`, err?.stack);
      return null;
    } finally {
      this.running = false;
    }
  }

  /**
   * Reprocesa manualmente un lote fallido/rechazado preservando su idempotencyKey.
   */
  async retryBatch(batchId: string): Promise<boolean> {
    const batch = await this.store.incrementBatchAttempts(batchId);
    if (!batch) return false;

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
        await this.store.markBatchAccepted(batchId, result.externalBatchId, { ...result });
        return true;
      }

      await this.store.markBatchFailed(
        batchId,
        'REJECTED',
        result.reason ?? 'Rechazado por formato',
        { ...result },
      );
      return false;
    } catch (err: any) {
      await this.store.markBatchFailed(
        batchId,
        'FAILED',
        err?.message || 'Error de comunicación',
      );
      return false;
    }
  }
}