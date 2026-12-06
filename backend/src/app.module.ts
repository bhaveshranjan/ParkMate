import { Module } from '@nestjs/common';
import { createObserveModule } from '@nestjs/observe';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthModule } from './health/health.module.js';
import { AvailabilityModule } from './modules/availability/availability.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { SpacesModule } from './modules/spaces/spaces.module.js';
import { ReservationsModule } from './modules/reservations/reservations.module.js';
import { PaymentsModule } from './modules/payments/payments.module.js';
import { ConnectModule } from './modules/connect/connect.module.js';
import { PayoutsModule } from './modules/payouts/payouts.module.js';

export const { ObserveModule, ObserveInstrument } = createObserveModule();

@Module({
  imports: [
    DatabaseModule,
    HealthModule,
    AvailabilityModule,
    AuthModule,
    SpacesModule,
    ReservationsModule,
    PaymentsModule,
    ConnectModule,
    PayoutsModule,
    // Distributed tracing, auto-correlated logs, request/job metrics, error
    // telemetry, alarms, and more — out of the box. Sign up at https://observe.nestjs.com,
    // then run `npx @nestjs/observe link` to write your key pair into .env.
    ObserveModule.forRoot({
      appKey: process.env.OBSERVE_APP_KEY ?? 'YOUR_APP_KEY',
      appSecret: process.env.OBSERVE_APP_SECRET ?? 'YOUR_APP_SECRET',
      serviceId: 'backend',
    }),
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
