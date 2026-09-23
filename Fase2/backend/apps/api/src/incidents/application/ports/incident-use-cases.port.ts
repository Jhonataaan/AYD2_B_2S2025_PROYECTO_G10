import type {
  ApproveIncidentDto,
  AuthUserContext,
  CreateIncidentDto,
  IncidentDto,
  IncidentQueryDto,
  OperationContext,
  PaginatedIncidentsResultDto,
  ProcessIncidentDto,
  RejectIncidentDto,
} from '@sgo/contracts';

export interface IncidentUseCases {
  createIncident(
    orderId: string,
    dto: CreateIncidentDto,
    user: AuthUserContext,
    context: OperationContext,
  ): Promise<IncidentDto>;

  getIncidentById(
    incidentId: string,
    user: AuthUserContext,
  ): Promise<IncidentDto>;

  listIncidentsByOrder(
    orderId: string,
    user: AuthUserContext,
  ): Promise<IncidentDto[]>;

  listIncidents(
    query: IncidentQueryDto,
    user: AuthUserContext,
  ): Promise<PaginatedIncidentsResultDto>;

  approveIncident(
    incidentId: string,
    dto: ApproveIncidentDto,
    user: AuthUserContext,
    context: OperationContext,
  ): Promise<IncidentDto>;

  rejectIncident(
    incidentId: string,
    dto: RejectIncidentDto,
    user: AuthUserContext,
    context: OperationContext,
  ): Promise<IncidentDto>;

  processIncident(
    incidentId: string,
    dto: ProcessIncidentDto,
    user: AuthUserContext,
    context: OperationContext,
  ): Promise<IncidentDto>;
}

export const INCIDENT_USE_CASES = Symbol('INCIDENT_USE_CASES');
