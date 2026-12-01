// @ts-check
// Pro view (Binance Pro density) of Тендеры and Аукцион: a tender table, tender detail with its bid
// ladder by % (like an order book), a lot table, lot detail with its bid ladder and the bid form
// inline. Same reads and the same writes as Lite: every write goes through Lite's wire() /
// wireLot() on the same element ids, so the money stays in the engine (local) or the core (API).
// Countdowns run on s.now (the core clock in API mode); nothing ticks on wall time.
// CONTRACT GAP (shown as-is, nothing invented):
// - core tenders' bids_count counts withdrawn bids too (same as Lite's card);
// - core /lots sends no bidder ids, so other bidders on the ladder show as •••;
// - no public trade history (filled tenders / sold lots across users), so no "recent trades" tape.
import { esc, money, shortDateTime } from "../fmt.js?v=061c0ce";
import { ctaLabel, quote } from "../rules/core.js?v=061c0ce";
import { shopName, usd } from "../rules/orders.js?v=061c0ce";
import { code as lotCode, timeLeft } from "../rules/auction.js?v=061c0ce";
import { activeBids, code, companyName, findTender } from "../rules/tenders.js?v=061c0ce";
import {
  BID_ST,
  bidsTxt,
  HLABEL,
  hms,
  label,
  left as lotLeft,
  nameOf,
  pl,
  role,
  status as lotStatus,
  topBid,
  who,
  wireLot,
} from "./auction.js?v=061c0ce";
import { lg, logo } from "./p2p.js?v=061c0ce";
import { bidCount, bidWord, left, myIds, wire } from "./tenders.js?v=061c0ce";

const DAY = 86400e3;
/** @param {any} s @param {number} id */
const userOf = (s, id) => s.users.find((/** @type {any} */ u) => u.user_id === id);
const params = () => new URLSearchParams(location.hash.split("?")[1] ?? "");
/** @param {string} key @param {[string, string][]} tabs @param {string} on */
const tabBar = (key, tabs, on) =>
  `<div class="pr-tabs" role="tablist" id="${key}">${
    tabs.map(([k, l]) =>
      `<button type="button" role="tab" data-t="${k}" aria-selected="${on === k}"${
        on === k ? ' class="on"' : ""
      }>${l}</button>`
    ).join("")
  }</div>`;
/** Table head. @param {string} cls @param {string[]} cols */
const head = (cls, cols) =>
  `<div class="${cls} pt-h" role="row">${
    cols.map((c) => `<span role="columnheader">${c}</span>`).join("")
  }</div>`;
/** A two-line cell. @param {string} b @param {string} [sm] @param {string} [attr] */
const cell = (b, sm = "", attr = "") =>
  `<span role="cell"><b class="num nw"${attr}>${b}</b>${
    sm ? `<small class="nw">${sm}</small>` : ""
  }</span>`;
/** @param {[string, string, string?][]} cells */
const kv = (cells) =>
  `<div class="pr-kv">${
    cells.map(([k, v, id]) =>
      `<span><small>${k}</small><b class="num nw"${id ? ` id="${id}"` : ""}>${v}</b></span>`
    ).join("")
  }</div>`;
const errBox = (/** @type {string} */ id) =>
  `<div id="${id}" class="p2-err" role="alert" hidden></div>`;

// ---- #/tenders in Pro: the tender table ----
let tab = "open";

/** Last column: time left on the core clock while bids or the pick run, else the status word.
 * @param {any} s @param {any} t */
function when(s, t) {
  if (t.status === "open" || t.status === "picking") {
    const until = t.status === "open" ? t.bids_until : t.pick_until;
    const soon = Date.parse(until) - Date.parse(s.now) < DAY;
    return `<span role="cell"${soon ? ' class="pt-soon"' : ""}><b class="num nw" data-left>${
      left(s, until)
    }</b><small class="nw">${t.status === "open" ? "приём" : "выбор"}</small></span>`;
  }
  /** @type {Record<string, [string, string]>} */
  const W = {
    closed: ["Заказы", "открыты"],
    expired: ["Истёк", ""],
    cancelled: ["Отменён", ""],
  };
  const [b, sm] = W[t.status] ?? [t.status, ""];
  return `<span role="cell" class="pt-mu"><b class="nw" data-left>${esc(b)}</b>${
    sm ? `<small class="nw">${sm}</small>` : ""
  }</span>`;
}

/** @param {HTMLElement} view @param {any} s */
export function tenders(view, s) {
  const ids = myIds(s);
  // the same three filters as Lite's tenders()
  /** @type {Record<string, (t:any)=>boolean>} */
  const by = {
    open: (t) => ["open", "picking"].includes(t.status),
    mine: (t) =>
      ids.includes(t.user_id) || t.bids.some((/** @type {any} */ b) => ids.includes(b.user_id)),
    done: (t) => ["closed", "expired", "cancelled"].includes(t.status),
  };
  const open = s.tenders.filter(by.open);
  const list = s.tenders.filter(by[tab]).sort((/** @type {any} */ a, /** @type {any} */ b) =>
    Date.parse(a.bids_until) - Date.parse(b.bids_until)
  );
  const budget = open.reduce(
    (/** @type {number} */ n, /** @type {any} */ t) => n + t.budget_usd,
    0,
  );
  view.innerHTML = `
    <div class="pr-sum"><span class="nw" id="pt-sum">${open.length} открытых · бюджет <b class="num">${
    usd(budget)
  }</b></span><a class="lk nw" id="tn-new" href="#/tender/new">${
    ctaLabel(s, "Создать тендер")
  }</a></div>
    ${
    tabBar("pt-tabs", [["open", `Открытые ${open.length}`], ["mine", "Мои"], [
      "done",
      "Закрытые",
    ]], tab)
  }
    <div class="pt-tb" id="pt-list" role="table" aria-label="Тендеры">
      ${head("pt-tr", ["Компания / модель", "Макс %", "Ставок", "Бюджет", "Осталось"])}
      ${
    list.length
      ? list.map((/** @type {any} */ t) =>
        `<a class="pt-tr" role="row" href="#/tender?id=${t.id}" data-id="${t.id}">
        <span class="pt-n" role="cell"><b class="nw">${
          esc(companyName(userOf(s, t.user_id)))
        }</b><small class="pt-ws">${lg(logo(t.model))}<span class="pt-el" data-model>${
          esc(label(s, t.model))
        } · ${code(t)}</span></small></span>
        ${cell(t.max_pct + "%", usd(t.volume_usd), " data-max")}
        ${cell(String(bidCount(t)), "", " data-bids")}
        ${cell(usd(t.budget_usd), t.frozen_usd ? "заморожен" : "", " data-budget")}
        ${when(s, t)}
      </a>`
      ).join("")
      : `<p class="pr-none pt-pad" id="tn-empty">${
        tab === "open"
          ? "Тендеров пока нет"
          : tab === "mine"
          ? "У вас пока нет тендеров и ставок"
          : "Закрытых тендеров нет"
      }</p>`
  }
    </div>
    <p class="pr-foot">Компании покупают объём, продавцы ставят %: чем ниже %, тем дешевле заказ.</p>`;
  view.onclick = (e) => {
    const b = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (e.target).closest(
      "#pt-tabs [data-t]",
    ));
    if (!b) return;
    tab = b.dataset.t ?? "open";
    tenders(view, s);
  };
}

// ---- #/tender?id=N in Pro: the bid ladder ----
/** Bids by % (lowest first: the cheapest for the company on top), each with the volume covered
 * from the top down, as an order book's running total. @param {any[]} bids */
function ladder(bids) {
  let n = 0;
  return [...bids].sort((a, b) => a.pct - b.pct).map((b) => ({ b, cum: n += b.volume_usd }));
}

/** @param {HTMLElement} view @param {any} s @param {any} ctx */
export function tender(view, s, ctx) {
  view.onclick = null; // the table's tab handler lives on #view
  const t = findTender(s, Number(params().get("id")));
  if (!t) {
    view.innerHTML = `<div class="stub"><b>Тендер не найден</b></div>`;
    return;
  }
  const ids = myIds(s);
  const owner = ids.includes(t.user_id);
  const picking = owner && t.status === "picking";
  const until = t.status === "picking" ? t.pick_until : t.bids_until;
  const state = t.status === "open"
    ? `Приём ставок · ещё ${left(s, t.bids_until)}`
    : t.status === "picking"
    ? `Выбор победителей · ещё ${left(s, t.pick_until)}`
    : { closed: "Заказы открыты", expired: "Истёк", cancelled: "Отменён" }[
      /** @type {"closed"} */ (t.status)
    ] ?? t.status;
  const top = `<div class="pr-hd">${lg(logo(t.model))}<span><b class="disp">${
    esc(label(s, t.model))
  }</b><small class="nw">${esc(companyName(userOf(s, t.user_id)))} · ${code(t)}</small></span></div>
    <div class="pr-px"><b class="disp num" id="pt-max">${t.max_pct}%</b><small>макс.</small><span class="pt-st${
    t.status === "open" || t.status === "picking" ? "" : " pt-mu"
  }" id="tn-status">${esc(state)}</span></div>
    ${
    kv([["Объём", usd(t.volume_usd)], ["Бюджет", money(t.budget_usd), "tn-budget"], [
      "Заморожено",
      money(t.frozen_usd),
      "tn-frozen",
    ]])
  }
    ${
    kv([["Ставок", String(bidCount(t)), "tn-nbids"], ["Пакет", `${t.term_days} дней`], [
      t.status === "picking" ? "Выбор до" : "Ставки до",
      shortDateTime(until),
    ]])
  }`;
  view.innerHTML = top + (owner ? ownerPart(s, t, picking) : sellerPart(s, t, ids)) +
    errBox("tn-err") + buttons(t, ids, owner);
  wire(view, t, ctx); // Lite's cancel / withdraw / pick on the same ids
  // «Сделать ставку» lands where «Отозвать ставку» was: a double tap's 2nd tap is ignored
  view.querySelector("#tn-withdraw")?.addEventListener("click", () => void (wdAt = Date.now()));
  view.querySelector("#tn-bid")?.addEventListener("click", (e) => {
    if (Date.now() - wdAt < HOLD) e.preventDefault();
  });
}
/** When «Отозвать ставку» was last tapped; HOLD ms covers a double tap. */
let wdAt = 0;
const HOLD = 700;

/** One ladder row. @param {any} s @param {any} t @param {{b:any, cum:number}} x
 * @param {boolean} pick @param {boolean} [own] */
function bidRow(s, t, x, pick, own = false) {
  const b = x.b;
  const tag = pick ? "label" : "div";
  return `<${tag} class="pt-or${own ? " own" : ""}" data-bid="${b.id}"><i style="width:${
    Math.min(100, x.cum / t.volume_usd * 100).toFixed(1)
  }%"></i><span class="pt-p">${
    pick ? `<input type="checkbox" data-pick="${b.id}" aria-label="Выбрать ставку">` : ""
  }<b class="num">${b.pct}%</b></span><span><span class="nw">${
    esc(shopName(userOf(s, b.user_id)))
  }${own ? " · ваша" : ""}</span><small class="nw">${
    pick ? `залог ${money(b.deposit_usd)}` : bidWord(t, b)
  }</small></span><span class="num">${usd(b.volume_usd)}</span><span class="num">${
    money(quote(b.volume_usd, b.pct))
  }</span></${tag}>`;
}

const LAD_HEAD = head("pt-or", ["%", "Продавец", "Объём", "Сумма"]);

/** The company sees every bid. @param {any} s @param {any} t @param {boolean} picking */
function ownerPart(s, t, picking) {
  const bs = picking ? activeBids(t) : t.bids;
  const rows = ladder(bs);
  const book = bs.length
    ? `<div class="pr-bt"><b>Ставки · ${bs.length}</b><span class="mic">${
      picking ? "отметьте одну или несколько" : "по % · полоса = покрытие объёма"
    }</span></div>
    <div class="pt-ob" id="tn-bids">${LAD_HEAD}${
      rows.map((x) => bidRow(s, t, x, picking)).join("")
    }</div>`
    : `<p class="pr-none" id="tn-nobids">${
      picking
        ? `Ставок нет. Окно выбора закроется ${shortDateTime(t.pick_until)}, бюджет разморозится.`
        : "Ставок пока нет."
    }</p>`;
  if (picking && bs.length) {
    return book + `<dl class="pr-dl" id="tn-sum">
      <div><dt>Покрыто</dt><dd id="pk-cov" class="num nw"></dd></div>
      <div><dt>В заказы из бюджета</dt><dd id="pk-pay" class="num nw"></dd></div>
      <div><dt>Вернётся в доступно</dt><dd id="pk-back" class="num nw"></dd></div>
      <div><dt>Разморозим залог</dt><dd id="pk-rel" class="num nw"></dd></div>
    </dl>`;
  }
  if (t.status === "closed") return book + orders(s, t);
  if (t.status === "expired") {
    return `<p class="pt-note" id="tn-result">Вы никого не выбрали: всё разморожено. Бюджет ${
      money(t.budget_usd)
    } вернулся в доступно.</p>${book}`;
  }
  if (t.status === "cancelled") {
    return `<p class="pt-note" id="tn-result">Тендер отменён, бюджет ${
      money(t.budget_usd)
    } разморожен.</p>`;
  }
  return book +
    (t.status === "open"
      ? `<p class="pt-note">Отменить можно до первой ставки. После дедлайна у вас ${s.settings.tender_pick_hours} ч на выбор, иначе всё разморозится.</p>`
      : "");
}

/** Closed: one order per picked bid. @param {any} s @param {any} t */
function orders(s, t) {
  const os = t.bids.filter((/** @type {any} */ b) => b.status === "picked")
    .map((/** @type {any} */ b) => s.orders.find((/** @type {any} */ o) => o.id === b.order_id))
    .filter(Boolean);
  const pay = os.reduce((/** @type {number} */ x, /** @type {any} */ o) => x + o.paid_usd, 0);
  return `<div class="pr-bt"><b id="tn-result">Открыто ${os.length} ${
    pl(os.length, ["заказ", "заказа", "заказов"])
  }</b><span class="mic">заказ и pz_-токен на ставку</span></div>
    <div class="pt-ob" id="tn-orders">${head("pt-od", ["Заказ", "Продавец", "Цена", "В escrow"])}${
    os.map((/** @type {any} */ o) =>
      `<a class="pt-od" href="#/order?id=${esc(o.id)}" data-order="${esc(o.id)}"><b class="num">${
        esc(o.id)
      }</b><span class="nw">${
        esc(shopName(userOf(s, o.seller_id)))
      }</span><span class="num">${o.price_pct}%</span><span class="num">${
        money(o.paid_usd)
      }</span></a>`
    ).join("")
  }</div>
    <dl class="pr-dl">
      <div><dt>Бюджет тендера</dt><dd class="num nw">${money(t.budget_usd)}</dd></div>
      <div><dt>В заказы</dt><dd class="num nw" id="tn-paid">${money(pay)}</dd></div>
      <div><dt>Разморожено</dt><dd class="num nw" id="tn-back">${
    money(t.budget_usd - pay)
  }</dd></div>
    </dl>`;
}

/** A seller sees only his own bid: the others' % stay sealed (the core does not send them).
 * @param {any} s @param {any} t @param {(number|string)[]} ids */
function sellerPart(s, t, ids) {
  const mine = t.bids.filter((/** @type {any} */ b) => ids.includes(b.user_id)).at(-1);
  const others = t.bids_count > t.bids.length
    ? t.bids_count - t.bids.length // the core hides other bids (gap: withdrawn ones count too)
    : activeBids(t).filter((/** @type {any} */ b) => !ids.includes(b.user_id)).length;
  const note = `<p class="pt-note" id="pt-sealed">Ставок ${
    bidCount(t)
  } · чужие % скрыты · других ставок: ${others}</p>`;
  if (!mine) return note;
  const k = s.keys?.find((/** @type {any} */ x) => x.id === mine.seller_key_id);
  const o = mine.order_id ? s.orders.find((/** @type {any} */ x) => x.id === mine.order_id) : null;
  return `<div class="pr-bt"><b>Моя ставка</b><span id="tn-my-st">${bidWord(t, mine)}</span></div>
    <div class="pt-ob">${LAD_HEAD}${
    bidRow(s, t, { b: mine, cum: mine.volume_usd }, false, true)
  }</div>
    <dl class="pr-dl" id="tn-my">
      <div><dt>Ключ</dt><dd class="nw">${esc(k?.label ?? "")} ••••${
    esc(k?.key_last4 ?? "")
  }</dd></div>
      <div><dt>Залог</dt><dd class="num nw" id="tn-my-d">${money(mine.deposit_usd)} ${
    mine.status === "active"
      ? "заморожен"
      : mine.status === "picked"
      ? "держит заказ"
      : "разморожен"
  }</dd></div>
      ${
    o
      ? `<div><dt>Заказ</dt><dd><a class="lk" href="#/order?id=${esc(o.id)}" id="tn-my-order">${
        esc(o.id)
      }</a></dd></div>`
      : ""
  }
    </dl>${note}`;
}

/** The screen's one action, inline (Pro has no sticky bar). @param {any} t
 * @param {(number|string)[]} ids @param {boolean} owner */
function buttons(t, ids, owner) {
  const btn = (/** @type {string} */ id, /** @type {string} */ txt, ghost = false) =>
    `<button id="${id}" class="btn l pt-btn${
      ghost ? " p2-ghost" : ""
    }" type="button">${txt}</button>`;
  if (owner) {
    if (t.status === "open") return btn("tn-cancel", "Отменить тендер", true);
    if (t.status === "picking" && activeBids(t).length) return btn("tn-pick", "Отметьте ставки");
    return "";
  }
  if (t.status !== "open") return "";
  const mine = activeBids(t).find((/** @type {any} */ b) => ids.includes(b.user_id));
  if (mine) {
    return `<button id="tn-withdraw" class="btn l pt-btn p2-ghost" type="button" data-bid="${mine.id}">Отозвать ставку</button>`;
  }
  return `<a id="tn-bid" class="btn l pt-btn" href="#/tender/bid?id=${t.id}">Сделать ставку</a>`;
}

// ---- #/auction in Pro: the lot table ----
let ltab = "all";

/** @param {HTMLElement} view @param {any} s */
export function auction(view, s) {
  const open = s.lots.filter((/** @type {any} */ l) => l.status === "open")
    .sort((/** @type {any} */ a, /** @type {any} */ b) => timeLeft(s, a) - timeLeft(s, b));
  const done = s.lots.filter((/** @type {any} */ l) => l.status !== "open").reverse();
  const soon = open.filter((/** @type {any} */ l) => timeLeft(s, l) < 3600e3).length;
  // Lite's four filters (auction.js) plus its «Завершённые» list as a fifth tab
  /** @type {Record<string, (l: any) => boolean>} */
  const by = {
    all: () => true,
    soon: (l) => timeLeft(s, l) < 3600e3,
    // the person group (1 + 2) owns its lots in both modes, as role() and the core's same()
    mine: (l) => role(s, l, {}).mine,
    bids: (l) => l.bids.some((/** @type {any} */ b) => b.mine),
  };
  const list = ltab === "done" ? done : open.filter(by[ltab]);
  view.innerHTML = `
    <div class="pr-sum"><span class="nw" id="au-sum">${open.length} ${
    pl(open.length, ["лот", "лота", "лотов"])
  }${soon ? ` · ${soon} в течение часа` : ""}</span><a class="lk nw" id="au-new" href="#/lot-new">${
    ctaLabel(s, "Выставить лот")
  }</a></div>
    ${
    tabBar("pt-ltabs", [
      ["all", `Идут ${open.length}`],
      ["soon", "Скоро конец"],
      [
        "mine",
        "Мои лоты",
      ],
      ["bids", "Мои ставки"],
      ["done", "Завершённые"],
    ], ltab)
  }
    <div class="pt-tb" id="au-lots" role="table" aria-label="Лоты">
      ${head("pt-lr", ["Модель / продавец", "Объём", "Ставка", "Ставок", "До конца"])}
      ${
    list.length
      ? list.map((/** @type {any} */ l) => {
        const top = topBid(l), live = l.status === "open";
        const sec = timeLeft(s, l);
        return `<a class="pt-lr" role="row" href="#/lot?id=${esc(l.id)}" data-lot="${esc(l.id)}">
        <span class="pt-n" role="cell"><b class="pt-nm" data-name>${
          esc(label(s, l.model))
        }</b><small class="nw">${lg(logo(l.model))}<span class="pt-el">${
          esc(nameOf(s, l.user_id))
        } · ${lotCode(l)}</span></small></span>
        ${cell(usd(l.volume_usd), `${l.term_days} дн`)}
        ${
          cell(
            `${top ? top.pct : l.start_pct}%`,
            top ? BID_ST[/** @type {"leading"} */ (top.status)] : "старт",
            " data-pct",
          )
        }
        ${cell(String(l.bids.length), "", " data-bids")}
        ${
          live
            ? `<span role="cell"${
              sec < 3600e3 ? ' class="pt-soon"' : ""
            }><b class="num nw" data-left>${lotLeft(sec)}</b><small class="nw">${
              l.extended ? "продлён" : "идёт"
            }</small></span>`
            : `<span role="cell" class="pt-mu" data-left>${lotStatus(s, l)}</span>`
        }
      </a>`;
      }).join("")
      : '<p class="pr-none pt-pad" id="au-none">Здесь пока пусто.</p>'
  }
    </div>
    <p class="pr-foot">Ставка в % от прайса: выше % = сильнее ставка.</p>`;
  view.onclick = (e) => {
    const b = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (e.target).closest(
      "#pt-ltabs [data-t]",
    ));
    if (!b) return;
    ltab = b.dataset.t ?? "all";
    auction(view, s);
  };
}

// ---- #/lot?id=lot:N in Pro: bid ladder + inline bid form ----
/** @param {HTMLElement} view @param {any} s @param {any} ctx */
export function lot(view, s, ctx) {
  view.onclick = null;
  const l = s.lots.find((/** @type {any} */ x) => x.id === params().get("id"));
  if (!l) {
    view.innerHTML = '<div class="stub"><b>Лот не найден</b></div>';
    return;
  }
  const { top, open, mine, lead, canBid } = role(s, l, ctx);
  const ms = timeLeft(s, l);
  const bids = [...l.bids].sort((a, b) => b.pct - a.pct);
  const win = l.bids.find((/** @type {any} */ b) => b.status === "won");
  view.innerHTML = `
    <div class="pr-hd">${lg(logo(l.model))}<span><b class="disp">${
    esc(label(s, l.model))
  }</b><small class="nw">${esc(nameOf(s, l.user_id))} · ${lotCode(l)}${
    l.hours ? ` · торги ${HLABEL(l.hours)}` : ""
  }</small></span><span class="sp"></span>${lotStatus(s, l)}</div>
    <div class="pr-px"><b class="disp num" id="au-lead">${top ? top.pct : l.start_pct}%</b><small>${
    top ? `${top.status === "won" ? "победила" : "лидер"} · ${esc(who(s, top))}` : "старт"
  }</small></div>
    ${
    kv([["До конца", open ? lotLeft(ms) : "—", "au-left"], [
      "Мин. ставка",
      open ? `${l.min_bid}%` : "—",
    ], ["Заморожено", money(l.frozen_usd), "au-frozen"]])
  }
    ${
    kv([["Объём", usd(l.volume_usd)], [
      "Пакет",
      `${l.term_days} ${pl(l.term_days, ["день", "дня", "дней"])}`,
    ], [
      open ? "Конец" : "Закончен",
      ms < 86400e3 && ms > -86400e3 ? hms(l.ends_at) : shortDateTime(l.ends_at),
    ]])
  }
    ${
    l.order_id && win
      ? `<div class="pt-won" id="au-won"><span>${
        win.mine ? "Вы выиграли лот" : "Победила ставка"
      } · ${win.pct}% · заказ <b class="num">${esc(l.order_id)}</b></span>${
        win.mine || mine
          ? `<a class="lk" href="#/order?id=${esc(l.order_id)}">Открыть заказ</a>`
          : ""
      }</div>`
      : ""
  }
    <div class="pr-bt"><b>Ставки</b><span class="mic">${
    l.bids.length ? `${bidsTxt(l.bids.length)} · по %` : "нет ставок"
  }</span></div>
    <div class="pt-ob" id="au-bids">${head("pt-lb", ["%", "Участник", "Время", "Заморозка"])}${
    bids.length
      ? bids.map((/** @type {any} */ b) =>
        // no depth bar: a lot's % is not a running total (a pct-wide bar read as a stray band)
        `<div class="pt-lb${
          b.mine ? " own" : ""
        }" data-st="${b.status}"><b class="num">${b.pct}%</b><span><span class="nw">${
          esc(who(s, b))
        }</span><small class="nw">${
          BID_ST[/** @type {"leading"} */ (b.status)]
        }</small></span><span class="num">${b.created_at ? hms(b.created_at) : "—" // SEED gives some bids no time
        }</span><span class="num">${money(quote(l.volume_usd, b.pct))}</span></div>`
      ).join("")
      : '<p class="pr-none pt-pad">Ставок пока нет: первая от стартового %.</p>'
  }</div>
    ${
    canBid
      ? `<div class="pr-bt"><b>Ваша ставка</b><span class="mic">от ${l.min_bid}% · шаг ${s.settings.auction_bid_step_pp} п.п.</span></div>
    <div class="pt-form">
      <div class="p2-in"><input id="au-p" class="num" inputmode="numeric" autocomplete="off" aria-label="Ваша ставка, %" value="${l.min_bid}"><span>%</span></div>
      <div class="p2-chips p2-pre">${
        [1, 2, 5].map((k) =>
          `<button class="chip" type="button" data-k="${k}">+${k} ${
            pl(k, ["шаг", "шага", "шагов"])
          }</button>`
        ).join("")
      }</div>
      <dl class="pr-dl">
        <div><dt>Заморозим · ${
        usd(l.volume_usd)
      } × <span id="au-pp"></span></dt><dd id="au-frz" class="num nw"></dd></div>
        <div><dt>Доступно</dt><dd id="au-bal" class="num nw"></dd></div>
        <div id="au-short-r" hidden><dt>Не хватает</dt><dd id="au-short" class="num nw dn"></dd></div>
      </dl>
    </div>`
      : ""
  }
    ${errBox("au-err")}
    ${
    canBid
      ? '<button class="btn l pt-btn" id="au-go" type="button"></button>'
      : lead
      ? `<button class="btn l pt-btn" id="au-lead-btn" type="button" disabled>Вы лидер · ${top.pct}%<small>заморожено ${
        money(l.frozen_usd)
      }</small></button>`
      : mine && open
      ? '<button class="btn l pt-btn p2-ghost" id="au-cancel" type="button">Снять лот</button>'
      : ""
  }`;
  wireLot(view, s, l, ctx, canBid); // Lite's bid (top-up) and cancel on the same ids
}
