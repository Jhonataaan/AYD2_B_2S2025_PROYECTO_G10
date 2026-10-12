import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test, expect, type Page } from "@playwright/test";

interface Fixture {
  approved: { email: string };
  rejected: { email: string };
  password: string;
}
const bridge = process.env.CREDIT_BROWSER_BRIDGE_DIR;

test("dos clientes reciben únicamente su decisión desde ERP/worker/Messaging reales", async ({
  page,
  browser,
}) => {
  test.skip(!bridge, "Ejecutar con scripts/verify-credit-notifications.mjs.");
  let fixture: Fixture | undefined;
  const otherContext = await browser.newContext({
    baseURL: "http://127.0.0.1:3018",
  });
  try {
    await expect
      .poll(
        () => {
          if (existsSync(join(bridge!, "backend-error"))) return true;
          try {
            fixture = JSON.parse(
              readFileSync(join(bridge!, "fixture.json"), "utf8"),
            ) as Fixture;
            return true;
          } catch {
            return false;
          }
        },
        { timeout: 60_000 },
      )
      .toBe(true);
    expect(
      existsSync(join(bridge!, "backend-error")),
      "La preparación falló; revisar logs del backend.",
    ).toBe(false);
    const other = await otherContext.newPage();
    async function login(client: Page, email: string) {
      await client.goto("/login");
      await client.getByRole("textbox", { name: /Correo/i }).fill(email);
      await client.getByLabel(/^Contraseña$/).fill(fixture!.password);
      await client.getByRole("button", { name: /Iniciar sesión/i }).click();
      await expect(client).toHaveURL(/\/products/);
      await client.goto("/account/notifications");
      await expect(
        client.getByText("Aún no tienes notificaciones", { exact: true }),
      ).toBeVisible();
    }
    await login(page, fixture!.approved.email);
    await login(other, fixture!.rejected.email);
    // El backend continúa por el caso de uso real; no se fabrican mensajes desde el navegador.
    writeFileSync(join(bridge!, "browser-ready"), "ready");
    await expect(
      page.getByText("Crédito aprobado", { exact: true }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      other.getByText("Crédito rechazado", { exact: true }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(
      page.getByText("Crédito rechazado", { exact: true }),
    ).toHaveCount(0);
    await expect(
      other.getByText("Crédito aprobado", { exact: true }),
    ).toHaveCount(0);
    await page.getByRole("button", { name: /Cerrar sesión/i }).click();
    await other.getByRole("button", { name: /Cerrar sesión/i }).click();
    await expect(page).toHaveURL(/\/login/);
    await expect(other).toHaveURL(/\/login/);
  } finally {
    await otherContext.close();
    if (bridge) writeFileSync(join(bridge, "browser-done"), "done");
  }
});
