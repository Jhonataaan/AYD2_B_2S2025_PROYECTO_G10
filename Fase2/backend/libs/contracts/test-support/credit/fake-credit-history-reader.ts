/**
 * Fake solo para pruebas/desarrollo paralelo; no forma parte de la API
 * productiva de contratos y no consulta ERP ni aplica reglas crediticias.
 */
import type { OperationContext } from '../../src/common/operation-context.js';
import type {
  CreditHistoryQueryV1,
  CreditHistoryReaderPort,
  CreditHistorySnapshotV1,
} from '../../src/credit/credit-history.contracts.js';

export class FakeCreditHistoryReader implements CreditHistoryReaderPort {
  constructor(private readonly snapshot: CreditHistorySnapshotV1) {}

  async getCustomerCreditHistory(
    query: CreditHistoryQueryV1,
    _context: OperationContext,
  ): Promise<CreditHistorySnapshotV1> {
    if (query.customerId !== this.snapshot.customerId) {
      throw new Error(
        'No hay fixture de historial para el cliente solicitado.',
      );
    }

    return this.snapshot;
  }
}
