import { NestFactory } from "@nestjs/core";
import { PosModule } from "./pos.module.js";

async function bootstrap() {
  const app = await NestFactory.create(PosModule);
  await app.listen(process.env.port ?? 3000);
}
await bootstrap();
