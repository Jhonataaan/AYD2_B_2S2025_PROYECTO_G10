import { Injectable } from "@nestjs/common";

@Injectable()
export class PosService {
  getHello(): string {
    return "Hello World!";
  }
}
