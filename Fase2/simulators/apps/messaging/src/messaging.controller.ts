import { Body, Controller, Get, Headers, Post, Query } from '@nestjs/common';
import { MessagingService } from './messaging.service.js';

@Controller('messages')
export class MessagingController {
  constructor(private readonly messagingService: MessagingService) {}

  @Post()
  send(
    @Body() body: unknown,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.messagingService.sendMessage(body, idempotencyKey);
  }

  @Get()
  list(
    @Query('channel') channel?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.messagingService.listMessages({ channel, page, limit });
  }
}
