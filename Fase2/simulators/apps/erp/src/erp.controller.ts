import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Put,
  Query,
  Res,
  Header,
} from "@nestjs/common";
import type { Response } from "express";
import {
  ErpService,
  ErpScenario,
  SalesImportPayload,
} from "./erp.service.js";

class SetScenarioDto {
  scenario!: ErpScenario;
  failFirstNCount?: number;
}

@Controller()
export class ErpController {
  constructor(private readonly erpService: ErpService) {}

  // --- Monitoreo y Health ---

  @Get(["health", "health/live"])
  getHealth() {
    return this.erpService.getHealth();
  }

  @Get('health/ready')
  getReadiness() {
    return this.erpService.getReadiness();
  }

  // --- Administracion de Escenarios y Datos ---

  @Get("__admin/scenario")
  getScenario() {
    return this.erpService.getScenario();
  }

  @Put("__admin/scenario")
  setScenario(@Body() dto: SetScenarioDto) {
    return this.erpService.setScenario(dto.scenario, dto.failFirstNCount);
  }

  @Post("__admin/reset")
  reset() {
    return this.erpService.reset();
  }

  @Get("__admin/imports")
  getAllImports() {
    return this.erpService.getAllImports();
  }

  // --- Endpoints de Ingesta y Consulta Legacy ---

  @Post("imports/sales")
  async importSales(
    @Body() body: any,
    @Headers("idempotency-key") idempotencyKey?: string
  ) {
    // Si envian string plano o JSON estructurado
    const payload: SalesImportPayload =
      typeof body === "string"
        ? { content: body }
        : {
            content: body?.content || "",
            format: body?.format,
            periodStart: body?.periodStart,
            periodEnd: body?.periodEnd,
            declaredTotal: body?.declaredTotal,
          };

    return this.erpService.processImport(payload, idempotencyKey);
  }

  @Get("imports/:id")
  getImport(
    @Param("id") id: string,
    @Query("checksum") checksum?: string,
    @Query("idempotencyKey") idempotencyKey?: string
  ) {
    if (id === "search" || !id) {
      return this.erpService.findImport({ checksum, idempotencyKey });
    }
    return this.erpService.findImport({ id, checksum, idempotencyKey });
  }

  @Get("imports/:id/raw")
  getRawImportFile(@Param("id") id: string, @Res() res: Response) {
    const record = this.erpService.getImportById(id);
    const contentType =
      record.format === "XML" ? "application/xml" : "text/csv; charset=utf-8";
    const extension = record.format === "XML" ? "xml" : "csv";

    res.setHeader("Content-Type", contentType);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="erp-export-${record.importId}.${extension}"`
    );
    res.send(record.rawContent);
  }

  // --- Consulta de Historial Crediticio ---

  @Get("customers/:customerId/credit-history")
  async getCustomerCreditHistory(@Param("customerId") customerId: string) {
    return this.erpService.getCustomerCreditHistory(customerId);
  }

  @Post("customers/:customerId/record-sale")
  async recordSale(
    @Param("customerId") customerId: string,
    @Headers("idempotency-key") idempotencyKey: string | undefined,
    @Body() body?: unknown
  ) {
    return this.erpService.recordCustomerSale(customerId, body, idempotencyKey);
  }

  @Post("customers/:customerId/record-payment")
  recordPayment(
    @Param("customerId") customerId: string,
    @Headers("idempotency-key") idempotencyKey: string | undefined,
    @Body() body?: unknown
  ) {
    return this.erpService.recordCustomerPayment(customerId, body, idempotencyKey);
  }
}
