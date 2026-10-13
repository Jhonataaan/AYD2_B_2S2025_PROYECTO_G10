import type { Page } from "@playwright/test";

export const TEST_USER_ID = "00000000-0000-4000-8000-000000000003";
export const TEST_TOKEN = "notification-test-token";
export const signalFrame = (event: string) =>
  `event: ${event}\ndata: {"version":1}\n\n`;

export async function mockNotificationApi(
  page: Page,
  role: "CLIENT" | "ADMIN" | "ANONYMOUS" = "CLIENT",
) {
  const state = {
    streamRequests: 0,
    historyRequests: 0,
    renewals: 0,
    loggedOut: false,
    unauthorizedFirstToken: false,
    authorizationHeaders: [] as string[],
    history: [] as Array<Record<string, unknown>>,
    streamBody: "" as string,
  };
  let release: (() => void) | undefined;
  let ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/**", async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    const authorization = route.request().headers().authorization ?? "";
    if (pathname === "/api/auth/refresh") {
      state.renewals++;
      if (state.loggedOut || role === "ANONYMOUS") {
        await route.fulfill({ status: 204 });
        return;
      }
      await route.fulfill({
        json: {
          accessToken:
            state.renewals === 1 ? TEST_TOKEN : `${TEST_TOKEN}-renewed`,
          expiresIn: 900,
          user: {
            id: TEST_USER_ID,
            email: "cliente@example.com",
            fullName: "Cliente de pruebas",
            roles: [role],
            channel: "WEB",
          },
        },
      });
      return;
    }
    if (pathname === "/api/auth/logout") {
      state.loggedOut = true;
      await route.fulfill({ status: 204 });
      return;
    }
    if (pathname === "/api/account/notifications/stream") {
      state.streamRequests++;
      state.authorizationHeaders.push(authorization);
      if (
        state.unauthorizedFirstToken &&
        authorization === `Bearer ${TEST_TOKEN}`
      ) {
        await route.fulfill({
          status: 401,
          json: { message: "Token expirado." },
        });
        return;
      }
      await ready;
      await route
        .fulfill({
          status: 200,
          headers: { "content-type": "text/event-stream" },
          body: state.streamBody,
        })
        .catch(() => undefined);
      return;
    }
    if (pathname === "/api/account/notifications") {
      state.historyRequests++;
      if (
        state.unauthorizedFirstToken &&
        authorization === `Bearer ${TEST_TOKEN}`
      ) {
        await route.fulfill({
          status: 401,
          json: { message: "Token expirado." },
        });
        return;
      }
      await route.fulfill({
        json: {
          items: state.history,
          total: state.history.length,
          page: 1,
          limit: 10,
          totalPages: 1,
        },
      });
      return;
    }
    if (pathname === "/api/account/notifications/preferences") {
      await route.fulfill({
        json: { email: true, sms: false, push: false, updatedAt: null },
      });
      return;
    }
    await route.fulfill({ json: { items: [], total: 0 } });
  });
  return {
    state,
    send(event = "notifications.changed") {
      state.streamBody = signalFrame(event);
      release?.();
    },
    pause() {
      ready = new Promise<void>((resolve) => {
        release = resolve;
      });
    },
  };
}

export function creditHistoryItem(
  eventType: "CREDIT_APPROVED" | "CREDIT_REJECTED",
) {
  return {
    id: "00000000-0000-4000-8000-000000000004",
    eventType,
    channel: "EMAIL",
    status: "SENT",
    payloadVersion: 1,
    attemptCount: 1,
    createdAt: "2026-10-12T12:00:00.000Z",
    updatedAt: "2026-10-12T12:00:00.000Z",
  };
}
