import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CHANNELS, ROLES, type ChannelName, type RoleName } from './auth.constants.js';

export class UserSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'cliente@megastore.com' })
  email!: string;

  @ApiProperty({ example: 'Ana Morales' })
  fullName!: string;

  @ApiProperty({ enum: Object.values(ROLES), isArray: true })
  roles!: RoleName[];

  @ApiProperty({ enum: Object.values(CHANNELS) })
  channel!: ChannelName;

  @ApiPropertyOptional({ format: 'uuid' })
  customerId?: string;
}

export type AuthUserContext = UserSummaryDto;
