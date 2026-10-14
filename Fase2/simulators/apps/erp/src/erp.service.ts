import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from "@nestjs/common";
import { randomUUID, createHash } from "node:crypto";
import {
  ErpHistoryConflictError,
  ErpHistoryStore,
  ErpSaleNotFoundError,
} from './erp-history.store.js';

export type ErpScenario =
  | "ACCEPTED"
  | "REJECTED_FORMAT"
  | "HTTP_500"
  | "TIMEOUT_AFTER_IMPORT"
  | "FAIL_FIRST_N";

export interface ErpImportRecord {
  importId: string;
  idempotencyKey?: string;
  format: "CSV" | "XML";
  checksum: string;
  rawContent: string;
  lineCount: number;
  totalCalculated: number;
  declaredTotal?: number;
  status: "RECEIVED" | "REJECTED";
  discrepancies: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ErpScenarioConfig {
  scenario: ErpScenario;
  failFirstNCount?: number;
  currentFailCount?: number;
}

export interface SalesImportPayload {
  format?: "CSV" | "XML";
  content: string;
  periodStart?: string;
  periodEnd?: string;
  declaredTotal?: number;
}

interface CustomerSalePayload {
  orderId: string;
  amountMinor: number;
  currency: string;
  occurredAt: string;
}

interface CustomerPaymentPayload {
  orderId: string;
  paidAt: string;
}

export interface CustomerSaleResponse {
  customerId: string;
  orderId: string;
  duplicate: boolean;
}

/**
 * Días hasta el vencimiento de una venta (ERP_CREDIT_TERM_DAYS, 30 por defecto,
 * igual que el crédito propio a 30 días). Un valor inválido detiene el arranque.
 */
export function creditTermDaysFromEnv(value = process.env.ERP_CREDIT_TERM_DAYS): number {
  const days = Number(value ?? 30);
  if (!Number.isInteger(days) || days < 1) {
    throw new Error("ERP_CREDIT_TERM_DAYS debe ser un entero positivo");
  }
  return days;
}

@Injectable()
export class ErpService {
  // Plazo del crédito propio: CREDIT_REPAYMENT_PERIOD_DAYS (30) en
  // backend/libs/contracts. Una venta sin pago es impaga solo cuando vence.
  private readonly creditTermDays = creditTermDaysFromEnv();

  constructor(private readonly historyStore: ErpHistoryStore) {}

  private scenario: ErpScenario = "ACCEPTED";
  private failFirstNCount = 0;
  private currentFailCount = 0;
  private readonly imports: Map<string, ErpImportRecord> = new Map();
  private readonly idempotencyIndex: Map<string, string> = new Map();
  private readonly checksumIndex: Map<string, string> = new Map();

  // Fixtures de clientes para consulta de historial crediticio
  private readonly customerCreditHistory: Map<string, any> = new Map([
    [
      'customer-fixture-001',
      {
        customerId: 'customer-fixture-001',
        hasHistory: true,
        observedAt: '2026-10-01T12:00:00.000Z',
        period: {
          from: '2026-04-01T00:00:00.000Z',
          to: '2026-10-01T00:00:00.000Z',
        },
        purchases: {
          orderCount: 4,
          totalAmount: { amountMinor: 120000, currency: 'GTQ' },
        },
        payments: {
          dueCount: 4,
          paidOnTimeCount: 3,
          paidLateCount: 1,
          unpaidCount: 0,
        },
        returns: {
          returnCount: 1,
          returnedAmount: { amountMinor: 10000, currency: 'GTQ' },
        },
      },
    ],
    [
      '5d125bae-612f-443e-9f05-0552823f5904',
      {
        customerId: '5d125bae-612f-443e-9f05-0552823f5904',
        hasHistory: true,
        observedAt: new Date().toISOString(),
        period: {
          from: '2026-04-01T00:00:00.000Z',
          to: '2026-10-01T00:00:00.000Z',
        },
        purchases: {
          orderCount: 4,
          totalAmount: { amountMinor: 120000, currency: 'GTQ' },
        },
        payments: {
          dueCount: 4,
          paidOnTimeCount: 3,
          paidLateCount: 1,
          unpaidCount: 0,
        },
        returns: {
          returnCount: 1,
          returnedAmount: { amountMinor: 10000, currency: 'GTQ' },
        },
      },
    ],
    [
      'ebb7f5f9-ffea-4cbc-b1ff-e2d5d41e6c6b',
      {
        customerId: 'ebb7f5f9-ffea-4cbc-b1ff-e2d5d41e6c6b',
        hasHistory: true,
        observedAt: new Date().toISOString(),
        period: {
          from: '2026-04-01T00:00:00.000Z',
          to: '2026-10-01T00:00:00.000Z',
        },
        purchases: {
          orderCount: 4,
          totalAmount: { amountMinor: 120000, currency: 'GTQ' },
        },
        payments: {
          dueCount: 4,
          paidOnTimeCount: 3,
          paidLateCount: 1,
          unpaidCount: 0,
        },
        returns: {
          returnCount: 1,
          returnedAmount: { amountMinor: 10000, currency: 'GTQ' },
        },
      },
    ],
    [
      '8981b82f-ad1b-49a6-b146-143aa1b8fec9',
      {
        customerId: '8981b82f-ad1b-49a6-b146-143aa1b8fec9',
        hasHistory: true,
        observedAt: new Date().toISOString(),
        period: {
          from: '2026-04-01T00:00:00.000Z',
          to: '2026-10-01T00:00:00.000Z',
        },
        purchases: {
          orderCount: 5,
          totalAmount: { amountMinor: 250000, currency: 'GTQ' },
        },
        payments: {
          dueCount: 5,
          paidOnTimeCount: 5,
          paidLateCount: 0,
          unpaidCount: 0,
        },
        returns: {
          returnCount: 0,
          returnedAmount: { amountMinor: 0, currency: 'GTQ' },
        },
      },
    ],
    [
      '71741daa-bded-4297-b1c8-fb77ca787d8e',
      {
        customerId: '71741daa-bded-4297-b1c8-fb77ca787d8e',
        hasHistory: true,
        observedAt: new Date().toISOString(),
        period: {
          from: '2026-04-01T00:00:00.000Z',
          to: '2026-10-01T00:00:00.000Z',
        },
        purchases: {
          orderCount: 5,
          totalAmount: { amountMinor: 250000, currency: 'GTQ' },
        },
        payments: {
          dueCount: 5,
          paidOnTimeCount: 5,
          paidLateCount: 0,
          unpaidCount: 0,
        },
        returns: {
          returnCount: 0,
          returnedAmount: { amountMinor: 0, currency: 'GTQ' },
        },
      },
    ],
    [
      '25d08bcb-f133-47b4-a110-140bcf808426',
      {
        customerId: '25d08bcb-f133-47b4-a110-140bcf808426',
        hasHistory: true,
        observedAt: new Date().toISOString(),
        period: {
          from: '2026-04-01T00:00:00.000Z',
          to: '2026-10-01T00:00:00.000Z',
        },
        purchases: {
          orderCount: 4,
          totalAmount: { amountMinor: 260000, currency: 'GTQ' },
        },
        payments: {
          dueCount: 4,
          paidOnTimeCount: 3,
          paidLateCount: 0,
          unpaidCount: 1,
        },
        returns: {
          returnCount: 0,
          returnedAmount: { amountMinor: 0, currency: 'GTQ' },
        },
      },
    ],
    [
      'customer-fixture-risky',
      {
        customerId: 'customer-fixture-risky',
        hasHistory: true,
        observedAt: '2026-10-01T12:00:00.000Z',
        period: {
          from: '2026-04-01T00:00:00.000Z',
          to: '2026-10-01T00:00:00.000Z',
        },
        purchases: {
          orderCount: 5,
          totalAmount: { amountMinor: 350000, currency: 'GTQ' },
        },
        payments: {
          dueCount: 6,
          paidOnTimeCount: 1,
          paidLateCount: 3,
          unpaidCount: 2,
        },
        returns: {
          returnCount: 3,
          returnedAmount: { amountMinor: 80000, currency: 'GTQ' },
        },
      },
    ],
  ]);

  getHealth() {
    return {
      status: "ok",
      service: "erp-core-simulator",
      system: "AS/400 Legacy Sales Importer",
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      activeScenario: this.scenario,
      totalImports: this.imports.size,
    };
  }

  async getReadiness() {
    await this.historyStore.ping();
    return this.getHealth();
  }

  getScenario(): ErpScenarioConfig {
    return {
      scenario: this.scenario,
      failFirstNCount: this.failFirstNCount,
      currentFailCount: this.currentFailCount,
    };
  }

  setScenario(scenario: ErpScenario, failFirstNCount?: number): ErpScenarioConfig {
    this.scenario = scenario;
    if (scenario === "FAIL_FIRST_N") {
      this.failFirstNCount = failFirstNCount ?? 3;
      this.currentFailCount = 0;
    } else {
      this.failFirstNCount = 0;
      this.currentFailCount = 0;
    }
    return this.getScenario();
  }

  reset(): { message: string } {
    this.imports.clear();
    this.idempotencyIndex.clear();
    this.checksumIndex.clear();
    this.scenario = "ACCEPTED";
    this.failFirstNCount = 0;
    this.currentFailCount = 0;
    return { message: "Escenarios e importaciones reiniciados; el historial crediticio persistido se conserva" };
  }

  getAllImports(): ErpImportRecord[] {
    return Array.from(this.imports.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  getImportById(id: string): ErpImportRecord {
    const record = this.imports.get(id);
    if (!record) {
      throw new NotFoundException(`Import with id ${id} not found`);
    }
    return record;
  }

  findImport(options: { id?: string; checksum?: string; idempotencyKey?: string }): ErpImportRecord {
    if (options.id && this.imports.has(options.id)) {
      return this.imports.get(options.id)!;
    }
    if (options.idempotencyKey && this.idempotencyIndex.has(options.idempotencyKey)) {
      const id = this.idempotencyIndex.get(options.idempotencyKey)!;
      return this.getImportById(id);
    }
    if (options.checksum && this.checksumIndex.has(options.checksum)) {
      const id = this.checksumIndex.get(options.checksum)!;
      return this.getImportById(id);
    }
    throw new NotFoundException("Import record not found");
  }

  private parseAndValidate(
    content: string,
    format: "CSV" | "XML"
  ): {
    isValid: boolean;
    lineCount: number;
    totalCalculated: number;
    discrepancies: string[];
  } {
    const discrepancies: string[] = [];
    let lineCount = 0;
    let totalCalculated = 0;

    if (!content || typeof content !== "string" || content.trim().length === 0) {
      return {
        isValid: false,
        lineCount: 0,
        totalCalculated: 0,
        discrepancies: ["Payload content is completely empty"],
      };
    }

    const trimmed = content.trim();

    if (format === "CSV") {
      const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
      if (lines.length < 2) {
        discrepancies.push("CSV must contain a header line and at least one data row");
        return { isValid: false, lineCount: 0, totalCalculated: 0, discrepancies };
      }

      // Validar cabecera basica esperada
      const header = lines[0].toLowerCase();
      if (!header.includes(",") && !header.includes(";")) {
        discrepancies.push("CSV header delimiter not recognized (expected ',' or ';')");
      }

      const delimiter = header.includes(";") ? ";" : ",";
      const headerCols = lines[0].split(delimiter).map((c) => c.trim().toLowerCase());
      
      // ubicar columna de monto
      let amountIndex = headerCols.findIndex(
        (col) => col.includes("total") || col.includes("amount") || col.includes("monto") || col.includes("precio")
      );
      if (amountIndex === -1) amountIndex = headerCols.length - 1; // Fallback a la ultima columna

      for (let i = 1; i < lines.length; i++) {
        const row = lines[i].split(delimiter);
        lineCount++;
        if (row.length !== headerCols.length) {
          discrepancies.push(`Line ${i + 1} column count mismatch (expected ${headerCols.length}, got ${row.length})`);
        }
        const valStr = row[amountIndex]?.trim()?.replace(/["'$Q]/g, "");
        const num = parseFloat(valStr);
        if (!isNaN(num)) {
          totalCalculated += num;
        }
      }
    } else {
      // Validacion XML
      if (!trimmed.startsWith("<") || !trimmed.endsWith(">")) {
        discrepancies.push("Malformed XML document structure");
        return { isValid: false, lineCount: 0, totalCalculated: 0, discrepancies };
      }

      // Conteo de items o lineas usando regex
      const itemMatches = trimmed.match(/<(?:item|sale|transaction|line)[^>]*>([\s\S]*?)<\/(?:item|sale|transaction|line)>/gi);
      if (itemMatches && itemMatches.length > 0) {
        lineCount = itemMatches.length;
        for (const item of itemMatches) {
          const totalMatch = item.match(/<(?:total|amount|monto|price)[^>]*>([\s\S]*?)<\/(?:total|amount|monto|price)>/i);
          if (totalMatch && totalMatch[1]) {
            const num = parseFloat(totalMatch[1].trim().replace(/["'$Q]/g, ""));
            if (!isNaN(num)) totalCalculated += num;
          }
        }
      } else {
        // Fallback: conteo generico de etiquetas hijas
        lineCount = 1;
        const totalMatch = trimmed.match(/<(?:total|grandTotal|totalAmount)[^>]*>([\s\S]*?)<\/(?:total|grandTotal|totalAmount)>/i);
        if (totalMatch && totalMatch[1]) {
          const num = parseFloat(totalMatch[1].trim().replace(/["'$Q]/g, ""));
          if (!isNaN(num)) totalCalculated = num;
        }
      }
    }

    totalCalculated = Math.round(totalCalculated * 100) / 100;
    return {
      isValid: discrepancies.length === 0,
      lineCount,
      totalCalculated,
      discrepancies,
    };
  }

  async processImport(
    payload: SalesImportPayload,
    idempotencyKey?: string
  ): Promise<ErpImportRecord> {
    const rawContent = payload.content || "";
    const format = payload.format || (rawContent.trim().startsWith("<") ? "XML" : "CSV");
    const checksum = createHash("sha256").update(rawContent).digest("hex");

    // 1. Manejo de idempotencia (ACK perdido no duplica importacion)
    if (idempotencyKey && this.idempotencyIndex.has(idempotencyKey)) {
      const existingId = this.idempotencyIndex.get(idempotencyKey)!;
      return this.getImportById(existingId);
    }
    if (this.checksumIndex.has(checksum)) {
      const existingId = this.checksumIndex.get(checksum)!;
      return this.getImportById(existingId);
    }

    // 2. Evaluacion de escenario FAIL_FIRST_N
    if (this.scenario === "FAIL_FIRST_N") {
      if (this.currentFailCount < this.failFirstNCount) {
        this.currentFailCount++;
        throw new InternalServerErrorException(
          `Simulated AS/400 intermittent failure (${this.currentFailCount}/${this.failFirstNCount})`
        );
      }
    }

    // 3. Evaluacion de escenario HTTP_500
    if (this.scenario === "HTTP_500") {
      throw new InternalServerErrorException(
        "Simulated ERP-Core AS/400 batch job abnormal termination (HTTP 500)"
      );
    }

    // 4. Validacion estructural y recalculacion de totales
    const parsed = this.parseAndValidate(rawContent, format);
    const discrepancies = [...parsed.discrepancies];

    if (payload.declaredTotal !== undefined && payload.declaredTotal !== null) {
      if (Math.abs(payload.declaredTotal - parsed.totalCalculated) > 0.01) {
        discrepancies.push(
          `Total discrepancy: declared ${payload.declaredTotal} vs recalculated ${parsed.totalCalculated}`
        );
      }
    }

    const isRejectedScenario = this.scenario === "REJECTED_FORMAT";
    const hasStructureError = !parsed.isValid;
    const importId = "BATCH-" + Date.now() + "-" + Math.floor(1000 + Math.random() * 9000);
    const now = new Date().toISOString();

    const record: ErpImportRecord = {
      importId,
      idempotencyKey,
      format,
      checksum,
      rawContent,
      lineCount: parsed.lineCount,
      totalCalculated: parsed.totalCalculated,
      declaredTotal: payload.declaredTotal,
      status: isRejectedScenario || hasStructureError ? "REJECTED" : "RECEIVED",
      discrepancies,
      createdAt: now,
      updatedAt: now,
    };

    // Persistir en memoria e indices
    this.imports.set(importId, record);
    if (idempotencyKey) this.idempotencyIndex.set(idempotencyKey, importId);
    this.checksumIndex.set(checksum, importId);

    // 5. Si es escenario de rechazo o error estructural
    if (isRejectedScenario || hasStructureError) {
      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: "Import file rejected by AS/400 format verification rules",
          record,
        },
        HttpStatus.BAD_REQUEST
      );
    }

    // 6. Evaluacion de escenario TIMEOUT_AFTER_IMPORT
    if (this.scenario === "TIMEOUT_AFTER_IMPORT") {
      // Guardado pero demora intencional
      await new Promise((resolve) => setTimeout(resolve, 15000));
    }

    return record;
  }

  //Consulta el historial crediticio de un cliente
  async getCustomerCreditHistory(customerId: string) {
    // 1. Simulacion de errores configurados en __admin/scenario
    if (this.scenario === 'HTTP_500' || customerId === 'customer-fixture-500') {
      throw new InternalServerErrorException({
        statusCode: 500,
        message: 'ERP AS/400 database connection error (simulated)',
      });
    }

    if (this.scenario === 'FAIL_FIRST_N') {
      if (this.currentFailCount < this.failFirstNCount) {
        this.currentFailCount++;
        throw new InternalServerErrorException({
          statusCode: 500,
          message: `Simulated intermittent failure (${this.currentFailCount}/${this.failFirstNCount})`,
        });
      }
    }

    if (customerId === 'customer-fixture-timeout') {
      await new Promise((resolve) => setTimeout(resolve, 4000));
    }

    // El historial real tiene prioridad sobre los fixtures fijos del simulador.
    const history = await this.historyStore.getHistory(customerId, this.creditTermDays);
    if (history) {
      return {
        customerId,
        hasHistory: true,
        observedAt: new Date().toISOString(),
        period: { from: history.periodFrom, to: history.periodTo },
        purchases: {
          orderCount: history.orderCount,
          totalAmount: { amountMinor: history.totalAmountMinor, currency: history.currency },
        },
        payments: {
          dueCount: history.orderCount,
          paidOnTimeCount: history.paidCount,
          paidLateCount: 0,
          unpaidCount: history.overdueUnpaidCount,
        },
        returns: { returnCount: 0, returnedAmount: { amountMinor: 0, currency: history.currency } },
      };
    }

    // 2. Fixtures estáticos para pruebas de reglas de crédito.
    const record = this.customerCreditHistory.get(customerId);
    if (record) {
      return record;
    }

    // 3. Cliente sin historial 
    return {
      customerId,
      hasHistory: false,
      observedAt: new Date().toISOString(),
      period: {
        from: '2026-04-01T00:00:00.000Z',
        to: '2026-10-01T00:00:00.000Z',
      },
    };
  }

  async recordCustomerSale(
    customerId: string,
    body: unknown,
    idempotencyKey?: string
  ): Promise<CustomerSaleResponse> {
    const payload = this.parseCustomerSale(body);
    if (!customerId.trim() || !idempotencyKey?.trim()) {
      throw new BadRequestException(
        "customerId e Idempotency-Key son obligatorios"
      );
    }

    const expectedKey = `erp-sale:${payload.orderId}:${customerId}`;
    if (idempotencyKey !== expectedKey) {
      throw new BadRequestException("Idempotency-Key no corresponde a la venta");
    }
    try {
      if (await this.historyStore.saleAlreadyRecorded({ customerId, idempotencyKey, ...payload })) {
        return { customerId, orderId: payload.orderId, duplicate: true };
      }
    } catch (error) {
      if (error instanceof ErpHistoryConflictError) throw new ConflictException(error.message);
      throw error;
    }

    if (this.scenario === "HTTP_500") {
      throw new InternalServerErrorException(
        "Simulated ERP failure while recording customer sale"
      );
    }
    if (
      this.scenario === "FAIL_FIRST_N" &&
      this.currentFailCount < this.failFirstNCount
    ) {
      this.currentFailCount++;
      throw new InternalServerErrorException(
        "Simulated ERP failure while recording customer sale"
      );
    }
    if (this.scenario === "REJECTED_FORMAT") {
      throw new BadRequestException("Simulated ERP sale rejection");
    }

    let result: { duplicate: boolean };
    try {
      result = await this.historyStore.recordSale({ customerId, idempotencyKey, ...payload });
    } catch (error) {
      if (error instanceof ErpHistoryConflictError) throw new ConflictException(error.message);
      throw error;
    }

    if (this.scenario === "TIMEOUT_AFTER_IMPORT") {
      await new Promise((resolve) => setTimeout(resolve, 15000));
    }
    return { customerId, orderId: payload.orderId, duplicate: result.duplicate };
  }

  async recordCustomerPayment(
    customerId: string,
    body: unknown,
    idempotencyKey?: string
  ): Promise<CustomerSaleResponse> {
    const payload = this.parseCustomerPayment(body);
    if (!customerId.trim() || !idempotencyKey?.trim()) {
      throw new BadRequestException("customerId e Idempotency-Key son obligatorios");
    }
    const expectedKey = `erp-payment:${payload.orderId}:${customerId}`;
    if (idempotencyKey !== expectedKey) {
      throw new BadRequestException("Idempotency-Key no corresponde al pago");
    }
    try {
      const result = await this.historyStore.recordPayment({ customerId, idempotencyKey, ...payload });
      return { customerId, orderId: payload.orderId, duplicate: result.duplicate };
    } catch (error) {
      if (error instanceof ErpSaleNotFoundError) throw new NotFoundException(error.message);
      if (error instanceof ErpHistoryConflictError) throw new ConflictException(error.message);
      throw error;
    }
  }

  private parseCustomerPayment(body: unknown): CustomerPaymentPayload {
    if (!body || typeof body !== "object" || Object.keys(body).length !== 2) {
      throw new BadRequestException("Payload de pago inválido");
    }
    const payload = body as Record<string, unknown>;
    if (
      typeof payload.orderId !== "string" ||
      payload.orderId.trim().length === 0 ||
      typeof payload.paidAt !== "string" ||
      Number.isNaN(Date.parse(payload.paidAt))
    ) {
      throw new BadRequestException("Payload de pago inválido");
    }
    return payload as unknown as CustomerPaymentPayload;
  }

  private parseCustomerSale(body: unknown): CustomerSalePayload {
    if (!body || typeof body !== "object" || Object.keys(body).length !== 4) {
      throw new BadRequestException("Payload de venta inválido");
    }
    const payload = body as Record<string, unknown>;
    if (
      typeof payload.orderId !== "string" ||
      payload.orderId.trim().length === 0 ||
      typeof payload.amountMinor !== "number" ||
      !Number.isSafeInteger(payload.amountMinor) ||
      payload.amountMinor <= 0 ||
      typeof payload.currency !== "string" ||
      !/^[A-Z]{3}$/.test(payload.currency) ||
      typeof payload.occurredAt !== "string" ||
      Number.isNaN(Date.parse(payload.occurredAt))
    ) {
      throw new BadRequestException("Payload de venta inválido");
    }
    return payload as unknown as CustomerSalePayload;
  }
}
