// @ts-check
// Tenders: post (budget V × max% / 100 frozen), cancel before the first bid, bids lock D(v),
// deadline → picking, pick one or several bids (each its own order via orders.openOrder),
// pick window end with nothing picked → expired, everything released.
import { bal, move } from "../ledger.js?v=061c0ce";
import { money } from "../fmt.js?v=061c0ce";
import { nextId, notify } from "../store.js?v=061c0ce";
import { D, quote } from "./core.js?v=061c0ce";
import { openOrder, usd } from "./orders.js?v=061c0ce";

const H = 3600e3;
/** @param {any} t */
export const refOf = (t) => `tender:${t.id}`;
/** @param {any} t */
export const code = (t) => `TN-${t.id}`;
/** @param {any} s @param {number} id */
export const findTender = (s, id) => s.tenders.find((/** @type {any} */ t) => t.id === id);
/** @param {any} s @param {number} id */
const userOf = (s, id) => s.users.find((/** @type {any} */ u) => u.user_id === id);
/** @param {any} s @param {string} model */
export const providerOf = (s, model) =>
  s.models.find((/** @type {any} */ m) => m.id === model)?.provider;
/** Company name if flagged, else @username. @param {any} u */
export const companyName = (u) =>
  u.is_company && u.company_name ? u.company_name : "@" + u.username;
/** @param {any} t */
export const activeBids = (t) => t.bids.filter((/** @type {any} */ b) => b.status === "active");
/** Keys a seller can bid with: active and checked, of the model's provider. @param {any} s @param {number} uid @param {string} model */
export const bidKeys = (s, uid, model) =>
  s.seller_keys.filter((/** @type {any} */ k) =>
    k.user_id === uid && k.provider === providerOf(s, model) && k.status === "active" &&
    k.checked_at
  );
/** @param {any} s @param {number} uid */
const avail = (s, uid) => bal(s, `user:${uid}:available`);

/** @param {any} s @param {number} uid */
function gate(s, uid) {
  if (!s.settings.market_open) return "Рынок закрыт";
  if (userOf(s, uid)?.banned) return "Аккаунт заблокирован";
  return null;
}

/**
 * Why this tender cannot be posted, or null.
 * @param {any} s @param {number} uid
 * @param {{model:string, volume_usd:number, max_pct:number, term_days:number, bids_until:string}} f
 */
export function createError(s, uid, f) {
  const g = gate(s, uid);
  if (g) return g;
  if (!providerOf(s, f.model)) return "Выберите модель";
  if (!Number.isInteger(f.volume_usd) || f.volume_usd < s.settings.tender_min_usd) {
    return `Минимум ${usd(s.settings.tender_min_usd)}`;
  }
  if (!(f.max_pct > 0 && f.max_pct <= 100)) return "Макс. % — от 1 до 100";
  if (!Number.isInteger(f.term_days) || f.term_days < 1) return "Срок пакета — целое число дней";
  if (!(Date.parse(f.bids_until) > Date.parse(s.now))) return "Ставки до: укажите время позже";
  const gap = quote(f.volume_usd, f.max_pct) - avail(s, uid);
  if (gap > 0) return `Не хватает ${money(gap)}: пополните баланс или уменьшите объём`;
  return null;
}

/** Post a tender and freeze its budget. Throws the createError text.
 * @param {any} s @param {number} uid @param {any} f */
export function create(s, uid, f) {
  const err = createError(s, uid, f);
  if (err) throw new Error(err);
  const id = nextId(s, "tender");
  const budget = quote(f.volume_usd, f.max_pct);
  const pick_until = new Date(Date.parse(f.bids_until) + s.settings.tender_pick_hours * H)
    .toISOString();
  const t = {
    id,
    user_id: uid,
    model: f.model,
    volume_usd: f.volume_usd,
    max_pct: f.max_pct,
    term_days: f.term_days,
    bids_until: f.bids_until,
    pick_until,
    budget_usd: budget,
    frozen_usd: budget,
    status: "open",
    bids: [],
    created_at: s.now,
    closed_at: null,
    cancelled: false,
  };
  move(s, "freeze", `user:${uid}:available`, `user:${uid}:frozen`, budget, {
    ref: refOf(t),
    memo: "заморозка бюджета тендера",
  });
  s.tenders.push(t);
  s.schedule.push({ at: t.bids_until, kind: "tender_deadline", ref: id });
  s.schedule.push({ at: pick_until, kind: "tender_pick_end", ref: id });
  return t;
}

/** @param {any} s @param {any} t */
function unfreezeRest(s, t) {
  if (t.frozen_usd > 0) {
    move(s, "unfreeze", `user:${t.user_id}:frozen`, `user:${t.user_id}:available`, t.frozen_usd, {
      ref: refOf(t),
      memo: "разморозка бюджета тендера",
    });
  }
  t.frozen_usd = 0;
}

/** @param {any} s @param {any} t @param {any} b */
function releaseBid(s, t, b) {
  move(
    s,
    "deposit_release",
    `user:${b.user_id}:deposit`,
    `user:${b.user_id}:available`,
    b.deposit_usd,
    {
      ref: refOf(t),
      memo: "возврат залога ставки",
    },
  );
  b.status = "released";
}

/** Cancel only before the first bid. @param {any} s @param {number} uid @param {number} id */
export function cancel(s, uid, id) {
  const t = findTender(s, id);
  if (!t || t.user_id !== uid) throw new Error("Это не ваш тендер");
  if (t.status !== "open") throw new Error("Тендер уже закрыт");
  if (t.bids.length) throw new Error("Отменить нельзя: есть ставки");
  unfreezeRest(s, t);
  t.status = "cancelled";
  t.cancelled = true;
  t.closed_at = s.now;
}

/** Admin cancel (08b): open or picking, bids or not. The budget rest unfreezes, every live bid's
 * lock is released; orders already picked live on. A final tender → «Уже закрыт».
 * @param {any} s @param {number} id */
export function adminCancel(s, id) {
  const t = findTender(s, id);
  if (!t) throw new Error("Тендер не найден");
  if (!["open", "picking"].includes(t.status)) throw new Error("Уже закрыт");
  unfreezeRest(s, t);
  const href = `#/tender?id=${t.id}`;
  for (const b of activeBids(t)) {
    releaseBid(s, t, b);
    notify(
      s,
      b.user_id,
      `${code(t)} снят администратором: залог ${money(b.deposit_usd)} вернулся`,
      href,
    );
  }
  t.status = "cancelled";
  t.cancelled = true;
  t.closed_at = s.now;
  notify(s, t.user_id, `${code(t)} снят администратором: бюджет разморожен`, href);
  return t;
}

/**
 * Why this bid cannot be placed, or null.
 * @param {any} s @param {number} uid @param {any} t
 * @param {{pct:number, volume_usd:number, seller_key_id:number}} f
 */
export function bidError(s, uid, t, f) {
  const g = gate(s, uid);
  if (g) return g;
  if (!t || t.status !== "open") return "Приём ставок закрыт";
  if (!userOf(s, uid)?.is_seller) return "Ставки делают продавцы";
  if (t.user_id === uid) return "Это ваш тендер";
  if (activeBids(t).some((/** @type {any} */ b) => b.user_id === uid)) {
    return "У вас уже есть ставка";
  }
  if (!(f.pct > 0)) return "Введите %";
  if (f.pct > t.max_pct) return `% выше максимума ${t.max_pct}%`;
  if (!Number.isInteger(f.volume_usd) || f.volume_usd <= 0) return "Введите объём";
  if (f.volume_usd > t.volume_usd) return `Объём не больше ${usd(t.volume_usd)}`;
  if (!bidKeys(s, uid, t.model).some((/** @type {any} */ k) => k.id === f.seller_key_id)) {
    return `Нет ключа ${providerOf(s, t.model)}: добавьте ключ`;
  }
  const gap = D(s.settings, f.volume_usd, f.pct) - avail(s, uid);
  if (gap > 0) return `Не хватает ${money(gap)} на залог`;
  return null;
}

/** Bid on an open tender: lock D(v) under the tender ref. Throws the bidError text.
 * @param {any} s @param {number} uid @param {number} id @param {any} f */
export function placeBid(s, uid, id, f) {
  const t = findTender(s, id);
  const err = bidError(s, uid, t, f);
  if (err) throw new Error(err);
  const b = {
    id: nextId(s, "bid"),
    user_id: uid,
    seller_key_id: f.seller_key_id,
    pct: f.pct,
    volume_usd: f.volume_usd,
    deposit_usd: D(s.settings, f.volume_usd, f.pct),
    status: "active",
    order_id: null,
    created_at: s.now,
  };
  move(s, "deposit_lock", `user:${uid}:available`, `user:${uid}:deposit`, b.deposit_usd, {
    ref: refOf(t),
    memo: "залог ставки",
  });
  t.bids.push(b);
  notify(
    s,
    t.user_id,
    `Новая ставка в ${code(t)}: ${b.pct}% · ${usd(b.volume_usd)}`,
    `#/tender?id=${t.id}`,
  );
  return b;
}

/** Withdraw an own bid before the deadline; its D goes back to Доступно.
 * @param {any} s @param {number} uid @param {number} id @param {number} bid_id */
export function withdraw(s, uid, id, bid_id) {
  const t = findTender(s, id);
  if (!t || t.status !== "open") throw new Error("Приём ставок закрыт");
  const b = t.bids.find((/** @type {any} */ x) => x.id === bid_id);
  if (!b || b.user_id !== uid || b.status !== "active") throw new Error("Ставка не найдена");
  releaseBid(s, t, b);
}

/** Why these bids cannot be picked, or null. @param {any} _s @param {number} uid @param {any} t @param {number[]} ids */
export function pickError(_s, uid, t, ids) {
  if (!t || t.user_id !== uid) return "Это не ваш тендер";
  if (t.status === "open") return "Выбор откроется после дедлайна";
  if (t.status !== "picking") return "Тендер уже закрыт";
  const bs = activeBids(t).filter((/** @type {any} */ b) => ids.includes(b.id));
  if (!ids.length || bs.length !== ids.length) return "Отметьте ставки";
  const v = bs.reduce((/** @type {number} */ x, /** @type {any} */ b) => x + b.volume_usd, 0);
  if (v > t.volume_usd) return "Больше объёма тендера";
  return null;
}

/**
 * Pick bids: each becomes its own order (purchase frozen → escrow, the bid's D re-posted as the
 * order's lock), the budget rest is unfrozen, unpicked bids are released. Returns the orders.
 * @param {any} s @param {number} uid @param {number} id @param {number[]} ids
 */
export function pick(s, uid, id, ids) {
  const t = findTender(s, id);
  const err = pickError(s, uid, t, ids);
  if (err) throw new Error(err);
  const orders = [];
  for (const b of activeBids(t)) {
    if (!ids.includes(b.id)) continue;
    // ponytail: the bid lock is released and re-locked under the order id, so the 01b close()
    // finds and releases it like any order lock. Same amount, net zero for the seller.
    releaseBid(s, t, b);
    const id = "KP-" + nextId(s, "order"), paid = quote(b.volume_usd, b.pct), S = b.user_id;
    const ref = refOf(t);
    move(s, "purchase", `user:${t.user_id}:frozen`, "escrow:" + id, paid, {
      order_id: id,
      ref,
      memo: "оплата заказа",
    });
    move(s, "deposit_lock", `user:${S}:available`, `user:${S}:deposit`, b.deposit_usd, {
      order_id: id,
      ref,
      memo: "залог",
    });
    const o = openOrder(s, {
      id,
      buyer_id: t.user_id,
      seller_id: S,
      seller_key_id: b.seller_key_id,
      models: [t.model],
      price_pct: b.pct,
      package_usd: b.volume_usd,
      paid_usd: paid,
      fee_pct: s.settings.tender_fee_pct,
      fee_payer: s.settings.tender_fee_payer,
      deposit_usd: b.deposit_usd,
      source: "tender",
      ref,
    });
    const href = `#/order?id=${id}`;
    notify(s, t.user_id, `Заказ ${id} оплачен: ${money(paid)} в эскроу · Открыть заказ`, href);
    notify(s, S, `Новый заказ ${id} · пакет ${usd(b.volume_usd)} · Открыть заказ`, href);
    t.frozen_usd -= o.paid_usd;
    b.status = "picked";
    b.order_id = o.id;
    orders.push(o);
  }
  finish(s, t, "closed");
  return orders;
}

/** Unfreeze the rest, release every live bid, close. @param {any} s @param {any} t @param {"closed"|"expired"} status */
function finish(s, t, status) {
  unfreezeRest(s, t);
  for (const b of activeBids(t)) {
    releaseBid(s, t, b);
    notify(
      s,
      b.user_id,
      status === "expired"
        ? `${code(t)} истёк без выбора: залог ${money(b.deposit_usd)} вернулся`
        : `${code(t)}: ставка не выбрана, залог ${money(b.deposit_usd)} вернулся`,
      `#/tender?id=${t.id}`,
    );
  }
  t.status = status;
  t.closed_at = s.now;
  if (status === "expired") {
    notify(
      s,
      t.user_id,
      `${code(t)} истёк: бюджет ${money(t.budget_usd)} разморожен`,
      `#/tender?id=${t.id}`,
    );
  }
}

/** @param {any} s @param {number} _from @param {number} _to @param {any} ev */
export function onAdvance(s, _from, _to, ev) {
  if (ev?.kind !== "tender_deadline" && ev?.kind !== "tender_pick_end") return;
  const t = findTender(s, ev.ref);
  if (ev.kind === "tender_deadline" && t?.status === "open") {
    t.status = "picking";
    notify(
      s,
      t.user_id,
      `${code(t)}: приём ставок закрыт, выберите победителей`,
      `#/tender?id=${t.id}`,
    );
  } else if (ev.kind === "tender_pick_end" && t?.status === "picking") {
    finish(s, t, "expired");
  }
}
