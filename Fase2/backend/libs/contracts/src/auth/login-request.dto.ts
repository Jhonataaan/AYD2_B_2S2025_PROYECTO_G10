import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

export class LoginRequestDto {
  @ApiProperty({
    description: 'Correo electrónico o identificador institucional',
    example: 'cliente@megastore.com',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(254)
  identifier!: string;

  @ApiProperty({ description: 'Contraseña de la cuenta' })
  @IsString()
  @MinLength(6)
  @MaxLength(128)
  password!: string;
}
