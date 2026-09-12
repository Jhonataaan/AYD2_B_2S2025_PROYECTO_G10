import { Test, TestingModule } from "@nestjs/testing";
import { SatController } from "./sat.controller.js";
import { SatService } from "./sat.service.js";

describe("SatController", () => {
  let satController: SatController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [SatController],
      providers: [SatService],
    }).compile();

    satController = app.get<SatController>(SatController);
  });

  describe("root", () => {
    it('should return "Hello World!"', () => {
      expect(satController.getHello()).toBe("Hello World!");
    });
  });
});
