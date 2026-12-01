// @ts-check
// Offline backend of api.js: the core's /api/market/v1 paths run on the local engine
// (rules/*.js inside store.commit) and answer the same JSON the core does. Each slice adds
// its paths in its own section. A rules `throw new Error(text)` becomes a 422 with that text.
import * as store from "./store.js?v=4beb2db";
import { bal } from "./ledger.js?v=4beb2db";
import { login, PERSON, personas, useCatalogRows } from "./sim.js?v=4beb2db";
import { buy, buyError } from "./rules/orders.js?v=4beb2db";
import { history, wallet } from "./rules/wallet.js?v=4beb2db";
// slice 2
import {
  customPeriod,
  monthPeriod,
  receipt,
  requestWithdrawal,
  statement,
  statementCsv,
  topup,
} from "./rules/wallet.js?v=4beb2db";
import { check } from "./rules/gateway.js?v=4beb2db";
import {
  addKey,
  cabinet,
  keyWord,
  passport,
  revokeKey,
  saveAd,
  sellerOf,
  setAdOn,
} from "./rules/seller.js?v=4beb2db";
import { openDispute, roleOf, sendMessage, view as chatView } from "./rules/disputes.js?v=4beb2db";
import { esc, NO_FREE, NO_PRICE } from "./fmt.js?v=4beb2db";
// slice 5
import {
  buyerOf,
  cancelAd,
  listBuyAds,
  pauseAd,
  postAd,
  resumeAd,
  sell as sellInto,
} from "./rules/buyads.js?v=4beb2db";
// slice 6
import {
  cancel as cancelTender,
  create as createTender,
  findTender,
  pick,
  placeBid,
  withdraw,
} from "./rules/tenders.js?v=4beb2db";
import { bid as lotBid, cancelLot, createLot, minBid, shortfall } from "./rules/auction.js?v=4beb2db";

/** The core's ref_label: «withdrawal:7» → «Вывод #7»; an unknown tag stays as it is, null stays. */
const REF_LABEL = /** @type {Record<string, string>} */ ({
  withdrawal: "Вывод",
  ad: "Объявление",
  tender: "Тендер",
});
export const refLabel = (/** @type {string|null} */ ref) => {
  const [kind, n] = (ref ?? "").split(":");
  return REF_LABEL[kind] && n ? `${REF_LABEL[kind]} #${n}` : ref;
};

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

/** The caller's feed as the core's M5 reply: newest first + the unread count (the person group
 * shares one, as the profile badge). @param {any} s */
const notes = (s) => {
  const ids = PERSON.ids.includes(s.persona) ? PERSON.ids : [s.persona];
  const items = s.notifications.filter((/** @type {any} */ n) => ids.includes(n.user_id)).reverse();
  return { items, unread: items.filter((/** @type {any} */ n) => !n.read).length };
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
  [
    "GET",
    /^\/history$/,
    false,
    (s) =>
      history(s, s.persona).map((/** @type {any} */ r) => ({ ...r, ref_label: refLabel(r.ref) })),
  ],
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
  // ponytail: local answers the raw rows (screens filter by user_id); the core the caller's only
  ["GET", /^\/withdrawals$/, false, (s) => s.withdrawals],
  ["GET", /^\/statement$/, false, (s, _b, q) => {
    const sh = q.get("shift");
    if (sh !== null && !(/^-?\d+$/.test(sh) && Number(sh) >= -120 && Number(sh) <= 0)) {
      throw new ApiError(422, "Проверьте поля"); // the core: shift is an int in -120..0
    }
    const st = statement(
      s,
      s.persona,
      sh === null
        ? customPeriod(q.get("from") ?? "", q.get("to") ?? "")
        : monthPeriod(s, Number(sh)),
    );
    st.number = `${s.persona}-${st.to.slice(0, 10).replace(/-/g, "")}`; // the core: uid-period end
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
  ["GET", /^\/notifications$/, false, notes],
  // M5: mark one / all read; only the feed's own rows (someone else's or unknown → 404)
  ["POST", /^\/notifications\/(\d+)\/read$/, true, (s, _b, _q, m) => {
    const n = notes(s).items.find((/** @type {any} */ x) => x.id === Number(m[1]));
    if (!n) throw notFound();
    s.notifications.find((/** @type {any} */ x) => x.id === n.id).read = true;
    return notes(s);
  }],
  ["POST", /^\/notifications\/read$/, true, (s) => {
    const ids = notes(s).items.map((/** @type {any} */ x) => x.id);
    for (const n of s.notifications) if (ids.includes(n.id)) n.read = true;
    return notes(s);
  }],
  // ---- slice 5: buy ads ----
  // Local only: persona 1 posts as k_orlov (buyerOf) and sells as kirill_tokens (sellerOf);
  // `mine` is the person group's (the core: the caller's own, user_id === who).
  ["GET", /^\/buy_ads$/, false, (s) => {
    const ids = PERSON.ids.includes(s.persona) ? PERSON.ids : [s.persona];
    return {
      ads: listBuyAds(s),
      mine: s.buy_ads.filter((/** @type {any} */ a) => ids.includes(a.user_id)),
    };
  }],
  ["POST", /^\/buy_ads$/, true, (s, b) => postAd(s, /** @type {number} */ (buyerOf(s)), b)],
  ["POST", /^\/buy_ads\/(\d+)\/sell$/, true, (s, b, _q, m) => {
    const { token: _, ...o } = orderOut(
      s,
      sellInto(s, sellerOf(s), Number(m[1]), b.v, b.seller_key_id),
    ); // the token goes to the buyer, not the seller (as the core)
    return { order: o };
  }],
  [
    "POST",
    /^\/buy_ads\/(\d+)\/pause$/,
    true,
    (s, _b, _q, m) => pauseAd(s, s.persona, Number(m[1])),
  ],
  [
    "POST",
    /^\/buy_ads\/(\d+)\/resume$/,
    true,
    (s, _b, _q, m) => resumeAd(s, s.persona, Number(m[1])),
  ],
  [
    "POST",
    /^\/buy_ads\/(\d+)\/cancel$/,
    true,
    (s, _b, _q, m) => cancelAd(s, s.persona, Number(m[1])),
  ],
  // ---- slice 6: tenders, auction ----
  // Local only, as on the Pages demo: the person group (1 @k_orlov + 2 kirill_tokens) acts as one
  // (sellerOf for bids and lots, asMe for its own tenders); the core: the caller only. Raw rows,
  // no visibility filter (the core: open + the caller's own; bidder ids hidden on lots).
  ["POST", /^\/tenders$/, true, (s, b) => createTender(s, /** @type {number} */ (buyerOf(s)), b)],
  ["POST", /^\/tenders\/(\d+)\/cancel$/, true, (s, _b, _q, m) => {
    const n = Number(m[1]);
    cancelTender(s, asMe(s, findTender(s, n)?.user_id), n);
    return findTender(s, n);
  }],
  [
    "POST",
    /^\/tenders\/(\d+)\/bids$/,
    true,
    (s, b, _q, m) => placeBid(s, sellerOf(s), Number(m[1]), b),
  ],
  ["POST", /^\/tenders\/(\d+)\/bids\/(\d+)\/withdraw$/, true, (s, _b, _q, m) => {
    const n = Number(m[1]), id = Number(m[2]);
    const b = findTender(s, n)?.bids.find((/** @type {any} */ x) => x.id === id);
    withdraw(s, asMe(s, b?.user_id), n, id);
    return b;
  }],
  ["POST", /^\/tenders\/(\d+)\/pick$/, true, (s, b, _q, m) => {
    const n = Number(m[1]);
    const os = pick(s, asMe(s, findTender(s, n)?.user_id), n, b.ids);
    return { orders: os.map((/** @type {any} */ o) => ({ ...orderOut(s, o), token: o.token })) };
  }],
  ["GET", /^\/lots$/, false, (s) => s.lots.map((/** @type {any} */ l) => lotOut(s, l))],
  ["POST", /^\/lots$/, true, (s, b) => lotOut(s, createLot(s, sellerOf(s), b))],
  ["POST", /^\/lots\/(\d+)\/bids$/, true, (s, b, _q, m) => {
    lotBid(s, s.persona, "lot:" + m[1], b.pct, { topup: !!b.topup });
    return lotOut(s, findLot(s, m[1]));
  }],
  ["POST", /^\/lots\/(\d+)\/cancel$/, true, (s, _b, _q, m) => {
    cancelLot(s, s.persona, "lot:" + m[1]);
    return lotOut(s, findLot(s, m[1]));
  }],
];

/** The person group owns each other's tenders and bids (as myIds); else the caller.
 * @param {any} s @param {number} [uid] */
const asMe = (s, uid) =>
  uid !== undefined && PERSON.ids.includes(s.persona) && PERSON.ids.includes(uid) ? uid : s.persona;
/** @param {any} s @param {string} n */
const findLot = (s, n) => s.lots.find((/** @type {any} */ l) => l.id === "lot:" + n);
/** Same fields as the core's lot_view: + min_bid, the caller's shortfall, bids with `mine`.
 * @param {any} s @param {any} l */
const lotOut = (s, l) => ({
  ...l,
  bids: l.bids.map((/** @type {any} */ b) => ({ ...b, mine: b.user_id === s.persona })),
  min_bid: minBid(s, l),
  shortfall: s.persona === "admin_ops" ? null : shortfall(s, s.persona, l, minBid(s, l)),
});

/** The core's 422 for a model with no official price (model_not_priced) or priced $0/$0
 * (model_free), on every market write. @param {any} s @param {any} body */
function untradable(s, body) {
  for (const id of [body?.model, ...(body?.models ?? [])].filter(Boolean)) {
    const m = s.models.find((/** @type {any} */ x) => x.id === id);
    if (m && !(m.in > 0)) {
      throw m.free
        ? new ApiError(422, NO_FREE, "model_free")
        : new ApiError(422, NO_PRICE, "model_not_priced");
    }
  }
}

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
      await loadSnap().catch(() => null); // the rules price catalog models from it
      return structuredClone(
        await (write
          ? store.commit((s) =>
            withCatalogRows(s, () => {
              untradable(s, body);
              return fn(s, body, q, hit);
            })
          )
          : fn(catalogView(store.get()), body, q, hit)),
      );
    } catch (e) {
      const err = /** @type {any} */ (e);
      throw new ApiError(err.status ?? 422, err.message, err.code);
    }
  }
  throw new ApiError(404, "not_found");
}

// --- the model catalog (GET /api/v1/catalog) from the static snapshot (tools/snapshot-catalog.py)

const SNAP = "assets/catalog/";
/** @type {Promise<any>|null} */
let snap = null;

/**
 * The core's catalog.search() on the snapshot: same filters (kind; provider = slug or the
 * lower-cased name; q in "id name provider"), same reply {total, offset, limit, items}.
 * Items carry only the fields the pickers read. Pure; covered by e2e/test_catalog.py.
 * @param {{providers: string[][], rows: any[][]}} data
 * @param {{kind?: string, provider?: string, q?: string, offset?: number, limit?: number}} p
 */
export function searchCatalog(data, { kind = "", provider = "", q = "", offset = 0, limit = 50 }) {
  const ql = q.toLowerCase();
  const sel = data.rows.filter(([id, name, pi, k]) => {
    const [slug, prov] = data.providers[pi];
    return (!kind || k === kind) &&
      (!provider || provider === slug || provider === prov.toLowerCase()) &&
      (!ql || `${id} ${name} ${prov}`.toLowerCase().includes(ql));
  });
  return {
    total: sel.length,
    offset,
    limit,
    items: sel.slice(offset, offset + limit).map(([id, name, pi, k, pin, pout, unit]) => {
      const [slug, prov, file] = data.providers[pi];
      return {
        id,
        name,
        provider: prov,
        provider_slug: slug,
        kind: k,
        price_in_micro_usd: pin,
        price_out_micro_usd: pout,
        unit,
        logo_url: SNAP + "logos/" + file,
      };
    }),
  };
}

/** @type {any} the snapshot once loaded, for the sync callers below */
let snapData = null;

/** The snapshot, fetched once (a static file, never /api), both modes. */
export const loadSnap = () =>
  snap ??= fetch(SNAP + "catalog.json").then((r) => r.json()).then((d) => snapData = d);

/** A read's view of the state: the market's models plus every catalog model. @param {any} s */
const catalogView = (s) => snapData ? { ...s, models: withCatalog(s.models, snapData) } : s;

/**
 * Run a state change (a write, a sim advance) with the catalog rows in `s.models`, so the rules
 * price, check and charge catalog models; the rows are dropped again before the state is saved.
 * @template T @param {any} s @param {() => T} fn @returns {T}
 */
export function withCatalogRows(s, fn) {
  if (snapData) s.models = withCatalog(s.models, snapData);
  try {
    return fn();
  } finally {
    s.models = s.models.filter((/** @type {any} */ m) => !m.cat); // catalog rows are not persisted
  }
}
useCatalogRows(withCatalogRows);

/** Local mode's GET /api/v1/catalog. @param {Parameters<typeof searchCatalog>[1]} p */
export async function localCatalog(p) {
  return searchCatalog(await loadSnap(), p);
}

/**
 * The market's `models` list with every catalog model added (official price from the snapshot:
 * $ per `unit`; a ":free" row has none, in = null). The market's own 18 stay as they are.
 * @param {any[]} models @param {{providers: string[][], rows: any[][]}} data
 */
export function withCatalog(models, data) {
  const have = new Set(models.map((m) => m.id));
  return [
    ...models,
    ...data.rows.filter((r) => !have.has(r[0])).map(([id, name, pi, , pin, pout, unit]) => ({
      id,
      label: name,
      provider: data.providers[pi][1],
      in: pin > 0 ? pin / 1e6 : null,
      out: pin > 0 && pout != null ? pout / 1e6 : null,
      unit,
      cat: true, // catalog-only row: priced by the official list, not an admin-set market model
      free: pin === 0 && pout === 0, // the core: model_free; a null price: model_not_priced
    })),
  ];
}
