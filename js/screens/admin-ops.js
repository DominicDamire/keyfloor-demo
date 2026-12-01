// @ts-check
// Admin ops (admin_ops, desktop, from AdminOps.dc.html): Споры (list + detail with the order
// numbers and the original chat), Выводы (approve / reject with a reason), Пользователи (search,
// ban / unban), Тендеры · Лоты · Объявления на покупку (admin cancel), Валидатор (rejects +
// backfill groups). Sub-pages ride on the query: #/admin/ops?t=wd · …&d=<dispute id>.
import { esc, maskKey, money, shortDateTime } from "../fmt.js?v=4beb2db";
import { get } from "../store.js?v=4beb2db";
import { bal } from "../ledger.js?v=4beb2db";
import { shopName, usd } from "../rules/orders.js?v=4beb2db";
import { maxRefund, resolveDispute, view as chatView } from "../rules/disputes.js?v=4beb2db";
import { decideWithdrawal } from "../rules/wallet.js?v=4beb2db";
import { ban, banError, cancelObject, findUsers, unban } from "../rules/admin.js?v=4beb2db";
import { code as lotCode, leader } from "../rules/auction.js?v=4beb2db";
import { activeBids, code as tenderCode, companyName } from "../rules/tenders.js?v=4beb2db";

/** A result or error line; it shows until the next action. */
let msg = { text: "", bad: false };
/** Armed confirm: "refund:2" · "reject:1" · "wr:1" · "ban:5" · "tender:1" · "lot:lot:1" · "ad:2". */
let arm = "";
let banReason = "";
let banErr = "";
let wrReason = "";
let q = "";
/** @type {Record<string, string>} */
let st = { tenders: "all", lots: "all", buyads: "all" };
let vf = { reason: "", source: "" };

/** Nav for every admin page (08a + 08b): [href, label, count?] under two headings. @param {any} s @param {string} here */
export function adminNav(s, here) {
  const open = s.disputes.filter((/** @type {any} */ d) => d.status === "open").length;
  const wd = s.withdrawals.filter((/** @type {any} */ w) => w.status === "pending").length;
  const a = (/** @type {string} */ h, /** @type {string} */ l, n = 0) =>
    `<a href="${h}"${h === here ? ' class="on" aria-current="page"' : ""}>${l}${
      n ? `<i class="ad-n">${n}</i>` : ""
    }</a>`;
  return `<div class="ad-mic">Управление</div>${a("#/admin", "Параметры")}${
    a("#/admin?t=sim", "Симулятор")
  }${a("#/admin/ops", "Споры", open)}${a("#/admin/ops?t=wd", "Выводы", wd)}${
    a("#/admin/ops?t=users", "Пользователи")
  }${a("#/admin?t=ledger", "Проводки")}<div class="ad-mic ad-mic2">Рынок</div>${
    a("#/admin/ops?t=tenders", "Тендеры")
  }${a("#/admin/ops?t=lots", "Лоты аукциона")}${
    a("#/admin/ops?t=buyads", "Объявления на покупку")
  }${a("#/admin/ops?t=validator", "Валидатор")}`;
}

/** @param {any} s @param {number} id */
const userOf = (s, id) => s.users.find((/** @type {any} */ u) => u.user_id === id);
/** @param {any} s @param {string} id */
const modelLabel = (s, id) => s.models.find((/** @type {any} */ m) => m.id === id)?.label ?? id;
/** Plain coloured status text. @param {string} word @param {"up"|"wn"|"dn"|"mute"} tone */
const status = (word, tone) => `<span class="ad-st ${tone}">${esc(word)}</span>`;
/** One line + one action. @param {string} id @param {string} line @param {string} act */
const empty = (id, line, act) => `<div class="ad-empty" id="${id}"><p>${esc(line)}</p>${act}</div>`;
const msgLine = () =>
  msg.text
    ? `<p class="${msg.bad ? "ad-err ad-msg" : "ad-flash"}" id="op-msg">${esc(msg.text)}</p>`
    : "";

// ---- disputes ----
/** @param {any} s @param {any} d @param {boolean} sel */
function disputeRow(s, d, sel) {
  const won = d.status === "buyer_won";
  const amt = d.status === "open"
    ? "до " + money(maxRefund(s, orderOf(s, d.order_id)))
    : won && (d.resolution?.refund_usd ?? d.max_refund_usd) != null
    ? money(d.resolution?.refund_usd ?? d.max_refund_usd)
    : "—";
  const word = d.status === "open"
    ? status("Ждёт решения", "wn")
    : status(won ? "В пользу покупателя" : "В пользу продавца", won ? "up" : "mute");
  return `<a class="ad-drow${
    sel ? " on" : ""
  }" href="#/admin/ops?d=${d.id}" data-dispute="${d.id}"><b class="mono">${
    esc(d.order_id)
  }</b><span>${esc(d.buyer.username)} → ${esc(d.seller.username)}<small>${
    esc(modelLabel(s, d.model))
  } · ${d.kind === "auto" ? "автоспор" : "качество"} · ${
    esc(shortDateTime(d.opened_at ?? d.resolved_at ?? s.now))
  }</small></span><span class="ad-dr"><b class="num">${amt}</b>${word}</span></a>`;
}

/** @param {any} s @param {string} id */
const orderOf = (s, id) => s.orders.find((/** @type {any} */ o) => o.id === id);

/** @param {any} s @param {any} d */
function disputeDetail(s, d) {
  const o = orderOf(s, d.order_id);
  if (!o) return "";
  const facts = [
    ["Покупатель", d.buyer.username],
    ["Продавец", d.seller.username],
    ["Ключ", d.seller.key_last4 ? maskKey(d.seller.key_last4) : "—"],
    ["Модель", modelLabel(s, d.model)],
    ["Пакет", `${usd(o.package_usd)} по ${o.price_pct}%`],
    ["Оплачено", money(o.paid_usd)],
    ["Использовано", money(o.used_usd)],
    ["Списано", money(o.charged_usd)],
    ["В эскроу", money(bal(s, "escrow:" + o.id))],
    ["Можно вернуть", d.status === "open" ? money(maxRefund(s, o)) : "—"],
  ].map(([k, v]) => `<div><dt>${k}</dt><dd class="num">${esc(v)}</dd></div>`).join("");
  const chat = chatView(s, "admin_ops", o.id).msgs.map((/** @type {any} */ m) =>
    `<li class="${m.author}"><small>${
      m.author === "system"
        ? "Система"
        : m.author === "buyer"
        ? d.buyer.username
        : d.seller.username
    } · ${esc(shortDateTime(m.created_at))}</small><p>${m.html}${
      m.has_image ? ' <i class="ad-mute">· картинка</i>' : ""
    }</p></li>`
  ).join("");
  const refund = maxRefund(s, o);
  const decide = d.status !== "open"
    ? `<p class="ad-flash" id="dp-done">${
      d.status === "buyer_won"
        ? `Решено в пользу покупателя · возврат ${money(d.resolution?.refund_usd ?? 0)}`
        : "Решено в пользу продавца · жалоба отклонена, списания продолжаются"
    }</p>`
    : arm === `refund:${d.id}` || arm === `reject:${d.id}`
    ? `<p class="ad-hint" id="dp-confirm">${
      arm.startsWith("refund")
        ? `Вернуть ${money(refund)} покупателю ${esc(d.buyer.username)}? Комиссия не возвращается.`
        : "Отклонить жалобу? Списания по заказу продолжатся."
    }</p><div class="ad-act ad-left"><button class="btn${
      arm.startsWith("refund") ? "" : " btn-dn"
    }" type="button" id="dp-yes" data-yes="${arm}">Подтвердить</button><button class="btn btn-o" type="button" data-arm="">Отмена</button></div>`
    : `<div class="ad-act ad-left"><button class="btn" type="button" id="dp-refund" data-arm="refund:${d.id}">Вернуть ${
      money(refund)
    }</button><button class="btn btn-o" type="button" id="dp-reject" data-arm="reject:${d.id}">Отклонить жалобу</button></div>`;
  return `<section class="ad-card" id="dp"><h3>Спор по ${esc(o.id)} <span>${esc(o.source)}${
    o.ref ? " · " + esc(o.ref) : ""
  }</span></h3>
    <dl class="ad-facts">${facts}</dl>
    ${d.buyer_note ? `<p class="ad-note2">Жалоба: «${esc(d.buyer_note)}»</p>` : ""}
    <div class="ad-sub">Чат заказа · админ видит оригинал, подсвечено то, что скрыто от сторон</div>
    <ul class="ad-chat" id="dp-chat">${chat}</ul>
    <div class="ad-sub">Решение</div>${decide}</section>`;
}

/** @param {any} s @param {URLSearchParams} p */
function disputesPage(s, p) {
  const open = s.disputes.filter((/** @type {any} */ d) => d.status === "open");
  const done = s.disputes.filter((/** @type {any} */ d) => d.status !== "open");
  const id = Number(p.get("d") ?? open[0]?.id ?? 0);
  const d = s.disputes.find((/** @type {any} */ x) => x.id === id);
  return `<div class="ad-t"><h1>Споры</h1><p>Жалобы покупателей на качество. Пока спор открыт, списания по заказу стоят.</p></div>
    ${msgLine()}
    <div class="ad-split"><div class="ad-col">
    <section class="ad-card"><h3>Ждут решения <span>${open.length}</span></h3><div id="dp-open">${
    open.map((/** @type {any} */ x) => disputeRow(s, x, x.id === id)).join("") ||
    empty(
      "dp-open-empty",
      "Открытых жалоб нет.",
      '<a class="btn btn-o" href="#/admin?t=ledger">Открыть проводки</a>',
    )
  }</div></section>
    <section class="ad-card"><h3>Решённые <span>${done.length}</span></h3><div id="dp-done-list">${
    done.map((/** @type {any} */ x) => disputeRow(s, x, x.id === id)).join("") ||
    empty(
      "dp-done-empty",
      "Решённых споров пока нет.",
      '<a class="btn btn-o" href="#/admin/ops">К открытым</a>',
    )
  }</div></section></div>
    <div class="ad-col">${d ? disputeDetail(s, d) : ""}</div></div>`;
}

// ---- withdrawals ----
/** @param {any} s */
function withdrawalsPage(s) {
  const pend = s.withdrawals.filter((/** @type {any} */ w) => w.status === "pending");
  const done = s.withdrawals.filter((/** @type {any} */ w) => w.status !== "pending").reverse();
  const who = (/** @type {any} */ w) => {
    const u = userOf(s, w.user_id);
    return `<b>${esc(shopName(u))}</b> · ${u.is_seller ? "продавец" : "покупатель"}`;
  };
  const auto = s.settings.auto_withdraw_max_usd;
  const rows = pend.map((/** @type {any} */ w) => {
    const checks = [
      ...(w.checks ?? []).map((/** @type {any} */ c) => c.text),
      ...(w.auto ? [] : [`Больше ${usd(auto)}: ручная проверка`]),
    ].map((t) => `<li>${esc(t)}</li>`).join("");
    const rej = arm === `wr:${w.id}`;
    return `<div class="ad-wrow" data-w="${w.id}"><div class="ad-wtop"><span>${who(w)}<small>${
      esc(shortDateTime(w.created_at))
    } · ${esc(w.asset)} ${esc(w.network)} · ${esc(w.address_masked)}</small></span><b class="num">${
      money(w.amount_usd)
    }</b></div>${checks ? `<ul class="ad-checks">${checks}</ul>` : ""}${
      rej
        ? `<div class="ad-rej"><input class="ad-in" id="wr-reason" placeholder="Причина отказа — увидит пользователь" value="${
          esc(wrReason)
        }" autocomplete="off"><button class="btn btn-dn" type="button" data-wr-yes="${w.id}">Отклонить вывод</button><button class="btn btn-o" type="button" data-arm="">Отмена</button></div>`
        : `<div class="ad-act ad-left"><button class="btn" type="button" data-wa="${w.id}">Одобрить вывод</button><button class="btn btn-o" type="button" data-arm="wr:${w.id}">Отклонить</button></div>`
    }</div>`;
  }).join("");
  const hist = done.map((/** @type {any} */ w) =>
    `<tr data-w="${w.id}"><td class="nw">${
      esc(shortDateTime(w.decided_at ?? w.created_at))
    }</td><td>${who(w)}</td><td>${w.auto ? "авто" : esc(w.decided_by ?? "")}${
      w.reason ? `<small>${esc(w.reason)}</small>` : ""
    }</td><td>${
      w.status === "paid" ? status("Выплачен", "up") : status("Отклонён", "dn")
    }</td><td class="num nw">${money(w.amount_usd)}</td></tr>`
  ).join("");
  return `<div class="ad-t"><h1>Выводы</h1><p>До ${
    usd(auto)
  } включительно выводы проходят автоматически, остальные ждут решения. Отказ — с причиной, деньги возвращаются в Доступно.</p></div>
    ${msgLine()}
    <section class="ad-card"><h3>Ждут решения <span>${pend.length}</span></h3><div id="wd-pend">${
    rows ||
    empty(
      "wd-empty",
      `Заявок на одобрение нет. Минимум ${usd(s.settings.min_withdraw_usd)}. До ${
        usd(auto)
      } включительно выводы проходят автоматически.`,
      '<a class="btn btn-o" href="#/admin?t=ledger">Открыть проводки</a>',
    )
  }</div></section>
    <section class="ad-card"><h3>Решённые и автоматические</h3><table class="ad-tbl" id="wd-hist"><thead><tr><th>Когда</th><th>Кто</th><th>Решил</th><th>Статус</th><th>Сумма</th></tr></thead><tbody>${
    hist || '<tr><td colspan="5" class="ad-mute">Пока ничего</td></tr>'
  }</tbody></table></section>`;
}

// ---- users ----
/** @param {any} s */
function usersPage(s) {
  const list = findUsers(s, q);
  const rows = list.map((/** @type {any} */ u) => {
    const role = u.is_seller ? "Продавец" : "Покупатель";
    const act = !u.is_seller
      ? '<span class="ad-mute">—</span>'
      : u.banned
      ? `<button class="btn btn-o" type="button" data-unban="${u.user_id}">Разблокировать</button>`
      : `<button class="btn btn-o" type="button" data-arm="ban:${u.user_id}">Заблокировать</button>`;
    const panel = arm === `ban:${u.user_id}`
      ? `<tr class="ad-panel"><td colspan="6"><div class="ad-rej"><input class="ad-in" id="ban-reason" placeholder="Причина — увидит продавец" value="${
        esc(banReason)
      }" autocomplete="off"><button class="btn btn-dn" type="button" data-ban-yes="${u.user_id}">Заблокировать ${
        esc(shopName(u))
      }</button><button class="btn btn-o" type="button" data-arm="">Отмена</button></div><p class="ad-err" id="ban-err">${
        esc(banErr)
      }</p><p class="ad-hint">Объявления продавца снимутся, открытые заказы доживут.</p></td></tr>`
      : "";
    return `<tr data-user="${u.user_id}"><td><b>${esc(u.username)}</b>${
      u.shop_name && u.shop_name !== u.username ? `<small>магазин ${esc(u.shop_name)}</small>` : ""
    }</td><td>${role}</td><td>${
      u.is_company ? `${ICON_CO}${esc(u.company_name ?? "")}` : "—"
    }</td><td class="num">${u.stats?.deals ?? "—"}</td><td>${
      u.banned
        ? status("Заблокирован", "dn") + (u.ban_reason ? `<small>${esc(u.ban_reason)}</small>` : "")
        : status("Активен", "up")
    }</td><td class="ad-act">${act}</td></tr>${panel}`;
  }).join("");
  return `<div class="ad-t"><h1>Пользователи</h1><p>Поиск по началу username или названия магазина. Компании отмечены флагом. Блокировать можно только продавцов.</p></div>
    ${msgLine()}
    <section class="ad-card"><div class="ad-filt ad-filt2"><input class="ad-in" id="us-q" placeholder="username или магазин" value="${
    esc(q)
  }" autocomplete="off"><button class="btn" type="button" id="us-go">Найти</button><button class="btn btn-o" type="button" id="us-clear">Сбросить</button></div>
    ${
    rows
      ? `<table class="ad-tbl" id="us-list"><thead><tr><th>Пользователь</th><th>Роль</th><th>Компания</th><th>Сделки</th><th>Статус</th><th></th></tr></thead><tbody>${rows}</tbody></table>`
      : empty(
        "us-empty",
        "Никого не нашли.",
        '<button class="btn btn-o" type="button" id="us-reset">Сбросить фильтр</button>',
      )
  }</section>`;
}
const ICON_CO =
  '<svg class="ad-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 21V5l8-2v18M12 9h8v12M7 8h2M7 12h2M7 16h2M15 13h2M15 17h2"/></svg>';

// ---- tenders · lots · buy ads ----
const OBJ = /** @type {Record<string, any>} */ ({
  tenders: {
    h1: "Тендеры",
    kind: "tender",
    list: (/** @type {any} */ s) => s.tenders,
    st: {
      open: ["Идут ставки", "up"],
      picking: ["Выбор победителей", "wn"],
      closed: ["Закрыт", "mute"],
      expired: ["Истёк", "mute"],
      cancelled: ["Отменён", "dn"],
    },
    empty: "Тендеров с этим статусом нет.",
  },
  lots: {
    h1: "Лоты аукциона",
    kind: "lot",
    list: (/** @type {any} */ s) => s.lots,
    st: {
      open: ["Идут торги", "up"],
      won: ["Продан", "mute"],
      no_bids: ["Без ставок", "mute"],
      cancelled: ["Отменён", "dn"],
    },
    empty: "Лотов с этим статусом нет.",
  },
  buyads: {
    h1: "Объявления на покупку",
    kind: "ad",
    list: (/** @type {any} */ s) => s.buy_ads,
    st: {
      active: ["Активно", "up"],
      paused: ["На паузе", "wn"],
      filled: ["Исполнено", "mute"],
      cancelled: ["Отменено", "dn"],
    },
    empty: "Объявлений с этим статусом нет.",
  },
});

/** [ref, owner, model, volume · %, frozen, locks, bids] for one object. @param {any} s @param {string} t @param {any} x */
function cells(s, t, x) {
  const owner = (/** @type {number} */ id) => {
    const u = userOf(s, id);
    return u.is_company ? companyName(u) : shopName(u);
  };
  if (t === "tenders") {
    const live = activeBids(x);
    return [
      `tender:${x.id}`,
      tenderCode(x),
      owner(x.user_id),
      x.model,
      `${usd(x.volume_usd)} · до ${x.max_pct}%`,
      money(x.frozen_usd),
      money(live.reduce((/** @type {number} */ a, /** @type {any} */ b) => a + b.deposit_usd, 0)),
      x.bids.length ? `${live.length} из ${x.bids.length}` : "—",
    ];
  }
  if (t === "lots") {
    const top = leader(x);
    return [
      x.id,
      lotCode(x),
      owner(x.user_id),
      x.model,
      `${usd(x.volume_usd)} · старт ${x.start_pct}%`,
      money(x.frozen_usd),
      x.status === "open" ? money(x.deposit_usd) : "—",
      top
        ? `${shopName(userOf(s, top.user_id))} ${top.pct}%`
        : x.bids.length
        ? `ставок: ${x.bids.length}`
        : "—",
    ];
  }
  return [
    `ad:${x.id}`,
    `ad:${x.id}`,
    owner(x.user_id),
    x.model,
    `${usd(x.volume_usd)} · до ${x.max_pct}%`,
    money(x.frozen_usd),
    "—",
    `осталось ${usd(x.remaining_usd)}`,
  ];
}

/** @param {any} s @param {string} t */
function objectsPage(s, t) {
  const o = OBJ[t], f = st[t];
  const all = o.list(s);
  const list = all.filter((/** @type {any} */ x) => f === "all" || x.status === f);
  const tabs = [["all", "Все"], ...Object.entries(o.st).map(([k, [w]]) => [k, w])].map(([k, l]) =>
    `<button type="button" class="ad-tab${k === f ? " on" : ""}" data-st="${k}">${esc(l)} <i>${
      k === "all" ? all.length : all.filter((/** @type {any} */ x) => x.status === k).length
    }</i></button>`
  ).join("");
  const rows = list.map((/** @type {any} */ x) => {
    const [ref, label, owner, model, vol, frozen, locks, bids] = cells(s, t, x);
    const [w, tone] = o.st[x.status] ?? [x.status, "mute"];
    const key = `${o.kind}:${x.id}`;
    const row = `<tr data-ref="${esc(ref)}"><td><b class="mono">${esc(label)}</b><small>${
      status(w, tone)
    }</small></td><td>${esc(owner)}</td><td>${esc(modelLabel(s, model))}</td><td class="num nw">${
      esc(vol)
    }</td><td class="num nw">${frozen}</td><td class="num nw">${locks}</td><td class="nw">${
      esc(bids)
    }</td><td class="ad-act">${
      arm === key
        ? ""
        : `<button class="btn btn-o" type="button" data-arm="${esc(key)}">Отменить</button>`
    }</td></tr>`;
    const cf = arm === key
      ? `<tr class="ad-panel"><td colspan="8"><div class="ad-rej"><span>Снять ${
        esc(ref)
      }? Заморозки и залоги вернутся сразу, открытые заказы доживут.</span><button class="btn btn-dn" type="button" data-cancel-yes="${
        esc(key)
      }">Да, снять</button><button class="btn btn-o" type="button" data-arm="">Назад</button></div></td></tr>`
      : "";
    return row + cf;
  }).join("");
  return `<div class="ad-t"><h1>${o.h1}</h1><p>Снятие администратором работает в любом нефинальном статусе: заморозки и залоги отпускаются, открытые заказы доживают. Финальный статус снять нельзя.</p></div>
    ${msgLine()}
    <section class="ad-card"><div class="ad-tabs" id="ob-tabs">${tabs}</div>${
    rows
      ? `<table class="ad-tbl" id="ob-list"><thead><tr><th>ID · статус</th><th>Владелец</th><th>Модель</th><th>Объём · %</th><th>Заморожено</th><th>Залог продавцов</th><th>${
        t === "lots" ? "Лидер" : t === "tenders" ? "Ставки" : "Остаток"
      }</th><th></th></tr></thead><tbody>${rows}</tbody></table>`
      : empty(
        "ob-empty",
        o.empty,
        '<button class="btn btn-o" type="button" data-st="all">Показать все</button>',
      )
  }</section>`;
}

// ---- validator ----
const REASON = /** @type {Record<string, string>} */ ({
  pz_token: "pz_-токен KeyFloor",
  duplicate: "Дубль ключа",
});

/** @param {any} s */
function validatorPage(s) {
  const rej = s.validator_rejects.filter((/** @type {any} */ r) =>
    (!vf.reason || r.reason === vf.reason) && (!vf.source || r.source === vf.source)
  );
  const rows = rej.map((/** @type {any} */ r) => {
    const u = userOf(s, r.user_id);
    const why = r.pz_origin
      ? ` · ${esc(r.pz_origin.shop_name)}, заказ ${esc(r.pz_origin.order_id)}`
      : r.duplicate_of
      ? ` · уже у ${esc(r.duplicate_of.username)}`
      : "";
    return `<tr><td class="nw">${esc(shortDateTime(r.created_at))}</td><td>${
      esc(u ? shopName(u) : "—")
    }</td><td>${esc(r.provider)}</td><td class="mono">${esc(maskKey(r.key_last4))}</td><td>${
      esc(REASON[r.reason] ?? r.reason)
    }<small>${why}</small></td><td class="mono">${esc(r.source)}</td></tr>`;
  }).join("");
  const sel = (
    /** @type {string} */ id,
    /** @type {string} */ v,
    /** @type {[string, string][]} */ opts,
  ) =>
    `<select class="ad-in" id="${id}">${
      opts.map(([k, l]) => `<option value="${k}"${k === v ? " selected" : ""}>${l}</option>`).join(
        "",
      )
    }</select>`;
  const groups = (s.backfill_groups ?? []).map((
    /** @type {number[]} */ g,
    /** @type {number} */ i,
  ) =>
    `<div class="ad-bf" data-group="${i}"><div class="ad-sub">Группа ${
      i + 1
    } · флаг · дубль · ключи не сняты автоматически</div>${
      g.map((id) => {
        const k = s.seller_keys.find((/** @type {any} */ x) => x.id === id);
        const u = k && userOf(s, k.user_id);
        const live = k && s.sell_ads.some((/** @type {any} */ a) => a.seller_key_id === id && a.on);
        return `<div class="ad-bfrow"><b>${esc(u ? shopName(u) : "—")}</b><span>${
          esc(k?.provider ?? "—")
        }</span><span class="mono">${
          k ? esc(maskKey(k.key_last4)) : "—"
        }</span><span class="ad-mute">${
          live ? "объявление с этим ключом на рынке" : "объявлений нет"
        }</span></div>`;
      }).join("")
    }</div>`
  ).join("");
  return `<div class="ad-t"><h1>Валидатор</h1><p>Ключ не попал на рынок, если это pz_-токен KeyFloor или его уже выставил другой продавец. Видны только последние 4 символа.</p></div>
    <section class="ad-card"><h3>Отказы при добавлении ключа <span id="vl-n">${rej.length}</span></h3>
    <div class="ad-filt ad-filt3">${
    sel("vl-reason", vf.reason, [["", "Все причины"], ["pz_token", "pz_-токен"], [
      "duplicate",
      "Дубль",
    ]])
  }${
    sel("vl-source", vf.source, [["", "Все источники"], ["add", "add · при добавлении"], [
      "backfill",
      "backfill · скан",
    ]])
  }</div>${
    rows
      ? `<table class="ad-tbl" id="vl-list"><thead><tr><th>Когда</th><th>Продавец</th><th>Провайдер</th><th>Ключ</th><th>Причина</th><th>Источник</th></tr></thead><tbody>${rows}</tbody></table>`
      : empty(
        "vl-empty",
        "Отказов с этой причиной нет.",
        '<button class="btn btn-o" type="button" id="vl-reset">Сбросить фильтр</button>',
      )
  }</section>
    <section class="ad-card" id="bf"><h3>Флаги после сканирования (backfill) <span id="bf-n">${
    (s.backfill_groups ?? []).length
  }</span></h3><p class="ad-hint">Скан уже выставленных ключей нашёл дубли. Это только флаг для проверки: решает админ существующими средствами.</p>${
    groups ||
    empty(
      "bf-empty",
      "Флагов нет.",
      '<a class="btn btn-o" href="#/admin/ops?t=users">Открыть пользователей</a>',
    )
  }</section>`;
}

/** @param {unknown} e */
const errText = (e) => {
  const m = e instanceof Error ? e.message : String(e);
  return m === "already_resolved" ? "Спор уже решён" : m;
};

/** @param {HTMLElement} view @param {any} s @param {any} ctx */
export function adminOps(view, s, ctx) {
  if (s.persona !== "admin_ops") {
    view.innerHTML =
      `<div class="stub"><b>Админка</b><p>Открывается под admin_ops: «Войти как» → admin_ops.</p></div>`;
    return;
  }
  const p = new URLSearchParams(location.hash.split("?")[1] ?? "");
  const t = p.get("t") ?? "";
  const here = t ? `#/admin/ops?t=${t}` : "#/admin/ops";
  const page = t === "wd"
    ? withdrawalsPage(s)
    : t === "users"
    ? usersPage(s)
    : OBJ[t]
    ? objectsPage(s, t)
    : t === "validator"
    ? validatorPage(s)
    : disputesPage(s, p);
  view.innerHTML = `<div class="ad" id="ad"><nav class="ad-nav" aria-label="Админка">${
    adminNav(s, here)
  }<p class="ad-note">Это симулятор. Деньги, ключи и пользователи ненастоящие, время двигается вручную.</p></nav>
    <div class="ad-main">${page}</div></div>`;
  const root = /** @type {HTMLElement} */ (view.querySelector("#ad"));
  const again = () => adminOps(view, get(), ctx);
  const val = (/** @type {string} */ id) =>
    /** @type {HTMLInputElement|null} */ (root.querySelector(id))?.value ?? "";
  /** Commit; a refusal (state untouched) shows its text. @param {(st:any)=>void} fn @param {string} ok */
  const run = (fn, ok) => {
    arm = "";
    try {
      ctx.commit(fn);
      msg = { text: ok, bad: false };
    } catch (e) {
      msg = { text: errText(e), bad: true };
    }
    again();
  };

  root.addEventListener("click", (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("button");
    if (!b) return;
    const ds = b.dataset;
    if (ds.arm !== undefined) {
      if (ds.arm.startsWith("ban:") && !arm.startsWith("ban:")) banErr = "";
      arm = ds.arm;
      msg = { text: "", bad: false };
      again();
    } else if (ds.yes) {
      const [act, id] = ds.yes.split(":");
      const d = s.disputes.find((/** @type {any} */ x) => x.id === Number(id));
      run(
        (st) => resolveDispute(st, Number(id), act === "refund" ? "buyer" : "seller", "admin_ops"),
        act === "refund"
          ? `${d.order_id}: возврат покупателю ${d.buyer.username}`
          : `${d.order_id}: жалоба отклонена, списания продолжаются`,
      );
    } else if (ds.wa) {
      const w = s.withdrawals.find((/** @type {any} */ x) => x.id === Number(ds.wa));
      run(
        (st) => decideWithdrawal(st, Number(ds.wa), "approve", "admin_ops"),
        `Вывод ${money(w.amount_usd)} одобрен · выплачен`,
      );
    } else if (ds.wrYes) {
      wrReason = val("#wr-reason");
      const w = s.withdrawals.find((/** @type {any} */ x) => x.id === Number(ds.wrYes));
      const r = wrReason;
      run(
        (st) => decideWithdrawal(st, Number(ds.wrYes), "reject", "admin_ops", r),
        `Вывод ${money(w.amount_usd)} отклонён · деньги вернулись в Доступно`,
      );
      if (msg.bad && msg.text === "Укажите причину") {
        arm = `wr:${ds.wrYes}`;
        again();
      } else wrReason = "";
    } else if (ds.banYes) {
      const id = Number(ds.banYes);
      banReason = val("#ban-reason");
      banErr = banError(s, id, banReason);
      if (banErr) return again();
      const r = banReason;
      run((st) => ban(st, id, r), `${shopName(userOf(s, id))} заблокирован · объявления сняты`);
      banReason = "";
    } else if (ds.unban) {
      const id = Number(ds.unban);
      run((st) => unban(st, id), `${shopName(userOf(s, id))} разблокирован`);
    } else if (ds.cancelYes) {
      const [kind, ...rest] = ds.cancelYes.split(":");
      const raw = rest.join(":");
      const id = kind === "lot" ? raw : Number(raw);
      const ref = kind === "lot" ? raw : `${kind}:${raw}`;
      run(
        (st) => cancelObject(st, /** @type {any} */ (kind), id, "admin_ops"),
        `${ref} снят · заморозки и залоги вернулись`,
      );
    } else if (ds.st) {
      st = { ...st, [t]: ds.st };
      arm = "";
      again();
    } else if (b.id === "us-go") {
      q = val("#us-q");
      arm = "";
      again();
    } else if (b.id === "us-clear" || b.id === "us-reset") {
      q = "";
      again();
    } else if (b.id === "vl-reset") {
      vf = { reason: "", source: "" };
      again();
    }
  });
  root.querySelector("#us-q")?.addEventListener("keydown", (e) => {
    if (/** @type {KeyboardEvent} */ (e).key === "Enter") {
      q = val("#us-q");
      again();
    }
  });
  for (const id of ["#vl-reason", "#vl-source"]) {
    root.querySelector(id)?.addEventListener("change", () => {
      vf = { reason: val("#vl-reason"), source: val("#vl-source") };
      again();
    });
  }
}
