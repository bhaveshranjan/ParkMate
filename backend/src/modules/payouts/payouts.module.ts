import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ConnectModule } from '../connect/connect.module.js';
import { PayoutsController } from './payouts.controller.js';
import { PayoutsService } from './payouts.service.js';
import { HostEarningsController } from './host-earnings.controller.js';

@Module({
  imports: [AuthModule, ConnectModule],
  controllers: [PayoutsController, HostEarningsController],
  providers: [PayoutsService],
})
export class PayoutsModule {}
