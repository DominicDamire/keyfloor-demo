// @ts-check
// The COMPLETE opening ledger (SEED §d "How the opening ledger is built") plus the pending and
// lock releases it leaves on the schedule. Later slices add objects only, never ledger rows.
// Opening balances it must produce are asserted in tests/01a.test.js.
import { move, post } from "../ledger.js?v=4beb2db";
import { msk } from "../fmt.js?v=4beb2db";
import { D } from "../rules/core.js?v=4beb2db";

const $ = (/** @type {number} */ usd) => Math.round(usd * 1e6);
const U = (/** @type {number} */ id, /** @type {string} */ sub) => `user:${id}:${sub}`;
const DAY = 86400e3;
const plus = (/** @type {string} */ iso, /** @type {number} */ days) =>
  new Date(Date.parse(iso) + days * DAY).toISOString();

/** KP-24117 usage (Order board rows): [MSK time, model, in tokens, out tokens]. Exported for 01b. */
export const KP24117_USAGE = [
  ["14:24:02", "gpt-6.1-sol", 5200, 1200],
  ["14:28:26", "gpt-6.1-terra", 129600, 31800],
  ["14:33:41", "gpt-6.1-sol", 40000, 7500],
  ["14:40:08", "gpt-6.2-astra", 247700, 59500],
  ["14:47:52", "gpt-6.1-terra", 79300, 20900],
  ["14:55:19", "gpt-6.1-sol", 191000, 54500],
  ["15:02:33", "gpt-6.1-sol", 31500, 5800],
  ["15:18:05", "gpt-6.2-astra", 148200, 38700],
  ["15:31:47", "gpt-6.1-terra", 59100, 11300],
  ["15:42:10", "gpt-6.1-sol", 112400, 25400],
];

/** kirill_tokens orders (SEED §c): id, buyer, created, package, charged, charge at, closed? Exported for 01b. */
/** @type {[string, number, string, number, number, string, boolean][]} */
export const KIRILL = [
  ["KP-23987", 12, "2026-11-25 15:00", 200, 132, "2026-11-26 09:10", true],
  ["KP-24013", 13, "2026-11-26 09:30", 500, 330, "2026-11-27 11:40", true],
  ["KP-24049", 18, "2026-11-28 10:12", 50, 33, "2026-11-28 18:00", true],
  ["KP-24058", 17, "2026-11-28 16:05", 100, 66, "2026-11-28 21:30", true],
  ["KP-24092", 20, "2026-11-29 12:22", 50, 20.79, "2026-11-29 13:00", false],
  ["KP-24095", 15, "2026-11-29 12:55", 20, 13.20, "2026-11-29 14:40", true],
  ["KP-24101", 11, "2026-11-29 13:30", 100, 28.05, "2026-11-29 15:35", false],
  ["KP-24106", 16, "2026-11-29 13:57", 20, 13.20, "2026-11-29 15:20", true],
  ["KP-24111", 19, "2026-11-29 14:11", 50, 7.92, "2026-11-29 15:05", false],
  ["KP-24114", 14, "2026-11-29 14:18", 20, 1.98, "2026-11-29 15:40", false],
];

/** Sellers other than kirill: id, joined, opening available, opening deposit (incl. locks),
 * nets already released from history (NeuralVault KP-23455 $22.40 − 2%, TokenForge KP-23811 $70 − 2%).
 * Topup = available + deposit − those nets; pledge = deposit − live locks (SEED §d). */
/** @type {[number, string, number, number, number?][]} */
const SELLERS = [
  [3, "2025-02-03 12:00", 500, 2000, 21.952],
  [4, "2025-04-09 12:00", 500, 4000],
  [5, "2026-03-06 12:00", 100, 300],
  [6, "2024-11-18 12:00", 1000, 8500, 68.60],
  [7, "2026-06-21 12:00", 50, 250],
  [8, "2025-05-27 12:00", 500, 5200],
  [9, "2026-11-12 12:00", 50, 100],
  [10, "2026-09-02 12:00", 0, 300],
];

/** @param {any} s */
export function seedLedger(s) {
  const st = s.settings;
  /** @type {{at:string, run:(at:string)=>void}[]} */
  const ev = [];
  const at = (/** @type {string} */ t, /** @type {(at:string)=>void} */ run) =>
    ev.push({ at: t.endsWith("Z") ? t : msk(t), run });
  /** @type {Record<number, number>} seller id → live locks posted (μ$) */
  const locks = {};

  const topup = (/** @type {number} */ u, /** @type {number} */ amt) => (/** @type {string} */ t) =>
    move(s, "topup", "external", U(u, "available"), amt, { at: t, memo: "пополнение" });
  /** @param {number} seller @param {number} amt @param {string|null} order_id @param {string|null} ref @param {boolean} live */
  const lock = (seller, amt, order_id, ref, live = true) => {
    if (live) locks[seller] = (locks[seller] || 0) + amt;
    return (/** @type {string} */ t) =>
      move(s, "deposit_lock", U(seller, "available"), U(seller, "deposit"), amt, {
        at: t,
        order_id,
        ref,
        memo: "залог",
      });
  };
  /** buyer pays into escrow, from available or from frozen under `ref` */
  const purchase = (
    /** @type {number} */ b,
    /** @type {string} */ o,
    /** @type {number} */ amt,
    ref = /** @type {string|null} */ (null),
  ) =>
  (/** @type {string} */ t) =>
    move(s, "purchase", U(b, ref ? "frozen" : "available"), "escrow:" + o, amt, {
      at: t,
      order_id: o,
      ref,
      memo: "оплата заказа",
    });
  const freeze =
    (/** @type {number} */ b, /** @type {number} */ amt, /** @type {string} */ ref) =>
    (/** @type {string} */ t) =>
      move(s, "freeze", U(b, "available"), U(b, "frozen"), amt, { at: t, ref, memo: "заморозка" });
  /** escrow → seller pending (net) + platform fee; returns the txn for the release schedule */
  const charge = (
    /** @type {number} */ seller,
    /** @type {string} */ o,
    /** @type {number} */ amt,
    /** @type {string} */ t,
  ) => {
    const fee = Math.round(amt * st.fee_pct / 100);
    return post(s, "charge", [["escrow:" + o, -amt], [U(seller, "pending"), amt - fee], [
      "platform:fee",
      fee,
    ]], { at: t, order_id: o, memo: "списание" });
  };
  /** charge, then release now (history) or schedule it */
  const chargeAndHold = (
    /** @type {number} */ seller,
    /** @type {string} */ o,
    /** @type {number} */ amt,
    /** @type {string} */ t,
  ) => {
    const txn = charge(seller, o, amt, t);
    const due = plus(t, st.hold_days_trusted);
    if (Date.parse(due) <= Date.parse(s.now)) {
      const net = amt - Math.round(amt * st.fee_pct / 100);
      move(s, "release", U(seller, "pending"), U(seller, "available"), net, {
        at: due,
        order_id: o,
        memo: "выплата из холда",
      });
    } else s.schedule.push({ at: due, kind: "release", ref: txn });
  };

  // ---- k_orlov (#1) ----
  at("2026-10-15 12:00", topup(1, $(1680.90)));
  at("2026-10-21 09:45", purchase(1, "KP-23455", $(32)));
  at("2026-11-05 11:05", (t) => {
    move(s, "withdraw_request", U(1, "available"), U(1, "withdrawing"), $(90), {
      at: t,
      memo: "вывод USDT TRC20 TQ7m…9vXa",
    });
    move(s, "withdraw_paid", U(1, "withdrawing"), "external", $(90), { at: t, memo: "автовывод" });
  });
  at("2026-11-14 20:15", purchase(1, "KP-23811", $(70)));
  at("2026-11-18 12:00", (t) => chargeAndHold(6, "KP-23811", $(70), t));
  at("2026-11-20 09:45", (t) => {
    chargeAndHold(3, "KP-23455", $(22.40), t); // used $35 × 64%
    move(s, "refund", "escrow:KP-23455", U(1, "available"), $(9.60), {
      at: t,
      order_id: "KP-23455",
      memo: "возврат остатка",
    });
  });
  at(
    "2026-11-27 10:00",
    (t) =>
      move(s, "withdraw_request", U(1, "available"), U(1, "withdrawing"), $(250), {
        at: t,
        memo: "вывод USDT TON UQB4…7kF2",
      }),
  );
  at("2026-11-29 14:20", purchase(1, "KP-24117", $(12.80)));
  at("2026-11-29 14:20", lock(3, D(st, $(20), 64), "KP-24117", null));
  for (const [time, model, tin, tout] of KP24117_USAGE) {
    const m = s.models.find((/** @type {any} */ x) => x.id === model);
    const cost = Math.round(Number(tin) * m.in + Number(tout) * m.out);
    at("2026-11-29 " + time, (t) => chargeAndHold(3, "KP-24117", Math.round(cost * 64 / 100), t));
  }

  // ---- kirill_tokens (#2) ----
  at("2025-08-14 12:00", topup(2, $(1562)));
  at("2025-08-14 12:00", lock(2, $(1079.88), null, null, false)); // own pledge
  for (const [o, buyer, created, pkg, charged, chargeAt, closed] of KIRILL) {
    const paid = Math.round($(pkg) * 66 / 100);
    const d = D(st, $(pkg), 66);
    at(created, purchase(buyer, o, paid));
    const live = o !== "KP-23987";
    const due = plus(msk(chargeAt), st.deposit_hold_days);
    const past = Date.parse(due) <= Date.parse(s.now);
    const mk = lock(2, d, o, null, live);
    at(created, (t) => {
      const txn = mk(t);
      if (closed && !past) {
        s.schedule.push({ at: due, kind: "deposit_release", ref: txn });
      }
    });
    if (closed && past) {
      at(due, (t) =>
        move(s, "deposit_release", U(2, "deposit"), U(2, "available"), d, {
          at: t,
          order_id: o,
          memo: "возврат залога",
        }));
    }
    at(chargeAt, (t) => chargeAndHold(2, o, $(charged), t));
  }
  at(
    "2026-11-29 12:05",
    (t) =>
      move(s, "withdraw_request", U(2, "available"), U(2, "withdrawing"), $(600), {
        at: t,
        memo: "вывод USDT TRC20 TKr8…3nPq",
      }),
  );

  // ---- objects that lock or freeze money (times: Claude's call, see PRD open questions) ----
  // tender:1 kostya_t gpt-6.2-astra $1 000 max 70% · bids NeuralVault 66% $600, sigma 68% $400
  at("2026-11-28 12:00", freeze(11, $(700), "tender:1"));
  at("2026-11-28 14:00", lock(3, D(st, $(600), 66), null, "tender:1"));
  at("2026-11-28 16:00", lock(8, D(st, $(400), 68), null, "tender:1"));
  // tender:2 nikita_93 llama-4-maverick $300 max 60%
  at("2026-11-29 09:00", freeze(13, $(180), "tender:2"));
  // tender:3 tim_white gemini-3.1-pro $200 max 72% · bid dev_sasha 70% $200
  at("2026-11-27 12:00", freeze(12, $(144), "tender:3"));
  at("2026-11-28 10:00", lock(5, D(st, $(200), 70), null, "tender:3"));
  // tender:4 kostya_t claude-sonnet-5.5 $500 max 70% → TokenForge 70% $500 picked → KP-24080
  at("2026-11-27 18:00", freeze(11, $(350), "tender:4"));
  at("2026-11-28 12:00", lock(6, D(st, $(500), 70), "KP-24080", "tender:4"));
  at("2026-11-29 10:00", purchase(11, "KP-24080", $(350), "tender:4"));
  // buy ads: ad:1 tim_white $500 × 70% · ad:2 kostya_t $1 000 × 68% · ad:4 kostya_t $300 × 70% → KP-24063
  at("2026-11-28 09:00", freeze(12, $(350), "ad:1"));
  at("2026-11-28 09:30", freeze(11, $(680), "ad:2"));
  at("2026-11-29 09:00", freeze(11, $(210), "ad:4"));
  at("2026-11-29 09:30", purchase(11, "KP-24063", $(210), "ad:4"));
  at("2026-11-29 09:30", lock(5, D(st, $(300), 70), "KP-24063", "ad:4"));
  // lot:1 TokenForge claude-opus-5.5 $2 500 start 60% · ruslan.io leads at 63%
  at("2026-11-28 15:45:40", lock(6, D(st, $(2500), 60), null, "lot:1"));
  at("2026-11-29 15:40", freeze(15, $(1575), "lot:1"));
  // lot:2 Orbita AI claude-fable-5.2 $300 start 60%
  at("2026-11-29 15:30", lock(4, D(st, $(300), 60), null, "lot:2"));
  // lot:3 NeuralVault gpt-6.1-terra $200 start 60% → oleg_dev7 62% won → KP-24086;
  // the lock is re-set to D of the winning paid ($124 → $24.80)
  at("2026-11-28 11:00", lock(3, D(st, $(200), 60), null, "lot:3"));
  at("2026-11-28 20:00", freeze(17, $(124), "lot:3"));
  at("2026-11-29 11:00", purchase(17, "KP-24086", $(124), "lot:3"));
  at("2026-11-29 11:00", lock(3, D(st, $(200), 62) - D(st, $(200), 60), "KP-24086", "lot:3"));

  // ---- buyer topups: purchases + live freezes, so available ends at SEED §d ----
  /** @type {[number, number][]} */
  const buyers = [
    [11, 1500 + 700 + 680 + 66 + 350 + 210], // kostya_t: $1 500 left · KP-24101, tender:4, ad:4
    [12, 132 + 144 + 350], // tim_white: KP-23987 · tender:3 · ad:1
    [13, 330 + 180], // nikita_93: KP-24013 · tender:2
    [14, 13.20], // artem_v
    [15, 13.20 + 1575], // ruslan.io: KP-24095 · lot:1
    [16, 13.20], // svetlana
    [17, 66 + 124], // oleg_dev7: KP-24058 · lot:3
    [18, 33], // mikhail
    [19, 33], // denis_44
    [20, 33], // vadim_n
  ];
  for (const [u, usd] of buyers) at("2026-09-01 12:00", topup(u, $(usd)));

  // sellers join first: topup, then the own pledge (live locks are known once all are registered)
  for (const [id, joined, avail, dep, nets = 0] of SELLERS) {
    at(joined, (t) => {
      topup(id, $(avail) + $(dep) - $(nets))(t);
      lock(id, $(dep) - (locks[id] || 0), null, null, false)(t);
    });
  }
  // stable sort keeps same-minute rows in the order written above
  ev.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  for (const e of ev) e.run(e.at);
}
