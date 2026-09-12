import { Injectable } from "@nestjs/common";

@Injectable()
export class SatService {
  getHello(): string {
    return "Hello World!";
  }
}
