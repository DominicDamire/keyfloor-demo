// @ts-check
// SEED §d tenders tender:1–5 (objects only). Frozen budgets and bid locks are read back from
// the opening ledger so the objects can never disagree with it.
import { msk } from "../fmt.js?v=061c0ce";
import { D, quote } from "../rules/core.js?v=061c0ce";
import { nextId } from "../store.js?v=061c0ce";

const $ = (/** @type {number} */ usd) => Math.round(usd * 1e6);
const H = 3600e3;

/** [id, company, model, V, max%, created MSK|null, bids until MSK, status, closed MSK|null, bids] */
/** bid: [seller, key last4, %, v, created MSK|null, status, order_id|null] */
/** @type {[number, string, string, number, number, string|null, string, string, string|null, [string, string, number, number, string|null, string, string|null][]][]} */
const TENDERS = [
  [1, "kostya_t", "gpt-6.2-astra", 1000, 70, "2026-11-28 12:00", "2026-12-01 18:00", "open", null, [
    ["NeuralVault", "T4c8", 66, 600, "2026-11-28 14:00", "active", null],
    ["sigma_compute", "Wm4c", 68, 400, "2026-11-28 16:00", "active", null],
  ]],
  [
    2,
    "nikita_93",
    "llama-4-maverick",
    300,
    60,
    "2026-11-29 09:00",
    "2026-11-30 12:00",
    "open",
    null,
    [],
  ],
  [
    3,
    "tim_white",
    "gemini-3.1-pro",
    200,
    72,
    "2026-11-27 12:00",
    "2026-11-29 12:00",
    "picking",
    null,
    [
      ["dev_sasha", "Rt8v", 70, 200, "2026-11-28 10:00", "active", null],
    ],
  ],
  [
    4,
    "kostya_t",
    "claude-sonnet-5.5",
    500,
    70,
    "2026-11-27 18:00",
    "2026-11-28 18:00",
    "closed",
    "2026-11-29 10:00",
    [
      ["TokenForge", "Lk2w", 70, 500, "2026-11-28 12:00", "picked", "KP-24080"],
    ],
  ],
  // CONTRACT GAP: SEED gives no created_at for tender:5 or aleksey.k's bid (left out of the ledger).
  [
    5,
    "artem_v",
    "gemini-3-flash",
    150,
    75,
    null,
    "2026-11-27 12:00",
    "expired",
    "2026-11-28 12:00",
    [
      ["aleksey.k", "Rt8v", 74, 150, null, "released", null],
    ],
  ],
];

/** @param {any} s */
export function seed(s) {
  const uid = (/** @type {string} */ name) =>
    s.users.find((/** @type {any} */ u) => u.username === name).user_id;
  for (const [id, company, model, v, max, created, until, status, closed, bids] of TENDERS) {
    const ref = `tender:${id}`;
    const frozen = s.ledger.filter((/** @type {any} */ r) =>
      r.ref === ref && r.account.endsWith(":frozen")
    ).reduce((/** @type {number} */ x, /** @type {any} */ r) => x + r.amount_usd, 0);
    const bids_until = msk(until);
    const pick_until = new Date(Date.parse(bids_until) + s.settings.tender_pick_hours * H)
      .toISOString();
    s.tenders.push({
      id,
      user_id: uid(company),
      model,
      volume_usd: $(v),
      max_pct: max,
      term_days: 30,
      bids_until,
      pick_until,
      budget_usd: quote($(v), max),
      frozen_usd: frozen,
      status,
      bids: bids.map(([seller, last4, pct, bv, at, st, order_id]) => {
        const u = uid(seller);
        return {
          id: nextId(s, "bid"),
          user_id: u,
          seller_key_id: s.seller_keys.find((/** @type {any} */ k) =>
            k.user_id === u && k.key_last4 === last4
          ).id,
          pct,
          volume_usd: $(bv),
          deposit_usd: D(s.settings, $(bv), pct),
          status: st,
          order_id,
          created_at: at ? msk(at) : null,
        };
      }),
      created_at: created ? msk(created) : null,
      closed_at: closed ? msk(closed) : null,
      cancelled: false,
    });
    if (status === "open") s.schedule.push({ at: bids_until, kind: "tender_deadline", ref: id });
    if (status === "open" || status === "picking") {
      s.schedule.push({ at: pick_until, kind: "tender_pick_end", ref: id });
    }
    const live = status === "open" || status === "picking";
    if (frozen !== (live ? quote($(v), max) : 0)) {
      throw new Error("seed/tenders: frozen of " + ref + " disagrees with the ledger");
    }
  }
}
