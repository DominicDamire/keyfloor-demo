// @ts-check
// Auction: post a lot (deposit lock), bid (freeze, outbid unfrozen at once, anti-snipe), seller
// cancel without bids, lot_end → order (source "auction") or no_bids + deposit_release.
import { bal, move } from "../ledger.js?v=b08917e";
import { money } from "../fmt.js?v=b08917e";
import { nextId, notify } from "../store.js?v=b08917e";
import { D, quote } from "./core.js?v=b08917e";
import { openOrder, usd } from "./orders.js?v=b08917e";

export const HOURS = [1, 6, 24, 72]; // ROLLOUT presets: 1 ч / 6 ч / 24 ч / 3 дня
const H = 3600e3;

/** «L-5» for lot:5. @param {any} l */
export const code = (l) => "L-" + String(l.id).replace("lot:", "");
/** @param {any} l */
export const leader = (l) => l.bids.find((/** @type {any} */ b) => b.status === "leading") ?? null;
/** Next acceptable %: the start, or the leader + step. @param {any} s @param {any} l */
export const minBid = (s, l) => {
  const top = leader(l);
  return top ? top.pct + s.settings.auction_bid_step_pp : l.start_pct;
};
/** ms left on the sim clock (≤ 0 = over). @param {any} s @param {any} l */
export const timeLeft = (s, l) => Date.parse(l.ends_at) - Date.parse(s.now);
/** The person group k_orlov (1) + kirill_tokens (2) is one owner. @param {number} a @param {number} b */
const same = (a, b) => a === b || (a <= 2 && b <= 2);

/** μ$ the bidder is short for `pct` (own leading bid counts, it is unfrozen first).
 * @param {any} s @param {number} uid @param {any} l @param {number} pct */
export function shortfall(s, uid, l, pct) {
  const top = leader(l);
  const own = top && top.user_id === uid ? l.frozen_usd : 0;
  return Math.max(0, quote(l.volume_usd, pct) - bal(s, `user:${uid}:available`) - own);
}

/** Why this bid cannot go through (money aside), or null. @param {any} s @param {number} uid
 * @param {any} l @param {number} pct */
export function bidError(s, uid, l, pct) {
  if (!s.settings.market_open) return "Рынок закрыт";
  if (s.users.find((/** @type {any} */ u) => u.user_id === uid)?.banned) {
    return "Аккаунт заблокирован";
  }
  if (same(uid, l.user_id)) return "Это ваш лот";
  if (l.status !== "open" || timeLeft(s, l) <= 0) return "Торги завершены";
  if (!Number.isInteger(pct) || pct < minBid(s, l)) return `Ставка не ниже ${minBid(s, l)}%`;
  if (pct > 100) return "Ставка не выше 100%";
  return null;
}

/** Bid `pct` on lot `id`. `topup` first tops Доступно up by the shortfall (one tap). Throws the
 * error text. @param {any} s @param {number} uid @param {string} id @param {number} pct
 * @param {{topup?: boolean}} [o] */
export function bid(s, uid, id, pct, o = {}) {
  const l = s.lots.find((/** @type {any} */ x) => x.id === id);
  const err = l ? bidError(s, uid, l, pct) : "Лот не найден";
  if (err) throw new Error(err);
  const gap = shortfall(s, uid, l, pct);
  if (gap > 0 && !o.topup) throw new Error(`Не хватает ${money(gap)}`);
  if (gap > 0) {
    move(s, "topup", "external", `user:${uid}:available`, gap, { ref: l.id, memo: "пополнение" });
  }
  const top = leader(l), href = `#/lot?id=${l.id}`;
  if (top) {
    move(
      s,
      "unfreeze",
      `user:${top.user_id}:frozen`,
      `user:${top.user_id}:available`,
      l.frozen_usd,
      {
        ref: l.id,
        memo: "ставку перебили",
      },
    );
    top.status = "outbid";
    if (top.user_id !== uid) {
      notify(
        s,
        top.user_id,
        `Вашу ставку перебили · ${code(l)} · новая ставка ${pct}%. ${
          money(l.frozen_usd)
        } вернули в Доступно`,
        href,
      );
    }
  }
  const amt = quote(l.volume_usd, pct);
  move(s, "freeze", `user:${uid}:available`, `user:${uid}:frozen`, amt, {
    ref: l.id,
    memo: "ставка",
  });
  l.frozen_usd = amt;
  l.bids.unshift({ id: nextId(s, "bid"), user_id: uid, pct, status: "leading", created_at: s.now });
  // anti-snipe: a bid inside the last window moves the end
  if (timeLeft(s, l) <= s.settings.auction_snipe_window_min * 60e3) {
    l.ends_at = new Date(Date.parse(l.ends_at) + s.settings.auction_extend_min * 60e3)
      .toISOString();
    l.extended = true;
    const ev = s.schedule.find((/** @type {any} */ e) => e.kind === "lot_end" && e.ref === l.id);
    if (ev) ev.at = l.ends_at;
  }
  notify(s, uid, `Ставка ${pct}% принята · ${code(l)} · заморожено ${money(amt)}`, href);
  return l;
}

/** Why `uid` cannot post this lot, or null. @param {any} s @param {number} uid @param {any} f */
export function lotError(s, uid, f) {
  const u = s.users.find((/** @type {any} */ x) => x.user_id === uid);
  if (!s.settings.market_open) return "Рынок закрыт";
  if (u?.banned) return "Аккаунт заблокирован";
  const m = s.models.find((/** @type {any} */ x) => x.id === f.model);
  if (!m) return "Выберите модель";
  if (!Number.isInteger(f.volume_usd) || f.volume_usd <= 0) return "Введите объём";
  if (!Number.isInteger(f.start_pct) || f.start_pct < 1 || f.start_pct > 100) {
    return "Стартовый % — от 1 до 100";
  }
  if (!Number.isInteger(f.term_days) || f.term_days < 1) return "Срок пакета — от 1 дня";
  if (!HOURS.includes(f.hours)) return "Выберите длительность торгов";
  const k = s.seller_keys.find((/** @type {any} */ x) => x.id === f.seller_key_id);
  if (!k || k.user_id !== uid || k.provider !== m.provider || k.status !== "active") {
    return "Добавить ключ";
  }
  const gap = D(s.settings, f.volume_usd, f.start_pct) - bal(s, `user:${uid}:available`);
  if (gap > 0) return `Не хватает ${money(gap)} на залог`;
  return null;
}

/** Post a lot: lock D(V, start%) from Доступно, schedule lot_end. Throws the error text.
 * @param {any} s @param {number} uid @param {{model:string, volume_usd:number, start_pct:number,
 * term_days:number, hours:number, seller_key_id:number}} f */
export function createLot(s, uid, f) {
  const err = lotError(s, uid, f);
  if (err) throw new Error(err);
  const l = {
    id: "lot:" + nextId(s, "lot"),
    user_id: uid,
    seller_key_id: f.seller_key_id,
    model: f.model,
    volume_usd: f.volume_usd,
    term_days: f.term_days,
    start_pct: f.start_pct,
    hours: f.hours,
    deposit_usd: D(s.settings, f.volume_usd, f.start_pct),
    ends_at: new Date(Date.parse(s.now) + f.hours * H).toISOString(),
    bids: [],
    frozen_usd: 0,
    status: "open",
    order_id: null,
    created_at: s.now,
    cancelled: false,
  };
  move(s, "deposit_lock", `user:${uid}:available`, `user:${uid}:deposit`, l.deposit_usd, {
    ref: l.id,
    memo: "залог лота",
  });
  s.lots.push(l);
  s.schedule.push({ at: l.ends_at, kind: "lot_end", ref: l.id });
  notify(s, uid, `Лот ${code(l)} выставлен · залог ${money(l.deposit_usd)}`, `#/lot?id=${l.id}`);
  return l;
}

/** Release the lot lock to Доступно. @param {any} s @param {any} l */
const releaseLock = (s, l) =>
  move(
    s,
    "deposit_release",
    `user:${l.user_id}:deposit`,
    `user:${l.user_id}:available`,
    l.deposit_usd,
    {
      ref: l.id,
      memo: "возврат залога лота",
    },
  );

/** Seller removes a lot; only without bids. @param {any} s @param {number} uid @param {string} id */
export function cancelLot(s, uid, id) {
  const l = s.lots.find((/** @type {any} */ x) => x.id === id);
  if (!l || !same(uid, l.user_id)) throw new Error("Лот не найден");
  if (l.status !== "open") throw new Error("Уже закрыт");
  if (l.bids.length) throw new Error("Снять нельзя: на лот уже есть ставки");
  releaseLock(s, l);
  l.status = "cancelled";
  l.cancelled = true;
  s.schedule = s.schedule.filter((/** @type {any} */ e) => !(e.kind === "lot_end" && e.ref === id));
}

/** Take an open lot off even with bids (admin cancel, kill key): the leader's frozen money back,
 * the seller's lot lock released, lot_end dropped. Returns the leader or null.
 * @param {any} s @param {any} l @param {string} memo */
export function dropLot(s, l, memo) {
  const lead = leader(l);
  if (lead && l.frozen_usd > 0) {
    move(
      s,
      "unfreeze",
      `user:${lead.user_id}:frozen`,
      `user:${lead.user_id}:available`,
      l.frozen_usd,
      {
        ref: l.id,
        memo,
      },
    );
    notify(s, lead.user_id, `${memo} · ${money(l.frozen_usd)} вернули`, `#/lot?id=${l.id}`);
  }
  releaseLock(s, l);
  l.frozen_usd = 0;
  l.status = "cancelled";
  l.cancelled = true;
  s.schedule = s.schedule.filter((/** @type {any} */ e) =>
    !(e.kind === "lot_end" && e.ref === l.id)
  );
  return lead;
}

/** Admin cancel (08b): any open lot, bids or not. A final lot → «Уже закрыт». @param {any} s @param {string} id */
export function adminCancelLot(s, id) {
  const l = s.lots.find((/** @type {any} */ x) => x.id === id);
  if (!l) throw new Error("Лот не найден");
  if (l.status !== "open") throw new Error("Уже закрыт");
  dropLot(s, l, "Лот снят администратором");
  notify(
    s,
    l.user_id,
    `Лот ${code(l)} снят администратором · залог ${money(l.deposit_usd)} вернули`,
    `#/lot?id=${l.id}`,
  );
  return l;
}

/** lot_end: the leader's frozen money becomes the escrow and the lot lock the order lock
 * (re-set to D of the winning paid); no bids → no_bids and the lock is released.
 * @param {any} s @param {any} l */
function end(s, l) {
  const top = leader(l), href = `#/lot?id=${l.id}`;
  if (!top) {
    releaseLock(s, l);
    l.status = "no_bids";
    notify(
      s,
      l.user_id,
      `Лот ${code(l)} закрыт без ставок · залог ${money(l.deposit_usd)} вернули`,
      href,
    );
    return;
  }
  const id = "KP-" + nextId(s, "order"), paid = l.frozen_usd;
  const d = D(s.settings, l.volume_usd, top.pct);
  move(s, "purchase", `user:${top.user_id}:frozen`, "escrow:" + id, paid, {
    order_id: id,
    ref: l.id,
    memo: "оплата заказа",
  });
  if (d > l.deposit_usd) {
    move(
      s,
      "deposit_lock",
      `user:${l.user_id}:available`,
      `user:${l.user_id}:deposit`,
      d - l.deposit_usd,
      {
        order_id: id,
        ref: l.id,
        memo: "залог",
      },
    );
  }
  openOrder(s, {
    id,
    buyer_id: top.user_id,
    seller_id: l.user_id,
    seller_key_id: l.seller_key_id,
    models: [l.model],
    price_pct: top.pct,
    package_usd: l.volume_usd,
    paid_usd: paid,
    fee_pct: s.settings.auction_fee_pct,
    fee_payer: s.settings.auction_fee_payer,
    deposit_usd: d,
    source: "auction",
    ref: l.id,
  }, l.term_days);
  top.status = "won";
  l.status = "won";
  l.order_id = id;
  l.frozen_usd = 0;
  const oh = `#/order?id=${id}`;
  notify(s, top.user_id, `Вы выиграли лот ${code(l)} · заказ ${id} · ${usd(paid)}`, oh);
  notify(s, l.user_id, `Лот ${code(l)} продан по ${top.pct}% · заказ ${id}`, oh);
}

/** @param {any} s @param {number} _from @param {number} _to @param {any} ev */
export function onAdvance(s, _from, _to, ev) {
  if (ev?.kind !== "lot_end") return;
  const l = s.lots.find((/** @type {any} */ x) => x.id === ev.ref);
  if (l?.status === "open") end(s, l);
}
