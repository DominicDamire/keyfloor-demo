// @ts-check
// Offline backend of api.js: the core's /api/market/v1 paths run on the local engine
// (rules/*.js inside store.commit) and answer the same JSON the core does. Each slice adds
// its paths in its own section. A rules `throw new Error(text)` becomes a 422 with that text.
import * as store from "./store.js";
import { bal } from "./ledger.js";
import { login, PERSON, personas } from "./sim.js";
import { buy, buyError } from "./rules/orders.js";
import { history, wallet } from "./rules/wallet.js";
// slice 2
import {
  customPeriod,
  receipt,
  requestWithdrawal,
  statement,
  statementCsv,
  topup,
} from "./rules/wallet.js";
import { check } from "./rules/gateway.js";
import {
  addKey,
  cabinet,
  keyWord,
  passport,
  revokeKey,
  saveAd,
  sellerOf,
  setAdOn,
} from "./rules/seller.js";
import { openDispute, roleOf, sendMessage, view as chatView } from "./rules/disputes.js";
import { esc } from "./fmt.js";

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

/** Same fields as the core's key_out: + word. @param {any} k */
const keyOut = (k) => ({ ...k, word: keyWord(k) });
const notFound = () => Object.assign(new Error("not_found"), { status: 404 });

/** A chat line as the core's line_out: `original` only for admin. @param {any} m @param {string} role */
const lineOut = (m, role) => {
  const { id, created_at, author, text, html, has_image, image, masked, original } = m;
  const out = {
    id,
    created_at,
    author,
    text,
    html,
    has_image: !!has_image,
    image,
    masked: !!masked,
  };
  return role === "admin" ? { ...out, original } : out;
};

/** A dispute is visible to whoever has a role in its order. @param {any} s @param {any} d */
const seesDispute = (s, d) => {
  const o = s.orders.find((/** @type {any} */ x) => x.id === d.order_id);
  return !!o && roleOf(s, s.persona, o) !== "none";
};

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
  // ---- slice 2: Кошелёк money, statement (+CSV), receipt ----
  ["POST", /^\/topup$/, true, (s, b) => {
    topup(s, s.persona, b.amount);
    return wallet(s, s.persona);
  }],
  [
    "POST",
    /^\/withdrawals$/,
    true,
    (s, b) => requestWithdrawal(s, s.persona, b.amount, b.network, b.address),
  ],
  ["GET", /^\/statement$/, false, (s, _b, q) => {
    const st = statement(s, s.persona, customPeriod(q.get("from") ?? "", q.get("to") ?? ""));
    return q.get("csv") === "1" ? statementCsv(st) : st;
  }],
  // ponytail: local has no auth wall, so any finished order (the core: the caller's only)
  ["GET", /^\/receipt\/([^/]+)$/, false, (s, _b, _q, m) => {
    const r = receipt(s, decodeURIComponent(m[1]));
    if (!r) {
      throw Object.assign(new Error("Квитанция только для завершённого заказа"), { status: 404 });
    }
    return r;
  }],
  // ---- slice 3: cabinet, keys, sell ads, passport ----
  // Local only: persona 1 (@k_orlov) sells as kirill_tokens via sellerOf, as on the Pages demo.
  // The core has no such mapping (the caller sells as itself), so user_id is local-only too.
  ["GET", /^\/cabinet$/, false, (s) => ({
    user_id: sellerOf(s),
    ...cabinet(s, sellerOf(s)),
    ads: s.sell_ads.filter((/** @type {any} */ a) => a.user_id === sellerOf(s)),
  })],
  ["GET", /^\/keys$/, false, (s) => cabinet(s, sellerOf(s)).keys.map(keyOut)],
  // addKey hashes first (async), then commits itself: a refusal keeps its validator_rejects row
  ["POST", /^\/keys$/, false, async (s, b) => {
    const r = await addKey(store.commit, sellerOf(s), b.key, b);
    if (r.status !== 201) throw new ApiError(r.status, r.message, r.error);
    return { message: r.message, key: keyOut({ ...r.key, load: 0 }) };
  }],
  [
    "POST",
    /^\/keys\/(\d+)\/revoke$/,
    true,
    (s, b, _q, m) => keyOut({ ...revokeKey(s, sellerOf(s), Number(m[1]), !!b?.sure), load: 0 }),
  ],
  ["POST", /^\/sell_ads$/, true, (s, b) => saveAd(s, sellerOf(s), { ...b, id: undefined })],
  [
    "PATCH",
    /^\/sell_ads\/(\d+)$/,
    true,
    (s, b, _q, m) => saveAd(s, sellerOf(s), { ...b, id: Number(m[1]) }),
  ],
  [
    "POST",
    /^\/sell_ads\/(\d+)\/on$/,
    true,
    (s, b, _q, m) => setAdOn(s, sellerOf(s), Number(m[1]), b.on),
  ],
  // the check is counted before the lookup (gateway.js check): its own commit, then the refusal
  ["POST", /^\/passport$/, false, (s, b) => {
    const me = s.persona;
    const r = store.commit((st) => check(st, b.token, me));
    if (r.status !== 200) throw new ApiError(r.status, r.body.error);
    const ids = PERSON.ids.includes(me) ? PERSON.ids : [me];
    return { ...r.body, passport: passport(store.get(), b.token, r.body.result, ids) };
  }],
  // ---- profile reads (raw rows; the screen filters by persona) ----
  ["GET", /^\/tenders$/, false, (s) => s.tenders],
  // ---- slice 4: order chat, disputes, notifications ----
  ["GET", /^\/orders\/([^/]+)\/chat$/, false, (s, _b, _q, m) => {
    const v = chatView(s, s.persona, decodeURIComponent(m[1]));
    if (v.role === "none") throw notFound();
    return { role: v.role, msgs: v.msgs.map((x) => lineOut(x, v.role)) };
  }],
  ["POST", /^\/orders\/([^/]+)\/chat$/, true, (s, b, _q, m) => {
    sendMessage(s, s.persona, decodeURIComponent(m[1]), b ?? {});
    const x = s.chats.at(-1);
    return lineOut({ ...x, html: esc(x.text) }, x.author);
  }],
  [
    "POST",
    /^\/orders\/([^/]+)\/dispute$/,
    true,
    (s, b, _q, m) => openDispute(s, s.persona, decodeURIComponent(m[1]), b?.note ?? ""),
  ],
  ["GET", /^\/disputes$/, false, (s, _b, q) => {
    const st = q.get("status") ?? "open"; // the core's default
    return s.disputes.filter((/** @type {any} */ d) =>
      seesDispute(s, d) && (st === "all" || (st === "open") === (d.status === "open"))
    );
  }],
  ["GET", /^\/disputes\/(\d+)$/, false, (s, _b, _q, m) => {
    const d = s.disputes.find((/** @type {any} */ x) => x.id === Number(m[1]));
    if (!d || !seesDispute(s, d)) throw notFound();
    return d;
  }],
  // the caller's feed, newest first (the person group shares one, as the profile badge)
  ["GET", /^\/notifications$/, false, (s) => {
    const ids = PERSON.ids.includes(s.persona) ? PERSON.ids : [s.persona];
    return s.notifications.filter((/** @type {any} */ n) => ids.includes(n.user_id)).reverse();
  }],
];

/**
 * @param {string} method @param {string} path @param {any} [body]
 * @returns {Promise<any>}
 */
export async function localCall(method, path, body) {
  const [p, qs] = path.split("?");
  const q = new URLSearchParams(qs ?? "");
  for (const [m, re, write, fn] of ROUTES) {
    const hit = m === method && p.match(re);
    if (!hit) continue;
    try {
      // a write works on a copy inside commit: a refusal leaves state untouched
      return structuredClone(
        await (write ? store.commit((s) => fn(s, body, q, hit)) : fn(store.get(), body, q, hit)),
      );
    } catch (e) {
      const err = /** @type {any} */ (e);
      throw new ApiError(err.status ?? 422, err.message, err.code);
    }
  }
  throw new ApiError(404, "not_found");
}
