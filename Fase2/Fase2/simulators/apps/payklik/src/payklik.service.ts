import { Injectable } from "@nestjs/common";

@Injectable()
export class PayklikService {
  getHello(): string {
    return "Hello World!";
  }
}
