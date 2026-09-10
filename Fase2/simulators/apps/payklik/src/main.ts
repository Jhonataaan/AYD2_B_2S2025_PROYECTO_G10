import { NestFactory } from "@nestjs/core";
import { PayklikModule } from "./payklik.module.js";

async function bootstrap() {
  const app = await NestFactory.create(PayklikModule);
  await app.listen(process.env.port ?? 3000);
}
await bootstrap();
