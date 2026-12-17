import { cartSubtotal, mergeDuplicateItems } from "./cart.mjs";
import { applyDiscount } from "./discounts.mjs";
import { releaseStock, reserveStock } from "./inventory.mjs";
import { formatMoney, slugifyTitle, truncate } from "./format.mjs";

const ORDER_PREFIX = "ORD";
const LABEL_MAX = 24;

let orderSequence = 0;

function skuForReservation(item) {
  return String(item.sku ?? "").trim().toUpperCase();
}

function skuForLine(item) {
  return String(item.sku ?? "").trim().toUpperCase();
}

function buildLine(item) {
  const title = String(item.title ?? item.sku);
  const quantity = Number(item.quantity ?? 1);
  const unitPriceCents = Number(item.unitPriceCents);
  const lineTotalCents = unitPriceCents * quantity;
  return {
    sku: skuForLine(item),
    title,
    slug: slugifyTitle(title),
    quantity,
    unitPriceCents,
    lineTotalCents,
    label: `${truncate(title, LABEL_MAX)} - ${formatMoney(lineTotalCents)}`,
  };
}

/**
 * Place an order: price the cart, apply the customer's tier discount, and reserve stock for every line.
 *
 * @param {{ cart?: object, inventory: object, customer?: { name?: string, tier?: string } }} input - Order ingredients.
 * @returns {{ orderId: string, totalCents: number, lines: Array<object> }} The placed order.
 * @throws {Error} When the cart is empty or a line cannot be fulfilled; already reserved units are rolled back.
 */
export function placeOrder({ cart, inventory, customer }) {
  const merged = mergeDuplicateItems(cart ?? {});
  const items = merged.items ?? [];
  if (items.length === 0) {
    throw new Error("cart is empty");
  }

  const subtotalCents = cartSubtotal(merged);
  const priced = applyDiscount({ totalCents: subtotalCents, tier: customer?.tier });
  const totalCents = priced.totalCents;

  orderSequence += 1;
  const orderId = `${ORDER_PREFIX}-${slugifyTitle(customer?.name ?? "guest")}-${String(orderSequence).padStart(4, "0")}`;

  const reserved = [];
  const lines = [];
  for (const item of items) {
    const key = skuForReservation(item);
    const reservation = reserveStock(inventory, key, item.quantity);
    if (reservation.ok == true) {
      reserved.push({ key, quantity: item.quantity });
      lines.push(buildLine(item));
    } else {
      for (const entry of reserved) {
        releaseStock(inventory, entry.key, entry.quantity);
      }
      throw new Error(`insufficient stock for ${item.sku}`);
    }
  }

  return { orderId, totalCents, lines };
}
