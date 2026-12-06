import { Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { UserRole } from '../auth/auth.types.js';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { ConnectService, ConnectStatusResponse } from './connect.service.js';

@Controller('connect')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.HOST, UserRole.ADMIN)
export class ConnectController {
  constructor(private readonly connect: ConnectService) {}

  @Post('onboarding')
  createOnboardingLink(
    @Req() request: AuthenticatedRequest,
  ): Promise<ConnectStatusResponse & { url: string }> {
    return this.connect.createOnboardingLink(request.user);
  }

  @Get('status')
  getStatus(@Req() request: AuthenticatedRequest): Promise<ConnectStatusResponse> {
    return this.connect.getStatus(request.user);
  }

  @Post('dashboard')
  createDashboardLink(@Req() request: AuthenticatedRequest) {
    return this.connect.createDashboardLink(request.user);
  }
}
