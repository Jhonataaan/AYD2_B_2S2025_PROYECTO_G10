import { Test, TestingModule } from "@nestjs/testing";
import { ErpController } from "./erp.controller.js";
import { ErpService } from "./erp.service.js";

describe("ErpController", () => {
  let erpController: ErpController;

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [ErpController],
      providers: [ErpService],
    }).compile();

    erpController = app.get<ErpController>(ErpController);
  });

  describe("health", () => {
    it("should return health status", () => {
      expect(erpController.getHealth()).toBeDefined();
    });
  });
});
