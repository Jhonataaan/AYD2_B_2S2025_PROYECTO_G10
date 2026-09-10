import { Test, TestingModule } from "@nestjs/testing";
import { LogiexpressController } from "./logiexpress.controller.js";
import { LogiexpressService } from "./logiexpress.service.js";

describe("LogiexpressController", () => {
  let logiexpressController: LogiexpressController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [LogiexpressController],
      providers: [LogiexpressService],
    }).compile();

    logiexpressController = app.get<LogiexpressController>(
      LogiexpressController,
    );
  });

  describe("root", () => {
    it('should return "Hello World!"', () => {
      expect(logiexpressController.getHello()).toBe("Hello World!");
    });
  });
});
