import test from "node:test";
import assert from "node:assert/strict";
import { applyDiscount, discountRateFor } from "../../src/target/discounts.mjs";
import { legacyApplyDiscount, legacyDiscountRateFor } from "../../src/target/pricing-legacy.mjs";
import { addItem, cartSubtotal } from "../../src/target/cart.mjs";
import { legacyAddItem, legacyCartSubtotal } from "../../src/target/cart-legacy.mjs";

const ORDERS = [
  { tier: "bronze", totalCents: 1000 },
  { tier: "gold", totalCents: 6000 },
  { tier: "employee", totalCents: 99_999 },
  { tier: undefined, totalCents: 0 }
];

test("legacy pricing agrees with the real discounts module", () => {
  for (const order of ORDERS) {
    assert.equal(legacyDiscountRateFor(order), discountRateFor(order), `rate for ${JSON.stringify(order)}`);
    assert.deepEqual(legacyApplyDiscount(order), applyDiscount(order), `discount for ${JSON.stringify(order)}`);
  }
});

test("legacy cart agrees with the real cart module", () => {
  const cart = addItem(addItem({}, { sku: "a", unitPriceCents: 250 }), { sku: "b", unitPriceCents: 400, quantity: 2 });
  assert.deepEqual(legacyAddItem({}, { sku: "x" }), addItem({}, { sku: "x" }));
  assert.equal(legacyCartSubtotal(cart), cartSubtotal(cart));
  assert.equal(legacyCartSubtotal({ items: [{ sku: "z", unitPriceCents: "nan" }] }), 0);
});

test("legacy cart rejects items without a sku like the real one", () => {
  assert.throws(() => legacyAddItem({}, {}), /sku/);
});
