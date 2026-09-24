import { Test, TestingModule } from "@nestjs/testing";
import { SIMULATOR_NAME } from "../simulator-core.constants.js";
import { SimulatorHealthService } from "./simulator-health.service.js";

describe("SimulatorHealthService", () => {
  let service: SimulatorHealthService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        { provide: SIMULATOR_NAME, useValue: "Test simulator" },
        SimulatorHealthService,
      ],
    }).compile();

    service = module.get<SimulatorHealthService>(SimulatorHealthService);
  });

  it("should be defined", () => {
    expect(service).toBeDefined();
  });

  it("reports liveness with the configured simulator name", () => {
    expect(service.live()).toMatchObject({
      status: "ok",
      service: "Test simulator",
    });
  });
});
