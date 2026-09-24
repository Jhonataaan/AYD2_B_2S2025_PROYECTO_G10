import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type {
  AuthUserContext,
  NotificationHistoryQueryDto,
  NotificationHistoryResultDto,
  NotificationPreferencesDto,
  UpdateNotificationPreferencesDto,
} from '@sgo/contracts';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { NotificationsService } from './notifications.service.js';

@ApiTags('Notificaciones')
@ApiBearerAuth()
@Controller('account/notifications')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('CLIENT')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Consultar el historial de notificaciones propio' })
  getHistory(
    @CurrentUser() user: AuthUserContext,
    @Query() query: NotificationHistoryQueryDto,
  ): Promise<NotificationHistoryResultDto> {
    return this.notificationsService.getHistory(user.id, query);
  }

  @Get('preferences')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Consultar las preferencias propias de notificación',
  })
  getPreferences(
    @CurrentUser() user: AuthUserContext,
  ): Promise<NotificationPreferencesDto> {
    return this.notificationsService.getPreferences(user.id);
  }

  @Put('preferences')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Actualizar las preferencias propias de notificación',
  })
  updatePreferences(
    @CurrentUser() user: AuthUserContext,
    @Body() dto: UpdateNotificationPreferencesDto,
  ): Promise<NotificationPreferencesDto> {
    return this.notificationsService.updatePreferences(user.id, dto);
  }
}
