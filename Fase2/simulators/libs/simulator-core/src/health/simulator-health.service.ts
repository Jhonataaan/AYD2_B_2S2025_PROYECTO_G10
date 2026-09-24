import { Inject, Injectable } from "@nestjs/common";
import { SIMULATOR_NAME } from "../simulator-core.constants.js";

export interface SimulatorHealth {
  status: "ok" | "ready";
  service: string;
  timestamp: string;
}

@Injectable()
export class SimulatorHealthService {
  constructor(@Inject(SIMULATOR_NAME) private readonly simulatorName: string) {}

  live(): SimulatorHealth {
    return this.response("ok");
  }

  ready(): SimulatorHealth {
    return this.response("ready");
  }

  private response(status: SimulatorHealth["status"]): SimulatorHealth {
    return {
      status,
      service: this.simulatorName,
      timestamp: new Date().toISOString(),
    };
  }
}
