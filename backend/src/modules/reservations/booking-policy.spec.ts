import {
  bookingPrice,
  commission,
  cancellationRefundPercent,
  refundAmountMinor,
} from './booking-policy.js';

describe('booking policy', () => {
  it('honours the Cashfree minimum without overcharging or exceeding the discount cap', () => {
    expect(bookingPrice(5000, 0, 'INR', 100).priceMinor).toBe(0);
    expect(bookingPrice(5001, 0, 'INR', 100)).toEqual({
      priceMinor: 100,
      discount: 4901,
      isFreeBooking: false,
    });
    expect(bookingPrice(99, 10, 'INR', 100).discount).toBe(0);
  });
  it.each([
    [3000, 0, 0, 150],
    [5000, 9, 0, 250],
    [5001, 9, 1, 250],
    [10000, 9, 5000, 500],
    [10000, 10, 10000, 500],
  ])('prices %i paise after %i prior offers', (list, used, due, fee) => {
    expect(bookingPrice(list, used, 'INR')).toEqual({
      priceMinor: due,
      isFreeBooking: !due,
      discount: list - due,
    });
    expect(commission(list)).toBe(fee);
  });
  it.each([
    [240, 100],
    [239, 75],
    [180, 75],
    [179, 50],
    [120, 50],
    [119, 25],
    [60, 25],
  ])('returns the expected refund at %i minutes', (minutes, expected) => {
    expect(cancellationRefundPercent(minutes)).toBe(expected);
  });

  it('disallows cancellation below one hour', () => {
    expect(cancellationRefundPercent(59)).toBeNull();
    expect(cancellationRefundPercent(0)).toBeNull();
  });

  it('rounds partial refunds down to the nearest minor unit', () => {
    expect(refundAmountMinor(167, 75)).toBe(125);
  });
});
