import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Put,
} from '@nestjs/common';
import { PayklikAdminService } from './payklik-admin.service.js';

@Controller('__admin')
export class PayklikAdminController {
  constructor(private readonly payklikAdmin: PayklikAdminService) {}

  @Get('scenario')
  getScenario() {
    return this.payklikAdmin.getScenario();
  }

  @Put('scenario')
  setScenario(@Body() body: unknown) {
    return this.payklikAdmin.setScenario(body);
  }

  @Post('reset')
  @HttpCode(HttpStatus.OK)
  reset() {
    return this.payklikAdmin.reset();
  }
}
