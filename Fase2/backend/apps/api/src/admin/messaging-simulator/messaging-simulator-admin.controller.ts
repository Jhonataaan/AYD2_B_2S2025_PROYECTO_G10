import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../../auth/guards/roles.guard.js';
import type {
  MessagingChannel,
  MessagingScenarioState,
  MessagingSimulatorHealth,
  PaginatedMessagingMessages,
  SetMessagingScenarioRequest,
} from './messaging-simulator.contracts.js';
import { MessagingSimulatorProxyService } from './messaging-simulator-proxy.service.js';

@ApiTags('Admin - Messaging Simulator')
@ApiBearerAuth()
@Controller('admin/messaging-simulator')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN')
export class MessagingSimulatorAdminController {
  constructor(private readonly proxy: MessagingSimulatorProxyService) {}

  @Get('health')
  @ApiOperation({ summary: 'Salud del simulador de mensajería' })
  getHealth(): Promise<MessagingSimulatorHealth> {
    return this.proxy.getHealth();
  }

  @Get('channels/:channel/scenario')
  @ApiOperation({ summary: 'Escenario activo para un canal de mensajería' })
  getScenario(
    @Param('channel') channel: MessagingChannel,
  ): Promise<MessagingScenarioState> {
    return this.proxy.getScenario(channel);
  }

  @Put('channels/:channel/scenario')
  @ApiOperation({ summary: 'Actualiza el escenario de un canal' })
  setScenario(
    @Param('channel') channel: MessagingChannel,
    @Body() body: Omit<SetMessagingScenarioRequest, 'channel'>,
  ): Promise<MessagingScenarioState> {
    return this.proxy.setScenario({ ...body, channel });
  }

  @Post('channels/:channel/reset')
  @ApiOperation({ summary: 'Reinicia el escenario e historial de un canal' })
  resetChannel(@Param('channel') channel: MessagingChannel): Promise<{
    channel: MessagingChannel;
    reset: true;
  }> {
    return this.proxy.resetChannel(channel);
  }

  @Get('messages')
  @ApiOperation({ summary: 'Historial técnico paginado de mensajes' })
  listMessages(
    @Query('page') page = '1',
    @Query('limit') limit = '20',
  ): Promise<PaginatedMessagingMessages> {
    return this.proxy.listMessages(
      Number.parseInt(page, 10) || 1,
      Number.parseInt(limit, 10) || 20,
    );
  }
}
