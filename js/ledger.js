// @ts-check
// Double-entry ledger in integer micro-USD (PRD H item shape). Σ of every txn = 0.
import { nextId } from "./store.js?v=b08917e";

/**
 * @typedef {{id:number, txn_id:number, created_at:string, kind:string, account:string,
 *   amount_usd:number, order_id:string|null, ref:string|null, memo:string}} Item
 */

export const KINDS = [
  "topup",
  "purchase",
  "charge",
  "release",
  "refund",
  "compensation",
  "deposit_lock",
  "deposit_release",
  "withdraw_request",
  "withdraw_paid",
  "withdraw_rejected",
  "freeze",
  "unfreeze",
];

/** Balance of one account. ponytail: O(ledger) scan, add a running map if the ledger grows past ~10k rows.
 * @param {any} s @param {string} account */
export function bal(s, account) {
  let x = 0;
  for (const r of s.ledger) if (r.account === account) x += r.amount_usd;
  return x;
}

/** Σ of all rows, or of the accounts starting with `prefix`. @param {any} s @param {string} [prefix] */
export function sum(s, prefix = "") {
  let x = 0;
  for (const r of s.ledger) if (r.account.startsWith(prefix)) x += r.amount_usd;
  return x;
}

/**
 * Post one transaction. Refuses non-integer amounts, an unknown kind, Σ ≠ 0, and any
 * account except `external` going negative. Nothing is written on refusal.
 * @param {any} s
 * @param {string} kind
 * @param {[string, number][]} legs  [account, signed amount]
 * @param {{order_id?:string|null, ref?:string|null, memo?:string, at?:string}} [o]
 * @returns {number} txn_id
 */
export function post(s, kind, legs, o = {}) {
  if (!KINDS.includes(kind)) throw new Error("ledger: unknown kind " + kind);
  const rows = legs.filter(([, a]) => a !== 0);
  if (!rows.length) throw new Error("ledger: empty txn");
  if (rows.some(([, a]) => !Number.isInteger(a))) {
    throw new Error("ledger: amounts must be integer micro-USD");
  }
  if (rows.reduce((x, [, a]) => x + a, 0) !== 0) {
    throw new Error("ledger: txn does not sum to 0");
  }
  /** @type {Record<string, number>} */
  const delta = {};
  for (const [acc, a] of rows) delta[acc] = (delta[acc] || 0) + a;
  for (const acc in delta) {
    if (acc !== "external" && bal(s, acc) + delta[acc] < 0) {
      throw new Error("ledger: negative balance on " + acc);
    }
  }
  const txn_id = nextId(s, "txn");
  const created_at = o.at || s.now;
  for (const [account, amount_usd] of rows) {
    s.ledger.push({
      id: nextId(s, "item"),
      txn_id,
      created_at,
      kind,
      account,
      amount_usd,
      order_id: o.order_id ?? null,
      ref: o.ref ?? null,
      memo: o.memo ?? "",
    });
  }
  return txn_id;
}

/** One-line move from → to. @param {any} s @param {string} kind @param {string} from @param {string} to
 * @param {number} amount @param {{order_id?:string|null, ref?:string|null, memo?:string, at?:string}} [o] */
export const move = (s, kind, from, to, amount, o) =>
  post(s, kind, [[from, -amount], [to, amount]], o);

/**
 * Invariants: Σ all = 0 · Σ per txn = 0 · an object's frozen_usd = Σ of its frozen rows ·
 * a closed / cancelled / expired object holds 0. Returns a list of problems ([] = ok).
 * @param {any} s
 */
export function check(s) {
  /** @type {string[]} */
  const bad = [];
  if (sum(s) !== 0) bad.push("ledger Σ = " + sum(s));
  /** @type {Map<number, number>} */
  const per = new Map();
  /** @type {Map<string, number>} */
  const frozen = new Map();
  for (const r of s.ledger) {
    per.set(r.txn_id, (per.get(r.txn_id) || 0) + r.amount_usd);
    if (r.ref && r.account.endsWith(":frozen")) {
      frozen.set(r.ref, (frozen.get(r.ref) || 0) + r.amount_usd);
    }
  }
  for (const [t, x] of per) if (x !== 0) bad.push(`txn ${t} Σ = ${x}`);
  /** @type {[string, string][]} */
  const kinds = [["tenders", "tender"], ["lots", "lot"], ["buy_ads", "ad"]];
  for (const [key, pre] of kinds) {
    for (const o of s[key] || []) {
      const ref = `${pre}:${String(o.id).replace(pre + ":", "")}`;
      const f = frozen.get(ref) || 0;
      if (o.frozen_usd !== undefined && o.frozen_usd !== f) {
        bad.push(`${ref} frozen_usd ${o.frozen_usd} ≠ rows ${f}`);
      }
      if (
        ["closed", "cancelled", "expired", "filled", "no_bids", "won"].includes(
          o.status,
        ) && f !== 0
      ) bad.push(`${ref} is ${o.status} but holds ${f}`);
    }
  }
  return bad;
}
