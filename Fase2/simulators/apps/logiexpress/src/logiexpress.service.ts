import { Injectable } from "@nestjs/common";

@Injectable()
export class LogiexpressService {
  getHello(): string {
    return "Hello World!";
  }
}
