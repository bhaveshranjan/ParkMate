import {
  Body,
  Controller,
  Get,
  Param,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { UserRole } from '../auth/auth.types.js';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { AvailabilityManagementService } from './availability-management.service.js';
import { AvailabilityQueryService } from './availability-query.service.js';
import { ReplaceAvailabilityDto } from './dto/replace-availability.dto.js';

@Controller('spaces')
export class AvailabilityController {
  constructor(
    private readonly availability: AvailabilityQueryService,
    private readonly availabilityManagement: AvailabilityManagementService,
  ) {}

  @Get(':spaceId/availability')
  getAvailability(
    @Param('spaceId') spaceId: string,
    @Query('from') from: string,
    @Query('to') to: string,
  ) {
    return this.availability.getFreeIntervals(spaceId, from, to);
  }

  @Get(':spaceId/calendar')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HOST)
  calendar(@Param('spaceId') id: string, @Req() req: AuthenticatedRequest) {
    return this.availabilityManagement.calendar(id, req.user);
  }

  @Put(':spaceId/availability')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.HOST, UserRole.ADMIN)
  replaceAvailability(
    @Param('spaceId') spaceId: string,
    @Req() request: AuthenticatedRequest,
    @Body() input: ReplaceAvailabilityDto,
  ) {
    return this.availabilityManagement.replaceWindows(
      spaceId,
      request.user,
      input,
    );
  }
}
