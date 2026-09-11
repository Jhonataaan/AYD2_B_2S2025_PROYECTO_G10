import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class RegisterClientRequestDto {
  @ApiProperty({ example: 'Ana Morales' })
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  fullName!: string;

  @ApiProperty({ example: 'ana.morales@email.com' })
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ minLength: 6, maxLength: 128 })
  @IsString()
  @MinLength(6)
  @MaxLength(128)
  password!: string;

  @ApiPropertyOptional({ example: 'CF' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  nit?: string;

  @ApiPropertyOptional({ example: '2987654320101' })
  @IsOptional()
  @Matches(/^\d{13}$/, { message: 'El CUI debe contener exactamente 13 dígitos.' })
  cui?: string;

  @ApiPropertyOptional({ example: '+502 5555-1234' })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  phone?: string;

  @ApiPropertyOptional({ example: 'Ciudad de Guatemala' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string;
}
