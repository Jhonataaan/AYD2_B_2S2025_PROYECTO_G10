import type { INestApplication } from '@nestjs/common';

/** Lector HTTP de prueba: no fabrica señales ni reemplaza el endpoint autenticado. */
export async function observeNotificationStream(
  app: INestApplication,
  token: string,
) {
  const controller = new AbortController();
  const response = await fetch(
    `${await app.getUrl()}/account/notifications/stream`,
    {
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    },
  );
  if (
    !response.ok ||
    !response.body ||
    !response.headers.get('content-type')?.includes('text/event-stream')
  ) {
    controller.abort();
    throw new Error(`No se abrió el stream de prueba: ${response.status}.`);
  }
  const reader = response.body.getReader();
  const events: string[] = [];
  const decoder = new TextDecoder();
  let buffer = '';
  let failure: unknown;
  const reading = (async () => {
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder
          .decode(value, { stream: true })
          .replace(/\r\n/g, '\n');
        let boundary: number;
        while ((boundary = buffer.indexOf('\n\n')) >= 0) {
          const frame = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          if (frame.includes('event:')) events.push(frame);
        }
      }
    } catch (error) {
      if (!controller.signal.aborted) failure = error;
    }
  })();
  return {
    events,
    async close() {
      controller.abort();
      await reader.cancel().catch(() => undefined);
      await reading;
      if (failure) throw failure;
    },
  };
}
