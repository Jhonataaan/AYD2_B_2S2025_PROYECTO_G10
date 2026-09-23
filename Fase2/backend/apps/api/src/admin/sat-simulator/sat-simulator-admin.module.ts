import { Module } from '@nestjs/common';
import { SatSimulatorAdminController } from './sat-simulator-admin.controller.js';
import { SatSimulatorProxyService } from './sat-simulator-proxy.service.js';
import {AuthModule} from "../../auth/auth.module.js";

@Module({
    controllers: [SatSimulatorAdminController],
    providers: [SatSimulatorProxyService],
    exports: [SatSimulatorProxyService],
    imports: [AuthModule],
})
export class SatSimulatorAdminModule {}