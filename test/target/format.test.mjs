import test from "node:test";
import assert from "node:assert/strict";

import { formatMoney, slugifyTitle, truncate } from "../../src/target/format.mjs";

test("formatMoney renders USD amounts with a dollar sign", () => {
  assert.equal(formatMoney(1234), "$12.34");
  assert.equal(formatMoney(0), "$0.00");
  assert.equal(formatMoney(5), "$0.05");
  assert.equal(formatMoney(123456), "$1234.56");
});

test("formatMoney renders negative amounts and non-USD currencies", () => {
  assert.equal(formatMoney(-450), "-$4.50");
  assert.equal(formatMoney(1234, "EUR"), "12.34 EUR");
  assert.equal(formatMoney(9999, ""), "$99.99");
});

test("slugifyTitle collapses titles into hyphenated slugs", () => {
  assert.equal(slugifyTitle("Dark Roast, 12oz Bag!"), "dark-roast-12oz-bag");
  assert.equal(slugifyTitle("  NIGHTSHIFT  mug  "), "nightshift-mug");
});

test("slugifyTitle falls back for empty or symbol-only titles", () => {
  assert.equal(slugifyTitle(""), "untitled");
  assert.equal(slugifyTitle("!!!"), "item");
});

test("truncate shortens long text and leaves short text alone", () => {
  assert.equal(truncate("hello world", 8), "hello...");
  assert.equal(truncate("four score and seven", 10), "four sc...");
  assert.equal(truncate("short", 10), "short");
  assert.equal(truncate("abcdef", 2), "ab");
  assert.equal(truncate("anything", 0), "");
});
