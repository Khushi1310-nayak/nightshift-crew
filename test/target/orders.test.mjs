import test from "node:test";
import assert from "node:assert/strict";

import { placeOrder } from "../../src/target/orders.mjs";

test("places an order with merged lines, tier discount, and reserved stock", () => {
  const cart = {
    items: [
      { sku: "COFFEE-01", title: "Dark Roast Coffee", unitPriceCents: 450, quantity: 2 },
      { sku: "COFFEE-01", title: "Dark Roast Coffee", unitPriceCents: 450, quantity: 1 },
      { sku: "MUG-02", title: "Nightshift Mug", unitPriceCents: 1200, quantity: 1 },
    ],
  };
  const inventory = { "COFFEE-01": 10, "MUG-02": 4 };
  const customer = { name: "Ada Lovelace", tier: "gold" };

  const order = placeOrder({ cart, inventory, customer });

  assert.match(order.orderId, /^ORD-ada-lovelace-\d{4}$/);
  assert.equal(order.totalCents, 2295);
  assert.equal(order.lines.length, 2);
  assert.deepEqual(order.lines[0], {
    sku: "COFFEE-01",
    title: "Dark Roast Coffee",
    slug: "dark-roast-coffee",
    quantity: 3,
    unitPriceCents: 450,
    lineTotalCents: 1350,
    label: "Dark Roast Coffee - $13.50",
  });
  assert.equal(order.lines[1].sku, "MUG-02");
  assert.equal(order.lines[1].lineTotalCents, 1200);
  assert.equal(order.lines[1].label, "Nightshift Mug - $12.00");
  assert.equal(inventory["COFFEE-01"], 7);
  assert.equal(inventory["MUG-02"], 3);
});

test("rolls back reserved stock when a later line cannot be fulfilled", () => {
  const cart = {
    items: [
      { sku: "COFFEE-01", title: "Dark Roast Coffee", unitPriceCents: 450, quantity: 1 },
      { sku: "MUG-02", title: "Nightshift Mug", unitPriceCents: 1200, quantity: 2 },
    ],
  };
  const inventory = { "COFFEE-01": 1, "MUG-02": 1 };
  const customer = { name: "Grace Hopper", tier: "silver" };

  assert.throws(() => placeOrder({ cart, inventory, customer }), /insufficient stock for MUG-02/);
  assert.equal(inventory["COFFEE-01"], 1);
  assert.equal(inventory["MUG-02"], 1);
});

test("rejects an empty cart", () => {
  assert.throws(
    () => placeOrder({ cart: { items: [] }, inventory: {}, customer: { name: "New Guest" } }),
    /cart is empty/
  );
});

test("applies the customer tier discount to the total", () => {
  const cart = { items: [{ sku: "MUG-02", title: "Nightshift Mug", unitPriceCents: 1200, quantity: 1 }] };
  const inventory = { "MUG-02": 2 };
  const customer = { name: "Sam Nightowl", tier: "silver" };

  const order = placeOrder({ cart, inventory, customer });

  assert.equal(order.totalCents, 1116);
});
