import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { AvailabilityManagementService } from './availability-management.service.js';
import { AvailabilityController } from './availability.controller.js';
import { AvailabilityQueryService } from './availability-query.service.js';
import { AvailabilityService } from './availability.service.js';

@Module({
  imports: [AuthModule],
  controllers: [AvailabilityController],
  providers: [AvailabilityManagementService, AvailabilityQueryService, AvailabilityService],
  exports: [AvailabilityQueryService],
})
export class AvailabilityModule {}
