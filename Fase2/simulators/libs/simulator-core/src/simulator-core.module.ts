import { DynamicModule, Module } from "@nestjs/common";
import { SimulatorHealthController } from "./health/simulator-health.controller.js";
import { SimulatorHealthService } from "./health/simulator-health.service.js";
import { SIMULATOR_NAME } from "./simulator-core.constants.js";

export interface SimulatorCoreOptions {
  name: string;
}

@Module({})
export class SimulatorCoreModule {
  static forRoot(options: SimulatorCoreOptions): DynamicModule {
    return {
      module: SimulatorCoreModule,
      controllers: [SimulatorHealthController],
      providers: [
        {
          provide: SIMULATOR_NAME,
          useFactory: () => process.env.SIMULATOR_NAME ?? options.name,
        },
        SimulatorHealthService,
      ],
      exports: [SimulatorHealthService],
    };
  }
}
