import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, rmdirSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Orquestación de pruebas locales, no un despliegue ni un servicio nuevo del proyecto.
const phase2 = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const suffix = randomUUID().slice(0, 8);
const bridge = mkdtempSync(join(tmpdir(), "sgo-credit-notifications-"));
const containers = [];
const erpAlias = `credit-test-erp-${suffix}`;
const messagingAlias = `credit-test-messaging-${suffix}`;
const browserNetwork = `sgo-credit-browser-${suffix}`;
let browserNetworkCreated = false;

function docker(args, inherit = false) {
  const result = spawnSync("docker", args, {
    cwd: phase2,
    encoding: "utf8",
    stdio: inherit ? "inherit" : "pipe",
  });
  if (result.status !== 0)
    throw new Error(
      result.stderr?.trim() || "Falló un comando Docker de pruebas.",
    );
  return result.stdout?.trim();
}

function simulator(alias, service) {
  const id = docker([
    "run",
    "-d",
    "--name",
    `sgo-test-${alias}`,
    "--network",
    "sgo-logic_internal",
    "--network-alias",
    alias,
    "--label",
    `sgo.test.run=${suffix}`,
    "-e",
    "NODE_ENV=test",
    "-e",
    "PORT=3000",
    "-e",
    `SIMULATOR_NAME=${service}`,
    "sgo-logic-simulators:local",
    "node",
    `dist/apps/${service}/main.js`,
  ]);
  containers.push(id);
}

try {
  if (!existsSync(join(phase2, "E2E/node_modules/@playwright/test"))) {
    throw new Error(
      "Instala las dependencias en Fase2/E2E con pnpm install --frozen-lockfile.",
    );
  }
  docker(
    [
      "compose",
      "--profile",
      "tools",
      "up",
      "-d",
      "--wait",
      "postgres-outbox-test",
    ],
    true,
  );
  simulator(erpAlias, "erp");
  simulator(messagingAlias, "messaging");
  // El bridge interno del proyecto no publica el API al host; este bridge temporal
  // permite al navegador alcanzarlo por un puerto limitado a 127.0.0.1.
  docker([
    "network",
    "create",
    "--label",
    `sgo.test.run=${suffix}`,
    browserNetwork,
  ]);
  browserNetworkCreated = true;
  const volume = (path, target) => `${path.replaceAll("\\", "/")}:${target}`;
  const backend = docker([
    "compose",
    "--profile",
    "tools",
    "run",
    "-d",
    "--no-deps",
    "--name",
    `sgo-credit-browser-${suffix}`,
    "--label",
    `sgo.test.run=${suffix}`,
    "-p",
    "127.0.0.1:3017:3017",
    "-e",
    `ERP_BASE_URL=http://${erpAlias}:3000`,
    "-e",
    `MESSAGING_BASE_URL=http://${messagingAlias}:3000`,
    "-e",
    "RUN_CREDIT_NOTIFICATIONS_E2E=true",
    "-e",
    "CREDIT_BROWSER_BRIDGE_DIR=/bridge",
    "-v",
    volume(bridge, "/bridge"),
    "-v",
    volume(join(phase2, "backend/apps"), "/workspace/apps:ro"),
    "-v",
    volume(join(phase2, "backend/libs"), "/workspace/libs:ro"),
    "backend-tests",
    "pnpm",
    "exec",
    "vitest",
    "run",
    "--config",
    "vitest.config.e2e.ts",
    "apps/api/test/credit-notifications.e2e-spec.ts",
    "apps/api/test/credit-notifications-browser.e2e-spec.ts",
  ]);
  containers.push(backend);
  docker(["network", "connect", browserNetwork, backend]);
  const deadline = Date.now() + 90_000;
  let reachable = false;
  while (Date.now() < deadline) {
    try {
      const health = await fetch("http://127.0.0.1:3017/health/live", {
        signal: AbortSignal.timeout(2_000),
      });
      if (health.ok) {
        reachable = true;
        break;
      }
    } catch {
      /* El contenedor sigue preparando los módulos y sus fixtures. */
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  if (!reachable) {
    docker(["logs", backend], true);
    throw new Error("El API de prueba no quedó accesible desde el host.");
  }
  const browser = spawnSync(
    "pnpm exec playwright test --config=playwright.credit-notifications.config.ts",
    {
      cwd: join(phase2, "E2E"),
      shell: true,
      stdio: "inherit",
      timeout: 210_000,
      env: { ...process.env, CREDIT_BROWSER_BRIDGE_DIR: bridge },
    },
  );
  if (browser.status !== 0) {
    docker(["logs", backend], true);
    throw new Error("Falló la prueba del navegador conectado al backend real.");
  }
  const backendExit = docker(["wait", backend]);
  docker(["logs", backend], true);
  if (backendExit !== "0")
    throw new Error("Fallaron las pruebas de integración del backend.");
  console.log(
    "Crédito → Outbox → worker → Messaging → SSE → navegador: pruebas aprobadas.",
  );
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  // Solo se limpian los IDs creados por esta ejecución, nunca el stack del usuario.
  for (const id of containers.reverse()) {
    if (!/^[a-f0-9]{64}$/.test(id ?? "")) continue;
    spawnSync("docker", ["stop", "-t", "5", id], { stdio: "ignore" });
    spawnSync("docker", ["rm", id], { stdio: "ignore" });
  }
  if (browserNetworkCreated)
    spawnSync("docker", ["network", "rm", browserNetwork], { stdio: "ignore" });
  for (const file of [
    "fixture.json",
    "browser-ready",
    "browser-done",
    "backend-error",
  ]) {
    const path = join(bridge, file);
    if (existsSync(path)) unlinkSync(path);
  }
  // rmdir no es recursivo: no elimina archivos desconocidos.
  try {
    rmdirSync(bridge);
  } catch {
    /* Conservar cualquier evidencia inesperada. */
  }
}
