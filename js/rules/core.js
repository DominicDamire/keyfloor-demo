// @ts-check
// Rules core: settings defaults, quote, D(v), volume limit, holds, badges; pending and
// deposit releases on the sim clock. Deterministic: reads only state (state.now = sim clock).
import { bal, move } from "../ledger.js?v=061c0ce";

export const DAY = 86400e3;
export const M = 1e6; // micro-USD per USD

/** Every PRD H field; money in micro-USD. Sim-only defaults: tender_min_usd, tender_pick_hours, auction_bid_step_pp. */
export const DEFAULT_SETTINGS = {
  market_open: true,
  deposit_pct: 20,
  volume_multiplier: 3,
  new_seller_volume_cap_usd: 150 * M,
  new_seller_days: 30,
  hold_days_new: 7,
  hold_days_trusted: 2,
  deposit_hold_days: 3,
  fee_pct: 2,
  fee_payer: "seller",
  auto_withdraw_max_usd: 100 * M,
  min_withdraw_usd: 10 * M,
  package_days: 30,
  max_orders_per_key: 5,
  merchant_min_orders: 300,
  merchant_min_uptime_pct: 99.5,
  merchant_max_dispute_pct: 1.5,
  tender_fee_pct: 2,
  tender_fee_payer: "seller",
  auction_fee_pct: 2,
  auction_fee_payer: "seller",
  tender_min_usd: 100 * M,
  tender_pick_hours: 24,
  auction_bid_step_pp: 1,
  auction_snipe_window_min: 1,
  auction_extend_min: 5,
  // health_check_min: board value (5 мин); a core setting in PRD H, shown in admin only (CONTRACT GAP)
  sim: { tick_in_tokens: 100000, tick_out_tokens: 25000, health_check_min: 5 },
};

/** Buyer pays V × p / 100. @param {number} v micro-USD @param {number} p % of price */
export const quote = (v, p) => Math.round(v * p / 100);

/** Seller lock = deposit_pct of what the buyer pays, everywhere (orders, bids, lots).
 * @param {any} settings @param {number} v @param {number} p */
export const D = (settings, v, p) => Math.round(quote(v, p) * settings.deposit_pct / 100);

/** @param {any} s @param {any} user */
export const isNewSeller = (s, user) =>
  Date.parse(s.now) - Date.parse(user.created_at) <
    s.settings.new_seller_days * DAY;

/** Live sell-ad volume must fit: multiplier × the whole user:S:deposit balance (SEED: kirill
 * $3 600 = 3 × $1 200, order locks included); a new seller is capped.
 * @param {any} s @param {number} uid */
export function volumeLimit(s, uid) {
  const lim = s.settings.volume_multiplier * bal(s, `user:${uid}:deposit`);
  const u = s.users.find((/** @type {any} */ x) => x.user_id === uid);
  return u && isNewSeller(s, u) ? Math.min(lim, s.settings.new_seller_volume_cap_usd) : lim;
}

/** @param {any} s @param {any} user */
export const holdDays = (s, user) =>
  isNewSeller(s, user) ? s.settings.hold_days_new : s.settings.hold_days_trusted;

/** «Мерчант»: all three of orders, uptime, dispute share. @param {any} st @param {any} user */
export function isMerchant(st, user) {
  const x = user.stats;
  if (!x || !x.deals || x.uptime_pct == null) return false;
  return x.deals >= st.merchant_min_orders &&
    x.uptime_pct >= st.merchant_min_uptime_pct &&
    x.disputes / x.deals * 100 <= st.merchant_max_dispute_pct;
}

/** Label for every create button: «Рынок закрыт» while market_open = false. @param {any} s @param {string} label */
export const ctaLabel = (s, label) => s.settings.market_open ? label : "Рынок закрыт";

/** The schedule's `ref` for release / deposit_release is the txn that put the money there. */
/** @param {any} s @param {number} txn @param {string} suffix */
function credit(s, txn, suffix) {
  return s.ledger.find((/** @type {any} */ r) =>
    r.txn_id === txn && r.amount_usd > 0 && r.account.endsWith(suffix)
  );
}

/** @param {any} s @param {number} _from @param {number} _to @param {any} ev */
export function onAdvance(s, _from, _to, ev) {
  if (ev?.kind === "release") {
    const r = credit(s, ev.ref, ":pending");
    if (r) {
      move(
        s,
        "release",
        r.account,
        r.account.replace(":pending", ":available"),
        r.amount_usd,
        { order_id: r.order_id, ref: r.ref, memo: "выплата из холда" },
      );
    }
  } else if (ev?.kind === "deposit_release") {
    const r = credit(s, ev.ref, ":deposit");
    if (r) {
      move(
        s,
        "deposit_release",
        r.account,
        r.account.replace(":deposit", ":available"),
        r.amount_usd,
        { order_id: r.order_id, ref: r.ref, memo: "возврат залога" },
      );
    }
  }
}
