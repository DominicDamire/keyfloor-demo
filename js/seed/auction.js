// @ts-check
// SEED §d lots (objects only; their lock/freeze rows are in seed/ledger.js). Locks follow the
// 01a call: D = 20% of V × start% (lot:1 $300, lot:2 $36). Bid times SEED does not give are null.
import { msk } from "../fmt.js?v=b08917e";
import { D } from "../rules/core.js?v=b08917e";

const $ = (/** @type {number} */ usd) => Math.round(usd * 1e6);

/** [id, seller, model, V $, start %, hours, created MSK|null, ends MSK, status, order, bids] */
const LOTS = [
  [
    "lot:1",
    "TokenForge",
    "claude-opus-5.5",
    2500,
    60,
    24,
    "2026-11-28 15:45:40",
    "2026-11-29 15:45:40",
    "open",
    null,
    [
      ["ruslan.io", 63, "leading", "2026-11-29 15:40"],
      ["artem_v", 61, "outbid", null],
    ],
  ],
  [
    "lot:2",
    "orbita_ai",
    "claude-fable-5.2",
    300,
    60,
    24,
    "2026-11-29 15:30",
    "2026-11-30 15:30",
    "open",
    null,
    [],
  ],
  [
    "lot:3",
    "NeuralVault",
    "gpt-6.1-terra",
    200,
    60,
    24,
    "2026-11-28 11:00",
    "2026-11-29 11:00",
    "won",
    "KP-24086",
    [
      ["oleg_dev7", 62, "won", "2026-11-28 20:00"],
      ["mikhail", 60, "outbid", null],
    ],
  ],
  [
    "lot:4",
    "dev_sasha",
    "gemini-3.1-pro",
    150,
    65,
    null,
    null,
    "2026-11-28 15:00",
    "no_bids",
    null,
    [],
  ],
];

/** @param {any} s */
export function seed(s) {
  const id = (/** @type {string} */ name) =>
    s.users.find((/** @type {any} */ u) => u.username === name).user_id;
  let bidId = 1;
  for (const [lid, seller, model, v, start, hours, created, ends, status, order, bids] of LOTS) {
    const uid = id(/** @type {string} */ (seller));
    const prov = s.models.find((/** @type {any} */ m) => m.id === model).provider;
    const key = s.seller_keys.find((/** @type {any} */ k) =>
      k.user_id === uid && k.provider === prov
    );
    const lead = /** @type {any[]} */ (bids).find((b) => b[2] === "leading");
    const l = {
      id: lid,
      user_id: uid,
      seller_key_id: key?.id ?? null,
      model,
      volume_usd: $(/** @type {number} */ (v)),
      term_days: 30,
      start_pct: start,
      hours,
      deposit_usd: D(s.settings, $(/** @type {number} */ (v)), /** @type {number} */ (start)),
      ends_at: msk(/** @type {string} */ (ends)),
      bids: /** @type {any[]} */ (bids).map(([who, pct, st, at]) => ({
        id: bidId++,
        user_id: id(who),
        pct,
        status: st,
        created_at: at ? msk(at) : null,
      })),
      frozen_usd: lead ? $(/** @type {number} */ (v) * lead[1] / 100) : 0,
      status,
      order_id: order,
      created_at: created ? msk(/** @type {string} */ (created)) : null,
      cancelled: false,
    };
    s.lots.push(l);
    if (status === "open") s.schedule.push({ at: l.ends_at, kind: "lot_end", ref: lid });
  }
  s.seq.bid = bidId;
}
