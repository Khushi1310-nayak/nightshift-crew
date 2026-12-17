import test from "node:test";
import assert from "node:assert/strict";

import { addItem, cartSubtotal, mergeDuplicateItems } from "../../src/target/cart.mjs";

test("addItem appends the item without mutating the original cart", () => {
  const cart = { items: [] };
  const next = addItem(cart, { sku: "MUG-01", title: "Nightshift Mug", unitPriceCents: 1200 });
  assert.equal(next.items.length, 1);
  assert.deepEqual(next.items[0], { sku: "MUG-01", title: "Nightshift Mug", unitPriceCents: 1200, quantity: 1 });
  assert.equal(cart.items.length, 0);
});

test("addItem defaults the quantity to one and keeps given quantities", () => {
  const next = addItem({ items: [{ sku: "A" }] }, { sku: "B", quantity: 3 });
  assert.deepEqual(next.items.map((i) => i.sku), ["A", "B"]);
  assert.equal(next.items[1].quantity, 3);
});

test("addItem rejects items without a sku", () => {
  assert.throws(() => addItem({ items: [] }, { title: "Mystery" }), /sku/);
});

test("cartSubtotal sums unit price times quantity", () => {
  const cart = {
    items: [
      { sku: "COFFEE-01", unitPriceCents: 450, quantity: 2 },
      { sku: "MUG-01", unitPriceCents: 1200, quantity: 1 },
    ],
  };
  assert.equal(cartSubtotal(cart), 2100);
});

test("cartSubtotal skips items it cannot price", () => {
  const cart = {
    items: [
      { sku: "BAD-01", unitPriceCents: "oops", quantity: 2 },
      { sku: "OK-01", unitPriceCents: 300, quantity: 1 },
    ],
  };
  assert.equal(cartSubtotal(cart), 300);
});

test("mergeDuplicateItems combines entries that share a sku", () => {
  const cart = {
    items: [
      { sku: "COFFEE-01", title: "Coffee", unitPriceCents: 450, quantity: 2 },
      { sku: "COFFEE-01", title: "Coffee", unitPriceCents: 400, quantity: 1 },
      { sku: "MUG-01", title: "Mug", unitPriceCents: 1200, quantity: 1 },
    ],
  };
  const merged = mergeDuplicateItems(cart).items;
  assert.equal(merged.length, 2);
  assert.deepEqual(merged[0], { sku: "COFFEE-01", title: "Coffee", unitPriceCents: 400, quantity: 3 });
  assert.deepEqual(merged[1], { sku: "MUG-01", title: "Mug", unitPriceCents: 1200, quantity: 1 });
});

test("mergeDuplicateItems treats missing quantities as one", () => {
  const merged = mergeDuplicateItems({
    items: [
      { sku: "MUG-01", title: "Mug", unitPriceCents: 1200 },
      { sku: "MUG-01", title: "Mug", unitPriceCents: 1200 },
    ],
  }).items;
  assert.equal(merged.length, 1);
  assert.equal(merged[0].quantity, 2);
});
