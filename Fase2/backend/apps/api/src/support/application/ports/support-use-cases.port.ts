import type {
  CustomerDetailDto,
  CustomerSearchQueryDto,
  PaginatedCustomersResultDto,
  SupportAuditLogDto,
  SupportSessionDto,
} from '@sgo/contracts';

export const SUPPORT_USE_CASES = Symbol('SUPPORT_USE_CASES');

export interface SupportUseCases {
  searchCustomers(
    query: CustomerSearchQueryDto,
  ): Promise<PaginatedCustomersResultDto>;
  getCustomerDetail(customerId: string): Promise<CustomerDetailDto>;
  startSupportSession(
    agentUserId: string,
    customerId: string,
    correlationId: string,
    notes?: string,
  ): Promise<SupportSessionDto>;
  getActiveSession(agentUserId: string): Promise<SupportSessionDto | null>;
  requireActiveSession(agentUserId: string): Promise<SupportSessionDto>;
  auditCartAction(
    session: SupportSessionDto,
    agentUserId: string,
    action: string,
    metadata: Record<string, unknown>,
  ): Promise<void>;
  closeSupportSession(
    agentUserId: string,
    sessionId: string,
    notes?: string,
  ): Promise<SupportSessionDto>;
  getCustomerAuditLogs(customerId: string): Promise<SupportAuditLogDto[]>;
}
