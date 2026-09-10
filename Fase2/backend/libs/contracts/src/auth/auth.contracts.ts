import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsNotEmpty, IsOptional, IsString, MinLength } from 'class-validator';

export const ROLES = {
  CLIENT: 'CLIENT',
  CALL_CENTER: 'CALL_CENTER',
  LOGISTICS: 'LOGISTICS',
  FINANCE: 'FINANCE',
  ADMIN: 'ADMIN',
} as const;

export type RoleName = (typeof ROLES)[keyof typeof ROLES];

export const CHANNELS = {
  WEB: 'WEB',
  CALL_CENTER: 'CALL_CENTER',
  INTERNAL: 'INTERNAL',
  POS: 'POS',
  MOBILE: 'MOBILE',
} as const;

export type ChannelName = (typeof CHANNELS)[keyof typeof CHANNELS];

export class LoginRequestDto {
  @ApiProperty({
    description: 'Correo electrónico o carnet/nombre de usuario',
    example: 'cliente@megastore.com',
  })
  @IsString()
  @IsNotEmpty()
  usernameOrEmail!: string;

  @ApiProperty({
    description: 'Contraseña del usuario',
    example: 'MegaStore2026!',
  })
  @IsString()
  @IsNotEmpty()
  @MinLength(6)
  password!: string;
}

export class RegisterCustomerDto {
  @ApiProperty({
    description: 'Nombre completo del cliente',
    example: 'María González',
  })
  @IsString()
  @IsNotEmpty()
  fullName!: string;

  @ApiProperty({
    description: 'Correo electrónico del cliente',
    example: 'maria.gonzalez@email.com',
  })
  @IsEmail()
  @IsNotEmpty()
  email!: string;

  @ApiProperty({
    description: 'Contraseña del cliente (mínimo 6 caracteres)',
    example: 'MegaStore2026!',
  })
  @IsString()
  @IsNotEmpty()
  @MinLength(6)
  password!: string;

  @ApiPropertyOptional({
    description: 'NIT del cliente para facturación',
    example: '1234567-8',
    default: 'CF',
  })
  @IsString()
  @IsOptional()
  nit?: string;

  @ApiPropertyOptional({
    description: 'CUI / DPI del cliente',
    example: '2987654320101',
  })
  @IsString()
  @IsOptional()
  cui?: string;

  @ApiPropertyOptional({
    description: 'Número de teléfono',
    example: '+502 5555-4321',
  })
  @IsString()
  @IsOptional()
  phone?: string;

  @ApiPropertyOptional({
    description: 'Dirección de entrega',
    example: 'Ciudad de Guatemala',
  })
  @IsString()
  @IsOptional()
  address?: string;
}

export class RefreshTokenDto {
  @ApiProperty({
    description: 'Token de refresco de sesión',
    example: 'd9b04f76c5b058a9244bb4f1...',
  })
  @IsString()
  @IsNotEmpty()
  refreshToken!: string;
}

export class UserSummaryDto {
  @ApiProperty({ example: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11' })
  id!: string;

  @ApiProperty({ example: 'cliente@megastore.com' })
  email!: string;

  @ApiProperty({ example: 'Ana Morales' })
  fullName!: string;

  @ApiProperty({ example: ['CLIENT'] })
  roles!: RoleName[];

  @ApiProperty({ example: 'WEB' })
  channel!: ChannelName;

  @ApiPropertyOptional({ example: 'c1eebc99-9c0b-4ef8-bb6d-6bb9bd380a22' })
  customerId?: string;

  @ApiPropertyOptional({ example: '12345678' })
  identifier?: string;
}

export class LoginResponseDto {
  @ApiProperty({ description: 'Token de acceso JWT' })
  accessToken!: string;

  @ApiProperty({ description: 'Token de refresco' })
  refreshToken!: string;

  @ApiProperty({ description: 'Tiempo de expiración en segundos', example: 900 })
  expiresIn!: number;

  @ApiProperty({ type: UserSummaryDto })
  user!: UserSummaryDto;
}

export interface AuthTokenPayload {
  sub: string;
  email: string;
  fullName: string;
  roles: RoleName[];
  channel: ChannelName;
  customerId?: string;
  iat?: number;
  exp?: number;
}

export interface AuthUserContext {
  id: string;
  email: string;
  fullName: string;
  roles: RoleName[];
  channel: ChannelName;
  customerId?: string;
  identifier?: string;
}
