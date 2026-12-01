// @ts-check
// Главная, both views (#/home), and Pro «Торговля» (#/trade). Pro: a dense Binance-style home —
// total assets + Пополнить / Вывести / Купить / Продать, open orders and active ads, live tenders
// and lots, the top models table, the latest notifications. Lite: balance, a big Купить and
// Продать, up to 8 popular models, the latest 3 active deals. Every number is a read the route already takes
// (main.js HOME_READS); nothing here writes.
//
// Refero references (30.11): df35a38d-e6b6-4cc6-a1dc-bff5c37b37ef (Coinbase home: actions row,
// price list with a chart column), feac5aa9-e494-4535-aa5c-6040a4ebba32 (Coinbase home, sections
// split by hairlines), acaebca9-c9c1-4629-86f4-51c80a49cb99 (Revolut: balance + 4 labelled
// actions), 1911d97d-17e5-43e1-926d-1449d0e534c5 (5-tab bottom nav: Home · Assets · Trade …).
//
// CONTRACT GAP (pro-nav):
//  1. no public trade count per model: Lite's «Популярные» are the 3 models with the most volume
//     on offer (pro.js markets() order), not the most traded;
//  2. no price history (pro-1 GAP 2): the chart cell is drawn only for the board's seed series
//     models (p2p.js TICK) and is empty for the rest.
import { esc, money, shortDateTime } from "../fmt.js?v=4beb2db";
import { chg, kusd, market, markets } from "./pro.js?v=4beb2db";
import { lg, logo, orderRow, preset, spark } from "./p2p.js?v=4beb2db";
import { myIds } from "./profile.js?v=4beb2db";

const FINISHED = ["closed", "expired", "refunded"]; // pro-orders.js: an order past these is open
const ic = (/** @type {string} */ d) =>
  `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const QA = [
  ["#/wallet?m=topup", "Пополнить", '<path d="M12 5v14M5 12h14"/>'],
  ["#/wallet?m=withdraw", "Вывести", '<path d="M12 19V5M6 11l6-6 6 6"/>'],
  ["#/trade", "Купить", '<path d="M4 6h2l2 10h10l2-7H7.4M10 20h.01M17 20h.01"/>'],
  // Lucide arrow-left-right (ISC licence), lucide-static@0.460.0: same as the Торговля tab
  [
    "#/trade?side=sell",
    "Продать",
    '<path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/>',
  ],
];

/** My open deals, newest first. Pure. @param {any} s @param {string[]} me */
const open = (s, me) =>
  (s.orders ?? []).filter((/** @type {any} */ o) =>
    (me.includes(o.buyer_id) || me.includes(o.seller_id)) && !FINISHED.includes(o.status)
  ).sort((/** @type {any} */ a, /** @type {any} */ b) =>
    Date.parse(b.created_at) - Date.parse(a.created_at)
  );

/** The home's counts, from the route's reads. Pure. @param {any} s */
export function counts(s) {
  const me = myIds(s);
  return {
    orders: open(s, me).length,
    ads: (s.cabinet?.ads ?? []).filter((/** @type {any} */ a) => a.on).length +
      (s.buy_ads?.mine ?? []).filter((/** @type {any} */ a) => a.status === "active").length,
    tenders:
      (s.tenders ?? []).filter((/** @type {any} */ t) => ["open", "picking"].includes(t.status))
        .length,
    lots: (s.lots ?? []).filter((/** @type {any} */ l) => l.status === "open").length,
  };
}

/** A top-models row: model + «доступно до», best %, the 7-day line only where it exists. @param {import("./pro.js?v=4beb2db").Market} r */
const row = (r) =>
  `<a class="pr-mr" role="row" href="#/trade?m=${encodeURIComponent(r.id)}" data-m="${esc(r.id)}">
    <span class="pr-mn" role="cell">${lg(logo(r.id))}<span><b class="nw">${
    esc(r.label)
  }</b><small class="num nw">до ${kusd(r.volume)} · ${r.offers} предл.</small></span></span>
    <span class="pr-mp" role="cell"><b class="num nw" data-best>${
    /** @type {number} */ (r.best).toFixed(1)
  }%</b></span>
    <span class="pr-mc" role="cell">${
    r.c7 === null
      ? ""
      : `<span class="${r.c7 >= 0 ? "up" : "dn"}">${
        spark(/** @type {number} */ (r.best), r.c7, r.seed, 52, 20)
      }</span>${chg(r.c7)}`
  }</span>
  </a>`;

/** Pro Главная. @param {HTMLElement} view @param {any} s */
export function home(view, s) {
  const n = counts(s);
  const top = markets(s).filter((r) => r.best !== null).slice(0, 5);
  const feed = (s.notifications ?? []).slice(0, 3);
  const cnt = (/** @type {string} */ id, /** @type {string} */ href, /** @type {string} */ l) =>
    `<a id="ph-${id}" href="${href}"><small>${l}</small><b class="disp num">${
      n[/** @type {"orders"} */ (id)]
    }</b></a>`;
  view.innerHTML = `
    ${
    s.wallet
      ? `<section class="ph-eq"><small>Всего активов, USD</small><b id="ph-total" class="disp num nw">${
        money(s.wallet.total)
      }</b><small class="num nw">Доступно ${money(s.wallet.available)}</small></section>`
      : ""
  }
    <nav class="ph-qa" id="ph-qa" aria-label="Быстрые действия">${
    QA.map(([h, l, d]) => `<a href="${h}"><span>${ic(d)}</span>${l}</a>`).join("")
  }</nav>
    <div class="ph-ct">${cnt("orders", "#/orders", "Открытые ордера")}${
    cnt("ads", "#/my-ads", "Активные объявления")
  }${cnt("tenders", "#/tenders", "Тендеры идут")}${cnt("lots", "#/auction", "Лоты идут")}</div>
    <div class="ph-h"><b>Топ моделей</b><a class="lk" href="#/markets">Все рынки</a></div>
    <div class="pr-mk" id="ph-mk" role="table" aria-label="Топ моделей">
      <div class="pr-mh" role="row"><span role="columnheader">Модель / доступно</span><span role="columnheader">Лучшая %</span><span role="columnheader">7 дней</span></div>
      ${top.length ? top.map(row).join("") : '<p class="pr-none">Предложений пока нет.</p>'}
    </div>
    <div class="ph-h"><b>Уведомления</b><a class="lk" href="#/notifications">Все</a></div>
    <div class="ph-nf" id="ph-nf">${
    feed.length
      ? feed.map((/** @type {any} */ x) =>
        `<a href="${/^#\//.test(x.href ?? "") ? esc(x.href) : "#/notifications"}"><span>${
          esc(x.text)
        }</span><small class="num nw">${shortDateTime(x.at)}</small></a>`
      ).join("")
      : '<p class="pr-none">Уведомлений пока нет.</p>'
  }</div>`;
  view.onclick = null;
}

// Lucide clipboard-list (ISC licence), lucide-static@0.460.0: Lite Главная's «Активные сделки»
const DEALS =
  '<rect width="8" height="4" x="8" y="2" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4M12 16h4M8 11h.01M8 16h.01"/>';

/** Lite Главная: core only (balance, deals, Купить / Продать, best prices). @param {HTMLElement} view @param {any} s */
export function lite(view, s) {
  const top = markets(s).filter((r) => r.best !== null).slice(0, 8); // CONTRACT GAP 1
  const me = myIds(s);
  const deals = open(s, me).slice(0, 3);
  view.innerHTML = `
    ${
    s.wallet
      ? `<section class="lh-bal"><small>Доступно</small><b id="lh-bal" class="disp num nw">${
        money(s.wallet.available)
      }</b><a class="lk" href="#/wallet">Кошелёк</a></section>`
      : ""
  }
    <div class="lh-acts"><button id="lh-buy" class="btn l" type="button" data-side="buy">Купить</button><button id="lh-sell" class="btn l sec" type="button" data-side="sell">Продать</button></div>
    <div class="card lh-top"><a id="lh-deals" href="#/orders"><span class="lh-ic">${
    ic(DEALS)
  }</span><span><b>Активные сделки</b><small>Покупки и продажи</small></span><b class="num nw">${
    counts(s).orders
  }</b></a></div>
    <div class="ph-h"><b>Популярные модели</b><a class="lk" href="#/p2p">Все</a></div>
    <div class="card lh-top" id="lh-top">${
    top.map((r) =>
      `<a href="#/p2p" data-m="${esc(r.id)}" data-prov="${esc(r.provider)}">${
        lg(logo(r.id))
      }<span><b class="nw">${esc(r.label)}</b><small class="num nw">до ${
        kusd(r.volume)
      }</small></span><b class="num nw">от ${/** @type {number} */ (r.best).toFixed(1)}%</b></a>`
    ).join("")
  }</div>
    <div class="ph-h"><b>Активные сделки</b><a class="lk" href="#/orders">Все</a></div>
    ${
    deals.length
      ? `<div class="card p2-list" id="lh-ord">${
        deals.map((/** @type {any} */ o) => orderRow(s, o, me.includes(o.buyer_id))).join("")
      }</div>`
      : '<p class="pr-none" id="lh-ord">Активных сделок нет.</p>'
  }`;
  view.onclick = (e) => {
    const t = /** @type {HTMLElement} */ (e.target);
    const b = /** @type {HTMLElement|null} */ (t.closest("[data-side]"));
    const m = /** @type {HTMLElement|null} */ (t.closest("[data-m]"));
    if (b) preset(b.dataset.side === "sell" ? "sell" : "buy");
    else if (m) preset("buy", m.dataset.prov, m.dataset.m);
    else return;
    e.preventDefault();
    location.hash = "#/p2p";
  };
}

/** Pro «Торговля»: the market of the top model until the next slice draws its own screen.
 * @param {HTMLElement} view @param {any} s @param {any} ctx */
export function trade(view, s, ctx) {
  if (!new URLSearchParams(location.hash.split("?")[1] ?? "").get("m")) {
    const all = markets(s);
    const top = all.find((r) => r.best !== null) ?? all[0];
    if (top) history.replaceState(null, "", `#/trade?m=${encodeURIComponent(top.id)}`);
  }
  market(view, s, ctx);
}
