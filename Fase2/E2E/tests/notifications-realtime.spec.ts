import { test, expect } from "@playwright/test";
import { createServer, type ServerResponse } from "node:http";
import {
  creditHistoryItem,
  mockNotificationApi,
  TEST_TOKEN,
  TEST_USER_ID,
  signalFrame,
} from "./notifications-realtime.support";

test("el proxy runtime de Next transmite frames sin esperar el cierre de la conexión", async ({
  page,
}) => {
  const peers = new Set<ServerResponse>();
  const authorization: string[] = [];
  let history: Array<Record<string, unknown>> = [];
  let historyRequests = 0;
  let loggedOut = false;
  const server = createServer((req, res) => {
    const pathname = new URL(req.url ?? "/", "http://127.0.0.1:3031").pathname;
    const json = (body: unknown) => {
      res.writeHead(200, {
        "Content-Type": "application/json",
        "Cache-Control": "no-cache, no-transform",
      });
      res.end(JSON.stringify(body));
    };
    if (pathname === "/auth/refresh") {
      if (loggedOut) {
        res.writeHead(204);
        res.end();
        return;
      }
      json({
        accessToken: TEST_TOKEN,
        expiresIn: 900,
        user: {
          id: TEST_USER_ID,
          email: "cliente@example.com",
          fullName: "Cliente de pruebas",
          roles: ["CLIENT"],
          channel: "WEB",
        },
      });
      return;
    }
    if (pathname === "/auth/logout") {
      loggedOut = true;
      res.writeHead(204);
      res.end();
      return;
    }
    if (pathname === "/account/notifications") {
      historyRequests++;
      json({
        items: history,
        total: history.length,
        page: 1,
        limit: 10,
        totalPages: 1,
      });
      return;
    }
    if (pathname === "/account/notifications/preferences") {
      json({ email: true, sms: false, push: false, updatedAt: null });
      return;
    }
    if (pathname !== "/account/notifications/stream") {
      json({ items: [], total: 0 });
      return;
    }
    if (req.headers.authorization !== `Bearer ${TEST_TOKEN}`) {
      res.writeHead(401);
      res.end();
      return;
    }
    authorization.push(req.headers.authorization);
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    });
    res.flushHeaders();
    res.write(signalFrame("notifications.resync"));
    peers.add(res);
    res.once("close", () => peers.delete(res));
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(3031, "127.0.0.1", resolve);
  });
  try {
    // Sin page.route: comprobar el stream real evita que la interceptación altere su entrega.
    await page.goto("/account/notifications");
    await expect.poll(() => peers.size).toBeGreaterThan(0);
    await expect.poll(() => historyRequests).toBeGreaterThan(0);
    history = [creditHistoryItem("CREDIT_APPROVED")];
    for (const peer of peers) peer.write(signalFrame("notifications.changed"));
    await expect(
      page.getByText("Crédito aprobado", { exact: true }),
    ).toBeVisible();
    expect(peers.size).toBeGreaterThan(0);
    expect(authorization).toContain(`Bearer ${TEST_TOKEN}`);
    await page.getByRole("button", { name: /Cerrar sesión/i }).click();
    await expect.poll(() => peers.size).toBe(0);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test("un aviso SSE actualiza el historial sin pulsar Actualizar", async ({
  page,
}) => {
  const api = await mockNotificationApi(page);
  await page.goto("/account/notifications");
  await expect(
    page.getByRole("heading", { name: "Historial de notificaciones" }),
  ).toBeVisible();
  await expect.poll(() => api.state.historyRequests).toBeGreaterThan(0);
  const baseline = api.state.historyRequests;
  api.state.history = [creditHistoryItem("CREDIT_APPROVED")];
  api.send();
  await expect(
    page.getByText("Crédito aprobado", { exact: true }),
  ).toBeVisible();
  expect(api.state.historyRequests).toBeGreaterThan(baseline);
  expect(api.state.authorizationHeaders[0]).toBe(`Bearer ${TEST_TOKEN}`);
});

test("recupera el historial mediante resync al reconectar el stream", async ({
  page,
}) => {
  const api = await mockNotificationApi(page);
  api.send("notifications.resync");
  await page.goto("/account/notifications");
  await expect.poll(() => api.state.streamRequests).toBeGreaterThan(0);
  const baseline = api.state.streamRequests;
  api.state.history = [creditHistoryItem("CREDIT_REJECTED")];
  await expect.poll(() => api.state.streamRequests).toBeGreaterThan(baseline);
  await expect(
    page.getByText("Crédito rechazado", { exact: true }),
  ).toBeVisible();
});

test("renueva por el interceptor HTTP existente y abre el stream con el nuevo token", async ({
  page,
}) => {
  const api = await mockNotificationApi(page);
  api.state.unauthorizedFirstToken = true;
  api.send("notifications.resync");
  await page.goto("/account/notifications");
  await expect.poll(() => api.state.renewals).toBeGreaterThan(1);
  await expect
    .poll(() =>
      api.state.authorizationHeaders.includes(`Bearer ${TEST_TOKEN}-renewed`),
    )
    .toBe(true);
});

test("logout cancela el stream y sus reintentos", async ({ page }) => {
  const api = await mockNotificationApi(page);
  api.send("notifications.resync");
  await page.goto("/account/notifications");
  await expect.poll(() => api.state.streamRequests).toBeGreaterThan(0);
  await page.getByRole("button", { name: /Cerrar sesión/i }).click();
  await expect(page).toHaveURL(/\/login/);
  const baseline = api.state.streamRequests;
  await page.waitForTimeout(1500);
  expect(api.state.streamRequests).toBe(baseline);
});

for (const role of ["ADMIN", "ANONYMOUS"] as const) {
  test(`no abre conexiones para ${role}`, async ({ page }) => {
    const api = await mockNotificationApi(page, role);
    await page.goto("/account/notifications");
    await expect(page).toHaveURL(role === "ADMIN" ? /\/forbidden/ : /\/login/);
    expect(api.state.streamRequests).toBe(0);
  });
}
