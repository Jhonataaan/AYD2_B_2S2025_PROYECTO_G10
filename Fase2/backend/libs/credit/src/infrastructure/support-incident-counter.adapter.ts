import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { CreditIncidentCounterPort } from '../application/credit.tokens.js';

/**
 * Cuenta las incidencias del cliente en `support.incidents`. Es una lectura
 * acotada detrás de un puerto: el módulo de incidencias no expone hoy un
 * conteo por cliente, y la política solo necesita el número.
 */
@Injectable()
export class SupportIncidentCounterAdapter implements CreditIncidentCounterPort {
  constructor(private readonly dataSource: DataSource) {}

  async countIncidentsSince(customerId: string, since: Date): Promise<number> {
    const rows: Array<{ total: string }> = await this.dataSource.query(
      `SELECT count(*) AS "total"
         FROM "support"."incidents"
        WHERE "customer_id" = $1 AND "created_at" >= $2`,
      [customerId, since],
    );
    return Number(rows[0]?.total ?? 0);
  }
}
