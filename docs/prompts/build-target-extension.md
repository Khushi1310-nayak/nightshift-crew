# Tirion session D - more tech debt for the target app

Extend the demo target app under `src/target/` with more realistic modules and
tests under `test/target/`. This app intentionally keeps code-quality problems
that SonarQube flags; the night crew burns them down.

Known active SonarQube rules on this project (verified from a live analysis):
- `javascript:S3923` - identical if/else branches (BUG, MAJOR)
- `javascript:S2068` - hard-coded password (VULNERABILITY, MAJOR)
- `javascript:S8786` - super-linear regular expression (CODE_SMELL)
- `javascript:S7773` - prefer Number.parseInt over parseInt (CODE_SMELL)
- duplication is measured too, so duplicated blocks are welcome.

Add these modules (keep each 40-90 lines, realistic order-desk code, JSDoc on
exports, no comments pointing at the problems):

1. `src/target/shipping.mjs` - shipping cost by zone and weight
   - one hard-coded credential (const SHIPPING_API_KEY = "...") used in a headers object
   - one identical if/else branch pair
   - one parseInt without radix
2. `src/target/reports.mjs` - small reporting helpers
   - one identical if/else branch pair
   - one regex with nested quantifiers (super-linear, like /(\w+\s?)+$/)
3. `src/target/auth.mjs` - a tiny session/token helper
   - one hard-coded password constant used in a comparison
   - one parseInt without radix
4. `src/target/legacy-pricing.mjs` - a "legacy" copy of pricing logic
   - deliberately DUPLICATES 25+ consecutive lines from src/target/discounts.mjs
     (same logic, renamed file-level only) so the duplicated-lines metric moves
5. `src/target/legacy-cart.mjs` - a "legacy" copy of cart helpers
   - deliberately DUPLICATES 25+ consecutive lines from src/target/cart.mjs

Tests: `test/target/shipping.test.mjs`, `reports.test.mjs`, `auth.test.mjs`,
`legacy.test.mjs` - node:test + node:assert/strict, at least 3 cases each, all
passing. The legacy modules must behave like the originals they copy, and their
tests must prove it (compare against the original modules).

Constraints: plain ESM, no dependencies, do not touch existing files except by
adding new ones and updating nothing else. `npm test` must pass at the end;
run it and report the result. Edit files directly; do not ask questions.
