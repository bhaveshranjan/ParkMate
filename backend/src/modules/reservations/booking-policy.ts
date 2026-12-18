export const PROMO_BOOKING_LIMIT = 10;
export const DISCOUNT_CAP_PAISE = 5000;
export const DEFAULT_FEE_BPS = 500;

// The platform funds the offer. Host earnings are based on the undiscounted fare.
export function bookingPrice(
  list: number,
  used: number,
  currency: string,
  minimumCharge = 0,
) {
  let discount =
    currency === 'INR' && used < PROMO_BOOKING_LIMIT
      ? Math.min(list, DISCOUNT_CAP_PAISE)
      : 0;
  if (list > discount && list - discount < minimumCharge) {
    discount = Math.max(0, list - minimumCharge);
  }
  const priceMinor = list - discount;
  return { priceMinor, isFreeBooking: priceMinor === 0, discount };
}

export function commission(list: number, bps = DEFAULT_FEE_BPS) {
  return Math.floor((list * bps) / 10000);
}

/**
 * Returns null when cancellation is not allowed. The boundaries are inclusive
 * at the larger tier: exactly four hours receives 100%, exactly three hours
 * receives 75%, and so on.
 */
export function cancellationRefundPercent(
  minutesUntilStart: number,
): number | null {
  if (minutesUntilStart < 60) {
    return null;
  }

  if (minutesUntilStart >= 240) {
    return 100;
  }

  if (minutesUntilStart >= 180) {
    return 75;
  }

  if (minutesUntilStart >= 120) {
    return 50;
  }

  return 25;
}

export function refundAmountMinor(amountMinor: number, refundPercent: number) {
  return Math.floor((amountMinor * refundPercent) / 100);
}
