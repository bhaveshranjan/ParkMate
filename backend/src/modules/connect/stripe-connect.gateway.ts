import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import Stripe from 'stripe';

export interface CreateRecipientInput {
  email: string;
  displayName: string;
  countryCode: string;
  currencyCode: string;
  userId: string;
}

export interface CreateTransferInput {
  amountMinor: number;
  currencyCode: string;
  destinationAccountId: string;
  reservationId: string;
  idempotencyKey: string;
}

@Injectable()
export class StripeConnectGateway {
  private readonly client: Stripe | null;

  constructor() {
    const secretKey = process.env.STRIPE_SECRET_KEY;
    this.client = secretKey ? new Stripe(secretKey) : null;
  }

  private getClient() {
    if (!this.client) {
      throw new ServiceUnavailableException('Stripe Connect is not configured');
    }

    return this.client;
  }

  async createRecipient(input: CreateRecipientInput) {
    return this.getClient().v2.core.accounts.create({
      contact_email: input.email,
      display_name: input.displayName,
      dashboard: 'express',
      identity: {
        country: input.countryCode.toLowerCase(),
        entity_type: 'individual',
      },
      configuration: {
        recipient: {
          capabilities: {
            stripe_balance: {
              stripe_transfers: { requested: true },
            },
          },
        },
      },
      defaults: {
        currency: input.currencyCode.toLowerCase(),
        responsibilities: {
          fees_collector: 'application',
          losses_collector: 'application',
        },
      },
      metadata: {
        parkmateUserId: input.userId,
      },
      include: ['configuration.recipient', 'requirements'],
    }, { idempotencyKey: `parkmate-host-${input.userId}` });
  }

  async createOnboardingLink(
    accountId: string,
    refreshUrl: string,
    returnUrl: string,
    existingAccount: boolean,
  ) {
    const type = existingAccount ? 'account_update' : 'account_onboarding';
    const common = {
      fields: 'eventually_due' as const,
      future_requirements: 'include' as const,
    };

    return this.getClient().v2.core.accountLinks.create({
      account: accountId,
      use_case:
        type === 'account_onboarding'
          ? {
              type,
              account_onboarding: {
                refresh_url: refreshUrl,
                return_url: returnUrl,
                collection_options: common,
              },
            }
          : {
              type,
              account_update: {
                refresh_url: refreshUrl,
                return_url: returnUrl,
                collection_options: common,
              },
            },
    });
  }

  async createDashboardLink(accountId: string, refreshUrl: string) {
    return this.getClient().v2.core.accountLinks.create({
      account: accountId,
      use_case: {
        type: 'account_dashboard',
        account_dashboard: { refresh_url: refreshUrl },
      },
    });
  }

  async retrieveRecipient(accountId: string) {
    return this.getClient().v2.core.accounts.retrieve(accountId, {
      include: ['configuration.recipient', 'requirements'],
    });
  }

  async createTransfer(input: CreateTransferInput) {
    return this.getClient().transfers.create(
      {
        amount: input.amountMinor,
        currency: input.currencyCode.toLowerCase(),
        destination: input.destinationAccountId,
        metadata: {
          reservationId: input.reservationId,
          transferKind: 'session_complete_host_payout',
        },
      },
      { idempotencyKey: input.idempotencyKey },
    );
  }
}
