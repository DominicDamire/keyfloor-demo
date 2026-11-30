// @ts-check
// State: load/save/reset in localStorage `keyfloor.sim`, commit/subscribe, ids, notifications.
// The «Lite · Pro» view is a device setting in its own key `keyfloor.lite_pro`: a reset or a
// reseed of the sim keeps it.
import { buildSeed } from "./seed/index.js";

export const KEY = "keyfloor.sim";
export const LP_KEY = "keyfloor.lite_pro";
export const DATA_VERSION = 1;
export const RESEED_NOTICE = "Данные обновлены до новой версии";

/** @typedef {{getItem(k:string):string|null, setItem(k:string,v:string):void}} Storage */

/** Next id for a seq key (order, tender, txn, …); seq holds the next free value. @param {any} s @param {string} key */
export function nextId(s, key) {
  const n = s.seq[key] ?? 1;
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
    if (
      s && s.data_version === DATA_VERSION && Array.isArray(s.ledger) &&
      typeof s.now === "string"
    ) return { state: s, reseeded: false };
  } catch { /* corrupt: reseed below */ }
  const state = buildSeed();
  save(state, storage);
  return { state, reseeded: true };
}

/** @param {any} state @param {Storage} storage */
export function save(state, storage) {
  try {
    storage.setItem(KEY, JSON.stringify(state));
  } catch { /* storage full or blocked: state lives in memory only */ }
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
