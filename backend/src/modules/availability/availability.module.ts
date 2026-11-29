import { Module } from '@nestjs/common';
import { AvailabilityController } from './availability.controller.js';
import { AvailabilityQueryService } from './availability-query.service.js';
import { AvailabilityService } from './availability.service.js';

@Module({
  controllers: [AvailabilityController],
  providers: [AvailabilityQueryService, AvailabilityService],
  exports: [AvailabilityQueryService],
})
export class AvailabilityModule {}
