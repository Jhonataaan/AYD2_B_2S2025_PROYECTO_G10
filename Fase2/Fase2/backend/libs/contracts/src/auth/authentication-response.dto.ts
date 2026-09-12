import { ApiProperty } from '@nestjs/swagger';
import { UserSummaryDto } from './user-summary.dto.js';

export class AuthenticationResponseDto {
  @ApiProperty({ description: 'JWT de acceso de corta duración' })
  accessToken!: string;

  @ApiProperty({ description: 'Segundos restantes antes de expirar', example: 900 })
  expiresIn!: number;

  @ApiProperty({ type: UserSummaryDto })
  user!: UserSummaryDto;
}
