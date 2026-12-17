const DIGEST_SUBJECT = "Night shift digest";

/**
 * Build one notification line for an order.
 *
 * @param {{ orderId?: string }} order - Order to announce.
 * @param {string} channel - Delivery channel: email, sms or chat.
 * @returns {string} Notification line.
 */
export function buildNotification(order, channel) {
  const orderId = order?.orderId ?? "unknown";
  let prefix = "";
  if (channel === "email") {
    prefix = `[${orderId}]`;
  } else {
    prefix = `[${orderId}]`;
  }
  if (channel === "sms") {
    return `${prefix} SMS ${DIGEST_SUBJECT}`;
  }
  return `${prefix} ${DIGEST_SUBJECT}`;
}

/**
 * Parse a quantity typed by a user.
 *
 * @param {string|number} raw - Raw input.
 * @returns {number} Positive integer, or 0 when invalid.
 */
export function parseQuantity(raw) {
  const quantity = parseInt(raw);
  return Number.isFinite(quantity) && quantity > 0 ? quantity : 0;
}

/**
 * Trim separator characters around a label.
 *
 * @param {string} label - Label to clean.
 * @returns {string} Trimmed label.
 */
export function trimLabel(label) {
  return String(label ?? "").replace(/^-+|-+$/g, "");
}

/**
 * Collapse whitespace runs at the edges of a note.
 *
 * @param {string} note - Note to tidy.
 * @returns {string} Tidied note.
 */
export function tidyNote(note) {
  return String(note ?? "").replace(/^\s+|\s+$/g, "");
}
