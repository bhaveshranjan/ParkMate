import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';

type Order = {
  order_id: string;
  order_amount: number;
  order_currency: string;
  order_status: string;
  payment_session_id: string;
};
type Refund = {
  refund_id: string;
  refund_amount: number;
  refund_status: string;
  order_id: string;
};
export const cashfreeProvider = 'cashfree_sandbox';
export const orderIdFor = (reservationId: string) =>
  'pm_' + reservationId.replaceAll('-', '');
export const refundIdFor = (reservationId: string) =>
  'rf_' + reservationId.replaceAll('-', '');

// Sandbox isolation: destinations are constants and the phone is synthetic test data.
@Injectable()
export class CashfreeGateway {
  private credentials() {
    const id = process.env.CASHFREE_APP_ID;
    const key = process.env.CASHFREE_SECRET_KEY;
    if (!id || !key)
      throw new ServiceUnavailableException(
        'Cashfree sandbox credentials are missing.',
      );
    return { id, key };
  }

  private async call<T>(
    path: string,
    body?: object,
    idempotency?: string,
  ): Promise<T> {
    const { id, key } = this.credentials();
    const response = await fetch('https://sandbox.cashfree.com/pg' + path, {
      method: body ? 'POST' : 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
      headers: {
        'x-client-id': id,
        'x-client-secret': key,
        'x-api-version': '2026-01-01',
        'Content-Type': 'application/json',
        ...(idempotency ? { 'x-idempotency-key': idempotency } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok)
      throw new ServiceUnavailableException(
        'Cashfree sandbox request failed (' + response.status + ').',
      );
    return response.json() as Promise<T>;
  }

  async checkout(
    reservationId: string,
    customer: string,
    amount: number,
    expiry: Date,
    existing: boolean,
  ) {
    const orderId = orderIdFor(reservationId);
    const origin = (process.env.FRONTEND_ORIGIN || 'http://localhost:3000')
      .split(',')[0]
      .trim();
    const order = existing
      ? await this.call<Order>('/orders/' + orderId)
      : await this.call<Order>(
          '/orders',
          {
            order_id: orderId,
            order_amount: amount / 100,
            order_currency: 'INR',
            order_expiry_time: expiry.toISOString(),
            customer_details: {
              customer_id: customer.replaceAll('-', ''),
              customer_phone: '9999999999',
            },
            order_meta: { return_url: origin + '/?payment=complete' },
            order_note: 'ParkMate parking reservation',
          },
          reservationId,
        );
    if (
      order.order_id !== orderId ||
      order.order_currency !== 'INR' ||
      Math.round(order.order_amount * 100) !== amount
    )
      throw new BadRequestException('Cashfree order mismatch');
    if (!['ACTIVE', 'PAID'].includes(order.order_status))
      throw new BadRequestException('This checkout has expired.');
    return order;
  }

  async refund(reservationId: string, orderId: string, amount: number) {
    if (orderId !== orderIdFor(reservationId))
      throw new BadRequestException('Refund order mismatch');
    const id = refundIdFor(reservationId);
    const refund = await this.call<Refund>('/orders/' + orderId + '/refunds', {
      refund_id: id,
      refund_amount: amount / 100,
      refund_note: 'ParkMate cancellation',
    });
    if (
      refund.refund_id !== id ||
      refund.order_id !== orderId ||
      Math.round(refund.refund_amount * 100) !== amount
    )
      throw new BadRequestException('Cashfree refund mismatch');
    return {
      id,
      status:
        refund.refund_status === 'SUCCESS'
          ? 'succeeded'
          : ['PENDING', 'ONHOLD', 'ON_HOLD'].includes(refund.refund_status)
            ? 'pending'
            : 'failed',
    };
  }

  vendor(hostId: string): string | undefined {
    const map = JSON.parse(
      process.env.CASHFREE_SANDBOX_VENDORS || '{}',
    ) as Record<string, string>;
    const id = map[hostId];
    return typeof id === 'string' && /^[a-zA-Z0-9_-]+$/.test(id)
      ? id
      : undefined;
  }

  async transfer(vendor: string, amount: number, reservationId: string) {
    const result = await this.call<{
      settlement_id: number | string;
      transfer_details: {
        vendor_id: string;
        transfer_from: string;
        transfer_amount: number;
      };
    }>(
      '/easy-split/vendors/' + encodeURIComponent(vendor) + '/transfer',
      {
        transfer_from: 'MERCHANT',
        transfer_type: 'ON_DEMAND',
        transfer_amount: amount / 100,
        remark: 'Parking completed',
        tags: { reservationId },
      },
      reservationId,
    );
    if (
      !result.settlement_id ||
      result.transfer_details?.vendor_id !== vendor ||
      result.transfer_details.transfer_from !== 'MERCHANT' ||
      Math.round(result.transfer_details.transfer_amount * 100) !== amount
    )
      throw new BadRequestException('Check the sandbox vendor transfer');
    return { id: 'cf_' + result.settlement_id };
  }

  verify(body: Buffer, timestamp: string, signature: string) {
    const { key } = this.credentials();
    const digest = createHmac('sha256', key)
      .update(timestamp)
      .update(body)
      .digest();
    const given = Buffer.from(signature, 'base64');
    if (
      !timestamp ||
      given.length !== digest.length ||
      !timingSafeEqual(digest, given)
    )
      throw new BadRequestException('Invalid Cashfree signature');
  }
}
