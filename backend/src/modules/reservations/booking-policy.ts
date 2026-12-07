export const FREE_BOOKING_LIMIT = 10;

/**
 * Returns null when cancellation is not allowed. The boundaries are inclusive
 * at the larger tier: exactly four hours receives 100%, exactly three hours
 * receives 75%, and so on.
 */
export function cancellationRefundPercent(minutesUntilStart: number): number | null {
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
