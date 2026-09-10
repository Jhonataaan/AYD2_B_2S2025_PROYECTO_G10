import { Test, TestingModule } from "@nestjs/testing";
import { SimulatorCoreService } from "./simulator-core.service.js";

describe("SimulatorCoreService", () => {
  let service: SimulatorCoreService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [SimulatorCoreService],
    }).compile();

    service = module.get<SimulatorCoreService>(SimulatorCoreService);
  });

  it("should be defined", () => {
    expect(service).toBeDefined();
  });
});
