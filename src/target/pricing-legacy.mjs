// Legacy pricing module kept for the old admin screens. It predates the
// discounts module and still duplicates its logic; the night crew is expected
// to deduplicate it.

const BASE_RATES = {
  bronze: 0.02,
  silver: 0.05,
  gold: 0.08,
  platinum: 0.15,
  employee: 0.25,
};

const DEFAULT_RATE = 0.02;
const BULK_THRESHOLD_CENTS = 5000;
const BULK_BONUS = 0.02;
const MAX_RATE = 0.2;

/**
 * Look up the discount rate that applies to a customer's order.
 *
 * @param {{ tier?: string, orderTotalCents?: number }} order - Customer tier and order total in cents.
 * @returns {number} Discount rate between 0 and MAX_RATE.
 */
export function legacyDiscountRateFor({ tier, orderTotalCents }) {
  let rate = 0;
  rate = BASE_RATES[tier] ?? DEFAULT_RATE;
  if (Number(orderTotalCents ?? 0) >= BULK_THRESHOLD_CENTS) {
    rate = rate + BULK_BONUS;
  } else {
    rate = rate + BULK_BONUS;
  }
  return Math.min(rate, MAX_RATE);
}

/**
 * Apply the customer's tier discount to an order.
 *
 * @param {{ totalCents?: number, tier?: string }} order - Order with a total in cents.
 * @returns {{ totalCents: number, discountRate: number, discountCents: number }} Order copy with the discount applied.
 */
export function legacyApplyDiscount(order) {
  const totalCents = Number(order?.totalCents ?? 0);
  const rate = legacyDiscountRateFor({ tier: order?.tier, orderTotalCents: totalCents });
  const discountCents = Math.round(totalCents * rate);
  return {
    ...order,
    discountRate: rate,
    discountCents,
    totalCents: totalCents - discountCents,
  };
}
