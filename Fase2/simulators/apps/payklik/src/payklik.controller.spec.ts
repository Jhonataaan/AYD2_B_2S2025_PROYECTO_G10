import { Test, TestingModule } from "@nestjs/testing";
import { PayklikController } from "./payklik.controller.js";
import { PayklikService } from "./payklik.service.js";

describe("PayklikController", () => {
  let payklikController: PayklikController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [PayklikController],
      providers: [PayklikService],
    }).compile();

    payklikController = app.get<PayklikController>(PayklikController);
  });

  describe("root", () => {
    it('should return "Hello World!"', () => {
      expect(payklikController.getHello()).toBe("Hello World!");
    });
  });
});
