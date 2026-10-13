/**
 * Cliente HTTP mínimo para los fixtures (fetch integrado de Node).
 * Los tokens y contraseñas nunca se registran ni se incluyen en errores.
 */
const DEFAULT_TIMEOUT_MS = 20000;

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/** Resume el cuerpo de error de la API (problem details) sin volcar la respuesta completa. */
function errorDetail(body) {
  if (body && typeof body === 'object') {
    const parts = [body.code, body.title, Array.isArray(body.detail) ? body.detail.join(', ') : body.detail]
      .filter((part) => typeof part === 'string' && part.length > 0);
    if (parts.length > 0) return parts.join(' — ').slice(0, 300);
  }
  return typeof body === 'string' ? body.slice(0, 300) : 'sin detalle';
}

export function createApi(baseUrl, { timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const root = baseUrl.replace(/\/+$/, '');

  async function request(method, route, { token, body, idempotencyKey, correlationId } = {}) {
    const headers = {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {}),
      ...(correlationId ? { 'x-correlation-id': correlationId } : {}),
    };
    let response;
    try {
      response = await fetch(`${root}${route}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      throw new ApiError(`No se pudo conectar con ${method} ${route}: ${error.cause?.code ?? error.name}`, null);
    }
    const text = await response.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    if (!response.ok) {
      throw new ApiError(`${method} ${route} respondió HTTP ${response.status}: ${errorDetail(data)}`, response.status);
    }
    return data;
  }

  return {
    request,
    /** Devuelve solo el access token; la contraseña no sale de esta función. */
    async login(identifier, password) {
      const data = await request('POST', '/auth/login', { body: { identifier, password } });
      if (!data?.accessToken) throw new ApiError('El login no devolvió accessToken.', null);
      return data.accessToken;
    },
  };
}
