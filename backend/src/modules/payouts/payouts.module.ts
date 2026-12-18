import { PaymentsModule } from '../payments/payments.module.js';
import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { AuthModule } from '../auth/auth.module.js';
import { ConnectModule } from '../connect/connect.module.js';
import {
  PayoutJobController,
  PayoutsController,
} from './payouts.controller.js';
import { PayoutsService } from './payouts.service.js';
import { HostEarningsController } from './host-earnings.controller.js';

@Module({
  imports: [
    AuthModule,
    PaymentsModule,
    ConnectModule,
    ...(process.env.VERCEL ? [] : [ScheduleModule.forRoot()]),
  ],
  controllers: [PayoutJobController, PayoutsController, HostEarningsController],
  providers: [PayoutsService],
})
export class PayoutsModule {}
