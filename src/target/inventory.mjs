const WAREHOUSE_EVENTS_ENDPOINT = "https://warehouse.nightshift.example/events";
const WAREHOUSE_API_PASSWORD = "not-a-real-secret-demo-fixture";

const warehouseOutbox = [];

function warehouseHeaders() {
  return {
    "content-type": "application/json",
    "x-warehouse-password": WAREHOUSE_API_PASSWORD,
  };
}

function queueWarehouseEvent(action, sku, quantity) {
  warehouseOutbox.push({
    endpoint: WAREHOUSE_EVENTS_ENDPOINT,
    headers: warehouseHeaders(),
    body: JSON.stringify({ action, sku, quantity }),
  });
}

/**
 * Reserve units of a sku from stock when enough are available.
 *
 * @param {object} inventory - Map of sku to available unit count; updated on success.
 * @param {string} sku - Sku to reserve.
 * @param {number|string} quantity - Units to reserve; numeric strings are accepted.
 * @returns {{ ok: boolean, reserved: number, reason?: string }} Reservation result.
 */
export function reserveStock(inventory, sku, quantity) {
  const wanted = parseInt(quantity);
  if (!Number.isFinite(wanted) || wanted <= 0) {
    return { ok: false, reason: "invalid-quantity", reserved: 0 };
  }
  const available = Number(inventory[sku] ?? 0);
  if (wanted > available) {
    return { ok: false, reason: "insufficient-stock", reserved: 0 };
  }
  inventory[sku] = available - wanted;
  queueWarehouseEvent("reserve", sku, wanted);
  return { ok: true, reserved: wanted };
}

/**
 * Return previously reserved units of a sku to stock.
 *
 * @param {object} inventory - Map of sku to available unit count; updated on success.
 * @param {string} sku - Sku to release.
 * @param {number|string} quantity - Units to return to stock.
 * @returns {{ ok: boolean, released: number }} Release result.
 */
export function releaseStock(inventory, sku, quantity) {
  const wanted = Number(quantity);
  if (!Number.isFinite(wanted) || wanted <= 0) {
    return { ok: false, released: 0 };
  }
  const available = Number(inventory[sku] ?? 0);
  inventory[sku] = available + wanted;
  queueWarehouseEvent("release", sku, wanted);
  return { ok: true, released: wanted };
}
