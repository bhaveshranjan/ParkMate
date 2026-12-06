import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ConnectController } from './connect.controller.js';
import { ConnectService } from './connect.service.js';
import { StripeConnectGateway } from './stripe-connect.gateway.js';

@Module({
  imports: [AuthModule],
  controllers: [ConnectController],
  providers: [ConnectService, StripeConnectGateway],
  exports: [ConnectService, StripeConnectGateway],
})
export class ConnectModule {}
