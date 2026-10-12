import {
  NotificationSseParser,
  type NotificationStreamEvent,
} from './notification-sse-parser';

export interface NotificationStreamOptions {
  accessToken: string;
  signal: AbortSignal;
  onEvent: (event: NotificationStreamEvent) => void;
  onUnauthorized: () => void | Promise<void>;
  fetchRequest?: typeof fetch;
  wait?: (delay: number, signal: AbortSignal) => Promise<void>;
}

/** El stream usa fetch para enviar Bearer; no guarda tokens ni los incluye en la URL. */
export async function runNotificationStream(
  options: NotificationStreamOptions,
): Promise<void> {
  let failures = 0;
  while (!options.signal.aborted) {
    const connectedAt = Date.now();
    const connection = new AbortController();
    const abortConnection = () => connection.abort();
    options.signal.addEventListener('abort', abortConnection, { once: true });
    if (options.signal.aborted) connection.abort();
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    let response: Response | undefined;
    let idleTimeout: ReturnType<typeof setTimeout> | undefined;
    const connectTimeout = setTimeout(abortConnection, 15_000);
    const cancelReader = () => {
      void reader?.cancel().catch(() => undefined);
    };
    connection.signal.addEventListener('abort', cancelReader, { once: true });
    const touch = () => {
      clearTimeout(idleTimeout);
      idleTimeout = setTimeout(abortConnection, 45_000);
    };

    try {
      response = await (options.fetchRequest ?? fetch)(
        '/api/account/notifications/stream',
        {
          headers: {
            Accept: 'text/event-stream',
            Authorization: `Bearer ${options.accessToken}`,
          },
          credentials: 'same-origin',
          cache: 'no-store',
          signal: connection.signal,
        },
      );
      clearTimeout(connectTimeout);
      if (options.signal.aborted) return;
      if (response.status === 401) {
        // El historial usa el interceptor de sesión existente para renovar el token.
        await options.onUnauthorized();
        return;
      }
      if (response.status === 403) return;
      if (
        !response.ok ||
        !response.headers
          .get('content-type')
          ?.toLowerCase()
          .startsWith('text/event-stream') ||
        !response.body
      ) {
        throw new Error('Stream de notificaciones no disponible.');
      }
      reader = response.body.getReader();
      const decoder = new TextDecoder();
      const parser = new NotificationSseParser();
      touch();
      while (!connection.signal.aborted) {
        const { done, value } = await reader.read();
        if (done) break;
        for (const event of parser.push(
          decoder.decode(value, { stream: true }),
        )) {
          touch();
          if (!options.signal.aborted) options.onEvent(event);
        }
      }
    } catch {
      // La caída del canal solo afecta al aviso; el historial HTTP sigue disponible.
    } finally {
      clearTimeout(connectTimeout);
      clearTimeout(idleTimeout);
      options.signal.removeEventListener('abort', abortConnection);
      connection.signal.removeEventListener('abort', cancelReader);
      connection.abort();
      if (reader) {
        await reader.cancel().catch(() => undefined);
        reader.releaseLock();
      } else {
        await response?.body?.cancel().catch(() => undefined);
      }
    }
    if (options.signal.aborted) return;
    // Una conexión que cierra inmediatamente no reinicia el backoff por emitir resync.
    if (Date.now() - connectedAt >= 30_000) failures = 0;
    const base = Math.min(30_000, 1_000 * 2 ** Math.min(failures++, 5));
    await (options.wait ?? waitForReconnect)(
      Math.round(base * (0.8 + Math.random() * 0.2)),
      options.signal,
    );
  }
}

function waitForReconnect(delay: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const timer = setTimeout(finish, delay);
    signal.addEventListener('abort', finish, { once: true });
    if (signal.aborted) finish();
  });
}
