import { Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service.js';
import { AuthenticatedUser } from '../auth/auth.types.js';
import { StripeConnectGateway } from './stripe-connect.gateway.js';

type ConnectStatus = 'NOT_STARTED' | 'PENDING' | 'READY';

export interface ConnectStatusResponse {
  accountId: string | null;
  status: ConnectStatus;
  transfersStatus: string | null;
  payoutsStatus: string | null;
  requirementsDue: string[];
  readyForTransfers: boolean;
}

interface HostRow {
  id: string;
  email: string;
  display_name: string;
  stripe_connect_account_id: string | null;
  stripe_connect_status: ConnectStatus;
  stripe_connect_transfers_status: string | null;
  stripe_connect_payouts_status: string | null;
  stripe_connect_requirements_due: string[];
}

@Injectable()
export class ConnectService {
  constructor(
    private readonly database: DatabaseService,
    private readonly stripe: StripeConnectGateway,
  ) {}

  async createOnboardingLink(
    host: AuthenticatedUser,
  ): Promise<ConnectStatusResponse & { url: string }> {
    const row = await this.getHost(host.sub);
    const existingAccount = row.stripe_connect_status === 'READY';
    let accountId = row.stripe_connect_account_id;

    if (!accountId) {
      const account = await this.stripe.createRecipient({
        email: row.email,
        displayName: row.display_name,
        countryCode: process.env.CONNECT_DEFAULT_COUNTRY ?? 'IN',
        currencyCode: process.env.CONNECT_DEFAULT_CURRENCY ?? 'inr',
        userId: row.id,
      }).catch((err: unknown) => {
        if ((err as {code?:string})?.code === 'non_connect_platform_accounts_v2_access_blocked') {
          throw new ServiceUnavailableException('ParkMate must enable Stripe Connect before hosts can set up payouts. Your bookings are saved.');
        }
        throw new ServiceUnavailableException('Stripe onboarding is unavailable. Please try again later.');
      });
      accountId = account.id;
      await this.database.query(
        `UPDATE users
         SET stripe_connect_account_id = $2,
             stripe_connect_status = 'PENDING',
             updated_at = now()
         WHERE id = $1`,
        [row.id, accountId],
      );
    }

    const status = await this.syncStatus(row.id, accountId);
    const link = await this.stripe.createOnboardingLink(
      accountId,
      this.refreshUrl(),
      this.returnUrl(),
      existingAccount,
    );

    return { url: link.url, ...status };
  }

  async createDashboardLink(host: AuthenticatedUser) {
    const row = await this.getHost(host.sub);
    if (!row.stripe_connect_account_id) {
      throw new NotFoundException('Stripe Connect onboarding has not started');
    }

    const link = await this.stripe.createDashboardLink(
      row.stripe_connect_account_id,
      this.refreshUrl(),
    );
    return { url: link.url };
  }

  async getStatus(host: Pick<AuthenticatedUser, 'sub'>): Promise<ConnectStatusResponse> {
    const row = await this.getHost(host.sub);
    if (!row.stripe_connect_account_id) {
      return this.toStatus(row);
    }

    return this.syncStatus(row.id, row.stripe_connect_account_id);
  }

  private async syncStatus(userId: string, accountId: string): Promise<ConnectStatusResponse> {
    const account = await this.stripe.retrieveRecipient(accountId);
    const transfersStatus =
      account.configuration?.recipient?.capabilities?.stripe_balance?.stripe_transfers?.status ??
      'pending';
    const payoutsStatus =
      account.configuration?.recipient?.capabilities?.stripe_balance?.payouts?.status ?? 'pending';
    const requirementsDue = account.requirements?.entries?.map((entry) => entry.description) ?? [];
    const status: ConnectStatus =
      transfersStatus === 'active' && payoutsStatus === 'active' ? 'READY' : 'PENDING';

    await this.database.query(
      `UPDATE users
       SET stripe_connect_status = $2,
           stripe_connect_transfers_status = $3,
           stripe_connect_payouts_status = $4,
           stripe_connect_requirements_due = $5::jsonb,
           updated_at = now()
       WHERE id = $1`,
      [userId, status, transfersStatus, payoutsStatus, JSON.stringify(requirementsDue)],
    );

    return {
      accountId,
      status,
      transfersStatus,
      payoutsStatus,
      requirementsDue,
      readyForTransfers: status === 'READY',
    };
  }

  private async getHost(userId: string) {
    const result = await this.database.query<HostRow>(
      `SELECT id, email, display_name, stripe_connect_account_id,
              stripe_connect_status, stripe_connect_transfers_status,
              stripe_connect_payouts_status, stripe_connect_requirements_due
       FROM users
       WHERE id = $1 AND role IN ('HOST', 'ADMIN') AND account_status = 'ACTIVE'`,
      [userId],
    );
    const host = result.rows[0];
    if (!host) {
      throw new NotFoundException('Host account not found');
    }

    return host;
  }

  private toStatus(host: HostRow): ConnectStatusResponse {
    return {
      accountId: host.stripe_connect_account_id,
      status: host.stripe_connect_status,
      transfersStatus: host.stripe_connect_transfers_status,
      payoutsStatus: host.stripe_connect_payouts_status,
      requirementsDue: host.stripe_connect_requirements_due,
      readyForTransfers: host.stripe_connect_status === 'READY',
    };
  }

  private refreshUrl() {
    return process.env.CONNECT_REFRESH_URL ?? `${this.frontendOrigin()}/?connect=refresh`;
  }

  private returnUrl() {
    return process.env.CONNECT_RETURN_URL ?? `${this.frontendOrigin()}/?connect=complete`;
  }

  private frontendOrigin() {
    return process.env.FRONTEND_ORIGIN ?? 'http://localhost:3000';
  }
}
