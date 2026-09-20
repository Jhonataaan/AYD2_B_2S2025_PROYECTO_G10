import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { MessagingAdminService } from './messaging-admin.service.js';

@Controller('__admin')
export class MessagingAdminController {
  constructor(private readonly messagingAdmin: MessagingAdminService) {}

  @Get('scenario')
  getScenario(@Query('channel') channel?: string) {
    return this.messagingAdmin.getScenario(channel);
  }

  @Put('scenario')
  setScenario(@Body() body: unknown) {
    return this.messagingAdmin.setScenario(body);
  }

  @Post('reset')
  @HttpCode(HttpStatus.OK)
  reset(@Body() body?: unknown) {
    return this.messagingAdmin.reset(body);
  }
}
