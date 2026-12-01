// @ts-check
// P2P orders: list sell ads, buy a package (purchase + deposit_lock), charge (net/fee split),
// close when used up, expire at package_days with a refund, schedule release / deposit_release.
import { bal, move, post } from "../ledger.js?v=b08917e";
import { money } from "../fmt.js?v=b08917e";
import { nextId, notify } from "../store.js?v=b08917e";
import { D, DAY, holdDays, quote } from "./core.js?v=b08917e";
import { tokenFor } from "./gateway.js?v=b08917e";

/** Shop name as buyers see it. @param {any} u */
export const shopName = (u) => u.shop_name || u.username;

/** "$10", "$2 000", "$12.80": whole dollars drop the cents. @param {number} m */
export const usd = (m) => money(m).replace(/\.00$/, "");

/** @param {any} s @param {number} id */
const userOf = (s, id) => s.users.find((/** @type {any} */ u) => u.user_id === id);

/** Live sell ads shown in Купить: on, seller not banned, best % first. @param {any} s */
export function listAds(s) {
  return s.sell_ads.filter((/** @type {any} */ a) => a.on && !userOf(s, a.user_id).banned)
    .sort((/** @type {any} */ a, /** @type {any} */ b) => a.pct - b.pct);
}

/** Orders now running on a key. @param {any} s @param {number} key_id */
export const keyLoad = (s, key_id) =>
  s.orders.filter((/** @type {any} */ o) => o.seller_key_id === key_id && o.status === "active")
    .length;

/** The ad's key if it has room, else another live key of that seller and provider. @param {any} s @param {any} ad */
export function pickKey(s, ad) {
  const own = s.seller_keys.find((/** @type {any} */ k) => k.id === ad.seller_key_id);
  const live = (/** @type {any} */ k) =>
    k.status === "active" && k.checked_at && keyLoad(s, k.id) < s.settings.max_orders_per_key;
  if (own && live(own)) return own;
  return s.seller_keys.find((/** @type {any} */ k) =>
    k.user_id === ad.user_id && k.provider === own?.provider && live(k)
  ) ?? null;
}

/**
 * Why this buy cannot go through, or null. `pay` adds the checks only payment reveals
 * (seller went offline). @param {any} s @param {number} buyer_id @param {any} ad @param {number} v
 * @param {boolean} [pay]
 */
export function buyError(s, buyer_id, ad, v, pay = true) {
  const seller = userOf(s, ad.user_id), buyer = userOf(s, buyer_id), name = shopName(seller);
  if (!s.settings.market_open) return "Рынок закрыт";
  if (buyer?.banned) return "Аккаунт заблокирован";
  if (buyer_id === ad.user_id || (buyer_id === 1 && ad.user_id === 2)) {
    return "Ваш магазин: купить у себя нельзя";
  }
  if (!ad.on || seller.banned) return "Объявление снято";
  if (!Number.isInteger(v) || v <= 0) return "Введите сумму пакета";
  if (v < ad.min_usd) return `Минимум за заказ у ${name} — ${usd(ad.min_usd)}`;
  if (v > ad.max_usd) return `Максимум за заказ у ${name} — ${usd(ad.max_usd)}`;
  if (v > ad.volume_usd) return `Остаток объявления — ${usd(ad.volume_usd)}`;
  const gap = quote(v, ad.pct) - bal(s, `user:${buyer_id}:available`);
  if (gap > 0) return `Не хватает ${money(gap)}: пополните баланс или уменьшите пакет`;
  if (!pay) return null;
  if (!seller.online) return `${name} ушёл офлайн. Оплата не прошла, деньги не списаны.`;
  if (bal(s, `user:${ad.user_id}:available`) < D(s.settings, v, ad.pct)) {
    return `У ${name} не хватает средств на залог. Деньги не списаны.`;
  }
  if (!pickKey(s, ad)) return `У ${name} нет свободного ключа. Деньги не списаны.`;
  return null;
}

/** Buy package `v` (μ$) from sell ad `ad_id`. Throws the buyError text. @param {any} s
 * @param {number} buyer_id @param {number} ad_id @param {number} v */
export function buy(s, buyer_id, ad_id, v) {
  const ad = s.sell_ads.find((/** @type {any} */ a) => a.id === ad_id);
  const err = ad ? buyError(s, buyer_id, ad, v) : "Объявление не найдено";
  if (err) throw new Error(err);
  const id = "KP-" + nextId(s, "order");
  const paid = quote(v, ad.pct), d = D(s.settings, v, ad.pct), S = ad.user_id;
  move(s, "purchase", `user:${buyer_id}:available`, "escrow:" + id, paid, {
    order_id: id,
    memo: "оплата заказа",
  });
  move(s, "deposit_lock", `user:${S}:available`, `user:${S}:deposit`, d, {
    order_id: id,
    memo: "залог",
  });
  ad.volume_usd -= v;
  const o = openOrder(s, {
    id,
    buyer_id,
    seller_id: S,
    seller_key_id: /** @type {any} */ (pickKey(s, ad)).id,
    models: [...ad.models],
    price_pct: ad.pct,
    package_usd: v,
    paid_usd: paid,
    fee_pct: s.settings.fee_pct,
    fee_payer: s.settings.fee_payer,
    deposit_usd: d,
    source: "p2p_sell",
    ref: null,
  });
  const href = `#/order?id=${id}`;
  notify(s, buyer_id, `Заказ ${id} оплачен: ${money(paid)} в эскроу · Открыть заказ`, href);
  notify(s, S, `Новый заказ ${id} · пакет ${usd(v)} · Открыть заказ`, href);
  return o;
}

/**
 * Push a new active order (money already posted by the caller) and schedule its expiry.
 * Shared by buy() and the auction win (slice 05). `days` = package life, default package_days.
 * @param {any} s @param {any} f {id, buyer_id, seller_id, seller_key_id, models, price_pct,
 * package_usd, paid_usd, fee_pct, fee_payer, deposit_usd, source, ref} @param {number} [days]
 */
export function openOrder(s, f, days = s.settings.package_days) {
  const o = {
    ...f,
    used_usd: 0,
    charged_usd: 0,
    status: "active",
    token: tokenFor(f.id),
    token_revoked: false,
    created_at: s.now,
    token_at: s.now,
    first_use_at: null,
    last_charge_at: null,
    expires_at: new Date(Date.parse(s.now) + days * DAY).toISOString(),
    closed_at: null,
  };
  s.orders.push(o);
  s.schedule.push({ at: o.expires_at, kind: "expire", ref: f.id });
  return o;
}

/**
 * Charge `used` (μ$ at list) on an order: escrow → seller pending (net) + platform:fee
 * (order's fee_pct), release after the seller's hold. Using up the package closes the order and
 * takes the whole escrow rest. Returns the charge txn. @param {any} s @param {any} o @param {number} used
 */
export function charge(s, o, used) {
  const last = o.used_usd + used >= o.package_usd;
  const esc = bal(s, "escrow:" + o.id);
  const amt = last ? esc : Math.min(esc, Math.round(used * o.price_pct / 100));
  const fee = Math.round(amt * o.fee_pct / 100);
  const S = o.seller_id;
  const txn = post(s, "charge", [["escrow:" + o.id, -amt], [`user:${S}:pending`, amt - fee], [
    "platform:fee",
    fee,
  ]], { order_id: o.id, memo: "списание" });
  const days = holdDays(s, userOf(s, S));
  s.schedule.push({
    at: new Date(Date.parse(s.now) + days * DAY).toISOString(),
    kind: "release",
    ref: txn,
  });
  o.used_usd = Math.min(o.package_usd, o.used_usd + used);
  o.charged_usd += amt;
  o.last_charge_at = s.now;
  o.first_use_at ??= s.now;
  if (last) close(s, o, "closed");
  return txn;
}

/** The deposit_lock txns behind an order (a won lot's lock was posted under the lot ref). @param {any} s @param {any} o */
function lockTxns(s, o) {
  const acc = `user:${o.seller_id}:deposit`;
  return [
    ...new Set(
      s.ledger.filter((/** @type {any} */ r) =>
        r.kind === "deposit_lock" && r.account === acc && r.amount_usd > 0 &&
        (r.order_id === o.id ||
          (o.source === "auction" && r.order_id === null && r.ref === o.ref))
      ).map((/** @type {any} */ r) => r.txn_id),
    ),
  ];
}

/** Close (used up) or expire: refund the escrow rest, revoke the token, release the lock
 * deposit_hold_days later. @param {any} s @param {any} o @param {"closed"|"expired"} status */
export function close(s, o, status) {
  const rest = bal(s, "escrow:" + o.id);
  if (rest > 0) {
    move(s, "refund", "escrow:" + o.id, `user:${o.buyer_id}:available`, rest, {
      order_id: o.id,
      memo: "возврат остатка",
    });
  }
  o.status = status;
  o.closed_at = s.now;
  o.token_revoked = true;
  const at = new Date(Date.parse(s.now) + s.settings.deposit_hold_days * DAY).toISOString();
  for (const txn of lockTxns(s, o)) s.schedule.push({ at, kind: "deposit_release", ref: txn });
  const href = `#/order?id=${o.id}`;
  const text = status === "closed"
    ? `Заказ ${o.id} использован полностью, токен отозван`
    : `Заказ ${o.id} истёк, возврат ${money(rest)}`;
  notify(s, o.buyer_id, text, href);
  notify(s, o.seller_id, text, href);
}

/** @param {any} s @param {number} _from @param {number} _to @param {any} ev */
export function onAdvance(s, _from, _to, ev) {
  if (ev?.kind !== "expire") return;
  const o = s.orders.find((/** @type {any} */ x) => x.id === ev.ref);
  if (o?.status === "active") close(s, o, "expired");
}

export { lockTxns }; // slice 06: kill key compensates the order lock
