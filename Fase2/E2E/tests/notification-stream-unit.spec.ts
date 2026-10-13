import { test, expect } from "@playwright/test";
import { NotificationSseParser } from "../../frontend/app/features/notifications/realtime/notification-sse-parser";
import { runNotificationStream } from "../../frontend/app/features/notifications/realtime/notification-stream.client";

const frame = (event = "notifications.changed", data = '{"version":1}') =>
  `event: ${event}\ndata: ${data}\n\n`;
const response = (body = frame()) =>
  new Response(body, { headers: { "Content-Type": "text/event-stream" } });

test("parser tolera fragmentos y CRLF dividido entre chunks", () => {
  const parser = new NotificationSseParser();
  expect(parser.push("event: notifications.")).toEqual([]);
  expect(parser.push("changed\r")).toEqual([]);
  expect(parser.push('\ndata: {"ver')).toEqual([]);
  expect(parser.push('sion":1}\r\n\r')).toEqual([]);
  expect(parser.push("\n")).toEqual(["notifications.changed"]);
});

test("parser acepta multilinea y señales conocidas, ignorando comentarios y IDs de transporte", () => {
  const parser = new NotificationSseParser();
  expect(
    parser.push(
      ': heartbeat\nid: 99\nevent: notifications.resync\ndata: {\ndata: "version":1}\n\n',
    ),
  ).toEqual(["notifications.resync"]);
  expect(parser.push(frame("notifications.heartbeat"))).toEqual([
    "notifications.heartbeat",
  ]);
});

test("parser ignora datos sensibles, versiones ajenas y JSON inválido", () => {
  const parser = new NotificationSseParser();
  expect(
    parser.push(
      frame("otra.señal") +
        frame("notifications.changed", '{"version":2}') +
        frame("notifications.changed", '{"version":1,"userId":"otro"}') +
        frame("notifications.changed", "no-json"),
    ),
  ).toEqual([]);
});

test("parser no publica frames truncados y limita memoria", () => {
  const parser = new NotificationSseParser();
  expect(
    parser.push('event: notifications.changed\ndata: {"version":1}\n'),
  ).toEqual([]);
  expect(() => parser.push("x".repeat(20_000))).toThrow();
});

test("parser procesa muchos frames sin limitar el tamaño total del stream", () => {
  expect(new NotificationSseParser().push(frame().repeat(500))).toHaveLength(
    500,
  );
});

test("fetch usa Bearer sin token en URL y cancela el lector al cerrar sesión", async () => {
  const controller = new AbortController();
  let cancelled = false;
  let receivedOptions: RequestInit | undefined;
  let receivedUrl = "";
  const fetchRequest: typeof fetch = async (url, options) => {
    receivedUrl = String(url);
    receivedOptions = options;
    return new Response(
      new ReadableStream({
        start(stream) {
          stream.enqueue(new TextEncoder().encode(frame()));
        },
        cancel() {
          cancelled = true;
        },
      }),
      { headers: { "Content-Type": "text/event-stream" } },
    );
  };
  const events: string[] = [];
  await runNotificationStream({
    accessToken: "token-privado",
    signal: controller.signal,
    fetchRequest,
    onEvent(event) {
      events.push(event);
      controller.abort();
    },
    onUnauthorized() {
      throw new Error("No debe renovar.");
    },
  });
  expect(receivedUrl).toBe("/api/account/notifications/stream");
  expect(receivedOptions?.headers).toEqual({
    Accept: "text/event-stream",
    Authorization: "Bearer token-privado",
  });
  expect(events).toEqual(["notifications.changed"]);
  expect(cancelled).toBe(true);
});

test("401 solicita renovación por el historial y no reintenta con el token expirado", async () => {
  let renewals = 0;
  let fetches = 0;
  await runNotificationStream({
    accessToken: "expirado",
    signal: new AbortController().signal,
    fetchRequest: async () => {
      fetches++;
      return new Response("", { status: 401 });
    },
    onEvent() {
      throw new Error("No debe publicar.");
    },
    onUnauthorized() {
      renewals++;
    },
    wait: async () => {
      throw new Error("No debe reintentar.");
    },
  });
  expect(renewals).toBe(1);
  expect(fetches).toBe(1);
});

test("403 detiene el stream sin cerrar ni renovar la sesión global", async () => {
  let renewals = 0;
  await runNotificationStream({
    accessToken: "otro-rol",
    signal: new AbortController().signal,
    fetchRequest: async () => new Response("", { status: 403 }),
    onEvent() {},
    onUnauthorized() {
      renewals++;
    },
    wait: async () => {
      throw new Error("No debe reintentar.");
    },
  });
  expect(renewals).toBe(0);
});

test("recupera el stream después de un 503 y recibe resync", async () => {
  const controller = new AbortController();
  const events: string[] = [];
  const delays: number[] = [];
  let calls = 0;
  await runNotificationStream({
    accessToken: "token",
    signal: controller.signal,
    fetchRequest: async () =>
      ++calls === 1
        ? new Response("", { status: 503 })
        : response(frame("notifications.resync")),
    onEvent(event) {
      events.push(event);
      controller.abort();
    },
    onUnauthorized() {},
    wait: async (delay) => {
      delays.push(delay);
    },
  });
  expect(calls).toBe(2);
  expect(events).toEqual(["notifications.resync"]);
  expect(delays[0]).toBeGreaterThanOrEqual(800);
  expect(delays[0]).toBeLessThanOrEqual(1000);
});

test("EOF repetido tiene backoff creciente con jitter y límite de 30s", async () => {
  const controller = new AbortController();
  const delays: number[] = [];
  await runNotificationStream({
    accessToken: "token",
    signal: controller.signal,
    fetchRequest: async () => response(""),
    onEvent() {},
    onUnauthorized() {},
    wait: async (delay) => {
      delays.push(delay);
      if (delays.length === 6) controller.abort();
    },
  });
  const bases = [1000, 2000, 4000, 8000, 16000, 30000];
  delays.forEach((delay, index) => {
    expect(delay).toBeGreaterThanOrEqual(bases[index] * 0.8);
    expect(delay).toBeLessThanOrEqual(bases[index]);
  });
});

test("cancelar durante el backoff evita nuevas conexiones", async () => {
  const controller = new AbortController();
  let calls = 0;
  const abort = setTimeout(() => controller.abort(), 50);
  try {
    await runNotificationStream({
      accessToken: "token",
      signal: controller.signal,
      fetchRequest: async () => {
        calls++;
        return new Response("", { status: 503 });
      },
      onEvent() {},
      onUnauthorized() {},
    });
    expect(calls).toBe(1);
  } finally {
    clearTimeout(abort);
  }
});
