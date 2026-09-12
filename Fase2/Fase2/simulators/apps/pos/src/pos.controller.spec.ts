import { Test, TestingModule } from "@nestjs/testing";
import { PosController } from "./pos.controller.js";
import { PosService } from "./pos.service.js";

describe("PosController", () => {
  let posController: PosController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [PosController],
      providers: [PosService],
    }).compile();

    posController = app.get<PosController>(PosController);
  });

  describe("root", () => {
    it('should return "Hello World!"', () => {
      expect(posController.getHello()).toBe("Hello World!");
    });
  });
});
