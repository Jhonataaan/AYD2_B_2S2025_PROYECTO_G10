import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from "@nestjs/common";
import { randomUUID, createHash } from "node:crypto";

export type SatScenario =
  | "CERTIFIED"
  | "REJECTED_XML"
  | "DELAYED_CERTIFICATION"
  | "HTTP_500"
  | "TIMEOUT_AFTER_RECEIVE"
  | "FAIL_FIRST_N";

export interface InvoiceRecord {
  id: string;
  idempotencyKey?: string;
  xml: string;
  hash: string;
  status: "CERTIFIED" | "REJECTED" | "PENDING";
  authorizationNumber?: string;
  series?: string;
  documentNumber?: string;
  validationError?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ScenarioConfig {
  scenario: SatScenario;
  failFirstNCount?: number;
  currentFailCount?: number;
}

@Injectable()
export class SatService {
  private scenario: SatScenario = "CERTIFIED";
  private failFirstNCount = 0;
  private currentFailCount = 0;
  private readonly invoices: Map<string, InvoiceRecord> = new Map();
  private readonly idempotencyIndex: Map<string, string> = new Map();

  getHealth() {
    return {
      status: "ok",
      service: "sat-simulator",
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      activeScenario: this.scenario,
      totalInvoices: this.invoices.size,
    };
  }

  getScenario(): ScenarioConfig {
    return {
      scenario: this.scenario,
      failFirstNCount: this.failFirstNCount,
      currentFailCount: this.currentFailCount,
    };
  }

  setScenario(scenario: SatScenario, failFirstNCount?: number): ScenarioConfig {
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
    this.invoices.clear();
    this.idempotencyIndex.clear();
    this.scenario = "CERTIFIED";
    this.failFirstNCount = 0;
    this.currentFailCount = 0;
    return { message: "SAT Simulator reset successfully" };
  }

  getAllInvoices(): InvoiceRecord[] {
    return Array.from(this.invoices.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  getInvoiceById(id: string): InvoiceRecord {
    const invoice = this.invoices.get(id);
    if (!invoice) {
      throw new NotFoundException(`Invoice with id ${id} not found`);
    }
    return invoice;
  }

  getInvoiceByKey(key: string): InvoiceRecord {
    const invoiceId = this.idempotencyIndex.get(key);
    if (!invoiceId) {
      throw new NotFoundException(`Invoice with idempotency key ${key} not found`);
    }
    return this.getInvoiceById(invoiceId);
  }

  private validateXmlStructure(xml: string): { isValid: boolean; error?: string } {
    if (!xml || typeof xml !== "string" || xml.trim().length === 0) {
      return { isValid: false, error: "XML payload cannot be empty" };
    }
    const trimmed = xml.trim();
    if (!trimmed.startsWith("<") || !trimmed.endsWith(">")) {
      return { isValid: false, error: "Malformed XML document structure" };
    }
    // Validacion de etiquetas basicas de demostracion fiscal
    const hasDteOpen = trimmed.includes("<DTE") || trimmed.includes("<dte:GTDocumento");
    const hasItems = trimmed.includes("<Items>") || trimmed.includes("<dte:Items>") || trimmed.includes("<Item");
    if (!hasDteOpen) {
      return {
        isValid: false,
        error: "Missing required root element (DTE / GTDocumento)",
      };
    }
    return { isValid: true };
  }

  async processInvoice(xml: string, idempotencyKey?: string): Promise<InvoiceRecord> {
    // 1. Manejo de idempotencia
    if (idempotencyKey && this.idempotencyIndex.has(idempotencyKey)) {
      const existingId = this.idempotencyIndex.get(idempotencyKey)!;
      return this.getInvoiceById(existingId);
    }

    // 2. Validacion de XML
    const xmlValidation = this.validateXmlStructure(xml);
    const hash = createHash("sha256").update(xml).digest("hex");
    const id = randomUUID();
    const now = new Date().toISOString();

    // 3. Evaluar escenario FAIL_FIRST_N
    if (this.scenario === "FAIL_FIRST_N") {
      if (this.currentFailCount < this.failFirstNCount) {
        this.currentFailCount++;
        throw new InternalServerErrorException(
          `Simulated temporary failure (${this.currentFailCount}/${this.failFirstNCount})`
        );
      }
    }

    // 4. Evaluar escenario HTTP_500
    if (this.scenario === "HTTP_500") {
      throw new InternalServerErrorException("Simulated SAT internal server error (HTTP 500)");
    }

    // 5. Evaluar rechazo  por configuración o por XML invalido
    const isRejectedScenario = this.scenario === "REJECTED_XML";
    const hasValidationError = !xmlValidation.isValid;

    if (isRejectedScenario || hasValidationError) {
      const record: InvoiceRecord = {
        id,
        idempotencyKey,
        xml,
        hash,
        status: "REJECTED",
        validationError: xmlValidation.error || "Document rejected according to simulated fiscal validation rules",
        createdAt: now,
        updatedAt: now,
      };
      this.invoices.set(id, record);
      if (idempotencyKey) this.idempotencyIndex.set(idempotencyKey, id);

      throw new HttpException(
        {
          statusCode: HttpStatus.BAD_REQUEST,
          message: "Document rejected by SAT validation schema",
          record,
        },
        HttpStatus.BAD_REQUEST
      );
    }

    // 6. Evaluar escenario DELAYED_CERTIFICATION
    if (this.scenario === "DELAYED_CERTIFICATION") {
      const record: InvoiceRecord = {
        id,
        idempotencyKey,
        xml,
        hash,
        status: "PENDING",
        createdAt: now,
        updatedAt: now,
      };
      this.invoices.set(id, record);
      if (idempotencyKey) this.idempotencyIndex.set(idempotencyKey, id);
      return record;
    }

    // 7. Preparar registro certificado
    const record: InvoiceRecord = {
      id,
      idempotencyKey,
      xml,
      hash,
      status: "CERTIFIED",
      authorizationNumber: randomUUID().toUpperCase(),
      series: "DEMO-" + Math.floor(100 + Math.random() * 900),
      documentNumber: String(Math.floor(1000000 + Math.random() * 9000000)),
      createdAt: now,
      updatedAt: now,
    };

    this.invoices.set(id, record);
    if (idempotencyKey) this.idempotencyIndex.set(idempotencyKey, id);

    // 8. Evaluar escenario TIMEOUT_AFTER_RECEIVE
    if (this.scenario === "TIMEOUT_AFTER_RECEIVE") {
      // El documento ya fue persistido en memoria pero se demora la respuesta mas que el  timeout
      await new Promise((resolve) => setTimeout(resolve, 15000));
    }

    return record;
  }
}