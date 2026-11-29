import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { CreateHoldDto } from './dto/create-hold.dto.js';
import { ReservationsService } from './reservations.service.js';

@Controller('reservations')
@UseGuards(JwtAuthGuard)
export class ReservationsController {
  constructor(private readonly reservations: ReservationsService) {}

  @Post('holds')
  createHold(
    @Req() request: AuthenticatedRequest,
    @Body() input: CreateHoldDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.reservations.createHold(request.user, input, idempotencyKey);
  }

  @Get('mine')
  listMine(@Req() request: AuthenticatedRequest) {
    return this.reservations.listMine(request.user);
  }

  @Post(':reservationId/cancel')
  cancel(
    @Param('reservationId') reservationId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.reservations.cancel(reservationId, request.user);
  }
}
