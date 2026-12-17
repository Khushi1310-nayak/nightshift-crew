import test from "node:test";
import assert from "node:assert/strict";

import { releaseStock, reserveStock } from "../../src/target/inventory.mjs";

test("reserveStock decrements available units", () => {
  const inventory = { "MUG-01": 5 };
  const result = reserveStock(inventory, "MUG-01", 2);
  assert.deepEqual(result, { ok: true, reserved: 2 });
  assert.equal(inventory["MUG-01"], 3);
});

test("reserveStock rejects a request larger than the stock", () => {
  const inventory = { "MUG-01": 1 };
  const result = reserveStock(inventory, "MUG-01", 2);
  assert.deepEqual(result, { ok: false, reason: "insufficient-stock", reserved: 0 });
  assert.equal(inventory["MUG-01"], 1);
});

test("reserveStock accepts numeric string quantities", () => {
  const inventory = { "COFFEE-01": 4 };
  const result = reserveStock(inventory, "COFFEE-01", "3");
  assert.deepEqual(result, { ok: true, reserved: 3 });
  assert.equal(inventory["COFFEE-01"], 1);
});

test("reserveStock rejects invalid quantities", () => {
  const inventory = { "MUG-01": 5 };
  assert.deepEqual(reserveStock(inventory, "MUG-01", "abc"), { ok: false, reason: "invalid-quantity", reserved: 0 });
  assert.deepEqual(reserveStock(inventory, "MUG-01", 0), { ok: false, reason: "invalid-quantity", reserved: 0 });
  assert.equal(inventory["MUG-01"], 5);
});

test("releaseStock returns reserved units to stock", () => {
  const inventory = { "MUG-01": 3 };
  const result = releaseStock(inventory, "MUG-01", 2);
  assert.deepEqual(result, { ok: true, released: 2 });
  assert.equal(inventory["MUG-01"], 5);
});

test("releaseStock rejects invalid quantities", () => {
  const inventory = { "MUG-01": 3 };
  assert.deepEqual(releaseStock(inventory, "MUG-01", 0), { ok: false, released: 0 });
  assert.equal(inventory["MUG-01"], 3);
});

test("releaseStock can stock a sku that was never reserved", () => {
  const inventory = {};
  releaseStock(inventory, "NEW-01", 5);
  assert.equal(inventory["NEW-01"], 5);
});
