import { apiClient } from '../../../shared/http/api-client';
import type {
  OutboxJobAttemptSummary,
  OutboxJobDetail,
  OutboxJobsFilters,
  OutboxJobsPage,
  OutboxPanelMetrics,
  OutboxReprocessReceipt,
} from '../model/outbox.types';

export async function fetchOutboxJobs(
  filters: OutboxJobsFilters,
): Promise<OutboxJobsPage> {
  const { data } = await apiClient.get<OutboxJobsPage>('/admin/outbox/jobs', {
    params: filters,
  });
  return data;
}

export async function fetchOutboxJobAttempts(
  jobId: string,
): Promise<OutboxJobAttemptSummary[]> {
  const { data } = await apiClient.get<OutboxJobAttemptSummary[]>(
    `/admin/outbox/jobs/${encodeURIComponent(jobId)}/attempts`,
  );
  return data;
}

export async function fetchOutboxJobDetail(
  jobId: string,
): Promise<OutboxJobDetail> {
  const { data } = await apiClient.get<OutboxJobDetail>(
    `/admin/outbox/jobs/${encodeURIComponent(jobId)}`,
  );
  return data;
}

export async function fetchOutboxPanelMetrics(): Promise<OutboxPanelMetrics> {
  const { data } = await apiClient.get<OutboxPanelMetrics>(
    '/admin/outbox/metrics',
  );
  return data;
}

export async function reprocessOutboxJob(
  jobId: string,
  idempotencyKey: string,
): Promise<OutboxReprocessReceipt> {
  const { data } = await apiClient.post<OutboxReprocessReceipt>(
    `/admin/outbox/jobs/${encodeURIComponent(jobId)}/reprocess`,
    undefined,
    { headers: { 'Idempotency-Key': idempotencyKey } },
  );
  return data;
}
