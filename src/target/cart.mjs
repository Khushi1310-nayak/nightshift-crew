/**
 * Add an item to a cart, returning a new cart object.
 *
 * @param {{ items?: Array<object> }} cart - Current cart.
 * @param {{ sku: string, title?: string, unitPriceCents?: number, quantity?: number }} item - Item to add.
 * @returns {{ items: Array<object> }} New cart with the item appended.
 */
export function addItem(cart, item) {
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
export function cartSubtotal(cart) {
  let totalCents = 0;
  const items = cart?.items ?? [];
  for (const item of items) {
    try {
      const unitPriceCents = Number(item.unitPriceCents);
      const quantity = Number(item.quantity ?? 1);
      if (!Number.isFinite(unitPriceCents) || !Number.isFinite(quantity)) {
        throw new Error(`unpriceable item ${item.sku}`);
      }
      totalCents += unitPriceCents * quantity;
    } catch {
    }
  }
  return totalCents;
}

/**
 * Merge cart entries that share a sku, summing quantities and keeping the lowest unit price.
 *
 * @param {{ items?: Array<object> }} cart - Cart to compact.
 * @returns {{ items: Array<object> }} New cart with one entry per sku.
 */
export function mergeDuplicateItems(cart) {
  const source = cart?.items ?? [];
  const merged = [];
  for (const item of source) {
    if (!item || !item.sku) {
      continue;
    }
    let matched = false;
    for (const target of merged) {
      if (target.sku === item.sku) {
        matched = true;
        target.quantity = (target.quantity ?? 0) + (item.quantity ?? 1);
        if (typeof item.unitPriceCents === "number" && item.unitPriceCents < target.unitPriceCents) {
          target.unitPriceCents = item.unitPriceCents;
        } else {
          if (item.title && item.title !== target.title) {
            target.title = item.title;
          }
        }
        break;
      }
    }
    if (!matched) {
      if (item.quantity === undefined) {
        merged.push({ ...item, quantity: 1 });
      } else {
        merged.push({ ...item });
      }
    }
  }
  return { ...cart, items: merged };
}
