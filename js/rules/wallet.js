// @ts-check
// Кошелёк rules: balances, top up, withdraw (auto ≤ auto_withdraw_max_usd, else manual),
// decideWithdrawal (08b), statement + CSV, receipt data. Every number comes from the ledger.
import { bal, move } from "../ledger.js?v=b08917e";
import { nextId } from "../store.js?v=b08917e";
import { dateTime, money, msk } from "../fmt.js?v=b08917e";

export const STAMP = "СИМУЛЯТОР · не финансовый документ";
export const NETWORKS = ["USDT TRC20", "USDT TON"];

/** Display words for the 13 PRD H kinds. */
export const KIND_LABEL = /** @type {Record<string,string>} */ ({
  topup: "Пополнение",
  purchase: "Оплата заказа",
  charge: "Списание",
  release: "Выплата из холда",
  refund: "Возврат",
  compensation: "Компенсация",
  deposit_lock: "Залог",
  deposit_release: "Возврат залога",
  withdraw_request: "Заявка на вывод",
  withdraw_paid: "Вывод отправлен",
  withdraw_rejected: "Вывод отклонён",
  freeze: "Заморозка",
  unfreeze: "Разморозка",
});

/** Sub-account words (ROLLOUT: доступно, заморожено, в сделках, залог, на выводе; + в холде for sellers). */
export const SUB_LABEL = /** @type {Record<string,string>} */ ({
  available: "Доступно",
  frozen: "Заморожено",
  deals: "В сделках",
  deposit: "Залог",
  withdrawing: "На выводе",
  pending: "В холде",
});

/** @param {any} s @param {number} uid */
const userOf = (s, uid) => s.users.find((/** @type {any} */ u) => u.user_id === uid);

/** Order ids where uid is the buyer: their escrow is «В сделках». @param {any} s @param {number} uid */
const buyerEscrows = (s, uid) =>
  new Set(
    s.orders.filter((/** @type {any} */ o) => o.buyer_id === uid).map((/** @type {any} */ o) =>
      "escrow:" + o.id
    ),
  );

/** Balance of each sub-account at time t (rows created before t; t = null → all). @param {any} s @param {number} uid @param {number|null} t */
function balancesAt(s, uid, t) {
  const esc = buyerEscrows(s, uid);
  const pre = `user:${uid}:`;
  /** @type {Record<string, number>} */
  const b = { available: 0, frozen: 0, deals: 0, deposit: 0, withdrawing: 0, pending: 0 };
  for (const r of s.ledger) {
    if (t !== null && Date.parse(r.created_at) >= t) continue;
    if (r.account.startsWith(pre)) b[r.account.slice(pre.length)] += r.amount_usd;
    else if (esc.has(r.account)) b.deals += r.amount_usd;
  }
  return b;
}

/** Wallet card: Доступно · В сделках · Заморожено · Выводится · (В холде · Залог) · Всего. @param {any} s @param {number} uid @returns {Record<string, number>} */
export function wallet(s, uid) {
  const b = balancesAt(s, uid, null);
  const total = Object.values(b).reduce((x, v) => x + v, 0);
  return { ...b, total };
}

/** Every ledger row on the user's sub-accounts, newest first. @param {any} s @param {number} uid */
export const history = (s, uid) =>
  s.ledger.filter((/** @type {any} */ r) => r.account.startsWith(`user:${uid}:`)).slice()
    .reverse();

/** "TQ7mAbc…9vXa" style: first 4 … last 4. @param {string} a */
export const maskAddress = (a) => a.length > 8 ? a.slice(0, 4) + "…" + a.slice(-4) : a;

/** Fake USDT top up, instant: external → available. @param {any} s @param {number} uid @param {number} amount micro-USD */
export function topup(s, uid, amount) {
  if (!Number.isInteger(amount) || amount <= 0) throw new Error("Введите сумму больше $0");
  return move(s, "topup", "external", `user:${uid}:available`, amount, {
    memo: "пополнение USDT",
  });
}

/** Error text for a withdrawal, or "" when it can go. @param {any} s @param {number} uid @param {number} amount @param {string} address */
export function withdrawError(s, uid, amount, address) {
  const st = s.settings;
  if (!Number.isInteger(amount) || amount < st.min_withdraw_usd) {
    return `Минимум ${money(st.min_withdraw_usd).replace(".00", "")}`;
  }
  const av = bal(s, `user:${uid}:available`);
  if (amount > av) return `Недостаточно средств: доступно ${money(av)}`;
  if (address.trim().length < 8) return "Укажите адрес кошелька";
  return "";
}

/**
 * Withdraw: available → withdrawing; ≤ auto_withdraw_max_usd is paid at once (auto), above
 * waits for «ручная проверка» (decideWithdrawal). Returns the withdrawal object.
 * @param {any} s @param {number} uid @param {number} amount micro-USD @param {string} network @param {string} address
 */
export function requestWithdrawal(s, uid, amount, network, address) {
  const err = withdrawError(s, uid, amount, address);
  if (err) throw new Error(err);
  if (!NETWORKS.includes(network)) throw new Error("Выберите сеть");
  const masked = maskAddress(address.trim());
  const auto = amount <= s.settings.auto_withdraw_max_usd;
  const id = nextId(s, "withdrawal");
  const txn = move(
    s,
    "withdraw_request",
    `user:${uid}:available`,
    `user:${uid}:withdrawing`,
    amount,
    {
      ref: "withdrawal:" + id,
      memo: `вывод ${network} ${masked}`,
    },
  );
  const w = {
    id,
    user_id: uid,
    amount_usd: amount,
    asset: "USDT",
    network: network.replace("USDT ", ""),
    address_masked: masked,
    created_at: s.now,
    auto,
    checks: [],
    status: "pending",
    decided_at: null,
    decided_by: null,
    reason: null,
    ledger_txn_id: txn,
  };
  s.withdrawals.push(w);
  if (auto) pay(s, w, "auto");
  return w;
}

/** @param {any} s @param {any} w @param {string} actor */
function pay(s, w, actor) {
  w.ledger_txn_id = move(
    s,
    "withdraw_paid",
    `user:${w.user_id}:withdrawing`,
    "external",
    w.amount_usd,
    {
      ref: "withdrawal:" + w.id,
      memo: w.auto ? "автовывод" : "вывод отправлен",
    },
  );
  w.status = "paid";
  w.decided_at = s.now;
  w.decided_by = actor;
}

/**
 * Admin decision on a pending withdrawal (08b). approve → withdraw_paid; reject → back to
 * available with a reason. Anything not pending → «Уже обработано».
 * @param {any} s @param {number} id @param {"approve"|"reject"} decision @param {string} actor @param {string} [reason]
 */
export function decideWithdrawal(s, id, decision, actor, reason = "") {
  const w = s.withdrawals.find((/** @type {any} */ x) => x.id === id);
  if (!w) throw new Error("Вывод не найден");
  if (w.status !== "pending") throw new Error("Уже обработано");
  if (decision === "approve") pay(s, w, actor);
  else if (decision === "reject") {
    if (!reason.trim()) throw new Error("Укажите причину");
    w.ledger_txn_id = move(
      s,
      "withdraw_rejected",
      `user:${w.user_id}:withdrawing`,
      `user:${w.user_id}:available`,
      w.amount_usd,
      { ref: "withdrawal:" + w.id, memo: "вывод отклонён: " + reason.trim() },
    );
    w.status = "rejected";
    w.decided_at = s.now;
    w.decided_by = actor;
    w.reason = reason.trim();
  } else throw new Error("decision: approve | reject");
  return w;
}

// ---- periods (MSK months) ----
/** "2026-11-01" MSK midnight → ms. @param {string} d */
const day = (d) => Date.parse(msk(d + " 00:00"));
/** @param {number} y @param {number} m 0-based, may overflow */
const ym = (y, m) => {
  const d = new Date(Date.UTC(y, m, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`;
};

/** A month at the sim clock, `shift` months back (0 = this): {from, to} in ms. @param {any} s @param {number} shift */
export function monthPeriod(s, shift) {
  const d = new Date(Date.parse(s.now) + 3 * 3600e3);
  const y = d.getUTCFullYear(), m = d.getUTCMonth() + shift;
  return { from: day(ym(y, m)), to: day(ym(y, m + 1)) };
}

/** Custom period, dates "YYYY-MM-DD" inclusive, at most 12 months. @param {string} a @param {string} b */
export function customPeriod(a, b) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a) || !/^\d{4}-\d{2}-\d{2}$/.test(b)) {
    throw new Error("Укажите обе даты");
  }
  const from = day(a), to = day(b) + 86400e3;
  if (to <= from) throw new Error("Начало периода позже конца");
  const [y, m, d] = a.split("-").map(Number);
  // MSK midnight of the same day 12 months later: the last allowed end
  if (to > Date.UTC(y, m - 1 + 12, d) - 3 * 3600e3) {
    throw new Error("Период — не больше 12 месяцев");
  }
  return { from, to };
}

/**
 * Statement: summary (opening/closing per sub-account), every ledger row of the period with
 * «баланс после» = available, totals per kind (Σ on Доступно), header data.
 * @param {any} s @param {number} uid @param {{from:number, to:number}} p
 */
export function statement(s, uid, p) {
  const u = userOf(s, uid);
  const open = balancesAt(s, uid, p.from), close = balancesAt(s, uid, p.to);
  const subs = ["available", "frozen", "deals", "deposit", "withdrawing"];
  if (u.is_seller) subs.push("pending");
  const pre = `user:${uid}:`;
  let after = open.available;
  /** @type {Record<string, {kind:string, label:string, count:number, amount:number}>} */
  const totals = {};
  const rows = s.ledger.filter((/** @type {any} */ r) => {
    const t = Date.parse(r.created_at);
    return r.account.startsWith(pre) && t >= p.from && t < p.to;
  }).map((/** @type {any} */ r) => {
    const sub = r.account.slice(pre.length);
    if (sub === "available") after += r.amount_usd;
    const k = totals[r.kind] ??= { kind: r.kind, label: KIND_LABEL[r.kind], count: 0, amount: 0 };
    k.count++;
    if (sub === "available") k.amount += r.amount_usd;
    return {
      at: r.created_at,
      kind: r.kind,
      label: KIND_LABEL[r.kind],
      object: r.order_id ?? r.ref ?? "",
      sub,
      sub_label: SUB_LABEL[sub],
      amount: r.amount_usd,
      after,
      memo: r.memo,
    };
  });
  return {
    number: "[placeholder]", // CONTRACT GAP: statement number format is not in PRD/SEED
    generated_at: s.now,
    user: { user_id: uid, username: u.username, company_name: u.company_name ?? null },
    from: new Date(p.from).toISOString(),
    to: new Date(p.to).toISOString(),
    summary: subs.map((k) => ({ key: k, label: SUB_LABEL[k], open: open[k], close: close[k] })),
    opening: open.available,
    closing: close.available,
    rows,
    totals: Object.values(totals),
  };
}

/** Dollars with 2 decimals for CSV, half-up like fmt.money. @param {number} micro */
const usd = (micro) => money(micro).replace("−", "-").replace(/[^0-9.-]/g, "");

/** @param {string} v */
const csvCell = (v) => /[",\n;]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;

/** CSV of the statement rows (same rows as the PDF). @param {ReturnType<typeof statement>} st */
export function statementCsv(st) {
  const head = [
    "date",
    "kind",
    "type",
    "object",
    "account",
    "amount_usd",
    "balance_after_usd",
    "memo",
  ];
  const lines = st.rows.map((/** @type {any} */ r) =>
    [dateTime(r.at), r.kind, r.label, r.object, r.sub_label, usd(r.amount), usd(r.after), r.memo]
      .map(csvCell).join(",")
  );
  return [head.join(","), ...lines].join("\n") + "\n";
}

/** Receipt data for a finished order (closed, expired or refunded). @param {any} s @param {string} id */
export function receipt(s, id) {
  const o = s.orders.find((/** @type {any} */ x) => x.id === id);
  if (!o || !["closed", "expired", "refunded"].includes(o.status)) return null;
  const back = s.ledger.filter((/** @type {any} */ r) =>
    r.order_id === id && r.account === `user:${o.buyer_id}:available` &&
    (r.kind === "refund" || r.kind === "compensation")
  ).reduce((/** @type {number} */ x, /** @type {any} */ r) => x + r.amount_usd, 0);
  const seller = userOf(s, o.seller_id), buyer = userOf(s, o.buyer_id);
  return {
    order: o,
    seller: seller.shop_name || seller.username,
    buyer: buyer.username,
    paid: o.paid_usd,
    charged: o.charged_usd,
    returned: back,
    generated_at: s.now,
  };
}
