import test from "node:test";
import assert from "node:assert/strict";
import { buildNotification, parseQuantity, tidyNote, trimLabel } from "../../src/target/notifications.mjs";

test("buildNotification prefixes the order id on every channel", () => {
  assert.equal(buildNotification({ orderId: "A1" }, "email"), "[A1] Night shift digest");
  assert.equal(buildNotification({ orderId: "A1" }, "chat"), "[A1] Night shift digest");
  assert.equal(buildNotification({ orderId: "A1" }, "sms"), "[A1] SMS Night shift digest");
  assert.equal(buildNotification({}, "email"), "[unknown] Night shift digest");
});

test("parseQuantity accepts positive numbers only", () => {
  assert.equal(parseQuantity("12"), 12);
  assert.equal(parseQuantity("3.9"), 3);
  assert.equal(parseQuantity("0"), 0);
  assert.equal(parseQuantity("-4"), 0);
  assert.equal(parseQuantity("banana"), 0);
});

test("trimLabel and tidyNote clean edges", () => {
  assert.equal(trimLabel("--hello--"), "hello");
  assert.equal(trimLabel("plain"), "plain");
  assert.equal(tidyNote("  padded  "), "padded");
  assert.equal(tidyNote("kept  inner"), "kept  inner");
});
