import type { Type } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

export async function bootstrapSimulator(rootModule: Type<unknown>): Promise<void> {
  const app = await NestFactory.create(rootModule);
  app.enableShutdownHooks();

  const port = Number.parseInt(process.env.PORT ?? "3000", 10);
  await app.listen(port, "0.0.0.0");
}
