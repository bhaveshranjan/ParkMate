import {
  Controller,
  Get,
  Headers,
  UnauthorizedException,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { UserRole } from '../auth/auth.types.js';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { PayoutsService, TransferResponse } from './payouts.service.js';

@Controller('reservations')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.HOST, UserRole.ADMIN)
export class PayoutsController {
  constructor(private readonly payouts: PayoutsService) {}

  @Post(':reservationId/complete')
  completeReservation(
    @Param('reservationId') reservationId: string,
    @Req() request: AuthenticatedRequest,
  ): Promise<TransferResponse> {
    return this.payouts.completeReservation(reservationId, request.user);
  }

  @Post(':reservationId/payout/retry')
  retryPayout(
    @Param('reservationId') reservationId: string,
    @Req() request: AuthenticatedRequest,
  ): Promise<TransferResponse> {
    return this.payouts.retryTransfer(reservationId, request.user);
  }
}

@Controller('jobs')
export class PayoutJobController {
  constructor(private readonly payouts: PayoutsService) {}

  @Get('host-transfers')
  run(@Headers('authorization') authorization?: string) {
    const secret = process.env.CRON_SECRET;
    if (
      !secret ||
      authorization !== `Bearer ${secret}` ||
      (!/^(sk|rk)_test_/.test(process.env.STRIPE_SECRET_KEY ?? '') &&
        process.env.PAYMENT_PROVIDER !== 'cashfree_sandbox')
    )
      throw new UnauthorizedException();
    return this.payouts.releaseDueTransfers();
  }
}
