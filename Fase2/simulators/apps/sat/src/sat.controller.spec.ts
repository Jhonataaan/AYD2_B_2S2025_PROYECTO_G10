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

  describe("health", () => {
    it("should return health status", () => {
      expect(satController.getHealth()).toBeDefined();
    });
  });
});
