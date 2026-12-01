// @ts-check
// Seller: cabinet numbers, add key (trim → pz_ → sha256 duplicate → fake test call), revoke,
// sell ads (create/edit, on/off within the volume limit), key_check on advance, /check passport.
import { bal } from "../ledger.js?v=061c0ce";
import { dateTime, money } from "../fmt.js?v=061c0ce";
import { nextId } from "../store.js?v=061c0ce";
import { volumeLimit } from "./core.js?v=061c0ce";
import { keyLoad, usd } from "./orders.js?v=061c0ce";
import { refundKeyOrders } from "./disputes.js?v=061c0ce";

/** The market's shop name on the gateway: every pz_ token is issued by it. */
export const MARKET = "KeyFloor market";

const WORD = /** @type {Record<string, string>} */ ({
  active: "Активен",
  failing: "Не отвечает",
  revoked: "Отозван",
});
/** Display word: «Проверяется» while checked_at is null. @param {any} k */
export const keyWord = (k) =>
  k.status !== "revoked" && !k.checked_at ? "Проверяется" : WORD[k.status];

/** The seller id behind the persona: the person group sells as kirill_tokens. @param {any} s */
export const sellerOf = (s) => s.persona === 1 ? 2 : s.persona;

/** @param {any} s @param {number} id */
const userOf = (s, id) => s.users.find((/** @type {any} */ u) => u.user_id === id);

/** sha256 hex (crypto.subtle: browser and node). @param {string} t */
export async function sha256(t) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

/** @param {any} s @param {number} user_id @param {any} f */
function reject(s, user_id, f) {
  s.validator_rejects.push({
    id: nextId(s, "reject"),
    created_at: s.now,
    user_id,
    source: "add",
    pz_origin: null,
    duplicate_of: null,
    ...f,
  });
}

/**
 * Add a seller key in the spec order. `commit` runs a sync mutation (store.commit in the app).
 * Only fingerprint + key_last4 are stored, never the plaintext.
 * @param {(fn:(s:any)=>any)=>any} commit @param {number} user_id @param {string} raw
 * @param {{provider:string, label?:string|null}} meta
 * @returns {Promise<{status:number, error?:string, message:string, duplicate_of?:any, key?:any}>}
 */
export async function addKey(commit, user_id, raw, meta) {
  const t = String(raw ?? "").trim(); // 1
  const last4 = t.slice(-4);
  if (t.toLowerCase().startsWith("pz_")) { // 2
    return commit((s) => {
      const o = s.orders.find((/** @type {any} */ x) => x.token === t);
      reject(s, user_id, {
        reason: "pz_token",
        provider: meta.provider,
        key_last4: last4,
        pz_origin: o ? { shop_name: MARKET, order_id: o.id } : null,
      });
      return {
        status: 422,
        error: "pz_token_not_allowed",
        message: o
          ? `Ключ куплен в ${MARKET}, заказ #${o.id}`
          : "Это pz_-токен: выставлять его нельзя",
      };
    });
  }
  const fp = await sha256(t); // 3
  return commit((s) => {
    const dup = s.seller_keys.find((/** @type {any} */ k) =>
      k.fingerprint === fp && (k.user_id !== user_id || k.status !== "revoked")
    );
    if (dup) {
      const duplicate_of = {
        seller_key_id: dup.id,
        user_id: dup.user_id,
        username: userOf(s, dup.user_id).username,
      };
      reject(s, user_id, {
        reason: "duplicate",
        provider: meta.provider,
        key_last4: last4,
        duplicate_of,
      });
      return {
        status: 409,
        error: "duplicate_seller_key",
        message: "Этот ключ уже выставлен на KeyFloor",
        duplicate_of,
      };
    }
    if (t.length < 20) { // 4: fake upstream test call
      return { status: 422, error: "upstream_test_failed", message: "Провайдер не принял ключ" };
    }
    const key = { // 5
      id: nextId(s, "key"),
      user_id,
      label: meta.label?.trim() || null,
      provider: meta.provider,
      tier: null,
      rpm_limit: null,
      tpm_limit: null,
      key_last4: last4,
      fingerprint: fp,
      status: "active",
      checked_at: s.now,
      verified: true,
      created_at: s.now,
      failed_at: null,
      fail_code: null,
    };
    s.seller_keys.push(key);
    return { status: 201, message: "Проверен", key };
  });
}

/** Revoke a key and pull its ads. Live orders → throws "confirm:<n>" unless `sure`.
 * @param {any} s @param {number} user_id @param {number} key_id @param {boolean} [sure] */
export function revokeKey(s, user_id, key_id, sure = false) {
  const k = s.seller_keys.find((/** @type {any} */ x) => x.id === key_id && x.user_id === user_id);
  if (!k) throw new Error("Ключ не найден");
  const n = keyLoad(s, k.id);
  if (n && !sure) throw new Error(`confirm:${n}`);
  // ponytail: orders already running on the key keep going; refunds belong to kill-key (AdminSim)
  k.status = "revoked";
  for (const a of s.sell_ads) if (a.seller_key_id === k.id) a.on = false;
  refundKeyOrders(s, k.id); // slice 06: live orders get escrow rest + lock compensation
  return k;
}

/** Live sell-ad volume of a seller, without one ad. @param {any} s @param {number} uid @param {number|null} [skip] */
const inAds = (s, uid, skip = null) =>
  s.sell_ads.filter((/** @type {any} */ a) => a.user_id === uid && a.on && a.id !== skip)
    .reduce((/** @type {number} */ x, /** @type {any} */ a) => x + a.volume_usd, 0);

/** The limit text if `volume` on ad `id` does not fit, else null. @param {any} s @param {number} uid
 * @param {number|null} id @param {number} volume */
export function limitError(s, uid, id, volume) {
  const free = volumeLimit(s, uid) - inAds(s, uid, id);
  return volume > free
    ? `Не хватает лимита: свободно ${usd(Math.max(0, free))}, нужно ${usd(volume)}`
    : null;
}

/** @param {any} s @param {number} uid @param {number} key_id */
const ownKey = (s, uid, key_id) =>
  s.seller_keys.find((/** @type {any} */ k) =>
    k.id === key_id && k.user_id === uid && k.status !== "revoked"
  );

/**
 * Create (no id → off) or edit a sell ad. Throws the first error text.
 * @param {any} s @param {number} uid
 * @param {{id?:number, models:string[], pct:number, volume_usd:number, min_usd:number, max_usd:number, seller_key_id:number}} f
 */
export function saveAd(s, uid, f) {
  const ad = f.id == null
    ? null
    : s.sell_ads.find((/** @type {any} */ a) => a.id === f.id && a.user_id === uid);
  if (f.id != null && !ad) throw new Error("Объявление не найдено");
  if (!s.settings.market_open) throw new Error("Рынок закрыт");
  const key = ownKey(s, uid, f.seller_key_id);
  if (!key) throw new Error("Выберите свой действующий ключ");
  if (!f.models?.length) throw new Error("Выберите модели");
  if (
    f.models.some((m) =>
      s.models.find((/** @type {any} */ x) => x.id === m)?.provider !== key.provider
    )
  ) throw new Error(`Модели должны быть от провайдера ключа: ${key.provider}`);
  if (!(f.pct >= 1 && f.pct <= 100)) throw new Error("% от 1 до 100");
  if (!(Number.isInteger(f.volume_usd) && f.volume_usd > 0)) throw new Error("Введите объём");
  if (!(f.min_usd > 0)) throw new Error("Введите минимум");
  if (f.min_usd > f.max_usd) throw new Error("Минимум больше максимума");
  if (f.max_usd > f.volume_usd) throw new Error("Максимум больше объёма");
  if (ad?.on) {
    const err = limitError(s, uid, ad.id, f.volume_usd);
    if (err) throw new Error(err);
  }
  const v = {
    models: [...f.models],
    pct: f.pct,
    volume_usd: f.volume_usd,
    min_usd: f.min_usd,
    max_usd: f.max_usd,
    seller_key_id: key.id,
  };
  if (ad) return Object.assign(ad, v);
  const n = { id: nextId(s, "sell_ad"), user_id: uid, ...v, on: false };
  s.sell_ads.push(n);
  return n;
}

/** Turn an ad on (within the volume limit, with a live key) or off. @param {any} s
 * @param {number} uid @param {number} id @param {boolean} on */
export function setAdOn(s, uid, id, on) {
  const ad = s.sell_ads.find((/** @type {any} */ a) => a.id === id && a.user_id === uid);
  if (!ad) throw new Error("Объявление не найдено");
  if (on) {
    if (!s.settings.market_open) throw new Error("Рынок закрыт");
    if (!ownKey(s, uid, ad.seller_key_id)) {
      throw new Error("Ключ объявления отозван: выберите другой");
    }
    const err = limitError(s, uid, id, ad.volume_usd);
    if (err) throw new Error(err);
  }
  ad.on = on;
  return ad;
}

/** "30 ноя" (MSK) for a bucket. @param {string} iso */
const day = (iso) => dateTime(iso).split(" ").slice(0, 2).join(" ");

/** Everything the cabinet shows, from the ledger and schedule. @param {any} s @param {number} uid */
export function cabinet(s, uid) {
  const acc = (/** @type {string} */ a) => `user:${uid}:${a}`;
  const deposit = bal(s, acc("deposit"));
  // order/bid/lot locks carry an order_id or ref; the seller's own deposit has neither
  const in_orders = s.ledger.filter((/** @type {any} */ r) =>
    r.account === acc("deposit") && (r.order_id || r.ref)
  ).reduce((/** @type {number} */ x, /** @type {any} */ r) => x + r.amount_usd, 0);
  const limit = volumeLimit(s, uid);
  const ads = inAds(s, uid);
  /** @type {Map<string, number>} */
  const b = new Map();
  for (const e of s.schedule) {
    if (e.kind !== "release") continue;
    const r = s.ledger.find((/** @type {any} */ x) =>
      x.txn_id === e.ref && x.amount_usd > 0 && x.account === acc("pending")
    );
    if (r) b.set(day(e.at), (b.get(day(e.at)) ?? 0) + r.amount_usd);
  }
  const payouts = s.ledger.filter((/** @type {any} */ r) =>
    r.kind === "release" && r.account === acc("available")
  ).map((/** @type {any} */ r) => ({
    order_id: r.order_id,
    at: r.created_at,
    amount: r.amount_usd,
    package_usd: s.orders.find((/** @type {any} */ o) => o.id === r.order_id)?.package_usd ?? null,
  })).sort((/** @type {any} */ x, /** @type {any} */ y) => Date.parse(y.at) - Date.parse(x.at));
  return {
    deposit,
    in_orders,
    deposit_free: deposit - in_orders,
    limit,
    in_ads: ads,
    limit_free: Math.max(0, limit - ads),
    pending: bal(s, acc("pending")),
    buckets: [...b].map(([d, amount]) => ({ day: d, amount })),
    available: bal(s, acc("available")),
    withdrawing: bal(s, acc("withdrawing")),
    payouts,
    keys: s.seller_keys.filter((/** @type {any} */ k) => k.user_id === uid)
      .map((/** @type {any} */ k) => ({ ...k, load: keyLoad(s, k.id) })),
  };
}

/** key_check: on every advance, keys still unchecked pass the fake test and go live.
 * @param {any} s @param {number} _from @param {number} _to @param {any} ev */
export function onAdvance(s, _from, _to, ev) {
  if (ev && ev.kind !== "key_check") return;
  for (const k of s.seller_keys) {
    if (k.checked_at || k.status === "revoked") continue;
    k.checked_at = s.now;
    k.status = "active";
    k.verified = true;
  }
}

const PASS_WORD = /** @type {Record<string, string>} */ ({
  active: "Активен",
  revoked: "Отозван",
  expired: "Истёк",
});
/**
 * Display rows of a /check result. The order row comes from market data, for the parties only.
 * @param {any} s @param {string} token @param {any} r /check result @param {(number|string)[]} ids
 */
export function passport(s, token, r, ids) {
  const o = s.orders.find((/** @type {any} */ x) => x.token === String(token).trim());
  return {
    key: "pz_••••" + r.key_last8.slice(-4),
    status: PASS_WORD[r.status] ?? "Исчерпан",
    shop: MARKET,
    seller: r.shop_name,
    order: o && (ids.includes(o.buyer_id) || ids.includes(o.seller_id)) ? o.id : null,
    model: r.model,
    limit: money(r.hard_limit_usd),
    spent: money(r.spent_usd),
    remaining: money(r.remaining_usd),
    pct: r.remaining_pct + "%",
    tokens: r.start_tokens ? String(r.remaining_tokens) : "—",
    expires: dateTime(r.expires_at),
    rpm: r.rpm_limit,
  };
}
