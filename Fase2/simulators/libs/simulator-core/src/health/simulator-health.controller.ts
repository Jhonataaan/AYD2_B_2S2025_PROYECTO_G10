import { Controller, Get } from "@nestjs/common";
import { SimulatorHealthService } from "./simulator-health.service.js";
import type { SimulatorHealth } from "./simulator-health.service.js";

@Controller("health")
export class SimulatorHealthController {
  constructor(private readonly simulatorHealth: SimulatorHealthService) {}

  @Get()
  health(): SimulatorHealth {
    return this.simulatorHealth.live();
  }

  @Get("live")
  live(): SimulatorHealth {
    return this.simulatorHealth.live();
  }

  @Get("ready")
  ready(): SimulatorHealth {
    return this.simulatorHealth.ready();
  }
}
