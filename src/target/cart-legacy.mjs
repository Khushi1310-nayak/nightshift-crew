// Legacy cart helpers used by the old checkout page. They duplicate
// src/target/cart.mjs on purpose; the night crew is expected to make this
// module delegate to the real one.

/**
 * Add an item to a cart, returning a new cart object.
 *
 * @param {{ items?: Array<object> }} cart - Current cart.
 * @param {{ sku: string, title?: string, unitPriceCents?: number, quantity?: number }} item - Item to add.
 * @returns {{ items: Array<object> }} New cart with the item appended.
 */
export function legacyAddItem(cart, item) {
  if (!item || !item.sku) {
    throw new Error("item must have a sku");
  }
  const items = [...(cart?.items ?? []), { ...item, quantity: item.quantity ?? 1 }];
  return { ...cart, items };
}

/**
 * Sum unit price times quantity for every item in the cart.
 *
 * @param {{ items?: Array<object> }} cart - Cart to price.
 * @returns {number} Subtotal in cents.
 */
export function legacyCartSubtotal(cart) {
  let totalCents = 0;
  const items = cart?.items ?? [];
  for (const item of items) {
    const unitPriceCents = Number(item.unitPriceCents);
    const quantity = Number(item.quantity ?? 1);
    if (!Number.isFinite(unitPriceCents) || !Number.isFinite(quantity)) {
      continue;
    }
    totalCents += unitPriceCents * quantity;
  }
  return totalCents;
}
