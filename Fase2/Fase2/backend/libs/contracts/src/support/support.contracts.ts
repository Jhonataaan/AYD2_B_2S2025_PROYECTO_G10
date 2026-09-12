import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export interface CustomerSearchResultDto {
  id: string;
  userId: string;
  email: string;
  fullName: string;
  identifier?: string;
  nit?: string;
  cui?: string;
  phone?: string;
  address?: string;
  createdAt: string;
  hasActiveCart: boolean;
  activeCartItemsCount: number;
  activeCartTotal: {
    amount: number;
    currency: string;
    formatted: string;
  };
}

export interface PaginatedCustomersResultDto {
  items: CustomerSearchResultDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export class CustomerSearchQueryDto {
  @ApiPropertyOptional({
    description:
      'Término de búsqueda (nombre, correo, teléfono, NIT, CUI o carnet)',
  })
  @IsOptional()
  @IsString()
  query?: string;

  @ApiPropertyOptional({ description: 'Página actual', default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page: number = 1;

  @ApiPropertyOptional({ description: 'Cantidad por página', default: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit: number = 10;
}

export interface SupportSessionDto {
  id: string;
  agentId: string;
  agentName: string;
  agentEmail: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerNit?: string;
  customerPhone?: string;
  channel: 'CALL_CENTER';
  status: 'ACTIVE' | 'CLOSED';
  correlationId: string;
  notes?: string;
  startedAt: string;
  endedAt?: string;
}

export class StartSupportSessionDto {
  @ApiProperty({ description: 'ID del cliente a atender' })
  @IsString()
  customerId: string;

  @ApiPropertyOptional({
    description: 'Notas iniciales de la llamada / motivo de atención',
  })
  @IsOptional()
  @IsString()
  notes?: string;
}

export class CloseSupportSessionDto {
  @ApiPropertyOptional({
    description: 'Notas de resolución o cierre de la llamada',
  })
  @IsOptional()
  @IsString()
  notes?: string;
}

export interface SupportAuditLogDto {
  id: string;
  sessionId?: string;
  actorUserId: string;
  actorName: string;
  actorRole: string;
  subjectCustomerId: string;
  subjectCustomerName: string;
  channel: string;
  action: string;
  correlationId?: string;
  metadata: Record<string, any>;
  createdAt: string;
}

export interface CustomerDetailDto {
  customer: {
    id: string;
    userId: string;
    email: string;
    fullName: string;
    identifier?: string;
    nit?: string;
    cui?: string;
    phone?: string;
    address?: string;
    createdAt: string;
  };
  activeCart?: {
    id: string;
    version: number;
    totalItems: number;
    totalAmount: number;
    formattedTotal: string;
    lastChannel: string;
    updatedAt: string;
  };
  recentSessions: SupportSessionDto[];
  recentAuditLogs: SupportAuditLogDto[];
}
