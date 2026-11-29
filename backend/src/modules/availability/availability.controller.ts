import { Controller, Get, Param, Query } from '@nestjs/common';
import { AvailabilityQueryService } from './availability-query.service.js';

@Controller('spaces')
export class AvailabilityController {
  constructor(private readonly availability: AvailabilityQueryService) {}

  @Get(':spaceId/availability')
  getAvailability(
    @Param('spaceId') spaceId: string,
    @Query('from') from: string,
    @Query('to') to: string,
  ) {
    return this.availability.getFreeIntervals(spaceId, from, to);
  }
}
