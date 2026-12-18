import {
  BadRequestException,
  Controller,
  Headers,
  HttpCode,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { PaymentsService } from './payments.service.js';

@Controller()
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Post('reservations/:reservationId/payment-intent')
  @UseGuards(JwtAuthGuard)
  createPaymentIntent(
    @Param('reservationId') reservationId: string,
    @Req() request: AuthenticatedRequest,
    @Headers('idempotency-key') idempotencyKey?: string,
  ): Promise<unknown> {
    return this.payments.createPaymentIntent(
      reservationId,
      request.user,
      idempotencyKey,
    );
  }

  @Post('payments/webhooks/cashfree')
  @HttpCode(200)
  cashfreeWebhook(
    @Req() request: RawBodyRequest<Request>,
    @Headers('x-webhook-signature') signature = '',
    @Headers('x-webhook-timestamp') timestamp = '',
  ) {
    if (!request.rawBody) throw new BadRequestException('Missing webhook body');
    return this.payments.handleCashfreeWebhook(
      request.rawBody,
      timestamp,
      signature,
    );
  }

  @Post('payments/webhooks/stripe')
  @HttpCode(200)
  handleStripeWebhook(
    @Req() request: RawBodyRequest<Request>,
    @Headers('stripe-signature') signature?: string,
  ) {
    if (!request.rawBody || !signature) {
      throw new BadRequestException(
        'Stripe webhook body and signature are required',
      );
    }

    return this.payments.handleStripeWebhook(request.rawBody, signature);
  }
}
