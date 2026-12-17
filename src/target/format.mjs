/**
 * Format a cents amount as a display-ready money string.
 *
 * @param {number} cents - Amount in cents.
 * @param {string} [currency] - ISO currency code, defaults to USD.
 * @returns {string} Formatted amount such as "$12.34" or "12.34 EUR".
 */
export function formatMoney(cents, currency = "USD") {
  const code = currency || "USD";
  const value = (Number(cents) || 0) / 100;
  const sign = value < 0 ? "-" : "";
  const fixed = Math.abs(value).toFixed(2);
  if (code === "USD") {
    return `${sign}$${fixed}`;
  }
  return `${sign}${fixed} ${code}`;
}

/**
 * Convert a product title into a URL-friendly slug.
 *
 * @param {string} title - Title to convert.
 * @returns {string} Lowercase slug with non-alphanumeric runs collapsed to hyphens.
 */
export function slugifyTitle(title) {
  const base = String(title ?? "").trim().toLowerCase();
  const stripped = base
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return stripped
    ? stripped
    : base === ""
      ? "untitled"
      : "item";
}

/**
 * Shorten text to at most `max` characters, appending an ellipsis when cut.
 *
 * @param {string} text - Text to shorten.
 * @param {number} max - Maximum length of the result.
 * @returns {string} The truncated text.
 */
export function truncate(text, max) {
  const source = String(text ?? "");
  const limit = Number(max) || 0;
  const originalLength = source.length;
  if (limit <= 0) {
    return "";
  }
  if (source.length <= limit) {
    return source;
  }
  if (limit <= 3) {
    return source.slice(0, limit);
  }
  return `${source.slice(0, limit - 3)}...`;
}
