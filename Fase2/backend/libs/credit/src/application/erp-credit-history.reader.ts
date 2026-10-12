import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  ERP_CREDIT_HISTORY_PORT,
  type CreditHistoryQueryV1,
  type CreditHistoryReaderPort,
  type CreditHistorySection,
  type CreditHistorySnapshotV1,
  type ErpCreditHistoryPort,
  type ErpCustomerCreditHistoryResponse,
  type IncidentHistoryFacts,
  type OperationContext,
  type PaymentHistoryFacts,
  type PurchaseHistoryFacts,
  type ReturnHistoryFacts,
} from '@sgo/contracts';
import {
  CREDIT_CLOCK,
  CREDIT_HISTORY_WINDOW_DAYS,
  CREDIT_INCIDENT_COUNTER_PORT,
  type CreditClock,
  type CreditIncidentCounterPort,
} from './credit.tokens.js';

const ERP_SOURCE = 'erp-core';
const INCIDENTS_SOURCE = 'sgo-incidents';
const DAY_MS = 24 * 60 * 60 * 1000;

type UnavailableReason =
  | 'SOURCE_UNAVAILABLE'
  | 'SOURCE_TIMEOUT'
  | 'INVALID_SOURCE_DATA';

interface ErpSections {
  purchases: CreditHistorySection<PurchaseHistoryFacts>;
  payments: CreditHistorySection<PaymentHistoryFacts>;
  returns: CreditHistorySection<ReturnHistoryFacts>;
}

/**
 * Arma el historial factual de un cliente. El ERP aporta compras, pagos y
 * devoluciones; las incidencias son locales. Esta clase solo describe qué
 * dijo cada fuente (datos, sin registros, no disponible): decidir qué
 * efecto tiene cada caso es trabajo de la política.
 */
@Injectable()
export class ErpCreditHistoryReader implements CreditHistoryReaderPort {
  private readonly logger = new Logger(ErpCreditHistoryReader.name);

  constructor(
    @Inject(ERP_CREDIT_HISTORY_PORT) private readonly erp: ErpCreditHistoryPort,
    @Inject(CREDIT_INCIDENT_COUNTER_PORT)
    private readonly incidents: CreditIncidentCounterPort,
    @Inject(CREDIT_CLOCK) private readonly clock: CreditClock,
  ) {}

  async getCustomerCreditHistory(
    query: CreditHistoryQueryV1,
    context: OperationContext,
  ): Promise<CreditHistorySnapshotV1> {
    const now = this.clock();
    // Las dos lecturas son independientes: una falla no impide leer la otra.
    const [erpSections, incidents] = await Promise.all([
      this.readErp(query.customerId, context, now),
      this.readIncidents(query.customerId, now),
    ]);

    return {
      customerId: query.customerId,
      generatedAt: now.toISOString(),
      ...erpSections,
      incidents,
    };
  }

  private async readErp(
    customerId: string,
    context: OperationContext,
    now: Date,
  ): Promise<ErpSections> {
    let response: ErpCustomerCreditHistoryResponse | null;
    try {
      response = await this.erp.fetchCreditHistory(customerId, context);
    } catch (error) {
      const reason: UnavailableReason =
        error instanceof Error && error.message === 'ERP_TIMEOUT'
          ? 'SOURCE_TIMEOUT'
          : 'SOURCE_UNAVAILABLE';
      this.logger.warn(
        `Historial ERP no disponible para el cliente (${reason}, correlación ${context.correlationId}).`,
      );
      return allUnavailable(reason, now);
    }

    // El ERP no conoce al cliente: no hay registros, no es una falla.
    if (response === null) return allNoHistory();

    if (!isCoherentResponse(response, customerId)) {
      return allUnavailable('INVALID_SOURCE_DATA', now);
    }
    if (!response.hasHistory) return allNoHistory(response.observedAt);

    const period = response.period;
    const observedAt = response.observedAt;
    const available = <T>(data: T | undefined): CreditHistorySection<T> =>
      data === undefined
        ? { status: 'NO_HISTORY', source: ERP_SOURCE, observedAt }
        : { status: 'AVAILABLE', source: ERP_SOURCE, observedAt, period, data };

    return {
      purchases: available(response.purchases),
      payments: available(response.payments),
      returns: available(response.returns),
    };
  }

  private async readIncidents(
    customerId: string,
    now: Date,
  ): Promise<CreditHistorySection<IncidentHistoryFacts>> {
    const since = new Date(now.getTime() - CREDIT_HISTORY_WINDOW_DAYS * DAY_MS);
    try {
      const incidentCount = await this.incidents.countIncidentsSince(
        customerId,
        since,
      );
      return {
        status: 'AVAILABLE',
        source: INCIDENTS_SOURCE,
        observedAt: now.toISOString(),
        period: { from: since.toISOString(), to: now.toISOString() },
        data: { incidentCount },
      };
    } catch {
      this.logger.warn('No se pudieron contar las incidencias del cliente.');
      return {
        status: 'UNAVAILABLE',
        source: INCIDENTS_SOURCE,
        observedAt: now.toISOString(),
        reasonCode: 'SOURCE_UNAVAILABLE',
      };
    }
  }
}

function isCoherentResponse(
  response: ErpCustomerCreditHistoryResponse,
  customerId: string,
): boolean {
  return (
    typeof response === 'object' &&
    response.customerId === customerId &&
    typeof response.hasHistory === 'boolean' &&
    !Number.isNaN(Date.parse(response.observedAt)) &&
    !Number.isNaN(Date.parse(response.period?.from)) &&
    !Number.isNaN(Date.parse(response.period?.to))
  );
}

function allNoHistory(observedAt?: string): ErpSections {
  const section = <T>(): CreditHistorySection<T> => ({
    status: 'NO_HISTORY',
    source: ERP_SOURCE,
    ...(observedAt ? { observedAt } : {}),
  });
  return {
    purchases: section<PurchaseHistoryFacts>(),
    payments: section<PaymentHistoryFacts>(),
    returns: section<ReturnHistoryFacts>(),
  };
}

function allUnavailable(reason: UnavailableReason, now: Date): ErpSections {
  const section = <T>(): CreditHistorySection<T> => ({
    status: 'UNAVAILABLE',
    source: ERP_SOURCE,
    observedAt: now.toISOString(),
    reasonCode: reason,
  });
  return {
    purchases: section<PurchaseHistoryFacts>(),
    payments: section<PaymentHistoryFacts>(),
    returns: section<ReturnHistoryFacts>(),
  };
}
