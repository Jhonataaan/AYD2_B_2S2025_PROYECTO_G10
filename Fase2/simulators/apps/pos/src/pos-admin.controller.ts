import { Body, Controller, Get, HttpCode, HttpStatus, Post, Put, Query } from "@nestjs/common";
import {
  PosAdminService,
  type ResetInput,
  type ResetResult,
  type SetScenarioInput,
} from "./pos-admin.service.js";
import type { PosScenarioState } from "./domain/pos-scenario.js";

@Controller("__admin")
export class PosAdminController {
  constructor(private readonly posAdmin: PosAdminService) {}

  @Get("scenario")
  getScenario(@Query("storeId") storeId?: string): PosScenarioState {
    return this.posAdmin.getScenario(storeId);
  }

  @Put("scenario")
  setScenario(@Body() body: SetScenarioInput): PosScenarioState {
    return this.posAdmin.setScenario(body);
  }

  @Post("reset")
  @HttpCode(HttpStatus.OK)
  reset(@Body() body: ResetInput = {}): ResetResult {
    return this.posAdmin.reset(body ?? {});
  }
}
