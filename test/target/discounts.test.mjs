import test from "node:test";
import assert from "node:assert/strict";

import { applyDiscount, discountRateFor } from "../../src/target/discounts.mjs";

function assertClose(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-9, `expected ${actual} to be close to ${expected}`);
}

test("discountRateFor returns each tier's rate", () => {
  assertClose(discountRateFor({ tier: "bronze", orderTotalCents: 1000 }), 0.04);
  assertClose(discountRateFor({ tier: "silver", orderTotalCents: 1000 }), 0.07);
  assertClose(discountRateFor({ tier: "gold", orderTotalCents: 1000 }), 0.10);
  assertClose(discountRateFor({ tier: "platinum", orderTotalCents: 1000 }), 0.17);
});

test("discountRateFor falls back to the default rate for unknown tiers", () => {
  assertClose(discountRateFor({ tier: "night-owl", orderTotalCents: 1000 }), 0.04);
  assertClose(discountRateFor({ orderTotalCents: 1000 }), 0.04);
});

test("discountRateFor caps the rate at the maximum", () => {
  assertClose(discountRateFor({ tier: "employee", orderTotalCents: 100000 }), 0.2);
});

test("applyDiscount subtracts the rounded discount from the total", () => {
  const result = applyDiscount({ totalCents: 10000, tier: "gold" });
  assert.equal(result.totalCents, 9000);
  assert.equal(result.discountCents, 1000);
  assertClose(result.discountRate, 0.1);
  assert.equal(result.tier, "gold");
});

test("applyDiscount leaves a zero total untouched", () => {
  const result = applyDiscount({ totalCents: 0, tier: "bronze" });
  assert.equal(result.totalCents, 0);
  assert.equal(result.discountCents, 0);
});
