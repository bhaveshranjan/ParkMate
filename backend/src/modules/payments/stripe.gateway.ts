import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import Stripe from 'stripe';

export interface CreatePaymentIntentInput {
  amountMinor: number;
  currencyCode: string;
  reservationId: string;
  payerId: string;
}

export interface CreateRefundInput {
  paymentIntentId: string;
  amountMinor: number;
  reservationId: string;
}

@Injectable()
export class StripeGateway {
  private readonly client: Stripe | null;
  private readonly webhookSecret: string | undefined;

  constructor() {
    const secretKey = process.env.STRIPE_SECRET_KEY;
    this.client = secretKey ? new Stripe(secretKey) : null;
    this.webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  }

  isConfigured() {
    return Boolean(this.client && this.webhookSecret);
  }

  async createPaymentIntent(input: CreatePaymentIntentInput, idempotencyKey: string) {
    if (!this.client) {
      throw new ServiceUnavailableException('Stripe payments are not configured');
    }

    return this.client.paymentIntents.create(
      {
        amount: input.amountMinor,
        currency: input.currencyCode.toLowerCase(),
        automatic_payment_methods: { enabled: true },
        metadata: {
          reservationId: input.reservationId,
          payerId: input.payerId,
        },
      },
      { idempotencyKey },
    );
  }

  async retrievePaymentIntent(providerPaymentId: string) {
    if (!this.client) {
      throw new ServiceUnavailableException('Stripe payments are not configured');
    }

    return this.client.paymentIntents.retrieve(providerPaymentId);
  }

  async createRefund(input: CreateRefundInput, idempotencyKey: string) {
    if (!this.client) {
      throw new ServiceUnavailableException('Stripe payments are not configured');
    }

    return this.client.refunds.create(
      {
        payment_intent: input.paymentIntentId,
        amount: input.amountMinor,
        metadata: {
          reservationId: input.reservationId,
        },
      },
      { idempotencyKey },
    );
  }

  constructWebhookEvent(rawBody: Buffer, signature: string) {
    if (!this.client || !this.webhookSecret) {
      throw new ServiceUnavailableException('Stripe webhooks are not configured');
    }

    return this.client.webhooks.constructEvent(rawBody, signature, this.webhookSecret);
  }
}
