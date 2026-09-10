import { NestFactory } from "@nestjs/core";
import { LogiexpressModule } from "./logiexpress.module.js";

async function bootstrap() {
  const app = await NestFactory.create(LogiexpressModule);
  await app.listen(process.env.port ?? 3000);
}
await bootstrap();
