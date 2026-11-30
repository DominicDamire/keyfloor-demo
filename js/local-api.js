// @ts-check
// Offline backend of api.js: the core's /api/market/v1 paths run on the local engine
// (rules/*.js inside store.commit) and answer the same JSON the core does. Each slice adds
// its paths in its own section. A rules `throw new Error(text)` becomes a 422 with that text.
import * as store from "./store.js";
import { bal } from "./ledger.js";
import { login, personas } from "./sim.js";
import { buy, buyError } from "./rules/orders.js";
import { history, wallet } from "./rules/wallet.js";

/** A refusal: `message` is the KeyFloor text to show as is. */
export class ApiError extends Error {
  /** @param {number} status @param {string} message @param {string} [code] */
  constructor(status, message, code = "") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/** Same fields as the core's order_out: + escrow_usd, token_last8. @param {any} s @param {any} o */
const orderOut = (s, o) => ({
  ...o,
  escrow_usd: bal(s, "escrow:" + o.id),
  token_last8: String(o.token ?? "").slice(-8),
});

/** @param {any} s */
const me = (s) =>
  s.persona === "admin_ops"
    ? { user_id: "admin_ops" }
    : s.users.find((/** @type {any} */ u) => u.user_id === s.persona);

/** "METHOD /path" → (state, body, query, match) → reply. Writes run inside store.commit.
 * @type {[string, RegExp, boolean, (s:any, b:any, q:URLSearchParams, m:string[]) => any][]} */
const ROUTES = [
  // ---- slice 1: login, me, P2P list, buy, wallet card ----
  ["POST", /^\/login$/, true, (s, b) => {
    login(s, b.user_id);
    return { session: "local", user: me(s) };
  }],
  ["GET", /^\/personas$/, false, (s) => personas(s)],
  ["GET", /^\/me$/, false, me],
  ["GET", /^\/users$/, false, (s) => s.users],
  // ponytail: local answers the raw rows (screens filter with listAds); the core only live ads
  ["GET", /^\/sell_ads$/, false, (s) => s.sell_ads],
  ["GET", /^\/wallet$/, false, (s) => wallet(s, s.persona)],
  ["GET", /^\/history$/, false, (s) => history(s, s.persona)],
  ["GET", /^\/buy_error$/, false, (s, _b, q) => {
    const ad = s.sell_ads.find((/** @type {any} */ a) => a.id === Number(q.get("ad_id")));
    return {
      error: ad ? buyError(s, s.persona, ad, Number(q.get("v")), false) : "Объявление не найдено",
    };
  }],
  ["POST", /^\/buy$/, true, (s, b) => {
    const o = buy(s, s.persona, b.ad_id, b.v);
    return { ...orderOut(s, o), token: o.token };
  }],
  // ponytail: local has no auth wall, so every order (the core: the caller's only)
  ["GET", /^\/orders$/, false, (s) => s.orders.map((/** @type {any} */ o) => orderOut(s, o))],
  ["GET", /^\/orders\/([^/]+)$/, false, (s, _b, _q, m) => {
    const o = s.orders.find((/** @type {any} */ x) => x.id === decodeURIComponent(m[1]));
    if (!o) throw Object.assign(new Error("not_found"), { status: 404 });
    return {
      ...orderOut(s, o),
      usage: s.usage.filter((/** @type {any} */ u) => u.order_id === o.id),
    };
  }],
  // ---- profile reads (raw rows; the screen filters by persona) ----
  ["GET", /^\/tenders$/, false, (s) => s.tenders],
  ["GET", /^\/notifications$/, false, (s) => s.notifications],
];

/**
 * @param {string} method @param {string} path @param {any} [body]
 * @returns {Promise<any>}
 */
export function localCall(method, path, body) {
  const [p, qs] = path.split("?");
  const q = new URLSearchParams(qs ?? "");
  for (const [m, re, write, fn] of ROUTES) {
    const hit = m === method && p.match(re);
    if (!hit) continue;
    try {
      // a write works on a copy inside commit: a refusal leaves state untouched
      return Promise.resolve(structuredClone(
        write ? store.commit((s) => fn(s, body, q, hit)) : fn(store.get(), body, q, hit),
      ));
    } catch (e) {
      const err = /** @type {any} */ (e);
      return Promise.reject(new ApiError(err.status ?? 422, err.message));
    }
  }
  return Promise.reject(new ApiError(404, "not_found"));
}
