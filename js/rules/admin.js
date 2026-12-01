// @ts-check
// Admin (slice 08a): every PRD H setting + the model price table + sim constants, validated at
// the form and logged to settings_events (было → стало); ledger filters and per-user balances;
// AdminSim: create a sim seller or buyer, the event log of every advance.
import { bal, move } from "../ledger.js?v=b08917e";
import { money } from "../fmt.js?v=b08917e";
import { nextId, notify } from "../store.js?v=b08917e";
import { M, volumeLimit } from "./core.js?v=b08917e";
import { adminCancel as cancelTender } from "./tenders.js?v=b08917e";
import { adminCancelLot } from "./auction.js?v=b08917e";
import { cancelAd } from "./buyads.js?v=b08917e";

/** Groups in board order (Admin.dc.html); `sim` lives on the Симулятор page. */
export const GROUPS = [
  ["mkt", "Рынок", "новые сделки"],
  ["dep", "Залог и лимиты", "продавцы"],
  ["fee", "Комиссия", "по вкладкам, с каждого списания"],
  ["pay", "Выплаты", "холды"],
  ["tnd", "Тендеры", "v2"],
  ["auc", "Аукцион", "v2"],
  ["wd", "Вывод", "все пользователи"],
  ["pkg", "Пакеты", "заказы"],
  ["badge", "Бейджи · Мерчант", "все три условия"],
  ["key", "Проверка ключей", "шлюз"],
  ["sim", "Константы симуляции", "запрос раз в час на каждый активный заказ"],
];

/**
 * [field, group, label, unit, kind]. kind: pct (0–100) · pp (0–100) · num (≥ 0) · int (whole ≥ 0)
 * · usd (≥ 0, stored in micro-USD) · payer · bool. PRD H: numbers ≥ 0, % ≤ 100, days/counts/hours/minutes whole.
 * @type {[string, string, string, string, string][]}
 */
export const FIELDS = [
  ["market_open", "mkt", "Рынок открыт", "", "bool"],
  ["deposit_pct", "dep", "Залог от суммы заказа", "%", "pct"],
  ["volume_multiplier", "dep", "Объём объявлений", "× залог", "num"],
  ["new_seller_volume_cap_usd", "dep", "Лимит объёма нового продавца", "$", "usd"],
  ["new_seller_days", "dep", "Продавец считается новым", "дней", "int"],
  ["fee_pct", "fee", "П2П · комиссия", "%", "pct"],
  ["fee_payer", "fee", "П2П · кто платит", "", "payer"],
  ["tender_fee_pct", "fee", "Тендеры · комиссия", "%", "pct"],
  ["tender_fee_payer", "fee", "Тендеры · кто платит", "", "payer"],
  ["auction_fee_pct", "fee", "Аукцион · комиссия", "%", "pct"],
  ["auction_fee_payer", "fee", "Аукцион · кто платит", "", "payer"],
  ["hold_days_new", "pay", "Холд выплаты, новый продавец", "дней", "int"],
  ["hold_days_trusted", "pay", "Холд выплаты, проверенный продавец", "дней", "int"],
  ["deposit_hold_days", "pay", "Возврат залога после закрытия заказа", "дней", "int"],
  ["tender_min_usd", "tnd", "Минимальный объём тендера", "$", "usd"],
  ["tender_pick_hours", "tnd", "Окно выбора ставок", "ч", "int"],
  ["auction_bid_step_pp", "auc", "Минимальный шаг ставки", "п.п.", "pp"],
  ["auction_snipe_window_min", "auc", "Окно анти-снайпа", "мин", "int"],
  ["auction_extend_min", "auc", "Продление лота", "мин", "int"],
  ["auto_withdraw_max_usd", "wd", "Автовывод до (включительно)", "$", "usd"],
  ["min_withdraw_usd", "wd", "Минимальный вывод", "$", "usd"],
  ["package_days", "pkg", "Срок жизни пакета", "дней", "int"],
  ["max_orders_per_key", "pkg", "Заказов на один ключ сразу", "шт.", "int"],
  ["merchant_min_orders", "badge", "Сделок не меньше", "шт.", "int"],
  ["merchant_min_uptime_pct", "badge", "Аптайм не ниже", "%", "pct"],
  ["merchant_max_dispute_pct", "badge", "Споров не больше", "%", "pct"],
  ["sim.health_check_min", "key", "Проверка ключа", "мин", "int"],
  ["sim.tick_in_tokens", "sim", "Токенов на вход за запрос", "шт.", "int"],
  ["sim.tick_out_tokens", "sim", "Токенов на выход за запрос", "шт.", "int"],
];

export const PAYER = /** @type {Record<string, string>} */ ({
  seller: "Продавец",
  buyer: "Покупатель",
});

/** Field meta; a `models:<id>:in|out` price (":" — model ids hold dots) is a num in $ per 1M tokens. @param {any} s @param {string} f */
export function meta(s, f) {
  const row = FIELDS.find((x) => x[0] === f);
  if (row) return { label: row[2], unit: row[3], kind: row[4] };
  const [, id, side] = f.split(":");
  const m = s.models.find((/** @type {any} */ x) => x.id === id);
  return {
    label: `Цена ${m?.label ?? id}, ${side === "in" ? "вход" : "выход"}`,
    unit: "$/1M",
    kind: "num",
  };
}

/** @param {any} s @param {string} f */
export function getField(s, f) {
  const [a, b, c] = f.split(":");
  if (a === "models") return s.models.find((/** @type {any} */ m) => m.id === b)?.[c];
  if (f.startsWith("sim.")) return s.settings.sim[f.slice(4)];
  return s.settings[f];
}

/** @param {any} s @param {string} f @param {any} v */
function setField(s, f, v) {
  const [a, b, c] = f.split(":");
  if (a === "models") s.models.find((/** @type {any} */ m) => m.id === b)[c] = v;
  else if (f.startsWith("sim.")) s.settings.sim[f.slice(4)] = v;
  else s.settings[f] = v;
}

/** State value → form text ("150" for $150, "2.5" for a price). @param {string} kind @param {any} v */
export function toInput(kind, v) {
  if (v == null) return "";
  if (kind === "usd") return String(v / M);
  return String(v);
}

/** State value → display ("$150", "20%", "Продавец", "7 дней"). @param {any} s @param {string} f @param {any} v */
export function show(s, f, v) {
  const { unit, kind } = meta(s, f);
  if (v == null) return "—";
  if (kind === "bool") return v ? "Открыт" : "Закрыт";
  if (kind === "payer") return PAYER[v] ?? String(v);
  if (kind === "usd") return money(v).replace(/\.00$/, "");
  if (unit === "$/1M") return "$" + v;
  if (unit === "%") return v + "%";
  if (unit === "× залог") return "× " + v;
  return `${v} ${unit}`;
}

/**
 * Form text → state value, or {error}. Plain error text for the field.
 * @param {string} kind @param {any} raw @returns {{value:any}|{error:string}}
 */
export function parse(kind, raw) {
  if (kind === "bool") return { value: raw === true || raw === "true" };
  if (kind === "payer") {
    return raw in PAYER ? { value: raw } : { error: "Выберите: продавец или покупатель" };
  }
  const t = String(raw ?? "").trim().replace(/[\s  ]/g, "").replace(",", ".");
  const n = t === "" || !/^-?\d*\.?\d+$/.test(t) ? NaN : Number(t);
  const max = kind === "pct" || kind === "pp" ? 100 : Infinity;
  if (!Number.isFinite(n) || n < 0 || n > max) {
    return {
      error: max < Infinity
        ? "Нужно число от 0 до 100"
        : kind === "int"
        ? "Нужно целое число, 0 или больше"
        : "Нужно число, 0 или больше",
    };
  }
  if (kind === "int" && !Number.isInteger(n)) return { error: "Нужно целое число, 0 или больше" };
  if (kind === "usd") return { value: Math.round(n * M) };
  return { value: n };
}

/**
 * Save form values {field: raw}. Every field is validated first; any error → nothing changes and
 * {errors} comes back. Each real change writes settings_events {actor, field, before, after}.
 * New values apply to new deals; open objects keep what they were created with.
 * @param {any} s @param {Record<string, any>} values @param {string} [actor]
 * @returns {{errors: Record<string, string>, changed: string[]}}
 */
export function saveSettings(s, values, actor = "admin_ops") {
  /** @type {Record<string, string>} */
  const errors = {};
  /** @type {[string, any][]} */
  const next = [];
  for (const [f, raw] of Object.entries(values)) {
    const r = parse(meta(s, f).kind, raw);
    if ("error" in r) errors[f] = r.error;
    else if (r.value !== getField(s, f)) next.push([f, r.value]);
  }
  if (Object.keys(errors).length) return { errors, changed: [] };
  for (const [f, v] of next) {
    s.settings_events.push({
      id: nextId(s, "settings_event"),
      created_at: s.now,
      actor,
      field: f,
      before: getField(s, f),
      after: v,
    });
    setField(s, f, v);
  }
  return { errors, changed: next.map(([f]) => f) };
}

// ---- ledger page ----
/**
 * Ledger rows by account prefix, order id and ref (all optional, AND), newest first.
 * @param {any} s @param {{account?:string, order_id?:string, ref?:string}} f
 */
export function ledgerRows(s, f) {
  const a = f.account?.trim(), o = f.order_id?.trim(), r = f.ref?.trim();
  return s.ledger.filter((/** @type {any} */ x) =>
    (!a || x.account.startsWith(a)) && (!o || x.order_id === o) && (!r || x.ref === r)
  ).reverse();
}

export const SUBS = ["available", "pending", "deposit", "frozen", "withdrawing"];

/** Per-user balances of the 5 sub-accounts. @param {any} s */
export const balances = (s) =>
  s.users.map((/** @type {any} */ u) => ({
    user: u,
    ...Object.fromEntries(SUBS.map((k) => [k, bal(s, `user:${u.user_id}:${k}`)])),
  }));

// ---- AdminSim ----
/** The sim seller's fake upstream secret (its sha256 is the fingerprint). @param {string} username */
export const simSecret = (username) => `sk-sim-${username}-key`;

/**
 * Error text for a sim user, or "". @param {any} s
 * @param {{role:string, username:string, amount_usd:number, model?:string, pct?:number}} f
 */
export function simUserError(s, f) {
  const n = String(f.username ?? "").trim();
  if (!/^[A-Za-z0-9_.]{3,32}$/.test(n)) return "Имя — от 3 до 32 латинских букв, цифр, _ или .";
  const low = n.toLowerCase();
  if (
    s.users.some((/** @type {any} */ u) =>
      u.username.toLowerCase() === low || u.shop_name?.toLowerCase() === low
    )
  ) return "Имя уже занято";
  if (!Number.isInteger(f.amount_usd) || f.amount_usd <= 0) return "Введите сумму больше $0";
  if (f.role === "seller") {
    if (!s.models.some((/** @type {any} */ m) => m.id === f.model)) return "Выберите модель";
    if (!(Number(f.pct) >= 1 && Number(f.pct) <= 100)) return "% от 1 до 100";
  }
  return "";
}

/**
 * Create a sim buyer (top-up) or seller (deposit, a checked key for the model's provider and one
 * live sell ad at the model and %, volume = the seller's limit). Throws the error text.
 * Claude's call: a seller gets the deposit locked and the same sum in Доступно for order locks.
 * @param {any} s @param {{role:string, username:string, amount_usd:number, model?:string, pct?:number}} f
 * @param {string} [fingerprint] sha256 of simSecret(username), seller only
 */
export function createSimUser(s, f, fingerprint = "") {
  const err = simUserError(s, f);
  if (err) throw new Error(err);
  const seller = f.role === "seller", username = f.username.trim();
  const id = nextId(s, "user");
  s.users.push({
    user_id: id,
    username,
    shop_name: seller ? username : null,
    avatar: username.slice(0, 2).toUpperCase(),
    avatar_bg: "#F1F4F8",
    is_seller: seller,
    is_company: false,
    company_name: null,
    banned: false,
    banned_at: null,
    ban_reason: null,
    created_at: s.now,
    online: true,
    last_seen: s.now,
    stats: null,
    sim: true,
  });
  const top = seller ? 2 * f.amount_usd : f.amount_usd;
  move(s, "topup", "external", `user:${id}:available`, top, { memo: "пополнение (симулятор)" });
  if (seller) {
    move(s, "deposit_lock", `user:${id}:available`, `user:${id}:deposit`, f.amount_usd, {
      memo: "залог (симулятор)",
    });
    const m = s.models.find((/** @type {any} */ x) => x.id === f.model);
    const key = {
      id: nextId(s, "key"),
      user_id: id,
      label: "Сим",
      provider: m.provider,
      tier: null,
      rpm_limit: null,
      tpm_limit: null,
      key_last4: simSecret(username).slice(-4),
      fingerprint,
      status: "active",
      checked_at: s.now,
      verified: true,
      created_at: s.now,
      failed_at: null,
      fail_code: null,
    };
    s.seller_keys.push(key);
    const vol = volumeLimit(s, id);
    s.sell_ads.push({
      id: nextId(s, "sell_ad"),
      user_id: id,
      models: [m.id],
      pct: Number(f.pct),
      volume_usd: vol,
      min_usd: Math.min(10 * M, vol), // Claude's call: NeuralVault's SEED minimum
      max_usd: vol,
      seller_key_id: key.id,
      on: true,
    });
  }
  return s.users.at(-1);
}

/** Every advance: each due event, then the step's end. CONTRACT GAP: `sim_log` is not in the PRD state shape.
 * @param {any} s @param {number} _from @param {number} _to @param {any} ev */
export function onAdvance(s, _from, _to, ev) {
  (s.sim_log ??= []).push({
    at: s.now,
    kind: ev ? ev.kind : "advance",
    ref: ev ? String(ev.ref ?? "") : null,
  });
  // ponytail: the Симулятор screen shows the last 80; keep 200 so the log cannot fill storage
  if (s.sim_log.length > 200) s.sim_log.splice(0, s.sim_log.length - 200);
}

// ---- 08b: users, ban, cancel ----
/** Prefix of username or shop_name, case-insensitive; "" lists everyone. @param {any} s @param {string} q */
export const findUsers = (s, q) => {
  const p = q.trim().replace(/^@/, "").toLowerCase();
  return s.users.filter((/** @type {any} */ u) =>
    !p || u.username.toLowerCase().startsWith(p) ||
    (u.shop_name ?? "").toLowerCase().startsWith(p)
  );
};

/** Why `uid` cannot be banned with this reason, or "". Sellers only. @param {any} s @param {number} uid @param {string} reason */
export function banError(s, uid, reason) {
  const u = s.users.find((/** @type {any} */ x) => x.user_id === uid);
  if (!u) return "Пользователь не найден";
  if (!u.is_seller) return "Блокировать можно только продавцов";
  if (u.banned) return "Уже заблокирован";
  if (reason.trim().length < 10) return "Причина — минимум 10 символов";
  return "";
}

/** Ban a seller: his sell ads go off; open orders live on. @param {any} s @param {number} uid @param {string} reason */
export function ban(s, uid, reason) {
  const err = banError(s, uid, reason);
  if (err) throw new Error(err);
  const u = s.users.find((/** @type {any} */ x) => x.user_id === uid);
  Object.assign(u, { banned: true, banned_at: s.now, ban_reason: reason.trim() });
  for (const a of s.sell_ads) if (a.user_id === uid) a.on = false;
  notify(s, uid, `Аккаунт заблокирован: ${u.ban_reason}`, "#/profile");
  return u;
}

/** Unban; the ads stay off until the seller turns them on. @param {any} s @param {number} uid */
export function unban(s, uid) {
  const u = s.users.find((/** @type {any} */ x) => x.user_id === uid);
  if (!u?.banned) throw new Error("Пользователь не заблокирован");
  Object.assign(u, { banned: false, banned_at: null, ban_reason: null });
  notify(s, uid, "Блокировка снята", "#/profile");
  return u;
}

/** Admin cancel of a tender, lot or buy ad in any non-final status (PRD H): freezes and locks
 * go back, orders already opened live on. Final → «Уже закрыт». `cancelled` = {actor, reason, at}.
 * @param {any} s @param {"tender"|"lot"|"ad"} kind @param {any} id @param {string} [actor] @param {string} [reason] */
export function cancelObject(s, kind, id, actor = "admin_ops", reason = "") {
  const x = kind === "tender"
    ? cancelTender(s, id)
    : kind === "lot"
    ? adminCancelLot(s, id)
    : cancelAd(s, "admin_ops", id);
  x.cancelled = { actor, reason: reason.trim() || null, at: s.now };
  return x;
}
