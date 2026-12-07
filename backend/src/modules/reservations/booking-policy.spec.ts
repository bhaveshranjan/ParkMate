import {
  cancellationRefundPercent,
  refundAmountMinor,
} from './booking-policy.js';

describe('booking policy', () => {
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
