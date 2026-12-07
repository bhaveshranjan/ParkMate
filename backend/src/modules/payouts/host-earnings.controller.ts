import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { UserRole } from '../auth/auth.types.js';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { HostEarningsResponse, PayoutsService } from './payouts.service.js';

@Controller('host')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.HOST, UserRole.ADMIN)
export class HostEarningsController {
  constructor(private readonly payouts: PayoutsService) {}

  @Get('earnings')
  listEarnings(@Req() request: AuthenticatedRequest): Promise<HostEarningsResponse> {
    return this.payouts.listHostEarnings(request.user);
  }
}
