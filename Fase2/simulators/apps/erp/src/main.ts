import { NestFactory } from "@nestjs/core";
import { ErpModule } from "./erp.module.js";

async function bootstrap() {
  const app = await NestFactory.create(ErpModule);
  await app.listen(process.env.port ?? 3000);
}
await bootstrap();
