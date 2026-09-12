import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';

@Injectable()
export class WorkerService implements OnApplicationBootstrap {
  private readonly logger = new Logger(WorkerService.name);

  onApplicationBootstrap(): void {
    this.logger.log(
      'Worker ready. Background processors will be registered by their owning modules.',
    );
  }
}
