// @ts-check
// Тендеры: root list (Открытые / Мои / Закрытые, model filter, empty state), detail (cancel,
// bids, pick), create, bid, and «Мои тендеры и ставки». Statuses are plain coloured text.
// Data: the core's /tenders, /orders, /keys, /wallet, /cabinet via ctx.call / snapshot (slice 6).
import { esc, money, priceText, shortDateTime } from "../fmt.js?v=b08917e";
import { D, quote } from "../rules/core.js?v=b08917e";
import { shopName, usd } from "../rules/orders.js?v=b08917e";
import { activeBids, code, companyName, findTender, providerOf } from "../rules/tenders.js?v=b08917e";
import { av, ICON, model } from "./p2p.js?v=b08917e";
import { field, wire as wirePick } from "./picker.js?v=b08917e";
import { myIds as groupIds } from "./profile.js?v=b08917e";

/** Ids the viewer acts as: the core knows only the caller; the local demo the person group.
 * @param {any} s */
export const myIds = (s) => s.mode === "api" ? [s.persona] : groupIds(s);

const DAY = 86400e3, MSK = 3 * 3600e3;
/** @param {any} s @param {number} id */
const userOf = (s, id) => s.users.find((/** @type {any} */ u) => u.user_id === id);
const params = () => new URLSearchParams(location.hash.split("?")[1] ?? "");
const $v = (
  /** @type {HTMLElement} */ v,
  /** @type {string} */ sel,
) => /** @type {HTMLInputElement} */ (v.querySelector(sel));
const num = (/** @type {string} */ x) => Number(x.replace(",", ".").replace(/\s/g, ""));
const micro = (/** @type {string} */ x) => Math.round(num(x) * 1e6) || 0;
const cta = (/** @type {string} */ id, /** @type {string} */ text) =>
  `<div class="p2-cta"><button id="${id}" class="btn l" type="button">${text}</button></div>`;
const errBox = (/** @type {string} */ id) =>
  `<div id="${id}" class="p2-err" role="alert" hidden></div>`;
/** @param {HTMLElement} el @param {string|null} msg */
function showErr(el, msg) {
  el.innerHTML = msg ? `${ICON.warn}<span>${esc(msg)}</span>` : "";
  el.hidden = !msg;
}
/** A write for one rendered screen: one at a time (a double tap must not post twice), a refusal
 * shows the server's text. Busy stays on after a success: the screen is re-rendered anyway.
 * @param {any} ctx @param {HTMLElement} err */
function sender(ctx, err) {
  let busy = false;
  /** @param {string} path @param {any} [body] */
  return async (path, body = {}) => {
    if (busy) return null;
    busy = true;
    try {
      return await ctx.call("POST", path, body);
    } catch (e) {
      busy = false;
      showErr(err, /** @type {Error} */ (e).message);
      return null;
    }
  };
}

/** Sim-time countdown: «20 ч 15 мин», «1 д 18 ч». @param {any} s @param {string} iso */
export function left(s, iso) {
  const m = Math.max(0, Math.round((Date.parse(iso) - Date.parse(s.now)) / 60e3));
  const d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60), mm = m % 60;
  return d ? (h ? `${d} д ${h} ч` : `${d} д`) : h ? `${h} ч ${mm} мин` : `${mm} мин`;
}

/** @param {any} s @param {any} t */
function statusWord(s, t) {
  if (t.status === "open") {
    const soon = Date.parse(t.bids_until) - Date.parse(s.now) < DAY;
    return `<span class="tn-left num nw${soon ? " tn-soon" : ""}">${CLOCK}${
      left(s, t.bids_until)
    }</span>`;
  }
  return {
    picking: '<span class="st st-wn">Выбор победителей</span>',
    closed: '<span class="st st-up">Заказы открыты</span>',
    expired: '<span class="st st-mu">Истёк</span>',
    cancelled: '<span class="st st-mu">Отменён</span>',
  }[/** @type {"closed"} */ (t.status)] ?? esc(t.status);
}

/** @param {any} t @param {any} b */
export function bidWord(t, b) {
  if (b.status === "picked") return '<span class="st st-up">Выбрана</span>';
  if (b.status === "active") return '<span class="st st-ac">Ждёт выбора</span>';
  if (t.status === "expired") return '<span class="st st-mu">Истёк</span>';
  if (t.status === "closed") return '<span class="st st-mu">Не выбрана</span>';
  return '<span class="st st-mu">Отозвана</span>';
}

const CLOCK =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
const SNOW =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 4l3 2 3-2M9 20l3-2 3 2"/></svg>';
/** @param {any} s @param {any} t */
function company(s, t, st = true) {
  const u = userOf(s, t.user_id);
  return `<div class="tn-co">${av(u, 32)}<span class="tn-co-n"><b class="nw">${
    esc(companyName(u))
  }</b>${
    u.is_company ? '<span class="tn-tag nw">Компания</span>' : ""
  }</span><span class="sp"></span>${st ? statusWord(s, t) : ""}</div>`;
}
/** The core shows a seller only his own bid plus bids_count. CONTRACT GAP: bids_count also
 * counts withdrawn bids (no active count in that view). @param {any} t */
export const bidCount = (t) =>
  t.bids_count > t.bids.length
    ? t.bids_count
    : ["open", "picking"].includes(t.status)
    ? activeBids(t).length
    : t.bids.length;
/** @param {[string, string, string?][]} cells */
const three = (cells) =>
  `<div class="p2-3">${
    cells.map(([k, v, id]) =>
      `<span><small>${k}</small><b class="num nw"${id ? ` id="${id}"` : ""}>${v}</b></span>`
    ).join("")
  }</div>`;

/** @param {any} s @param {any} t */
function card(s, t) {
  return `<a class="card tn-card" href="#/tender?id=${t.id}" data-id="${t.id}">
    ${company(s, t)}
    <div class="tn-mt">${model(s, t.model)}<small class="num">${code(t)}</small></div>
    ${
    three([["Объём", usd(t.volume_usd)], ["Макс. %", t.max_pct + "%"], [
      "Ставок",
      String(bidCount(t)),
    ]])
  }
    <div class="tn-foot"><span>${SNOW}Бюджет <b class="num">${money(t.budget_usd)}</b>${
    t.frozen_usd ? " заморожен" : ""
  }</span><span>пакет ${t.term_days} дней</span></div></a>`;
}

const empty = (/** @type {string} */ line) =>
  `<div class="tn-empty" id="tn-empty"><p>${
    esc(line)
  }</p><a class="btn" href="#/tender/new">Создать тендер</a></div>`;

// ---- Тендеры root ----
const PLUS =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
let tab = "open";
let flt = "";

/** @param {HTMLElement} view @param {any} s */
export function tenders(view, s) {
  const mine = myIds(s);
  /** @type {Record<string, (t:any)=>boolean>} */
  const by = {
    open: (t) => ["open", "picking"].includes(t.status),
    mine: (t) =>
      mine.includes(t.user_id) ||
      t.bids.some((/** @type {any} */ b) => mine.includes(b.user_id)),
    done: (t) => ["closed", "expired", "cancelled"].includes(t.status),
  };
  const inTab = s.tenders.filter(by[tab]).sort((/** @type {any} */ a, /** @type {any} */ b) =>
    Date.parse(a.bids_until) - Date.parse(b.bids_until)
  );
  const models = [...new Set(inTab.map((/** @type {any} */ t) => t.model))];
  if (flt && !models.includes(flt)) flt = "";
  const list = inTab.filter((/** @type {any} */ t) => !flt || t.model === flt);
  const nOpen = s.tenders.filter(by.open).length;
  const label = (/** @type {string} */ id) =>
    s.models.find((/** @type {any} */ m) => m.id === id)?.label ?? id;
  view.innerHTML =
    `<div class="tn-head"><div><h1 class="disp">Тендеры</h1><p>Компании покупают объём, продавцы ставят %</p></div>
    <a id="tn-new" class="btn tn-btn" href="#/tender/new">${
      s.settings.market_open ? `${PLUS}Создать` : "Рынок закрыт"
    }</a></div>
    <div class="p2-seg tn-seg" role="tablist">${
      [["open", `Открытые <span class="num">${nOpen}</span>`], ["mine", "Мои"], [
        "done",
        "Закрытые",
      ]]
        .map(([k, l]) =>
          `<button type="button" role="tab" data-tab="${k}" aria-selected="${tab === k}"${
            tab === k ? ' class="on"' : ""
          }>${l}</button>`
        ).join("")
    }</div>
    ${
      models.length
        ? `<div class="p2-chips" id="tn-models">${
          [["", "Все модели"], ...models.map((m) => [m, label(m)])].map(([m, l]) =>
            `<button type="button" class="chip${flt === m ? " on" : ""}" data-m="${esc(m)}">${
              esc(l)
            }</button>`
          ).join("")
        }</div>`
        : ""
    }
    <div id="tn-list" class="tn-list">${
      list.length ? list.map((/** @type {any} */ t) => card(s, t)).join("") : empty(
        tab === "open"
          ? "Тендеров пока нет"
          : tab === "mine"
          ? "У вас пока нет тендеров и ставок"
          : "Закрытых тендеров нет",
      )
    }</div>`;
  view.querySelector(".tn-seg")?.addEventListener("click", (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("button");
    if (!b) return;
    tab = /** @type {string} */ (b.dataset.tab);
    tenders(view, s);
  });
  view.querySelector("#tn-models")?.addEventListener("click", (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("button");
    if (!b) return;
    flt = /** @type {string} */ (b.dataset.m);
    tenders(view, s);
  });
}

// ---- detail ----
/** @param {HTMLElement} view @param {any} s @param {any} ctx */
export function detail(view, s, ctx) {
  const t = findTender(s, Number(params().get("id")));
  if (!t) {
    view.innerHTML = `<div class="stub"><b>Тендер не найден</b></div>`;
    return;
  }
  const ids = myIds(s);
  const owner = ids.includes(t.user_id);
  const top = `<div class="card tn-top" id="tn-top">
    ${company(s, t, t.status === "open")}
    <div class="tn-mt tn-mt-l">${model(s, t.model)}<span id="tn-status">${
    t.status === "open" ? '<span class="st st-ac">Приём ставок</span>' : statusWord(s, t)
  }</span></div>
    ${
    three([["Объём", usd(t.volume_usd)], ["Макс. %", t.max_pct + "%"], [
      "Бюджет",
      money(t.budget_usd),
      "tn-budget",
    ]])
  }
    <p class="tn-sub num">${code(t)} · ставки до ${shortDateTime(t.bids_until)} · выбор до ${
    shortDateTime(t.pick_until)
  } · пакет ${t.term_days} дней</p>
    <dl class="p2-kv"><div><dt>Заморожено</dt><dd id="tn-frozen" class="num">${
    money(t.frozen_usd)
  }</dd></div><div><dt>Ставок</dt><dd id="tn-nbids" class="num">${bidCount(t)}</dd></div></dl>
  </div>`;
  view.innerHTML = top + (owner ? ownerPart(s, t) : sellerPart(s, t, ids)) + errBox("tn-err") +
    '<div class="p2-pad"></div>' + ownerCta(t, owner) + sellerCta(t, ids, owner);
  wire(view, t, ctx);
}

/** The detail's writes, on its ids (#tn-err, #tn-cancel, #tn-withdraw, [data-pick], #tn-pick,
 * #pk-*): Lite and Pro draw their own layout and share these. @param {HTMLElement} view
 * @param {any} t @param {any} ctx */
export function wire(view, t, ctx) {
  const err = /** @type {HTMLElement} */ (view.querySelector("#tn-err"));
  const send = sender(ctx, err);
  view.querySelector("#tn-cancel")?.addEventListener("click", async () => {
    if (await send(`/tenders/${t.id}/cancel`)) ctx.render();
  });
  view.querySelector("#tn-withdraw")?.addEventListener("click", async (e) => {
    const b = /** @type {HTMLElement} */ (e.currentTarget);
    if (await send(`/tenders/${t.id}/bids/${b.dataset.bid}/withdraw`)) ctx.render();
  });
  const boxes = /** @type {HTMLInputElement[]} */ ([...view.querySelectorAll("[data-pick]")]);
  if (!boxes.length) return;
  const go = /** @type {HTMLButtonElement} */ (view.querySelector("#tn-pick"));
  const chosen = () => boxes.filter((b) => b.checked).map((b) => Number(b.dataset.pick));
  const upd = () => {
    const ch = chosen();
    const bs = activeBids(t).filter((/** @type {any} */ b) => ch.includes(b.id));
    const v = bs.reduce((/** @type {number} */ x, /** @type {any} */ b) => x + b.volume_usd, 0);
    const pay = bs.reduce(
      (/** @type {number} */ x, /** @type {any} */ b) => x + quote(b.volume_usd, b.pct),
      0,
    );
    const rel = activeBids(t).filter((/** @type {any} */ b) => !ch.includes(b.id)).reduce(
      (/** @type {number} */ x, /** @type {any} */ b) => x + b.deposit_usd,
      0,
    );
    const set = (/** @type {string} */ id, /** @type {string} */ x) =>
      /** @type {HTMLElement} */ (view.querySelector(id)).textContent = x;
    set("#pk-cov", `${usd(v)} из ${usd(t.volume_usd)} · ${Math.round(v * 100 / t.volume_usd)}%`);
    set("#pk-pay", money(pay));
    set("#pk-back", money(Math.max(0, t.frozen_usd - pay)));
    set("#pk-rel", money(rel));
    go.innerHTML = ch.length
      ? `Выбрать ${ch.length} ${ch.length === 1 ? "ставку" : ch.length < 5 ? "ставки" : "ставок"}`
      : "Отметьте ставки";
    go.disabled = !ch.length;
    showErr(err, v > t.volume_usd ? "Больше объёма тендера" : null);
  };
  boxes.forEach((b) => b.onchange = upd);
  upd();
  go.onclick = async () => {
    // the reply's pz_ tokens are not shown here (as before): «Токен выдан» on each order card
    if (await send(`/tenders/${t.id}/pick`, { ids: chosen() })) {
      scrollTo(0, 0);
      ctx.render();
    }
  };
}

/** @param {any} s @param {any} b @param {string} [extra] */
function bidRow(s, b, extra = "") {
  const u = userOf(s, b.user_id);
  return `<div class="tn-bid" data-bid="${b.id}">${extra}${av(u, 36)}<span class="tn-bid-n">
      <b class="nw">${esc(shopName(u))}</b>
      <small class="num nw">залог ${money(b.deposit_usd)}</small></span>
    <span class="tn-bid-r"><b class="num">${b.pct}%</b><small class="num nw">${
    usd(b.volume_usd)
  } · ${money(quote(b.volume_usd, b.pct))}</small></span></div>`;
}

/** @param {any} s @param {any} t */
function ownerPart(s, t) {
  if (t.status === "picking") {
    const bs = activeBids(t);
    if (!bs.length) {
      return `<p class="tn-note">Ставок нет. Окно выбора закроется ${
        shortDateTime(t.pick_until)
      }, бюджет разморозится.</p>`;
    }
    return `<div class="p2-h"><h3>Ставки · ${bs.length}</h3><small>можно несколько, не обязательно дешёвые</small></div>
      <div class="card tn-bids" id="tn-bids">${
      bs.map((/** @type {any} */ b) =>
        `<label class="tn-pick">${
          bidRow(s, b, `<input type="checkbox" data-pick="${b.id}" aria-label="Выбрать ставку">`)
        }</label>`
      ).join("")
    }</div>
      <dl class="card p2-kv p2-kvc" id="tn-sum">
        <div><dt>Покрыто</dt><dd id="pk-cov" class="num"></dd></div>
        <div><dt>В заказы из бюджета</dt><dd id="pk-pay" class="num"></dd></div>
        <div><dt>Вернётся в доступно</dt><dd id="pk-back" class="num"></dd></div>
        <div><dt>Разморозим залог</dt><dd id="pk-rel" class="num"></dd></div>
      </dl>`;
  }
  if (t.status === "closed") return resultPart(s, t);
  if (t.status === "expired") {
    return `<p class="tn-note" id="tn-result">Вы никого не выбрали: всё разморожено. Бюджет ${
      money(t.budget_usd)
    } вернулся в доступно.</p>${bidList(s, t)}`;
  }
  if (t.status === "cancelled") {
    return `<p class="tn-note" id="tn-result">Тендер отменён, бюджет ${
      money(t.budget_usd)
    } разморожен.</p>`;
  }
  return `${
    bidList(s, t)
  }<p class="tn-note">Отменить можно до первой ставки. После дедлайна у вас ${s.settings.tender_pick_hours} ч на выбор, иначе всё разморозится.</p>`;
}

/** @param {any} s @param {any} t */
function bidList(s, t) {
  if (!t.bids.length) return '<p class="tn-note" id="tn-nobids">Ставок пока нет.</p>';
  return `<div class="p2-h"><h3>Ставки · ${t.bids.length}</h3></div><div class="card tn-bids" id="tn-bids">${
    t.bids.map((/** @type {any} */ b) =>
      bidRow(s, b).replace('<span class="tn-bid-r">', `<span class="tn-bid-r">${bidWord(t, b)}`)
    ).join("")
  }</div>`;
}

/** «Открыто N заказа»: one order and token per picked bid. @param {any} s @param {any} t */
function resultPart(s, t) {
  const picked = t.bids.filter((/** @type {any} */ b) => b.status === "picked");
  const os = picked.map((/** @type {any} */ b) =>
    s.orders.find((/** @type {any} */ o) => o.id === b.order_id)
  ).filter(Boolean);
  const pay = os.reduce((/** @type {number} */ x, /** @type {any} */ o) => x + o.paid_usd, 0);
  const n = os.length;
  return `<div class="p2-h"><h3 id="tn-result">Открыто ${n} ${
    n === 1 ? "заказ" : n < 5 ? "заказа" : "заказов"
  }</h3><small>по заказу и pz_-токену на ставку</small></div>
    <div class="tn-orders" id="tn-orders">${
    os.map((/** @type {any} */ o) => {
      const u = userOf(s, o.seller_id);
      return `<a class="card tn-ord" href="#/order?id=${o.id}" data-order="${o.id}">
        <div class="tn-co"><b class="num">${o.id}</b><span class="sp"></span><span class="st st-up">Токен выдан</span></div>
        <div class="tn-co">${av(u, 28)}<span class="nw">${
        esc(shopName(u))
      }</span><span class="sp"></span>${model(s, o.models[0])}</div>
        ${
        three([["Пакет", usd(o.package_usd)], ["Цена", o.price_pct + "%"], [
          "В escrow",
          money(o.paid_usd),
        ]])
      }</a>`;
    }).join("")
  }</div>
    <dl class="card p2-kv p2-kvc">
      <div><dt>Бюджет тендера</dt><dd class="num">${money(t.budget_usd)}</dd></div>
      <div><dt>В заказы</dt><dd class="num" id="tn-paid">${money(pay)}</dd></div>
      <div><dt>Разморожено</dt><dd class="num" id="tn-back">${money(t.budget_usd - pay)}</dd></div>
      ${
    t.bids.filter((/** @type {any} */ b) => b.status === "released").map((/** @type {any} */ b) =>
      `<div><dt>${esc(shopName(userOf(s, b.user_id)))}, не выбран</dt><dd class="num">залог ${
        money(b.deposit_usd)
      } разморожен</dd></div>`
    ).join("")
  }
    </dl>`;
}

/** @param {any} s @param {any} t @param {(number|string)[]} ids */
function sellerPart(s, t, ids) {
  const mine = t.bids.filter((/** @type {any} */ b) => ids.includes(b.user_id)).at(-1);
  const others = t.bids_count > t.bids.length
    ? t.bids_count - t.bids.length // the core hides other bids (gap: withdrawn ones count too)
    : activeBids(t).filter((/** @type {any} */ b) => !ids.includes(b.user_id)).length;
  const head = `<p class="tn-note">Ставок ${bidCount(t)} · чужие % скрыты</p>`;
  if (!mine) return head;
  const k = s.keys?.find((/** @type {any} */ x) => x.id === mine.seller_key_id);
  const o = mine.order_id ? s.orders.find((/** @type {any} */ x) => x.id === mine.order_id) : null;
  return `<div class="card tn-my" id="tn-my">
    <div class="tn-co"><b>Моя ставка</b><span class="sp"></span><span id="tn-my-st">${
    bidWord(t, mine)
  }</span></div>
    <dl class="p2-kv">
      <div><dt>Ваш %</dt><dd class="num">${mine.pct}%</dd></div>
      <div><dt>Объём</dt><dd class="num">${usd(mine.volume_usd)}</dd></div>
      <div><dt>Сумма</dt><dd class="num">${money(quote(mine.volume_usd, mine.pct))}</dd></div>
      <div><dt>Ключ</dt><dd>${esc(k?.label ?? "")} ••••${esc(k?.key_last4 ?? "")}</dd></div>
      <div><dt>Залог</dt><dd class="num" id="tn-my-d">${money(mine.deposit_usd)} ${
    mine.status === "active"
      ? "заморожен"
      : mine.status === "picked"
      ? "держит заказ"
      : "разморожен"
  }</dd></div>
      ${
    o
      ? `<div><dt>Заказ</dt><dd><a class="lk" href="#/order?id=${o.id}" id="tn-my-order">${o.id}</a></dd></div>`
      : ""
  }
    </dl>
    ${
    mine.status === "active" && t.status === "open"
      ? `<button id="tn-withdraw" class="btn p2-ghost tn-wd" type="button" data-bid="${mine.id}">Отозвать ставку</button>`
      : ""
  }</div><p class="tn-note">Других ставок: ${others}</p>`;
}

/** @param {any} t @param {boolean} owner */
function ownerCta(t, owner) {
  if (!owner) return "";
  if (t.status === "open") {
    return `<div class="p2-cta"><button id="tn-cancel" class="btn l p2-ghost" type="button">Отменить тендер</button></div>`;
  }
  if (t.status === "picking" && activeBids(t).length) return cta("tn-pick", "Отметьте ставки");
  return "";
}

/** @param {any} t @param {(number|string)[]} ids @param {boolean} owner */
function sellerCta(t, ids, owner) {
  if (owner || t.status !== "open") return "";
  if (activeBids(t).some((/** @type {any} */ b) => ids.includes(b.user_id))) return "";
  return `<div class="p2-cta"><a id="tn-bid" class="btn l" href="#/tender/bid?id=${t.id}">Сделать ставку</a></div>`;
}

// ---- create ----
/** MSK "YYYY-MM-DDTHH:MM" for a datetime-local input. @param {number} ms */
const localMsk = (ms) => new Date(ms + MSK).toISOString().slice(0, 16);

/** @param {HTMLElement} view @param {any} s @param {any} ctx */
export function create(view, s, ctx) {
  const admin = s.persona === "admin_ops";
  const av0 = admin ? 0 : s.wallet?.available ?? 0;
  const fr0 = admin ? 0 : s.wallet?.frozen ?? 0;
  const defModel = s.models.some((/** @type {any} */ m) => m.id === "claude-sonnet-5.5")
    ? "claude-sonnet-5.5"
    : s.models[0]?.id ?? "";
  view.innerHTML = `
    <label class="co-l p2-lab" for="tc-model">Модель</label>
    ${field(s, "tc-model", defModel)}
    <p class="p2-hint num" id="tc-price"></p>
    <div class="tn-2">
      <span><label class="co-l p2-lab" for="tc-v">Объём, $</label>
      <div class="p2-in"><input id="tc-v" class="num" inputmode="decimal" autocomplete="off" placeholder="${
    usd(s.settings.tender_min_usd).slice(1)
  }"><small>$</small></div>
      <p class="p2-hint num">мин. ${usd(s.settings.tender_min_usd)}</p></span>
      <span><label class="co-l p2-lab" for="tc-pct">Макс. %</label>
      <div class="p2-in"><input id="tc-pct" class="num" inputmode="decimal" autocomplete="off"><small>%</small></div>
      <p class="p2-hint num">от официальной цены</p></span>
    </div>
    <div class="tn-2">
      <span><label class="co-l p2-lab" for="tc-days">Срок пакета, дней</label>
      <div class="p2-in"><input id="tc-days" class="num" inputmode="numeric" value="30"></div>
      <p class="p2-hint">считается от заказа</p></span>
      <span><label class="co-l p2-lab" for="tc-until">Ставки до (МСК)</label>
      <input id="tc-until" class="inp tn-sel num" type="datetime-local" value="${
    localMsk(Date.parse(s.now) + DAY)
  }">
      <p class="p2-hint num" id="tc-left"></p></span>
    </div>
    <div class="card tn-frz"><small>Заморозим бюджет</small>
      <div><b id="tc-budget" class="disp num nw"></b><span id="tc-calc" class="num nw"></span></div>
      <dl class="p2-kv">
        <div><dt>Доступно</dt><dd id="tc-bal" class="num"></dd></div>
        <div><dt>Заморожено</dt><dd id="tc-frz" class="num"></dd></div>
      </dl></div>
    <p class="tn-note">Отменить можно до первой ставки. После дедлайна у вас ${s.settings.tender_pick_hours} ч на выбор, иначе всё разморозится.</p>
    ${errBox("tc-err")}
    <div class="p2-pad"></div>
    ${cta("tc-go", "Разместить тендер")}`;
  wirePick(view, s, "tc-model", { title: "Модель тендера" });
  const err = /** @type {HTMLElement} */ (view.querySelector("#tc-err"));
  const go = /** @type {HTMLButtonElement} */ (view.querySelector("#tc-go"));
  const f = () => ({
    model: $v(view, "#tc-model").value,
    volume_usd: micro($v(view, "#tc-v").value),
    max_pct: num($v(view, "#tc-pct").value) || 0,
    term_days: num($v(view, "#tc-days").value),
    bids_until: (() => {
      const x = Date.parse($v(view, "#tc-until").value + ":00Z");
      return Number.isNaN(x) ? "" : new Date(x - MSK).toISOString();
    })(),
  });
  const upd = () => {
    const x = f();
    const m = s.models.find((/** @type {any} */ y) => y.id === x.model);
    const b = quote(x.volume_usd, x.max_pct);
    const set = (/** @type {string} */ id, /** @type {string} */ v) =>
      /** @type {HTMLElement} */ (view.querySelector(id)).textContent = v;
    set("#tc-price", m ? `Официальная цена ${priceText(m) || "не задана"}` : "");
    set("#tc-budget", money(b));
    set("#tc-calc", `${usd(x.volume_usd)} × ${x.max_pct}%`);
    set("#tc-bal", `${money(av0)} → ${money(av0 - b)}`);
    set("#tc-frz", `${money(fr0)} → ${money(fr0 + b)}`);
    set("#tc-left", x.bids_until ? `через ${left(s, x.bids_until)}` : "");
    go.textContent = `Разместить тендер ${money(b)}`;
    showErr(err, null);
  };
  view.querySelectorAll("input,select").forEach((el) => el.addEventListener("input", upd));
  view.querySelector("#tc-model")?.addEventListener("change", upd);
  upd();
  go.disabled = admin || ctx.banned;
  const send = sender(ctx, err);
  go.onclick = async () => {
    const t = await send("/tenders", f());
    if (t) location.hash = `#/tender?id=${t.id}`;
  };
}

// ---- bid ----
/** The seller wallet behind the persona (the person group bids as its shop). @param {any} s */
const bidder = (s) =>
  myIds(s).map((/** @type {any} */ id) => userOf(s, id)).find((/** @type {any} */ u) =>
    u?.is_seller
  );

/** @param {HTMLElement} view @param {any} s @param {any} ctx */
export function bid(view, s, ctx) {
  const t = findTender(s, Number(params().get("id")));
  const u = bidder(s);
  if (!t) {
    view.innerHTML = `<div class="stub"><b>Тендер не найден</b></div>`;
    return;
  }
  const head = `<div class="card tn-top">${company(s, t)}
    <div class="tn-mt">${model(s, t.model)}<small class="num">${
    code(t)
  } · до ${t.max_pct}%</small></div>
    <p class="tn-sub num">Объём ${usd(t.volume_usd)} · ставок ${
    bidCount(t)
  } · чужие % скрыты</p></div>`;
  if (!u) {
    view.innerHTML = head +
      `<p class="tn-note" id="tb-none">Ставки делают продавцы. Войдите как продавец.</p>`;
    return;
  }
  const prov = providerOf(s, t.model);
  // /keys = the bidder's own keys (local: the shop of the person group, as sellerOf)
  const all = s.keys.filter((/** @type {any} */ k) => k.provider === prov);
  const ok = all.filter((/** @type {any} */ k) => k.status === "active" && k.checked_at);
  if (!ok.length) {
    view.innerHTML = head +
      `<div class="p2-err" id="tb-nokey">${ICON.warn}<span>Нет ключа ${
        esc(prov)
      }: добавьте ключ</span></div><a class="btn l" href="#/seller" id="tb-addkey">Добавить ключ</a>`;
    return;
  }
  const load = (/** @type {any} */ k) => k.load;
  const first = [...ok].sort((a, b) => load(a) - load(b))[0];
  const a0 = s.cabinet?.available ?? 0; // the bidder's Доступно (local: the shop's, as sellerOf)
  view.innerHTML = head + `
    <div class="tn-2">
      <span><label class="co-l p2-lab" for="tb-pct">Ваш %</label>
      <div class="p2-in"><input id="tb-pct" class="num" inputmode="decimal" autocomplete="off" value="${t.max_pct}"><small>%</small></div>
      <p class="p2-hint num">не выше ${t.max_pct}%</p></span>
      <span><label class="co-l p2-lab" for="tb-v">Объём, $</label>
      <div class="p2-in"><input id="tb-v" class="num" inputmode="decimal" autocomplete="off" value="${
    t.volume_usd / 1e6
  }"><small>$</small></div>
      <p class="p2-hint num">из ${usd(t.volume_usd)}</p></span>
    </div>
    <div class="co-l p2-lab">Ключ для заказа</div>
    <div class="card tn-keys" id="tb-keys">${
    all.map((/** @type {any} */ k) => {
      const use = ok.includes(k);
      const why = k.status === "failing"
        ? "не работает"
        : !k.checked_at
        ? "проверяется"
        : `${k.tier ?? ""} · ${load(k)} из ${s.settings.max_orders_per_key} заказов`;
      return `<label class="tn-key${
        use ? "" : " off"
      }"><input type="radio" name="tb-key" value="${k.id}"${k === first ? " checked" : ""}${
        use ? "" : " disabled"
      }><span><b>${esc(k.label ?? "Ключ")} ••••${esc(k.key_last4)}</b><small>${
        esc(why)
      }</small></span></label>`;
    }).join("")
  }</div>
    <dl class="card p2-kv p2-kvc">
      <div><dt>Залог ${s.settings.deposit_pct}% от суммы</dt><dd id="tb-d" class="num"></dd></div>
      <div><dt>Доступно</dt><dd id="tb-bal" class="num"></dd></div>
    </dl>
    <p class="tn-note num" id="tb-what"></p>
    ${errBox("tb-err")}
    <div class="p2-pad"></div>
    ${cta("tb-go", "Сделать ставку")}`;
  const err = /** @type {HTMLElement} */ (view.querySelector("#tb-err"));
  const go = /** @type {HTMLButtonElement} */ (view.querySelector("#tb-go"));
  const f = () => ({
    pct: num($v(view, "#tb-pct").value) || 0,
    volume_usd: micro($v(view, "#tb-v").value),
    seller_key_id: Number(
      /** @type {HTMLInputElement|null} */ (view.querySelector("[name=tb-key]:checked"))?.value,
    ),
  });
  const upd = () => {
    const x = f();
    const d = D(s.settings, x.volume_usd, x.pct);
    const set = (/** @type {string} */ id, /** @type {string} */ v) =>
      /** @type {HTMLElement} */ (view.querySelector(id)).textContent = v;
    set("#tb-d", money(d));
    set("#tb-bal", `${money(a0)} → ${money(a0 - d)}`);
    set(
      "#tb-what",
      `Выберут: заказ ${usd(x.volume_usd)} по ${x.pct}% = ${
        money(quote(x.volume_usd, x.pct))
      } в escrow. Нет: залог вернётся.`,
    );
    go.innerHTML = `Сделать ставку <small class="num">залог ${money(d)}</small>`;
    showErr(err, null);
  };
  view.querySelectorAll("input").forEach((el) => el.addEventListener("input", upd));
  upd();
  go.disabled = ctx.banned;
  const send = sender(ctx, err);
  go.onclick = async () => {
    const x = f();
    // no key ticked: Number(undefined) is NaN and the core 422s «Проверьте поля»
    if (!Number.isInteger(x.seller_key_id)) return showErr(err, "Выберите ключ");
    if (await send(`/tenders/${t.id}/bids`, x)) location.hash = `#/tender?id=${t.id}`;
  };
}

// ---- Мои тендеры и ставки ----
/** @param {HTMLElement} view @param {any} s */
export function mine(view, s) {
  const ids = myIds(s);
  const own = s.tenders.filter((/** @type {any} */ t) => ids.includes(t.user_id)).reverse();
  const bids = s.tenders.flatMap((/** @type {any} */ t) =>
    t.bids.filter((/** @type {any} */ b) => ids.includes(b.user_id)).map((
      /** @type {any} */ b,
    ) => [t, b])
  ).reverse();
  view.innerHTML = `<div class="p2-h"><h3>Мои тендеры</h3></div>
    <div id="my-tenders" class="tn-list">${
    own.length ? own.map((/** @type {any} */ t) => card(s, t)).join("") : empty("Тендеров пока нет")
  }</div>
    <div class="p2-h"><h3>Мои ставки</h3></div>
    <div id="my-bids" class="card tn-bids">${
    bids.length
      ? bids.map((/** @type {any} */ [t, b]) =>
        `<a class="tn-mb" href="#/tender?id=${t.id}" data-bid="${b.id}"><span>${
          model(s, t.model)
        }<small class="num nw">${code(t)} · ${b.pct}% · ${usd(b.volume_usd)} · залог ${
          money(b.deposit_usd)
        }</small></span>${bidWord(t, b)}</a>`
      ).join("")
      : '<p class="tn-note">Ставок пока нет.</p>'
  }</div>`;
}
