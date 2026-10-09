import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import { SatService, SatScenario } from "./sat.service.js";

class SetScenarioDto {
  scenario!: SatScenario;
  failFirstNCount?: number;
}

@Controller()
export class SatController {
  constructor(private readonly satService: SatService) {}

  // --- Endpoints de Monitoreo y Administracion ---

  // Solo /health: devuelve el estado detallado (uptime, escenario y facturas)
  // que consume el proxy de la API. /health/live y /health/ready los atiende
  // SimulatorCoreModule con el contrato compartido de los simuladores.
  @Get("health")
  getHealth() {
    return this.satService.getHealth();
  }

  @Get("__admin/scenario")
  getScenario() {
    return this.satService.getScenario();
  }

  @Put("__admin/scenario")
  setScenario(@Body() dto: SetScenarioDto) {
    return this.satService.setScenario(dto.scenario, dto.failFirstNCount);
  }

  @Post("__admin/reset")
  reset() {
    return this.satService.reset();
  }

  @Get("__admin/invoices")
  getAllInvoices() {
    return this.satService.getAllInvoices();
  }

  // --- Endpoints de Negocio Fiscal ---

  @Post("invoices")
  async processInvoice(
    @Body() body: any,
    @Headers("idempotency-key") idempotencyKey?: string
  ) {
    // Si viene como string plano o dentro de { xml: "..." }
    const xml = typeof body === "string" ? body : body?.xml || "";
    return this.satService.processInvoice(xml, idempotencyKey);
  }

  @Get("invoices/:id")
  getInvoiceById(@Param("id") id: string) {
    return this.satService.getInvoiceById(id);
  }

  @Get("invoices/by-key/:key")
  getInvoiceByKey(@Param("key") key: string) {
    return this.satService.getInvoiceByKey(key);
  }
}