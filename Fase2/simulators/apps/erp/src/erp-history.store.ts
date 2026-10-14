import type { Pool } from 'pg';
import type { OnModuleDestroy } from '@nestjs/common';

export interface ErpSaleEntry {
  customerId: string;
  orderId: string;
  idempotencyKey: string;
  amountMinor: number;
  currency: string;
  occurredAt: string;
}

export interface ErpPaymentEntry {
  customerId: string;
  orderId: string;
  idempotencyKey: string;
  paidAt: string;
}

export interface ErpHistorySnapshot {
  orderCount: number;
  totalAmountMinor: number;
  currency: string;
  paidCount: number;
  /** Ventas sin pago cuya fecha de vencimiento (venta + plazo) ya pasó. */
  overdueUnpaidCount: number;
  periodFrom: string;
  periodTo: string;
}

export class ErpHistoryConflictError extends Error {}
export class ErpSaleNotFoundError extends Error {}

/** Persistencia propia del simulador; el backend solo crea el esquema con migraciones. */
export class ErpHistoryStore implements OnModuleDestroy {
  constructor(private readonly pool: Pool) {}

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }

  async ping(): Promise<void> {
    await this.pool.query('SELECT 1 FROM erp_simulator.customer_sales LIMIT 0');
  }

  async recordSale(entry: ErpSaleEntry): Promise<{ duplicate: boolean }> {
    const inserted = await this.pool.query(
      `INSERT INTO erp_simulator.customer_sales
         (order_id, customer_id, idempotency_key, amount_minor, currency, occurred_at)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT DO NOTHING RETURNING order_id`,
      [entry.orderId, entry.customerId, entry.idempotencyKey, entry.amountMinor, entry.currency, entry.occurredAt],
    );
    if (inserted.rowCount === 1) return { duplicate: false };

    if (await this.saleAlreadyRecorded(entry)) return { duplicate: true };
    throw new ErpHistoryConflictError('No se pudo verificar la venta existente');
  }

  async saleAlreadyRecorded(entry: ErpSaleEntry): Promise<boolean> {
    const existing = await this.pool.query<{
      order_id: string; customer_id: string; idempotency_key: string;
      amount_minor: string; currency: string; occurred_at: Date;
    }>(
      `SELECT order_id, customer_id, idempotency_key, amount_minor, currency, occurred_at
       FROM erp_simulator.customer_sales WHERE order_id = $1 OR idempotency_key = $2`,
      [entry.orderId, entry.idempotencyKey],
    );
    const row = existing.rows[0];
    if (!row) return false;
    if (row.order_id !== entry.orderId || row.customer_id !== entry.customerId ||
        row.idempotency_key !== entry.idempotencyKey || Number(row.amount_minor) !== entry.amountMinor ||
        row.currency !== entry.currency || row.occurred_at.toISOString() !== new Date(entry.occurredAt).toISOString()) {
      throw new ErpHistoryConflictError('La venta existente no coincide con la solicitud');
    }
    return true;
  }

  async recordPayment(entry: ErpPaymentEntry): Promise<{ duplicate: boolean }> {
    const inserted = await this.pool.query(
      `INSERT INTO erp_simulator.customer_payments (order_id, customer_id, idempotency_key, paid_at)
       SELECT order_id, customer_id, $3, $4
       FROM erp_simulator.customer_sales WHERE order_id = $1 AND customer_id = $2
       ON CONFLICT DO NOTHING RETURNING order_id`,
      [entry.orderId, entry.customerId, entry.idempotencyKey, entry.paidAt],
    );
    if (inserted.rowCount === 1) return { duplicate: false };

    const existing = await this.pool.query<{
      order_id: string; customer_id: string; idempotency_key: string; paid_at: Date;
    }>(
      `SELECT order_id, customer_id, idempotency_key, paid_at
       FROM erp_simulator.customer_payments WHERE order_id = $1 OR idempotency_key = $2`,
      [entry.orderId, entry.idempotencyKey],
    );
    const row = existing.rows[0];
    if (row) {
      if (row.order_id !== entry.orderId || row.customer_id !== entry.customerId ||
          row.idempotency_key !== entry.idempotencyKey || row.paid_at.toISOString() !== new Date(entry.paidAt).toISOString()) {
        throw new ErpHistoryConflictError('El pago existente no coincide con la solicitud');
      }
      return { duplicate: true };
    }
    throw new ErpSaleNotFoundError('La venta de la orden aún no está registrada');
  }

  async getHistory(customerId: string, creditTermDays: number): Promise<ErpHistorySnapshot | null> {
    const result = await this.pool.query<{
      order_count: string; total_amount_minor: string; currency: string; currencies: string;
      paid_count: string; overdue_unpaid_count: string; period_from: Date; period_to: Date;
    }>(
      `SELECT COUNT(*)::text AS order_count,
              SUM(s.amount_minor)::text AS total_amount_minor,
              MIN(s.currency) AS currency,
              COUNT(DISTINCT s.currency)::text AS currencies,
              COUNT(p.order_id)::text AS paid_count,
              COUNT(*) FILTER (
                WHERE p.order_id IS NULL
                  AND s.occurred_at + make_interval(days => $2::int) < now()
              )::text AS overdue_unpaid_count,
              MIN(s.occurred_at) AS period_from,
              MAX(GREATEST(s.occurred_at, COALESCE(p.paid_at, s.occurred_at))) AS period_to
       FROM erp_simulator.customer_sales s
       LEFT JOIN erp_simulator.customer_payments p ON p.order_id = s.order_id
       WHERE s.customer_id = $1`,
      [customerId, creditTermDays],
    );
    const row = result.rows[0];
    if (!row || row.order_count === '0') return null;
    if (row.currencies !== '1') throw new ErpHistoryConflictError('El historial ERP mezcla monedas');
    const totalAmountMinor = Number(row.total_amount_minor);
    if (!Number.isSafeInteger(totalAmountMinor)) throw new RangeError('El historial ERP excede el rango seguro de montos');
    return {
      orderCount: Number(row.order_count), totalAmountMinor,
      currency: row.currency, paidCount: Number(row.paid_count),
      overdueUnpaidCount: Number(row.overdue_unpaid_count),
      periodFrom: row.period_from.toISOString(), periodTo: row.period_to.toISOString(),
    };
  }
}
