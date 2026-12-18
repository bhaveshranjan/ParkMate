import { CashfreeGateway } from './cashfree.gateway.js';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PaymentsController } from './payments.controller.js';
import { PaymentsService } from './payments.service.js';
import { StripeGateway } from './stripe.gateway.js';

@Module({
  imports: [AuthModule],
  controllers: [PaymentsController],
  providers: [CashfreeGateway, PaymentsService, StripeGateway],
  exports: [PaymentsService, CashfreeGateway],
})
export class PaymentsModule {}
