// @ts-check
// SEED §d buy ads ad:1–4 (objects only). frozen_usd is read back from the opening ledger
// (seed/ledger.js freezes ad:1, ad:2 and ad:4) so the objects can never disagree with it.
import { msk } from "../fmt.js?v=061c0ce";

const $ = (/** @type {number} */ usd) => Math.round(usd * 1e6);

/** [id, buyer, model, max %, volume, min, remaining, status, created MSK | null, orders] */
/** @type {[number, string, string, number, number, number, number, string, string|null, string[]][]} */
const ADS = [
  [1, "tim_white", "deepseek-v4-pro", 70, 500, 50, 500, "active", "2026-11-28 09:00", []],
  [2, "kostya_t", "claude-haiku-5.5", 68, 1000, 50, 1000, "active", "2026-11-28 09:30", []],
  // CONTRACT GAP: SEED gives no created_at for ad:3
  [3, "svetlana", "qwen3.8-27b", 65, 200, 20, 200, "paused", null, []],
  [4, "kostya_t", "gemini-3-flash", 70, 300, 50, 0, "filled", "2026-11-29 09:00", ["KP-24063"]],
];

/** @param {any} s */
export function seed(s) {
  for (const [id, name, model, pct, vol, min, rest, status, at, orders] of ADS) {
    const ref = "ad:" + id;
    s.buy_ads.push({
      id,
      user_id: s.users.find((/** @type {any} */ u) => u.username === name).user_id,
      model,
      max_pct: pct,
      volume_usd: $(vol),
      min_order_usd: $(min),
      remaining_usd: $(rest),
      frozen_usd: s.ledger.filter((/** @type {any} */ r) =>
        r.ref === ref && r.account.endsWith(":frozen")
      ).reduce((/** @type {number} */ x, /** @type {any} */ r) => x + r.amount_usd, 0),
      status,
      order_ids: orders,
      created_at: at && msk(at),
      cancelled: false,
    });
  }
}
