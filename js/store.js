// @ts-check
// State: load/save/reset in localStorage `keyfloor.sim`, commit/subscribe, ids, notifications.
// The «Lite · Pro» view is a device setting in its own key `keyfloor.lite_pro`: a reset or a
// reseed of the sim keeps it.
import { buildSeed } from "./seed/index.js?v=061c0ce";

export const KEY = "keyfloor.sim";
export const LP_KEY = "keyfloor.lite_pro";
export const DATA_VERSION = 2;
export const RESEED_NOTICE = "Данные обновлены до новой версии";
export const SAVE_NOTICE =
  "Не удалось сохранить данные: память браузера заполнена. После перезагрузки изменения пропадут.";

/** @typedef {{getItem(k:string):string|null, setItem(k:string,v:string):void}} Storage */

/** First id of the demo seed rows (js/seed/market.js) for the DEMO_KEYS tables. */
export const DEMO_ID0 = 1000;
/** Tables whose ids from DEMO_ID0 up belong to the demo seed. */
export const DEMO_KEYS = new Set([
  "ad",
  "bid",
  "dispute",
  "key",
  "lot",
  "msg",
  "sell_ad",
  "tender",
  "withdrawal",
]);

/** Next id for a seq key (order, tender, txn, …); seq holds the next free value. @param {any} s @param {string} key */
export function nextId(s, key) {
  let n = s.seq[key] ?? 1;
  // ponytail: demo block 1000-99 999 reserved; new rows jump past it (demo seed stays far below)
  if (n === DEMO_ID0 && DEMO_KEYS.has(key)) n = DEMO_ID0 * 100;
  s.seq[key] = n + 1;
  return n;
}

/** Push a «Уведомления» feed row for one user. @param {any} s @param {number} user_id @param {string} text @param {string} href */
export function notify(s, user_id, text, href) {
  s.notifications.push({
    id: nextId(s, "notif"),
    user_id,
    at: s.now,
    text,
    href,
    read: false,
  });
}

/** A system line in an order chat. @param {any} s @param {string} order_id @param {string} text */
export function systemMessage(s, order_id, text) {
  s.chats.push({
    id: nextId(s, "msg"),
    order_id,
    created_at: s.now,
    author: "system",
    text,
    original: text,
    has_image: false,
    image: null,
    masked: false,
  });
}

/**
 * Read state; a parse error, a wrong shape or a data_version mismatch reseeds.
 * @param {Storage} storage
 * @returns {{state:any, reseeded:boolean}}
 */
export function load(storage) {
  let raw = null;
  try {
    raw = storage.getItem(KEY);
  } catch { /* storage blocked: run on a fresh seed */ }
  if (raw === null) return { state: buildSeed(), reseeded: false };
  try {
    const s = JSON.parse(raw);
    if (s && s.ledger?.txns) s.ledger = unpack(s.ledger);
    if (
      s && s.data_version === DATA_VERSION && Array.isArray(s.ledger) &&
      typeof s.now === "string"
    ) return { state: s, reseeded: false };
  } catch { /* corrupt: reseed below */ }
  const state = buildSeed();
  save(state, storage);
  return { state, reseeded: true };
}

/** False after a save failed (quota full or storage blocked) until one succeeds. */
let saved = true;
export const saveFailed = () => !saved;

/** Write state (ledger packed). A failure is logged and flagged for the UI notice, never
 * silent. @param {any} state @param {Storage} storage @returns {boolean} */
export function save(state, storage) {
  try {
    storage.setItem(KEY, JSON.stringify({ ...state, ledger: pack(state.ledger) }));
    saved = true;
  } catch (e) {
    saved = false;
    console.error("keyfloor: save failed, state lives in memory only:", e);
  }
  return saved;
}

/** Ledger item keys, in row order. */
const ROW = [
  "id",
  "txn_id",
  "created_at",
  "kind",
  "account",
  "amount_usd",
  "order_id",
  "ref",
  "memo",
];

/**
 * Storage form of the ledger (lossless, ~4× smaller): repeated strings go to one table, and the
 * rows of a txn (consecutive ids, same time/kind/order/ref/memo) become one tuple
 * [txn_id, first id, ms, kind, order_id, ref, memo, [account, amount, ...]]; -1 = null.
 * ponytail: a time that is not an exact toISOString() stays a string.
 * @param {any[]} ledger @returns {any}
 */
export function pack(ledger) {
  /** @type {string[]} */
  const strs = [];
  const ix = new Map();
  const S = (/** @type {string|null} */ v) => {
    if (v === null) return -1;
    if (!ix.has(v)) ix.set(v, strs.push(v) - 1);
    return ix.get(v);
  };
  /** @type {any[][]} */
  const txns = [];
  /** @type {any} */
  let p = null;
  for (const r of ledger) {
    // a row of another shape: store the ledger as it is (still lossless, just bigger)
    if (Object.keys(r).length !== ROW.length || !ROW.every((k) => k in r)) return ledger;
    if (
      p && r.txn_id === p.txn_id && r.id === p.id + 1 && r.created_at === p.created_at &&
      r.kind === p.kind && r.order_id === p.order_id && r.ref === p.ref && r.memo === p.memo
    ) txns[txns.length - 1][7].push(S(r.account), r.amount_usd);
    else {
      const ms = Date.parse(r.created_at);
      const t = Number.isFinite(ms) && new Date(ms).toISOString() === r.created_at
        ? ms
        : r.created_at;
      txns.push([r.txn_id, r.id, t, S(r.kind), S(r.order_id), S(r.ref), S(r.memo), [
        S(r.account),
        r.amount_usd,
      ]]);
    }
    p = r;
  }
  return { strs, txns };
}

/** Inverse of pack. @param {{strs: string[], txns: any[][]}} packed */
export function unpack({ strs, txns }) {
  const S = (/** @type {number} */ i) => i < 0 ? null : strs[i];
  const out = [];
  for (const [txn_id, id, t, kind, order_id, ref, memo, legs] of txns) {
    const created_at = typeof t === "number" ? new Date(t).toISOString() : t;
    for (let j = 0; j < legs.length; j += 2) {
      out.push({
        id: id + j / 2,
        txn_id,
        created_at,
        kind: S(kind),
        account: S(legs[j]),
        amount_usd: legs[j + 1],
        order_id: S(order_id),
        ref: S(ref),
        memo: S(memo),
      });
    }
  }
  return out;
}

// ---- the live store (browser) ----
/** @type {any} */
let state = null;
/** @type {Set<(s:any)=>void>} */
const subs = new Set();
/** @type {Storage} */
let store = { getItem: () => null, setItem: () => {} };

/** «auto» | «lite» | «pro» as stored; anything else reads as auto downstream. */
let lp = "auto";

/** @param {Storage} storage */
export function init(storage) {
  store = storage;
  try {
    lp = storage.getItem(LP_KEY) ?? "auto";
  } catch { /* storage blocked: auto until a choice this session */ }
  const r = load(storage);
  state = r.state;
  return r.reseeded;
}

export const get = () => state;
export const litePro = () => lp;

/** Choose the view: saved under LP_KEY (in memory if storage is blocked), then redraw. @param {string} v */
export function setLitePro(v) {
  lp = v;
  try {
    store.setItem(LP_KEY, v);
  } catch { /* storage full or blocked: the choice lives in memory only */ }
  for (const cb of subs) cb(state);
}

/** @param {(s:any)=>void} cb */
export function subscribe(cb) {
  subs.add(cb);
  return () => subs.delete(cb);
}

/**
 * Run a mutation atomically: it works on a copy, so a throw (e.g. a refused post) leaves
 * state untouched. Then save and tell subscribers.
 * @template T
 * @param {(s:any)=>T} fn
 * @returns {T}
 */
export function commit(fn) {
  const next = structuredClone(state);
  const out = fn(next);
  state = next;
  save(state, store);
  for (const cb of subs) cb(state);
  return out;
}

export function reset() {
  state = buildSeed();
  save(state, store);
  for (const cb of subs) cb(state);
}
