// @ts-check
// Pro view (Binance Pro «Orders / Trade history» density) of #/orders, #/order, #/buyads, #/my-ads.
// Same reads as Lite (main.js ROUTES). Money never moves here: #/order reuses Lite's receipt and chat,
// #/buyads and #/my-ads draw Lite's own screen first (its handlers, confirm, form, errors) and only
// swap its cards for table rows, moving Lite's action buttons into them.
//
// CONTRACT GAP (pro-orders): a sell ad (/cabinet `ads`) carries no fill history: no amount sold,
// order count or last order per ad, so the Продажа table has no «Продано» / «Заказы» columns
// (buy ads do carry order_ids and remaining_usd, so Покупка has them).
import { esc, money, shortDateTime } from "../fmt.js?v=4beb2db";
import { shopName, usd } from "../rules/orders.js?v=4beb2db";
import { disputeRow, forget, lg, logo, receipt, statusWord, TICK } from "./p2p.js?v=4beb2db";
import { buyads as liteBuyads } from "./buyads.js?v=4beb2db";
import { myAds as liteMyAds } from "./seller.js?v=4beb2db";
import { myIds } from "./profile.js?v=4beb2db";

/** @param {any} s @param {number} id */
const userOf = (s, id) => s.users.find((/** @type {any} */ u) => u.user_id === id);
/** @param {any} s @param {string} id */
const label = (s, id) => s.models.find((/** @type {any} */ m) => m.id === id)?.label ?? id;
/** Logo + model name, one line; `short` = the board's short name (p2p.js TICK) for table cells.
 * @param {any} s @param {string} id @param {boolean} [short] */
const mdl = (s, id, short = false) =>
  `<span class="po-m nw">${lg(logo(id))}${
    esc(short && TICK.find(([t]) => t === id)?.[1] || label(s, id))
  }</span>`;
const params = () => new URLSearchParams(location.hash.split("?")[1] ?? "");
const FINISHED = ["closed", "expired", "refunded"];

// ---- #/orders: one table, side tabs, sortable columns ----
let tab = "all";
/** @type {{k: "t"|"p"|"v", d: 1|-1}} */
let sort = { k: "t", d: -1 };
/** @type {Record<string, (o:any) => number>} */
const KEY = {
  t: (o) => Date.parse(o.created_at),
  p: (o) => o.price_pct,
  v: (o) => o.package_usd,
};

/** @param {HTMLElement} view @param {any} s */
export function orders(view, s) {
  forget();
  const me = myIds(s);
  const buy = (/** @type {any} */ o) => me.includes(o.buyer_id);
  const mine = s.orders.filter((/** @type {any} */ o) => buy(o) || me.includes(o.seller_id));
  const n = { all: mine.length, bought: 0, sold: 0 };
  for (const o of mine) buy(o) ? n.bought++ : n.sold++;
  const list = mine.filter((/** @type {any} */ o) => tab === "all" || (tab === "bought") === buy(o))
    .sort((/** @type {any} */ a, /** @type {any} */ b) =>
      (KEY[sort.k](a) - KEY[sort.k](b)) * sort.d ||
      Date.parse(b.created_at) - Date.parse(a.created_at)
    );
  const pkg = list.reduce((/** @type {number} */ x, /** @type {any} */ o) => x + o.package_usd, 0);
  const paid = list.reduce((/** @type {number} */ x, /** @type {any} */ o) => x + o.paid_usd, 0);
  const th = (/** @type {"t"|"p"|"v"} */ k, /** @type {string} */ l) =>
    `<button type="button" data-sort="${k}" aria-sort="${
      sort.k === k ? (sort.d < 0 ? "descending" : "ascending") : "none"
    }"${sort.k === k ? ' class="on"' : ""}>${l}<i>${
      sort.k === k ? (sort.d < 0 ? "↓" : "↑") : "↕"
    }</i></button>`;
  view.innerHTML = `
    <div class="pr-tabs" role="tablist" id="po-tabs">${
    [["all", "Все"], ["bought", "Купленные"], ["sold", "Проданные"]].map(([k, l]) =>
      `<button type="button" role="tab" data-tab="${k}" aria-selected="${tab === k}"${
        tab === k ? ' class="on"' : ""
      }>${l} <span class="num">${n[/** @type {"all"} */ (k)]}</span></button>`
    ).join("")
  }</div>
    <div class="pr-sum po-sum"><span class="nw" id="po-n">${list.length} заказов</span><span class="nw">пакеты <b class="num" id="po-pkg">${
    usd(pkg)
  }</b> · оплачено <b class="num" id="po-paid">${money(paid)}</b></span></div>
    <div class="po-t" role="table" aria-label="Мои заказы">
      <div class="po-h" role="row"><span role="columnheader">Заказ / модель</span><span role="columnheader">${
    th("p", "%")
  }</span><span role="columnheader">${th("v", "Пакет")}</span><span role="columnheader">${
    th("t", "Время")
  }</span></div>
      <div id="po-list">${
    list.length
      ? list.map((/** @type {any} */ o) =>
        `<a class="po-r" role="row" href="#/order?id=${esc(o.id)}" data-id="${esc(o.id)}">
        <span class="po-c1" role="cell"><b class="num nw">${esc(o.id)}</b><small class="nw">${
          mdl(s, o.models[0], true)
        }${o.models.length > 1 ? ` +${o.models.length - 1}` : ""}</small></span>
        <span class="po-c3" role="cell"><b class="num nw" data-pct>${o.price_pct}%</b><small class="nw ${
          buy(o) ? "up" : "dn"
        }" data-side>${buy(o) ? "Покупка" : "Продажа"}</small></span>
        <span class="po-c3" role="cell"><b class="num nw" data-pkg>${
          usd(o.package_usd)
        }</b><small class="num nw" data-paid>${money(o.paid_usd)}</small></span>
        <span class="po-c4" role="cell"><span data-st>${
          statusWord(o)
        }</span><small class="num nw">${shortDateTime(o.created_at)}</small></span>
      </a>`
      ).join("")
      : `<p class="pr-none po-none">${
        tab === "sold" ? "Продаж пока нет." : "Покупок пока нет."
      } <a class="lk" href="#/p2p">К рынкам</a></p>`
  }</div>
    </div>`;
  view.onclick = (e) => {
    const t = /** @type {HTMLElement} */ (e.target);
    const b = /** @type {HTMLElement|null} */ (t.closest("button[data-tab]"));
    const h = /** @type {HTMLElement|null} */ (t.closest("button[data-sort]"));
    if (b) tab = /** @type {string} */ (b.dataset.tab);
    else if (h) {
      const k = /** @type {"t"} */ (h.dataset.sort);
      sort = { k, d: sort.k === k ? /** @type {1|-1} */ (-sort.d) : -1 };
    } else return;
    orders(view, s);
  };
}

// ---- #/order: key/value sheet, Lite's actions ----
/** @param {HTMLElement} view @param {any} s @param {any} ctx */
export function order(view, s, ctx) {
  forget();
  const id = params().get("id") ?? "";
  const o = s.order;
  if (!o) {
    view.innerHTML = `<div class="stub"><p>Заказ не найден.</p></div>`;
    return;
  }
  const seller = userOf(s, o.seller_id), buyer = userOf(s, o.buyer_id);
  const k = s.seller_keys.find((/** @type {any} */ x) => x.id === o.seller_key_id);
  const pct = Math.min(100, Math.round(o.used_usd / o.package_usd * 100));
  const side = myIds(s).includes(o.buyer_id) ? "Покупка" : "Продажа";
  const log = o.usage.slice().reverse();
  const kv = (/** @type {string} */ dt, /** @type {string} */ dd, idx = "") =>
    `<div><dt>${dt}</dt><dd class="num nw"${idx ? ` id="${idx}"` : ""}>${dd}</dd></div>`;
  view.innerHTML = `
    <div class="po-oh"><b class="disp num nw" id="po-id">${esc(id)}</b><span id="po-status">${
    statusWord(o)
  }</span><span class="sp"></span><span class="nw ${
    side === "Покупка" ? "up" : "dn"
  }">${side}</span></div>
    <div class="po-sub nw">${esc(shopName(seller))} → @${esc(buyer.username)} · ${
    shortDateTime(o.created_at)
  }</div>
    <div class="po-use"><div class="po-bar" aria-label="Использовано ${pct}%"><i style="width:${pct}%"></i></div><span class="num nw" id="po-pct">${pct}% · ${
    money(o.used_usd)
  } из ${usd(o.package_usd)}</span></div>
    <dl class="po-kv" id="po-kv">
      <div class="po-ms"><dt>Модели</dt><dd>${
    o.models.map((/** @type {string} */ m) => mdl(s, m)).join("")
  }</dd></div>
      ${kv("Цена", `${o.price_pct}% от прайса`)}
      ${kv("Пакет", usd(o.package_usd) + " по прайсу")}
      ${kv("Оплачено", money(o.paid_usd), "po-paid")}
      ${kv("Использовано", money(o.used_usd), "po-used")}
      ${kv("Списано", money(o.charged_usd), "po-charged")}
      ${kv("В эскроу", money(o.escrow_usd), "po-escrow")}
      ${kv("Залог продавца", money(o.deposit_usd))}
      ${
    kv(
      "Токен",
      `<code>pz_••••${esc(o.token_last8.slice(-4))}</code> · ${
        o.token_revoked
          ? '<span class="st st-mu">отозван</span>'
          : '<span class="st st-up">активен</span>'
      }`,
    )
  }
      ${kv("Ключ продавца", `••••${esc(k?.key_last4)}${k?.tier ? " · " + esc(k.tier) : ""}`)}
      ${kv("Создан", shortDateTime(o.created_at))}
      ${
    kv(
      o.closed_at ? "Закрыт" : "Действует до",
      shortDateTime(o.closed_at ?? o.expires_at),
      "po-end",
    )
  }${disputeRow(s, id)}
    </dl>
    <div class="po-acts">
      <button id="ord-pdf" class="btn p2-ghost" type="button"${
    FINISHED.includes(o.status) ? "" : " disabled"
  }>Чек (PDF)</button>
      <a id="ord-chat" class="btn p2-ghost" href="#/chat?order=${esc(id)}">Чат</a>
    </div>
    <div class="pr-bt"><b>Использование</b><span class="mic" id="po-n">${log.length} запросов</span></div>
    ${
    log.length
      ? `<div class="po-t po-lt" role="table" aria-label="Использование">
      <div class="po-h" role="row"><span role="columnheader">Время</span><span role="columnheader">Модель</span><span role="columnheader">Токены</span><span role="columnheader">Цена</span></div>
      <div id="po-log">${
        log.map((/** @type {any} */ u) =>
          `<div class="po-r" role="row"><span class="num nw" role="cell">${
            shortDateTime(u.at).split(", ")[1]
          }</span><span class="nw" role="cell">${
            mdl(s, u.model, true)
          }</span><span class="num nw" role="cell">${(u.in_tokens / 1000).toFixed(1)}k / ${
            (u.out_tokens / 1000).toFixed(1)
          }k</span><span class="po-c3" role="cell"><b class="num nw">${
            money(u.cost_usd)
          }</b><small class="num nw">${money(u.charged_usd)}</small></span></div>`
        ).join("")
      }</div></div>`
      : '<p class="pr-none">Запросов пока не было.</p>'
  }`;
  view.querySelector("#ord-pdf")?.addEventListener("click", () => receipt(ctx, id));
}

// ---- #/buyads: Lite's screen, its cards as table rows ----
const BA_ST = /** @type {Record<string, string>} */ ({
  active: '<span class="st st-up">Активно</span>',
  paused: '<span class="st st-mu">На паузе</span>',
  filled: '<span class="st st-mu">Исполнено</span>',
});

/** @param {HTMLElement} view @param {any} s @param {any} ctx */
export function buyads(view, s, ctx) {
  liteBuyads(view, s, ctx, () => buyads(view, s, ctx));
  const cards = [...view.querySelectorAll(".ba-card[data-ad]")];
  if (!cards.length) return; // Lite's empty state stays
  const box = document.createElement("div");
  box.className = "po-t po-ba";
  box.id = "po-ba";
  box.setAttribute("role", "table");
  box.innerHTML =
    `<div class="po-h" role="row"><span role="columnheader">Объявление</span><span role="columnheader">Макс. %</span><span role="columnheader">Остаток</span><span role="columnheader">Заморожено</span></div>`;
  for (const c of cards) {
    const a = s.buy_ads.mine.find((/** @type {any} */ x) =>
      x.id === Number(/** @type {HTMLElement} */ (c).dataset.ad)
    );
    const n = a.order_ids.length;
    const row = document.createElement("div");
    row.className = "po-br" + (a.status === "active" ? "" : " mu");
    row.dataset.ad = String(a.id);
    row.innerHTML = `<div class="po-r" role="row">
      <span class="po-c1" role="cell"><b class="num nw">BA-${a.id}<em>${
      BA_ST[a.status] ?? esc(a.status)
    }</em></b><small>${mdl(s, a.model, true)} · мин. ${usd(a.min_order_usd)}</small></span>
      <span class="po-c2 num" role="cell" data-pct>${a.max_pct}%</span>
      <span class="po-c3" role="cell"><b class="num nw" data-rest>${
      usd(a.remaining_usd)
    }</b><small class="num nw">из ${usd(a.volume_usd)}</small></span>
      <span class="po-c4" role="cell"><b class="num nw" data-frozen>${
      money(a.frozen_usd)
    }</b><small class="num nw">${
      n ? `${n} зак. · ${esc(a.order_ids.at(-1))}` : "заказов нет"
    }</small></span>
    </div>`;
    // Lite's own confirm, buttons and error slot: its click handler serves them unchanged
    for (const el of c.querySelectorAll(".ba-cf, .ba-acts, .ba-err")) row.append(el);
    box.append(row);
  }
  cards[0].before(box);
  for (const c of cards) c.remove();
}

// ---- #/my-ads: Lite's screen (form, limits, handlers), its ad cards as table rows ----
/** @param {HTMLElement} view @param {any} s @param {any} ctx */
export function myAds(view, s, ctx) {
  liteMyAds(view, s, ctx, () => myAds(view, s, ctx));
  const list = view.querySelector("#ad-list");
  const cards = [...view.querySelectorAll("#ad-list .sl-ad[data-id]")];
  if (!list || !cards.length) return; // not a seller / no ads: Lite's stub stays
  const keys = s.cabinet.keys;
  const box = document.createElement("div");
  box.className = "po-t po-sa";
  box.setAttribute("role", "table");
  box.innerHTML =
    `<div class="po-h" role="row"><span role="columnheader">Объявление</span><span role="columnheader">%</span><span role="columnheader">Объём</span><span role="columnheader">Лимит</span></div>`;
  for (const c of cards) {
    const a = s.cabinet.ads.find((/** @type {any} */ x) =>
      x.id === Number(/** @type {HTMLElement} */ (c).dataset.id)
    );
    const k = keys.find((/** @type {any} */ x) => x.id === a.seller_key_id);
    const row = document.createElement("div");
    row.className = "po-br" + (a.on ? "" : " mu");
    row.dataset.id = String(a.id);
    row.innerHTML = `<div class="po-r" role="row">
      <span class="po-c1" role="cell"><b class="num nw">#${a.id}<em data-on>${
      a.on ? '<span class="st st-up">Включено</span>' : '<span class="st st-mu">Выключено</span>'
    }</em></b><small class="nw">${
      a.models.map((/** @type {string} */ m) =>
        esc(TICK.find(([t]) => t === m)?.[1] || label(s, m))
      )
        .join(" · ")
    }</small></span>
      <span class="po-c2 num" role="cell" data-pct>${a.pct ?? "—"}%</span>
      <span class="po-c3" role="cell"><b class="num nw" data-vol>${
      usd(a.volume_usd)
    }</b><small class="num nw">${k ? "••••" + esc(k.key_last4) : "—"}</small></span>
      <span class="po-c4" role="cell"><b class="num nw">${
      usd(a.min_usd)
    }</b><small class="num nw">– ${usd(a.max_usd)}</small></span>
    </div>`;
    for (const el of c.querySelectorAll(".sl-acts, .ad-err")) row.append(el);
    box.append(row);
  }
  list.replaceChildren(box);
}
