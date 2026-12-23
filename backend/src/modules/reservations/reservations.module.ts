import { VisitsController } from './visits.controller.js';
import { Module } from '@nestjs/common';
import { AvailabilityModule } from '../availability/availability.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { ReservationsController } from './reservations.controller.js';
import { ReservationsService } from './reservations.service.js';

@Module({
  imports: [AvailabilityModule, AuthModule, PaymentsModule],
  controllers: [ReservationsController, VisitsController],
  providers: [ReservationsService],
})
export class ReservationsModule {}
