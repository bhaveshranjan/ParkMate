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
import { UserRole } from '../auth/auth.types.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RolesGuard } from '../auth/guards/roles.guard.js';
import { CreateHoldDto } from './dto/create-hold.dto.js';
import { ReservationsService } from './reservations.service.js';

@Controller('reservations')
@UseGuards(JwtAuthGuard)
export class ReservationsController {
  constructor(private readonly reservations: ReservationsService) {}

  @Post('quote')
  @UseGuards(RolesGuard)
  @Roles(UserRole.DRIVER)
  quote(@Req() req: AuthenticatedRequest, @Body() input: CreateHoldDto) {
    return this.reservations.quote(req.user, input);
  }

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

  @Get('host')
  @UseGuards(RolesGuard)
  @Roles(UserRole.HOST, UserRole.ADMIN)
  listHostReservations(@Req() request: AuthenticatedRequest) {
    return this.reservations.listHostReservations(request.user);
  }

  @Post(':reservationId/cancel')
  cancel(
    @Param('reservationId') reservationId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.reservations.cancel(reservationId, request.user);
  }
}
