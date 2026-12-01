// @ts-check
// Buy ads (П2П · Продать): a buyer freezes remaining × p / 100; a seller sells into the ad and the
// order opens at the ad's % with no haggling (purchase from user:B:frozen, ref ad:<id>, + deposit_lock).
// Pause / cancel unfreeze, resume freezes again; the ad is filled when remaining = 0.
import { bal, move } from "../ledger.js?v=b08917e";
import { maskKey, money } from "../fmt.js?v=b08917e";
import { nextId, notify, systemMessage } from "../store.js?v=b08917e";
import { D, DAY, quote } from "./core.js?v=b08917e";
import { tokenFor } from "./gateway.js?v=b08917e";
import { keyLoad, usd } from "./orders.js?v=b08917e";
import { PERSON } from "../sim.js?v=b08917e";

export const ref = (/** @type {number} */ id) => "ad:" + id;
/** @param {any} s @param {number} id */
const userOf = (s, id) => s.users.find((/** @type {any} */ u) => u.user_id === id);
/** @param {any} s @param {string} id */
const modelOf = (s, id) => s.models.find((/** @type {any} */ m) => m.id === id);
/** Same person (k_orlov + kirill_tokens) or same user. @param {any} a @param {any} b */
const samePerson = (a, b) => a === b || (PERSON.ids.includes(a) && PERSON.ids.includes(b));

/** Active ads of users who are not banned, best % for the seller first. @param {any} s */
export const listBuyAds = (s) =>
  s.buy_ads.filter((/** @type {any} */ a) => a.status === "active" && !userOf(s, a.user_id)?.banned)
    .sort((/** @type {any} */ a, /** @type {any} */ b) => b.max_pct - a.max_pct);

/** The seller identity of a persona: the person group sells as its shop. @param {any} s */
export function sellerOf(s) {
  if (PERSON.ids.includes(s.persona)) return PERSON.ids.find((id) => userOf(s, id)?.is_seller);
  return userOf(s, s.persona)?.is_seller ? s.persona : null;
}

/** The buyer wallet of a persona: the person group buys as k_orlov. @param {any} s */
export const buyerOf = (s) =>
  PERSON.ids.includes(s.persona) ? PERSON.ids[0] : typeof s.persona === "number" ? s.persona : null;

/** A key can take this order: active, checked, not full. @param {any} s @param {any} k */
export const keyLive = (s, k) =>
  k.status === "active" && !!k.checked_at && keyLoad(s, k.id) < s.settings.max_orders_per_key;

/** The seller's keys of the ad model's provider (any status; the screen greys the dead ones). @param {any} s
 * @param {number} seller_id @param {any} ad */
export const sellKeys = (s, seller_id, ad) =>
  s.seller_keys.filter((/** @type {any} */ k) =>
    k.user_id === seller_id && k.provider === modelOf(s, ad.model)?.provider
  );

/** Why seller `sid` cannot sell `v` into `ad` with key `key_id`, or null. @param {any} s
 * @param {number} sid @param {any} ad @param {number} v @param {number|null} key_id */
export function sellError(s, sid, ad, v, key_id) {
  const seller = userOf(s, sid);
  if (!s.settings.market_open) return "Рынок закрыт";
  if (!seller?.is_seller) return "Продавать могут только продавцы";
  if (seller.banned) return "Аккаунт заблокирован";
  if (ad.status === "paused") return "Объявление на паузе";
  if (ad.status !== "active" || userOf(s, ad.user_id)?.banned) return "Объявление закрыто";
  if (samePerson(sid, ad.user_id)) return "Это ваше объявление";
  const keys = sellKeys(s, sid, ad);
  if (!keys.length) return `Нет ключа для ${modelOf(s, ad.model)?.label ?? ad.model}`;
  if (!Number.isInteger(v) || v <= 0) return "Введите сумму пакета";
  // ponytail: a rest under the minimum may still be sold whole, or the ad could never fill
  if (v < ad.min_order_usd && v !== ad.remaining_usd) return `Минимум ${usd(ad.min_order_usd)}`;
  if (v > ad.remaining_usd) return `Остаток объявления — ${usd(ad.remaining_usd)}`;
  const k = keys.find((/** @type {any} */ x) => x.id === key_id);
  if (!k) return "Выберите ключ";
  if (!keyLive(s, k)) return `Ключ ${maskKey(k.key_last4)} сейчас не принимает заказы`;
  const gap = D(s.settings, v, ad.max_pct) - bal(s, `user:${sid}:available`);
  if (gap > 0) return `Не хватает ${money(gap)} на залог`;
  return null;
}

/** Sell `v` (μ$) into buy ad `ad_id` with key `key_id`. Throws the sellError text. @param {any} s
 * @param {number} sid @param {number} ad_id @param {number} v @param {number} key_id */
export function sell(s, sid, ad_id, v, key_id) {
  const ad = s.buy_ads.find((/** @type {any} */ a) => a.id === ad_id);
  const err = ad ? sellError(s, sid, ad, v, key_id) : "Объявление не найдено";
  if (err) throw new Error(err);
  const id = "KP-" + nextId(s, "order");
  const B = ad.user_id, r = ref(ad.id);
  // the last sale takes the whole frozen rest, so a filled ad always holds exactly 0
  const paid = v === ad.remaining_usd
    ? ad.frozen_usd
    : Math.min(ad.frozen_usd, quote(v, ad.max_pct));
  const d = D(s.settings, v, ad.max_pct);
  move(s, "purchase", `user:${B}:frozen`, "escrow:" + id, paid, {
    order_id: id,
    ref: r,
    memo: "оплата заказа из заморозки",
  });
  move(s, "deposit_lock", `user:${sid}:available`, `user:${sid}:deposit`, d, {
    order_id: id,
    ref: r,
    memo: "залог",
  });
  ad.remaining_usd -= v;
  ad.frozen_usd -= paid;
  ad.order_ids.push(id);
  if (ad.remaining_usd === 0) ad.status = "filled";
  const o = {
    id,
    buyer_id: B,
    seller_id: sid,
    seller_key_id: key_id,
    models: [ad.model],
    price_pct: ad.max_pct,
    package_usd: v,
    paid_usd: paid,
    used_usd: 0,
    charged_usd: 0,
    fee_pct: s.settings.fee_pct,
    fee_payer: s.settings.fee_payer,
    deposit_usd: d,
    status: "active",
    source: "p2p_buy",
    ref: r,
    token: tokenFor(id),
    token_revoked: false,
    created_at: s.now,
    token_at: s.now,
    first_use_at: null,
    last_charge_at: null,
    expires_at: new Date(Date.parse(s.now) + s.settings.package_days * DAY).toISOString(),
    closed_at: null,
  };
  s.orders.push(o);
  s.schedule.push({ at: o.expires_at, kind: "expire", ref: id });
  const href = `#/order?id=${id}`, name = userOf(s, sid).shop_name || userOf(s, sid).username;
  systemMessage(s, id, `Заказ открыт по объявлению BA-${ad.id}: пакет ${usd(v)} по ${ad.max_pct}%`);
  notify(s, B, `${name} продал ${usd(v)} по BA-${ad.id} · заказ ${id} · Открыть заказ`, href);
  notify(s, sid, `Заказ ${id} открыт: ${money(paid)} в эскроу · Открыть заказ`, href);
  if (ad.status === "filled") notify(s, B, `Объявление BA-${ad.id} исполнено`, "#/buyads");
  return o;
}

/** Why `uid` cannot post this ad, or null. @param {any} s @param {number} uid
 * @param {{model:string, max_pct:number, volume_usd:number, min_order_usd:number}} f */
export function postError(s, uid, f) {
  if (!s.settings.market_open) return "Рынок закрыт";
  if (userOf(s, uid)?.banned) return "Аккаунт заблокирован";
  if (!modelOf(s, f.model)) return "Выберите модель";
  if (!(f.max_pct >= 1 && f.max_pct <= 100)) return "Укажите % от прайса: от 1 до 100";
  if (!Number.isInteger(f.volume_usd) || f.volume_usd <= 0) return "Укажите объём";
  if (!Number.isInteger(f.min_order_usd) || f.min_order_usd <= 0) return "Укажите мин. заказ";
  if (f.min_order_usd > f.volume_usd) return "Мин. заказ больше объёма";
  const gap = quote(f.volume_usd, f.max_pct) - bal(s, `user:${uid}:available`);
  if (gap > 0) return `Не хватает ${money(gap)}`;
  return null;
}

/** Post a buy ad and freeze volume × p / 100. Throws the postError text. @param {any} s @param {number} uid
 * @param {{model:string, max_pct:number, volume_usd:number, min_order_usd:number}} f */
export function postAd(s, uid, f) {
  const err = postError(s, uid, f);
  if (err) throw new Error(err);
  const id = nextId(s, "ad");
  const frozen = quote(f.volume_usd, f.max_pct);
  move(s, "freeze", `user:${uid}:available`, `user:${uid}:frozen`, frozen, {
    ref: ref(id),
    memo: "заморозка",
  });
  const a = {
    id,
    user_id: uid,
    model: f.model,
    max_pct: f.max_pct,
    volume_usd: f.volume_usd,
    min_order_usd: f.min_order_usd,
    remaining_usd: f.volume_usd,
    frozen_usd: frozen,
    status: "active",
    order_ids: [],
    created_at: s.now,
    cancelled: false,
  };
  s.buy_ads.push(a);
  return a;
}

/** The ad, if `actor` may control it (owner's person or admin). @param {any} s @param {number|string} actor @param {number} id */
function own(s, actor, id) {
  const a = s.buy_ads.find((/** @type {any} */ x) => x.id === id);
  if (!a) throw new Error("Объявление не найдено");
  if (actor !== "admin_ops" && !samePerson(actor, a.user_id)) {
    throw new Error("Не ваше объявление");
  }
  if (["filled", "cancelled"].includes(a.status)) throw new Error("Уже закрыт");
  return a;
}

/** @param {any} s @param {any} a */
function unfreeze(s, a) {
  if (a.frozen_usd > 0) {
    move(s, "unfreeze", `user:${a.user_id}:frozen`, `user:${a.user_id}:available`, a.frozen_usd, {
      ref: ref(a.id),
      memo: "разморозка",
    });
  }
  a.frozen_usd = 0;
}

/** Pause: unfreeze the rest; the ad hides from Продать. @param {any} s @param {number|string} actor @param {number} id */
export function pauseAd(s, actor, id) {
  const a = own(s, actor, id);
  if (a.status !== "active") throw new Error("Объявление уже на паузе");
  unfreeze(s, a);
  a.status = "paused";
  return a;
}

/** Resume: freeze remaining × p / 100 again. @param {any} s @param {number|string} actor @param {number} id */
export function resumeAd(s, actor, id) {
  const a = own(s, actor, id);
  if (a.status !== "paused") throw new Error("Объявление уже активно");
  if (!s.settings.market_open) throw new Error("Рынок закрыт");
  const need = quote(a.remaining_usd, a.max_pct);
  const gap = need - bal(s, `user:${a.user_id}:available`);
  if (gap > 0) throw new Error(`Не хватает ${money(gap)}`);
  move(s, "freeze", `user:${a.user_id}:available`, `user:${a.user_id}:frozen`, need, {
    ref: ref(a.id),
    memo: "заморозка",
  });
  a.frozen_usd = need;
  a.status = "active";
  return a;
}

/** Cancel: unfreeze the rest; open orders live on. Admin may cancel any ad. @param {any} s
 * @param {number|string} actor @param {number} id */
export function cancelAd(s, actor, id) {
  const a = own(s, actor, id);
  unfreeze(s, a);
  a.status = "cancelled";
  a.cancelled = true;
  return a;
}
