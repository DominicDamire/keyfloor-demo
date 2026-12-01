// @ts-check
// Pro hubs: Ордера (#/orders) and Активы (#/wallet) with top text tabs, each tab its own hash
// (#/orders?t=orders|ads|bids|disputes, #/wallet?t=overview|seller|history) so it deep-links and
// «Назад» walks the tabs. The tabs reuse the Pro screens as they are (pro-orders.js,
// pro-wallet.js); Ставки and Споры are drawn here from /tenders, /lots and /disputes.
// Wallet forms (#/wallet?m=…) stay Lite's own, full screen, no tabs (main.js hides the bar).
//
// References (refero): 241f05e4-af12-4566-9ae5-9dbe104953f1 (Coinbase Portfolio: balance,
// Overview / Transactions text tabs), 1911d97d-17e5-43e1-926d-1449d0e534c5 (Coinbase My assets:
// Overview / Activity, empty state), 89c99c57-0920-4406-bb64-5b043616dfd7 (PayPal wallet
// activity: top tabs, Pending / Completed sections). Taken: ink-underlined text tabs, dense rows,
// amounts right, sections by state.
//
// CONTRACT GAP (pro-hubs): lot bids carry no volume (the lot's own volume is shown) and no
// bidder id in the core (`mine` marks the caller's). The local seed has no orders behind the 3
// resolved seed disputes (the core added them, its GAP 3), so local Споры lists the open ones only.
import { esc, money, shortDateTime } from "../fmt.js?v=061c0ce";
import { usd } from "../rules/orders.js?v=061c0ce";
import { code as tenderCode } from "../rules/tenders.js?v=061c0ce";
import { code as lotCode } from "../rules/auction.js?v=061c0ce";
import { lg, logo, TICK } from "./p2p.js?v=061c0ce";
import { bidWord, myIds } from "./tenders.js?v=061c0ce";
import { BID_ST } from "./auction.js?v=061c0ce";
import * as po from "./pro-orders.js?v=061c0ce";
import * as pw from "./pro-wallet.js?v=061c0ce";

const params = () => new URLSearchParams(location.hash.split("?")[1] ?? "");
/** @param {any} s @param {string} id */
const mdl = (s, id) =>
  `<span class="po-m nw">${lg(logo(id))}${
    esc(
      TICK.find(([t]) => t === id)?.[1] ||
        s.models.find((/** @type {any} */ m) => m.id === id)?.label || id,
    )
  }</span>`;
const at = (/** @type {string|null} */ iso) => Date.parse(iso ?? "") || 0;
const head = (/** @type {string[]} */ cols) =>
  `<div class="po-h" role="row">${
    cols.map((c) => `<span role="columnheader">${c}</span>`).join("")
  }</div>`;

/** Top tabs + a fresh body for the tab's screen. @param {HTMLElement} view
 * @param {string} route @param {[string, string][]} tabs @returns {[string, HTMLElement]} */
function hub(view, route, tabs) {
  const want = params().get("t");
  const t = tabs.some(([k]) => k === want) ? /** @type {string} */ (want) : tabs[0][0];
  view.onclick = view.oninput = null; // a Lite form (?m=…) may have wired #view itself
  view.innerHTML = `<nav id="hub-tabs" class="hb-tabs" aria-label="Разделы">${
    tabs.map(([k, l]) =>
      `<a href="${route}?t=${k}" data-t="${k}"${
        k === t ? ' class="on" aria-current="page"' : ""
      }>${l}</a>`
    ).join("")
  }</nav><div class="hb-body"></div>`;
  return [t, /** @type {HTMLElement} */ (view.querySelector(".hb-body"))];
}

// ---- #/orders ----
const ORDERS = /** @type {[string, string][]} */ ([
  ["orders", "Заказы"],
  ["ads", "Объявления"],
  ["bids", "Ставки"],
  ["disputes", "Споры"],
]);

/** @param {HTMLElement} view @param {any} s @param {any} ctx */
export function orders(view, s, ctx) {
  const [t, box] = hub(view, "#/orders", ORDERS);
  if (t === "orders") return po.orders(box, s);
  if (t === "bids") return bids(box, s);
  if (t === "disputes") return disputes(box, s);
  // no ?side: Покупка, unless the user has sell ads and no buy ads
  const side = params().get("side");
  const sell = side ? side === "sell" : !s.buy_ads.mine.length && !!s.cabinet?.ads?.length;
  box.innerHTML = `<div class="pr-tabs hb-side" role="tablist" id="hb-side">${
    [["buy", "Покупка"], ["sell", "Продажа"]].map(([k, l]) =>
      `<a role="tab" href="#/orders?t=ads&side=${k}" data-side="${k}" aria-selected="${
        (k === "sell") === sell
      }"${(k === "sell") === sell ? ' class="on"' : ""}>${l}</a>`
    ).join("")
  }</div><div class="hb-ads"></div>`;
  const ads = /** @type {HTMLElement} */ (box.querySelector(".hb-ads"));
  sell ? po.myAds(ads, s, ctx) : po.buyads(ads, s, ctx);
  // Lite's own Покупка/Продажа switch would be a hidden twin of ours (taps and text lookups hit it)
  ads.querySelector(".p2-seg")?.remove();
}

const LOT_CLS = /** @type {Record<string, string>} */ ({
  leading: "st-up",
  outbid: "st-mu",
  won: "st-up",
});
/** Lot bid word as plain status text. @param {any} b */
const lotWord = (b) => {
  const w = BID_ST[/** @type {"leading"} */ (b.status)];
  return w
    ? `<span class="st ${LOT_CLS[b.status]}">${w[0].toUpperCase() + w.slice(1)}</span>`
    : `<span class="st st-mu">${esc(b.status)}</span>`;
};

/** Ставки: the viewer's tender bids (by user id, as «Мои ставки») and lot bids (`mine`, the core
 * hides lot bidder ids), newest first. @param {HTMLElement} box @param {any} s */
function bids(box, s) {
  const ids = myIds(s);
  const rows = [
    ...(s.tenders ?? []).flatMap((/** @type {any} */ t) =>
      t.bids.filter((/** @type {any} */ b) => ids.includes(b.user_id)).map((
        /** @type {any} */ b,
      ) => ({
        k: "t" + b.id,
        at: at(b.created_at),
        href: `#/tender?id=${t.id}`,
        code: tenderCode(t),
        kind: "Тендер",
        model: t.model,
        pct: b.pct,
        vol: usd(b.volume_usd),
        note: "залог " + usd(b.deposit_usd),
        st: bidWord(t, b),
      }))
    ),
    ...(s.lots ?? []).flatMap((/** @type {any} */ l) =>
      l.bids.filter((/** @type {any} */ b) => b.mine).map((/** @type {any} */ b) => ({
        k: "l" + b.id,
        at: at(b.created_at),
        href: `#/lot?id=${esc(l.id)}`,
        code: lotCode(l),
        kind: "Лот",
        model: l.model,
        pct: b.pct,
        vol: usd(l.volume_usd),
        note: l.term_days ? `${l.term_days} дн.` : "",
        st: lotWord(b),
      }))
    ),
  ].sort((a, b) => b.at - a.at);
  box.innerHTML =
    `<div class="pr-sum hb-sum"><span class="nw" id="hb-bids-n">${rows.length} ставок</span><span class="nw"><a class="lk" href="#/tenders">Тендеры</a> · <a class="lk" href="#/auction">Аукцион</a></span></div>
    <div class="po-t" role="table" aria-label="Ставки" id="hb-bids">${
      head(["Ставка / модель", "%", "Объём", "Статус"])
    }${
      rows.length
        ? rows.map((r) =>
          `<a class="po-r" role="row" href="${r.href}" data-k="${r.k}">
        <span class="po-c1" role="cell"><b class="nw"><span class="num" data-code>${
            esc(r.code)
          }</span><em class="hb-kind">${r.kind}</em></b><small class="nw">${
            mdl(s, r.model)
          }</small></span>
        <span class="po-c2 num" role="cell" data-pct>${r.pct}%</span>
        <span class="po-c3" role="cell"><b class="num nw">${r.vol}</b><small class="num nw">${
            esc(r.note)
          }</small></span>
        <span class="po-c4" role="cell"><span data-st>${r.st}</span><small class="num nw">${
            r.at ? shortDateTime(new Date(r.at).toISOString()) : ""
          }</small></span>
      </a>`
        ).join("")
        : '<p class="pr-none po-none">Ставок пока нет. Ставки делают в тендерах и на аукционе.</p>'
    }</div>`;
}

const DIS_ST = /** @type {Record<string, [string, string]>} */ ({
  open: ["Открыт", "st-wn"],
  buyer_won: ["Решён в пользу покупателя", "st-mu"],
  seller_won: ["Решён в пользу продавца", "st-mu"],
});

/** Споры: open first, then resolved, newest first in each. @param {HTMLElement} box @param {any} s */
function disputes(box, s) {
  const all = (s.disputes ?? []).slice().sort((/** @type {any} */ a, /** @type {any} */ b) =>
    at(b.opened_at) - at(a.opened_at)
  );
  const open = all.filter((/** @type {any} */ d) => d.status === "open");
  const done = all.filter((/** @type {any} */ d) => d.status !== "open");
  const row = (/** @type {any} */ d) => {
    const [w, cls] = DIS_ST[d.status] ?? [esc(d.status), "st-mu"];
    const refund = d.resolution?.refund_usd;
    return `<a class="po-r" role="row" href="#/order?id=${
      encodeURIComponent(d.order_id)
    }" data-order="${esc(d.order_id)}">
        <span class="po-c1" role="cell"><b class="num nw">${esc(d.order_id)}<em class="hb-kind">${
      d.price_pct ?? "—"
    }%</em></b><small class="nw">${mdl(s, d.model)}</small></span>
        <span class="po-c3" role="cell"><b class="num nw">${
      d.package_usd == null ? "—" : usd(d.package_usd)
    }</b><small class="num nw">${
      d.status === "open"
        ? "эскроу " + money(d.escrow_left_usd ?? 0)
        : refund == null
        ? "возврат —"
        : "возврат " + money(refund)
    }</small></span>
        <span class="po-c4" role="cell"><span class="st ${cls}" data-st>${w}</span><small class="num nw">${
      shortDateTime(d.resolved_at ?? d.opened_at)
    }</small></span>
      </a>`;
  };
  const sec = (/** @type {string} */ l, /** @type {any[]} */ ds) =>
    ds.length
      ? `<div class="hb-sec" role="row"><b>${l}</b><span class="num">${ds.length}</span></div>${
        ds.map(row).join("")
      }`
      : "";
  box.innerHTML = `<div class="po-t hb-dis" role="table" aria-label="Споры" id="hb-dis">${
    head(["Заказ / модель", "Пакет", "Статус"])
  }${
    all.length
      ? sec("Открытые", open) + sec("Решённые", done)
      : '<p class="pr-none po-none">Споров нет.</p>'
  }</div>`;
}

// ---- #/wallet ----
const WALLET = /** @type {[string, string][]} */ ([
  ["overview", "Обзор"],
  ["seller", "Продавец"],
  ["history", "История"],
]);

/** @param {HTMLElement} view @param {any} s @param {any} ctx */
export function wallet(view, s, ctx) {
  // Lite's forms (?m=…) and the admin stub: pro-wallet.js hands them to wallet.js, no tabs
  if (s.persona === "admin_ops" || /[?&]m=/.test(location.hash)) return pw.wallet(view, s, ctx);
  const [t, box] = hub(view, "#/wallet", WALLET);
  if (t === "seller") return pw.seller(box, s, ctx);
  if (t === "history") return pw.history(box, s, ctx);
  return pw.wallet(box, s, ctx);
}
