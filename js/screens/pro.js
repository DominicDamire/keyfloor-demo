// @ts-check
// Pro view (Binance Pro density): the markets table on #/p2p and a model's market #/market?m=id —
// price chart, order book (sell ads vs buy ads by %), the buy form inline. Same reads and rules as
// Lite (listAds, listBuyAds-shaped /buy_ads `ads`, quote, /buy_error); the buy ends in Lite's
// confirm step #/buy?ad=N&v=μ$. Boards: Markets.dc.html, Model.dc.html.
//
// CONTRACT GAP (pro-1): the state and the market API keep no price history, so
//  1. there is no 24h change: the table has no «24ч» column;
//  2. the 7-day change and the chart's shape are the P2P board's seed series (p2p.js TICK, the
//     same numbers Lite's «Цены сейчас» shows), for its 7 models only; the others say so;
//  3. the board's «Последние сделки» needs a public trades feed (GET /orders is the caller's own).
import { esc, money, perUnit } from "../fmt.js?v=b08917e";
import { quote } from "../rules/core.js?v=b08917e";
import { listAds, shopName, usd } from "../rules/orders.js?v=b08917e";
import { ICON, lg, logo, series, spark, TICK } from "./p2p.js?v=b08917e";
import { myIds } from "./profile.js?v=b08917e";

const PROVIDERS = ["OpenAI", "Anthropic", "Google", "OpenRouter"];
/** @param {any} s @param {number} id */
const userOf = (s, id) => s.users.find((/** @type {any} */ u) => u.user_id === id);
const tick = (/** @type {string} */ id) => TICK.findIndex(([t]) => t === id);
export const chg = (/** @type {number} */ c) =>
  `<span class="num nw ${c >= 0 ? "up" : "dn"}">${c >= 0 ? "+" : "−"}${
    Math.abs(c).toFixed(1)
  }%</span>`;
/** Compact $: $12.4k under the table's narrow columns. @param {number} micro */
export const kusd = (micro) => {
  const d = micro / 1e6;
  return d >= 1e3 ? `$${(d / 1e3).toFixed(d >= 1e4 ? 0 : 1)}k` : usd(micro);
};

/**
 * One row per catalogue model from the live ads: best (lowest) sell %, the volume its sellers offer,
 * the count of offers, the best (highest) buy-ad %. A multi-model ad's whole volume counts in every
 * one of its models, so `volume` is «доступно до», not a share: rows sum past the header's объём.
 * Pure: unit-tested in tests/pro.test.js.
 * @typedef {{id:string, label:string, provider:string, best:number|null, bid:number|null,
 *   volume:number, offers:number, c7:number|null, seed:number}} Market
 * @param {any} s @returns {Market[]}
 */
export function markets(s) {
  const asks = listAds(s);
  const bids = s.buy_ads?.ads ?? [];
  return s.models.map((/** @type {any} */ m) => {
    const a = asks.filter((/** @type {any} */ x) => x.models.includes(m.id));
    const b = bids.filter((/** @type {any} */ x) => x.model === m.id);
    const t = tick(m.id);
    return {
      id: m.id,
      label: m.label,
      provider: m.provider,
      best: a.length ? Math.min(...a.map((/** @type {any} */ x) => x.pct)) : null,
      bid: b.length ? Math.max(...b.map((/** @type {any} */ x) => x.max_pct)) : null,
      volume: a.reduce((/** @type {number} */ n, /** @type {any} */ x) => n + x.volume_usd, 0),
      offers: a.length,
      c7: t < 0 ? null : TICK[t][2],
      seed: t + 1, // Lite's spark seed for the same model, so both views draw the same line
    };
  }).sort((/** @type {any} */ x, /** @type {any} */ y) =>
    (y.best !== null ? 1 : 0) - (x.best !== null ? 1 : 0) || y.volume - x.volume
  );
}

/**
 * A model's order book: asks = live sell ads (lowest % first), bids = active buy ads (highest %
 * first), each with its running total from the best price outward. @param {any} s @param {string} id
 */
export function book(s, id) {
  /** @param {any[]} rows @param {(r:any)=>number} vol */
  const cum = (rows, vol) => {
    let n = 0;
    return rows.map((r) => ({ ad: r, vol: vol(r), cum: n += vol(r) }));
  };
  const asks = cum(
    listAds(s).filter((/** @type {any} */ a) => a.models.includes(id)),
    (a) => a.volume_usd,
  );
  const bids = cum(
    (s.buy_ads?.ads ?? []).filter((/** @type {any} */ a) => a.model === id)
      .sort((/** @type {any} */ a, /** @type {any} */ b) => b.max_pct - a.max_pct),
    (a) => a.remaining_usd,
  );
  return { asks, bids };
}

// ---- #/p2p in Pro: markets table ----
let prov = "";

/** @param {HTMLElement} view @param {any} s */
export function home(view, s) {
  const all = markets(s);
  const rows = all.filter((r) => !prov || r.provider === prov);
  const ads = listAds(s);
  const sellers = new Set(ads.map((/** @type {any} */ a) => a.user_id)).size;
  const vol = ads.reduce((/** @type {number} */ n, /** @type {any} */ a) => n + a.volume_usd, 0);
  view.innerHTML = `
    <div class="pr-sum"><span class="nw">${sellers} продавцов · объём <b class="num">${
    usd(vol)
  }</b></span><span class="nw">Доступно <b class="num" id="pr-avail">${
    money(s.wallet?.available ?? 0)
  }</b></span></div>
    <div class="pr-tabs" role="tablist" id="pr-prov">${
    ["", ...PROVIDERS].map((p) =>
      `<button type="button" role="tab" data-prov="${p}" aria-selected="${prov === p}"${
        prov === p ? ' class="on"' : ""
      }>${p || "Все"}</button>`
    ).join("")
  }</div>
    <div class="pr-mk" id="pr-mk" role="table" aria-label="Рынки моделей">
      <div class="pr-mh" role="row"><span role="columnheader">Модель / доступно</span><span role="columnheader">Лучшая %</span><span role="columnheader">7 дней</span></div>
      ${
    rows.map((r) =>
      `<a class="pr-mr${r.best === null ? " mu" : ""}" role="row" href="#/market?m=${
        encodeURIComponent(r.id)
      }" data-m="${esc(r.id)}">
        <span class="pr-mn" role="cell">${lg(logo(r.id))}<span><b class="nw">${
        esc(r.label)
      }</b><small class="num nw">${
        r.offers ? `доступно до ${kusd(r.volume)} · ${r.offers} предл.` : "нет предложений"
      }</small></span></span>
        <span class="pr-mp" role="cell"><b class="num nw" data-best>${
        r.best === null ? "—" : r.best.toFixed(1) + "%"
      }</b><small class="num nw">${r.bid === null ? "" : `спрос ${r.bid}%`}</small></span>
        <span class="pr-mc" role="cell">${
        r.best !== null && r.c7 !== null
          ? `<span class="${r.c7 >= 0 ? "up" : "dn"}">${
            spark(r.best, r.c7, r.seed, 52, 20)
          }</span>${chg(r.c7)}`
          : '<small class="nw">—</small>'
      }</span>
      </a>`
    ).join("")
  }
    </div>
    <p class="pr-foot">% от официального прайса: 64% значит $0.64 за каждый $1 использования. <a class="lk" href="#/buyads">Объявление на покупку${ICON.chev}</a></p>`;
  view.onclick = (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("[data-prov]");
    if (!b) return;
    prov = /** @type {HTMLElement} */ (b).dataset.prov ?? "";
    home(view, s);
  };
}

// ---- #/market?m=id: chart, order book, buy form ----
/** The ask the buy form is on (ad id); resets when the model changes. */
let pick = { m: "", ad: 0 };
let amt = 20e6; // the inline buy's package, μ$

/** 7-day line, 335×120, from the board series (CONTRACT GAP 2). @param {number[]} v */
function chart(v) {
  const W = 335, H = 120, lo = Math.min(...v), hi = Math.max(...v), k = hi - lo || 1;
  const p = v.map((y, i) => [(i * W / 6).toFixed(1), (8 + (hi - y) / k * (H - 16)).toFixed(1)]);
  const [x, y] = p[p.length - 1];
  const grid = [0.25, 0.5, 0.75].map((f) =>
    `<line x1="0" x2="${W}" y1="${H * f}" y2="${H * f}" stroke="var(--ln)" stroke-width="1"/>`
  ).join("");
  return `<svg class="pr-ch" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${grid}<polyline points="${
    p.join(" ")
  }" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" vector-effect="non-scaling-stroke"/><circle cx="${x}" cy="${y}" r="3" fill="currentColor"/></svg>`;
}

/** @param {HTMLElement} view @param {any} s @param {any} ctx */
export function market(view, s, ctx) {
  const id = new URLSearchParams(location.hash.split("?")[1] ?? "").get("m") ?? "";
  const m = s.models.find((/** @type {any} */ x) => x.id === id);
  if (!m) {
    view.innerHTML =
      `<div class="stub"><p>Модель не найдена.</p><a class="btn" href="#/p2p">К рынкам</a></div>`;
    return;
  }
  const r = markets(s).find((x) => x.id === id);
  const { asks, bids } = book(s, id);
  const me = myIds(s);
  const mine = (/** @type {any} */ a) => me.includes(a.user_id);
  // partial fills can leave an ad under its own minimum: every buy there fails, so not pickable
  const low = (/** @type {any} */ a) => a.volume_usd < a.min_usd;
  const buyable = (/** @type {any} */ a) => !mine(a) && !low(a);
  if (pick.m !== id || !asks.some((x) => x.ad.id === pick.ad && buyable(x.ad))) {
    pick = { m: id, ad: asks.find((x) => buyable(x.ad))?.ad.id ?? 0 };
  }
  const best = r?.best ?? null;
  const t = tick(id);
  const v7 = best !== null && t >= 0 ? series(best, TICK[t][2], t + 1) : null;
  const N = 8;
  const max = Math.max(1, asks.slice(0, N).at(-1)?.cum ?? 0, bids.slice(0, N).at(-1)?.cum ?? 0);
  /** @param {{ad:any, vol:number, cum:number}} x @param {"a"|"b"} side */
  const row = (x, side) => {
    const a = x.ad, own = mine(a), lo = side === "a" && !own && low(a), u = userOf(s, a.user_id);
    const pct = side === "a" ? a.pct : a.max_pct;
    const who = side === "a"
      ? shopName(u)
      : u.is_company && u.company_name
      ? u.company_name
      : u.username;
    // ask → a button that moves the buy form; bid → Lite's «Продать» flow; own or low ad → plain row
    const [tag, attrs] = own || lo
      ? ["div", ""]
      : side === "a"
      ? ["button", ` type="button" data-ask="${a.id}"`]
      : ["a", ` href="#/sell?ad=${a.id}"`];
    return `<${tag} class="pr-or ${side}${side === "a" && a.id === pick.ad ? " on" : ""}${
      own ? " own" : lo ? " lo" : ""
    }"${attrs} data-ad="${a.id}"><i style="width:${
      (x.cum / max * 100).toFixed(1)
    }%"></i><b class="num">${pct}%</b><span class="nw">${esc(who)}${
      own ? " · ваше" : lo ? " · остаток ниже минимума" : ""
    }</span><span class="num">${kusd(x.vol)}</span><span class="num">${
      kusd(x.cum)
    }</span></${tag}>`;
  };
  const bestBid = bids[0]?.ad.max_pct ?? null;
  view.innerHTML = `
    <div class="pr-hd">${lg(logo(id))}<span><b class="disp">${esc(m.label)}</b><small class="nw">${
    esc(m.provider)
  } · ${esc(m.id)}</small></span></div>
    <div class="pr-px"><b class="disp num" id="pr-best">${
    best === null ? "—" : best.toFixed(1) + "%"
  }</b>${r?.c7 != null && best !== null ? `${chg(r.c7)}<small>7 дней</small>` : ""}</div>
    <div class="pr-kv">
      <span><small>Прайс ${perUnit(m)}</small><b class="num nw">${
    m.in == null ? "—" : m.out == null ? `$${m.in}` : `$${m.in} / $${m.out}`
  }</b></span>
      <span><small>Предложения</small><b class="num nw">${asks.length} · до ${
    kusd(r?.volume ?? 0)
  }</b></span>
      <span><small>Спрос</small><b class="num nw">${bids.length} · ${
    kusd(bids.at(-1)?.cum ?? 0)
  }</b></span>
    </div>
    <div class="card pr-cc"><div class="pr-ct"><span>Лучшая цена, % от прайса</span><span class="mic">7 дней</span></div>${
    v7
      ? `<div class="${(r?.c7 ?? 0) >= 0 ? "up" : "dn"}">${
        chart(v7)
      }</div><div class="pr-ax num"><span>7 дн назад ${v7[0].toFixed(1)}%</span><span>сейчас ${
        best?.toFixed(1)
      }%</span></div>`
      : '<p class="pr-none">История цены по этой модели пока не ведётся.</p>'
  }</div>
    <div class="pr-bt"><b>Стакан</b><span class="mic">% · продавец · доступно до · всего</span></div>
    <div class="pr-ob" id="pr-ob">
      <div id="pr-asks">${
    asks.length
      ? asks.slice(0, N).reverse().map((x) => row(x, "a")).join("")
      : '<p class="pr-none">Продавцов нет</p>'
  }</div>
      <div class="pr-mid"><b class="num dn">${
    best === null ? "—" : best + "%"
  }</b><span class="num">${
    best === null || bestBid === null ? "" : bestBid > best
      ? "спрос выше цены" // crossed: a buyer pays more than the best seller asks
      : `спред ${(best - bestBid).toFixed(1)} п.п.`
  }</span><span class="num up">${bestBid === null ? "" : `спрос ${bestBid}%`}</span></div>
      <div id="pr-bids">${
    bids.length
      ? bids.slice(0, N).map((x) => row(x, "b")).join("")
      : '<p class="pr-none">Объявлений на покупку нет</p>'
  }</div>
    </div>
    <div class="pr-buy" id="pr-buy"></div>`;
  form(view, s, ctx);
  view.onclick = (e) => {
    const el = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (e.target).closest(
      "[data-ask]",
    ));
    if (!el) return;
    pick.ad = Number(el.dataset.ask);
    for (const o of view.querySelectorAll("#pr-asks .pr-or")) {
      o.classList.toggle("on", /** @type {HTMLElement} */ (o).dataset.ad === el.dataset.ask);
    }
    form(view, s, ctx);
  };
}

/** Inline buy on the picked ask: Lite's amount step logic, then Lite's confirm step.
 * @param {HTMLElement} view @param {any} s @param {any} ctx */
function form(view, s, ctx) {
  const box = /** @type {HTMLElement} */ (view.querySelector("#pr-buy"));
  const ad = s.sell_ads.find((/** @type {any} */ a) => a.id === pick.ad);
  if (!ad) {
    box.innerHTML = '<p class="pr-none">Купить сейчас не у кого.</p>';
    return;
  }
  const u = userOf(s, ad.user_id);
  const buyer = typeof s.persona === "number" ? s.persona : null;
  // the package stays inside this seller's limits; the last amount carries over to the next seller
  const hi = Math.min(ad.max_usd, ad.volume_usd);
  const fit = (/** @type {number} */ v) => Math.min(Math.max(v, ad.min_usd), hi);
  const start = fit(amt);
  const pre = [...new Set([ad.min_usd, 2 * ad.min_usd, 5 * ad.min_usd, hi].map(fit))];
  box.innerHTML = `<div class="pr-bt"><b class="nw">Купить у ${
    esc(shopName(u))
  }</b><b class="num">${ad.pct}%</b></div>
    <div class="p2-in"><span>$</span><input id="pr-v" class="num" inputmode="decimal" autocomplete="off" aria-label="Пакет, USD по прайсу" value="${
    start / 1e6
  }"><small>USD</small></div>
    <div class="p2-chips p2-pre">${
    pre.map((x) => `<button type="button" class="chip" data-v="${x / 1e6}">${usd(x)}</button>`)
      .join("")
  }</div>
    <dl class="pr-dl"><div><dt>Лимит</dt><dd class="num nw">${usd(ad.min_usd)} – ${
    usd(ad.max_usd)
  }</dd></div><div><dt>Доступно</dt><dd class="num nw">${
    usd(ad.volume_usd)
  }</dd></div><div><dt>Вы платите</dt><dd class="num nw"><b id="pr-pay"></b></dd></div><div><dt>Баланс</dt><dd class="num nw">${
    money(s.wallet?.available ?? 0)
  }</dd></div></dl>
    <div id="pr-err" class="p2-err" role="alert" hidden></div>
    <button id="pr-go" class="btn l" type="button">Купить по ${ad.pct}%</button>`;
  const inp = /** @type {HTMLInputElement} */ (box.querySelector("#pr-v"));
  const err = /** @type {HTMLElement} */ (box.querySelector("#pr-err"));
  const go = /** @type {HTMLButtonElement} */ (box.querySelector("#pr-go"));
  const num = (/** @type {HTMLInputElement} */ i) =>
    Math.round(Number(i.value.replace(",", ".").replace(/\s/g, "")) * 1e6) || 0;
  const val = () => num(inp);
  const upd = () => {
    const v = val();
    if (v > 0) amt = v;
    /** @type {HTMLElement} */ (box.querySelector("#pr-pay")).textContent = money(quote(v, ad.pct));
    err.hidden = true;
    for (const c of box.querySelectorAll(".p2-pre .chip")) {
      c.classList.toggle("on", Number(/** @type {HTMLElement} */ (c).dataset.v) * 1e6 === v);
    }
  };
  upd();
  inp.oninput = upd;
  /** @type {HTMLElement} */ (box.querySelector(".p2-pre")).onclick = (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("button");
    if (!b) return;
    inp.value = String(b.dataset.v);
    upd();
  };
  const off = buyer === null || ctx.banned;
  go.disabled = off;
  go.onclick = async () => {
    const v = val();
    let msg;
    go.disabled = true;
    try {
      msg = (await ctx.call("GET", `/buy_error?ad_id=${ad.id}&v=${v}`)).error;
    } catch (e) {
      msg = /** @type {Error} */ (e).message;
    } finally {
      go.disabled = off;
    }
    // the form may have moved on (another ask, another amount, another screen) while it was out
    const now = /** @type {HTMLInputElement|null} */ (view.querySelector("#pr-v"));
    if (pick.ad !== ad.id || !now || num(now) !== v) return;
    if (msg) {
      err.innerHTML = `${ICON.warn}<span>${esc(msg)}</span>`;
      err.hidden = false;
      return;
    }
    location.hash = `#/buy?ad=${ad.id}&v=${v}`;
  };
}
