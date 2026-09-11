import axios from 'axios';

interface ProblemDetails {
  title?: string;
  detail?: string;
  correlationId?: string;
}

export function getApiErrorMessage(
  error: unknown,
  fallback = 'No fue posible completar la solicitud.',
): string {
  if (!axios.isAxiosError<ProblemDetails>(error)) {
    return error instanceof Error ? error.message : fallback;
  }

  return error.response?.data?.detail ?? error.response?.data?.title ?? fallback;
}
