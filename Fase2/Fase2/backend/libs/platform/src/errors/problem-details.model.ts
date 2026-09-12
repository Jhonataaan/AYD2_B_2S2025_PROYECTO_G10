export interface ProblemDetailsModel {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance: string;
  method: string;
  correlationId: string;
  timestamp: string;
  errors?: unknown;
}
