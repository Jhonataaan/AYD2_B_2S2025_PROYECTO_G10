import { NestFactory } from "@nestjs/core";
import { SatModule } from "./sat.module.js";

async function bootstrap() {
  const app = await NestFactory.create(SatModule);
  await app.listen(process.env.port ?? 3000);
}
await bootstrap();
