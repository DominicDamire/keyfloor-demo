// @ts-check
// Pro «Торговля» #/trade?m=<model> (Binance Spot trade, mobile): the model picker (best %, its
// «доступно до»), the 7-day line where the series exists, the order book on the left (pro.js
// book(): sell ads vs buy ads, depth bars, spread) and the order form on the right — Купить (the
// Pro buy's chips, cost and balance, ending in Lite's confirm step #/buy?ad=N&v=μ$) or Продать (a
// sell ad on the seller's own key, the same POST /sell_ads body and server rules as «Мои
// объявления»). Under it Мои ордера (open, this model) · История. Keys show as ••••last4 only.
//
// Refero references (30.11): 1729af36-793e-4d7d-96ed-df15256bc14a (Coinbase order book: bid/ask
// depth bars), ed902897-b427-4405-b5c6-f1c2ab445aac (pair header, price, stats row, chart),
// 7dfae613-a833-4f44-8e25-16265d338275 (Order book · Trade history · Orders tabs),
// 83cc95e9-9d6d-4e8e-969b-4e4708823c80 (trade history list, balance under the actions),
// c65ca443-2574-48b3-8886-e2494334d2d5 (Revolut bottom-sheet picker).
//
// CONTRACT GAP (pro-trade):
//  1. no price history (pro-1 GAP 2): the chart is drawn only for the board's seed series models
//     (p2p.js TICK) and is hidden for the rest;
//  2. POST /sell_ads always creates an ad off and there is no create-and-publish write, so Продать
//     is two writes: POST /sell_ads, then POST /sell_ads/{id}/on. If the second one is refused
//     (limit, closed market) the ad stays off in «Мои объявления» and the form says so.
import { esc, maskKey, money, priceText } from "../fmt.js?v=4beb2db";
import { ctaLabel, quote } from "../rules/core.js?v=4beb2db";
import { shopName, usd } from "../rules/orders.js?v=4beb2db";
import { book, kusd, markets } from "./pro.js?v=4beb2db";
import { ICON, spark, statusWord, TICK } from "./p2p.js?v=4beb2db";
import { myIds } from "./profile.js?v=4beb2db";
import { seller } from "./seller.js?v=4beb2db";
import * as picker from "./picker.js?v=4beb2db";
import { logoImg, modelRow, tradable, whyNot } from "./picker.js?v=4beb2db";

const FINISHED = ["closed", "expired", "refunded"];
const N = 6; // book rows per side
const CHEV =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
const BLANK = { key: 0, pct: "", vol: "", min: "", max: "" };
/** Screen state; survives the re-render after every write. */
const ui = {
  m: "",
  ad: 0, // the ask the buy form is on
  side: "buy",
  tab: "open",
  amt: 20e6, // the buy's package, μ$; carries over to the next ask
  sell: { ...BLANK },
  ok: "",
  err: "",
};
let busy = false; // one write at a time: a double tap must not post twice

/** @param {any} s @param {number} id */
const userOf = (s, id) => s.users.find((/** @type {any} */ u) => u.user_id === id);
const num = (/** @type {string} */ v) =>
  Math.round(Number(v.replace(",", ".").replace(/\s/g, "")) * 1e6) || 0;
const $ = (
  /** @type {HTMLElement} */ v,
  /** @type {string} */ q,
) => /** @type {HTMLElement} */ (v.querySelector(q));

/** @param {HTMLElement} view @param {any} s @param {any} ctx */
export function trade(view, s, ctx) {
  const all = markets(s);
  const hq = new URLSearchParams(location.hash.split("?")[1] ?? "");
  let id = hq.get("m") ?? "";
  // #/trade?side=sell (Главная's «Продать»): take the side once; the replaceState below drops it
  // from the hash so a tap on Купить is not undone by the next redraw
  const hs = hq.get("side");
  if (hs) ui.side = hs === "sell" ? "sell" : "buy";
  // a catalog model picked in the sheet (no market row in local mode): its own empty market
  const cat = s.models.some((/** @type {any} */ x) => x.id === id) ? null : modelRow(s, id);
  if (!cat && !s.models.some((/** @type {any} */ x) => x.id === id)) {
    const top = all.find((r) => r.best !== null) ?? all[0];
    if (!top) return void (view.innerHTML = '<div class="stub"><p>Моделей пока нет.</p></div>');
    id = top.id;
    history.replaceState(null, "", `#/trade?m=${encodeURIComponent(id)}`);
  } else if (hs) history.replaceState(null, "", `#/trade?m=${encodeURIComponent(id)}`);
  if (ui.m !== id) Object.assign(ui, { m: id, ad: 0, sell: { ...BLANK }, ok: "", err: "" });
  const m = s.models.find((/** @type {any} */ x) => x.id === id) ?? cat;
  const r = /** @type {import("./pro.js?v=4beb2db").Market} */ (all.find((x) => x.id === id) ??
    { id, label: m.label, provider: m.provider, best: null, bid: null, volume: 0, offers: 0 });
  const { asks, bids } = book(s, id);
  const me = myIds(s);
  const mine = (/** @type {any} */ a) => me.includes(a.user_id);
  // partial fills can leave an ad under its own minimum: every buy there fails, so not pickable
  const low = (/** @type {any} */ a) => a.volume_usd < a.min_usd;
  const buyable = (/** @type {any} */ a) => !mine(a) && !low(a);
  if (!asks.some((x) => x.ad.id === ui.ad && buyable(x.ad))) {
    ui.ad = asks.find((x) => buyable(x.ad))?.ad.id ?? 0;
  }
  const best = r.best;
  const bestBid = bids[0]?.ad.max_pct ?? null;
  const off = !tradable(s, m.id); // no official price: no book, no chart; the form says why
  const t = TICK.findIndex(([x]) => x === id);
  const max = Math.max(1, asks.slice(0, N).at(-1)?.cum ?? 0, bids.slice(0, N).at(-1)?.cum ?? 0);
  /** @param {{ad:any, vol:number, cum:number}} x @param {"a"|"b"} side */
  const row = (x, side) => {
    const a = x.ad, own = mine(a), lo = side === "a" && !own && low(a);
    // ask → fills the buy form; bid → Lite's «Продать» into it; own or under-minimum → plain row
    const [tag, attrs] = own || lo
      ? ["div", ""]
      : side === "a"
      ? ["button", ` type="button" data-ask="${a.id}"`]
      : ["a", ` href="#/sell?ad=${a.id}"`];
    return `<${tag} class="tr-or ${side}${side === "a" && a.id === ui.ad ? " on" : ""}${
      own ? " own" : lo ? " lo" : ""
    }"${attrs} data-ad="${a.id}"><i style="width:${
      (x.cum / max * 100).toFixed(1)
    }%"></i><b class="num">${side === "a" ? a.pct : a.max_pct}%</b><small>${
      own ? "ваше" : lo ? "мин." : ""
    }</small><span class="num">${kusd(x.vol)}</span></${tag}>`;
  };
  view.innerHTML = `
    <div class="tr-hd">
      <button id="tr-pick" class="tr-pick" type="button" aria-haspopup="dialog">${
    logoImg(modelRow(s, id)?.logo, 24)
  }<b id="tr-name">${esc(m.label)}</b>${CHEV}</button>
      <span class="tr-px" id="pr-best"><b id="tr-best" class="disp num nw${
    off || best === null ? " none" : ""
  }">${best === null ? "—" : best.toFixed(1) + "%"}</b>${
    off ? "" : '<small class="nw">от прайса</small>'
  }</span>
    </div>
    <div class="tr-kv">${
    off ? "" : `<span id="tr-off" class="num nw">Прайс ${esc(priceText(m))}</span>`
  }<span id="tr-vol" class="num nw">${
    off ? "нет предложений" : r.offers ? `доступно до ${kusd(r.volume)}` : "нет предложений"
  }</span>${
    off
      ? ""
      : `${r.offers ? `<span class="num nw">${r.offers} предл.</span>` : ""}<span class="num nw">${
        bestBid === null ? "спроса нет" : `спрос ${bestBid}%`
      }</span>`
  }</div>
    ${
    !off && best !== null && t >= 0
      ? `<div id="tr-ch" class="tr-ch ${
        TICK[t][2] >= 0 ? "up" : "dn"
      }"><small class="num">7 дней · ${TICK[t][2] >= 0 ? "+" : "−"}${
        Math.abs(TICK[t][2]).toFixed(1)
      }%</small>${spark(best, TICK[t][2], t + 1, 343, 56)}</div>`
      : "" /* CONTRACT GAP 1 */
  }
    <div class="tr-mid${off ? " solo" : ""}">
      ${
    off ? "" : `<div class="tr-book" id="tr-book">
        <div class="tr-bh"><span>%</span><span>Доступно</span></div>
        <div id="tr-asks">${
      asks.length
        ? asks.slice(0, N).reverse().map((x) => row(x, "a")).join("")
        : '<p class="tr-none">Продавцов нет</p>'
    }</div>
        <div class="tr-sp" id="tr-spread"><b class="num${best === null ? " none" : ""}">${
      best === null ? "—" : best + "%"
    }</b><small class="num">${
      best === null || bestBid === null
        ? ""
        : bestBid > best
        ? "спрос выше цены"
        : `спред ${(best - bestBid).toFixed(1)} п.п.`
    }</small></div>
        <div id="tr-bids">${
      bids.length
        ? bids.slice(0, N).map((x) => row(x, "b")).join("")
        : '<p class="tr-none">Спроса нет</p>'
    }</div>
      </div>`
  }
      <div class="tr-form" id="tr-form" data-ad="${ui.ad}"></div>
    </div>
    <div class="tr-tabs" id="tr-tabs" role="tablist"></div>
    <div class="tr-list" id="tr-list"></div>
`;
  const draw = () => form(view, s, ctx, m, best);
  draw();
  list(view, s, id, me);
  view.oninput = (e) => {
    const el = /** @type {HTMLInputElement} */ (e.target);
    const k = /** @type {Record<string, "pct"|"vol"|"min"|"max">} */ ({
      "tr-pct": "pct",
      "tr-svol": "vol",
      "tr-min": "min",
      "tr-max": "max",
    })[el.id];
    if (k) ui.sell[k] = el.value;
  };
  view.onchange = (e) => {
    const el = /** @type {HTMLSelectElement} */ (e.target);
    if (el.id === "tr-key") ui.sell.key = Number(el.value);
  };
  view.onclick = (e) => {
    const el = /** @type {HTMLElement} */ (e.target);
    const hit = (/** @type {string} */ q) => /** @type {HTMLElement|null} */ (el.closest(q));
    const ask = hit("[data-ask]"), side = hit("[data-side]"), tab = hit("[data-tab]");
    if (ask) {
      ui.ad = Number(ask.dataset.ask);
      ui.side = "buy";
      for (const o of view.querySelectorAll("#tr-asks .tr-or")) {
        o.classList.toggle("on", /** @type {HTMLElement} */ (o).dataset.ad === ask.dataset.ask);
      }
      $(view, "#tr-form").dataset.ad = String(ui.ad);
      draw();
    } else if (side) {
      ui.side = side.dataset.side === "sell" ? "sell" : "buy";
      ui.ok = ui.err = "";
      draw();
    } else if (tab) {
      ui.tab = tab.dataset.tab === "hist" ? "hist" : "open";
      list(view, s, id, me);
    } else if (hit("#tr-pick")) {
      picker.open(s, {
        value: id,
        onPick: (pm) => {
          if (pm !== id) location.hash = `#/trade?m=${encodeURIComponent(String(pm))}`;
        },
      });
    }
  };
}

/** The right column: Купить / Продать. @param {HTMLElement} view @param {any} s @param {any} ctx
 * @param {any} m @param {number|null} best */
function form(view, s, ctx, m, best) {
  const box = $(view, "#tr-form");
  const seg = `<div class="tr-side" id="tr-side" role="tablist">${
    [["buy", "Купить"], ["sell", "Продать"]].map(([k, l]) =>
      `<button type="button" role="tab" data-side="${k}" aria-selected="${ui.side === k}"${
        ui.side === k ? ` class="on ${k}"` : ""
      }>${l}</button>`
    ).join("")
  }</div>`;
  const bal = `<div><dt>Баланс</dt><dd class="num nw" id="tr-bal">${
    money(s.wallet?.available ?? 0)
  }</dd></div>`;
  if (!tradable(s, m.id)) { // no official price: no buy, sell or request is accepted
    box.innerHTML = `<p class="tr-none" id="tr-nobuy">${whyNot(s, m.id)}</p>`;
    return;
  }
  if (ui.side === "sell") return sellForm(box, s, ctx, m, best, seg);
  const ad = s.sell_ads.find((/** @type {any} */ a) => a.id === ui.ad);
  if (!ad) {
    // buying needs a seller's offer: say so plainly (a catalog model has none yet)
    box.innerHTML = `${seg}<p class="tr-none" id="tr-nobuy">${
      s.sell_ads.some((/** @type {any} */ a) => a.on && a.models.includes(m.id))
        ? "Купить сейчас не у кого."
        : "Продавцов пока нет. Купить можно только по предложению продавца."
    }</p><div class="tr-acts"><a class="lk" href="#/buyad-new">Объявление на покупку</a> <a class="lk" href="#/tender/new">Тендер</a> <a class="lk" href="#/trade?m=${
      encodeURIComponent(m.id)
    }&side=sell">Продать</a></div><dl class="tr-dl">${bal}</dl>`;
    return;
  }
  const hi = Math.min(ad.max_usd, ad.volume_usd);
  const fit = (/** @type {number} */ v) => Math.min(Math.max(v, ad.min_usd), hi);
  const pre = [...new Set([ad.min_usd, 2 * ad.min_usd, 5 * ad.min_usd, hi].map(fit))];
  box.innerHTML = `${seg}
    <div class="tr-who"><span class="nw">${
    esc(shopName(userOf(s, ad.user_id)))
  }</span><b class="num">${ad.pct}%</b></div>
    <label class="tr-in"><input id="tr-v" class="num" inputmode="decimal" autocomplete="off" aria-label="Пакет, USD по прайсу" value="${
    fit(ui.amt) / 1e6
  }"><small>USD</small></label>
    <div class="tr-chips">${
    pre.map((x) => `<button type="button" class="chip" data-v="${x / 1e6}">${usd(x)}</button>`)
      .join("")
  }</div>
    <dl class="tr-dl"><div><dt>Лимит</dt><dd class="num nw">${usd(ad.min_usd)} – ${
    usd(ad.max_usd)
  }</dd></div><div><dt>Стоимость</dt><dd class="num nw"><b id="tr-cost"></b></dd></div>${bal}</dl>
    <div id="tr-err" class="tr-err" role="alert" hidden></div>
    <button id="tr-go" class="btn l tr-buy" type="button">Купить по ${ad.pct}%</button>`;
  const inp = /** @type {HTMLInputElement} */ ($(box, "#tr-v"));
  const err = $(box, "#tr-err");
  const go = /** @type {HTMLButtonElement} */ ($(box, "#tr-go"));
  const upd = () => {
    const v = num(inp.value);
    if (v > 0) ui.amt = v;
    $(box, "#tr-cost").textContent = money(quote(v, ad.pct));
    err.hidden = true;
    for (const c of box.querySelectorAll(".tr-chips .chip")) {
      c.classList.toggle("on", Number(/** @type {HTMLElement} */ (c).dataset.v) * 1e6 === v);
    }
  };
  upd();
  inp.oninput = upd;
  $(box, ".tr-chips").onclick = (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("button");
    if (!b) return;
    inp.value = String(b.dataset.v);
    upd();
  };
  const off = typeof s.persona !== "number" || ctx.banned;
  go.disabled = off;
  go.onclick = async () => {
    const v = num(inp.value);
    let msg;
    go.disabled = true;
    try {
      msg = (await ctx.call("GET", `/buy_error?ad_id=${ad.id}&v=${v}`)).error;
    } catch (e) {
      msg = /** @type {Error} */ (e).message;
    } finally {
      go.disabled = off;
    }
    // the form may have moved on (another ask, amount or screen) while the check was out
    const now = /** @type {HTMLInputElement|null} */ (view.querySelector("#tr-v"));
    if (ui.ad !== ad.id || !now || num(now.value) !== v) return;
    if (msg) {
      err.innerHTML = `${ICON.warn}<span>${esc(msg)}</span>`;
      err.hidden = false;
      return;
    }
    location.hash = `#/buy?ad=${ad.id}&v=${v}`;
  };
}

/** Продать: a sell ad for this model on the seller's own key; the server checks every rule.
 * @param {HTMLElement} box @param {any} s @param {any} ctx @param {any} m @param {number|null} best
 * @param {string} seg */
function sellForm(box, s, ctx, m, best, seg) {
  const u = seller(s);
  if (!u) {
    box.innerHTML =
      `${seg}<p class="tr-none">Продавать может продавец. Войдите как продавец: Профиль → «Время и события».</p>`;
    return;
  }
  const prov = String(m.provider).toLowerCase();
  const keys = s.cabinet.keys.filter((/** @type {any} */ k) =>
    k.status !== "revoked" && String(k.provider).toLowerCase() === prov
  );
  if (!keys.length) {
    box.innerHTML = `${seg}<p class="tr-none">Нет действующего ключа ${
      esc(m.provider)
    }.</p><a class="lk" href="#/seller">Добавить ключ${ICON.chev}</a>`;
    return;
  }
  const f = ui.sell;
  const key = keys.find((/** @type {any} */ k) => k.id === f.key) ?? keys[0];
  f.key = key.id;
  if (f.pct === "" && best !== null) f.pct = String(best);
  const inp = (/** @type {string} */ id, /** @type {string} */ l, /** @type {string} */ v) =>
    `<label class="tr-f"><span>${l}</span><input id="${id}" class="inp num" inputmode="decimal" autocomplete="off" value="${
      esc(v)
    }"></label>`;
  box.innerHTML = `${seg}
    <label class="tr-f"><span>Ключ</span><select id="tr-key" class="inp">${
    keys.map((/** @type {any} */ k) =>
      `<option value="${k.id}"${k === key ? " selected" : ""}>${
        esc(`${k.label ?? k.provider} ${maskKey(k.key_last4)}`)
      }</option>`
    ).join("")
  }</select></label>
    <div class="tr-g2">${inp("tr-pct", "% от прайса", f.pct)}${inp("tr-svol", "Объём, $", f.vol)}${
    inp("tr-min", "Мин., $", f.min)
  }${inp("tr-max", "Макс., $", f.max)}</div>
    <dl class="tr-dl"><div class="tr-st"><dt>Вы получаете</dt><dd class="num" id="tr-get"></dd></div><div><dt>Свободно лимита</dt><dd class="num nw">${
    usd(s.cabinet.limit_free)
  }</dd></div></dl>
    <div id="tr-serr" class="tr-err" role="alert"${ui.err ? "" : " hidden"}>${
    ui.err ? `${ICON.warn}<span>${esc(ui.err)}</span>` : ""
  }</div>
    <div id="tr-sok" class="tr-ok" role="status"${ui.ok ? "" : " hidden"}>${esc(ui.ok)}</div>
    <button id="tr-sell-go" class="btn l tr-sell" type="button"${
    ctx.banned || !s.settings.market_open ? " disabled" : ""
  }>${ctaLabel(s, "Выставить")}</button>`;
  const pctIn = /** @type {HTMLInputElement} */ ($(box, "#tr-pct"));
  const get = () => {
    const p = Number(pctIn.value.replace(",", "."));
    $(box, "#tr-get").textContent = pctIn.value.trim() && p > 0 && p <= 100 ? priceText(m, p) : "—";
  };
  get();
  pctIn.addEventListener("input", get);
  const go = /** @type {HTMLButtonElement} */ ($(box, "#tr-sell-go"));
  go.onclick = async () => {
    if (busy) return;
    const val = (/** @type {string} */ id) =>
      /** @type {HTMLInputElement} */ ($(box, "#" + id)).value.trim();
    Object.assign(f, {
      key: Number(val("tr-key")),
      pct: val("tr-pct"),
      vol: val("tr-svol"),
      min: val("tr-min"),
      max: val("tr-max"),
    });
    // "" → null: the server answers what is missing (never a client pre-check), as «Мои объявления»
    const mu = (/** @type {string} */ v) => v === "" ? null : num(v);
    const body = {
      models: [m.id],
      pct: Number(f.pct.replace(",", ".")),
      volume_usd: mu(f.vol),
      min_usd: mu(f.min),
      max_usd: mu(f.max),
      seller_key_id: f.key,
    };
    busy = true;
    go.disabled = true;
    ui.ok = ui.err = "";
    try {
      const ad = await ctx.call("POST", "/sell_ads", body);
      try {
        await ctx.call("POST", `/sell_ads/${ad.id}/on`, { on: true }); // CONTRACT GAP 2
        ui.ok = `Объявление #${ad.id} выставлено по ${ad.pct}%`;
      } catch (e) {
        ui.err = `Объявление #${ad.id} сохранено выключенным: ${/** @type {Error} */ (e).message}`;
      }
      ui.sell = { ...BLANK, key: f.key };
    } catch (e) {
      ui.err = /** @type {Error} */ (e).message;
    } finally {
      busy = false;
    }
    ctx.render();
  };
}

/** Мои ордера (open: orders, live ads on this model) · История (finished orders).
 * @param {HTMLElement} view @param {any} s @param {string} id @param {any[]} me */
function list(view, s, id, me) {
  const ords = (s.orders ?? []).filter((/** @type {any} */ o) =>
    (me.includes(o.buyer_id) || me.includes(o.seller_id)) && o.models.includes(id)
  ).sort((/** @type {any} */ a, /** @type {any} */ b) =>
    Date.parse(b.created_at) - Date.parse(a.created_at)
  );
  const open = ords.filter((/** @type {any} */ o) => !FINISHED.includes(o.status));
  const hist = ords.filter((/** @type {any} */ o) => FINISHED.includes(o.status));
  const asks = s.sell_ads.filter((/** @type {any} */ a) =>
    me.includes(a.user_id) && a.on && a.models.includes(id)
  );
  const bids = (s.buy_ads?.mine ?? []).filter((/** @type {any} */ a) =>
    a.status === "active" && a.model === id
  );
  const nOpen = open.length + asks.length + bids.length;
  $(view, "#tr-tabs").innerHTML = [
    ["open", `Мои ордера · ${nOpen}`],
    ["hist", `История · ${hist.length}`],
  ].map(([k, l]) =>
    `<button type="button" role="tab" data-tab="${k}" aria-selected="${ui.tab === k}"${
      ui.tab === k ? ' class="on"' : ""
    }>${l}</button>`
  ).join("");
  /** @param {any} o */
  const ord = (o) => {
    const buy = me.includes(o.buyer_id);
    return `<a class="tr-lr" href="#/order?id=${encodeURIComponent(o.id)}" data-id="${
      esc(o.id)
    }"><span><b class="num nw">${esc(o.id)}</b>${statusWord(o)}</span><span class="num nw">${
      usd(o.package_usd)
    }</span><small class="nw"><span class="${buy ? "up" : "dn"}">${
      buy ? "Покупка" : "Продажа"
    }</span>${
      buy ? ` · ${esc(shopName(userOf(s, o.seller_id)))}` : ""
    }</small><small class="num nw">${o.price_pct}% · ${money(o.charged_usd)} списано</small></a>`;
  };
  const rows = ui.tab === "hist" ? hist.map(ord) : [
    ...asks.map((/** @type {any} */ a) =>
      `<a class="tr-lr" href="#/my-ads" data-sad="${a.id}"><span><b class="num nw">#${a.id}</b><span class="st st-up">Включено</span></span><span class="num nw">${
        usd(a.volume_usd)
      }</span><small class="nw"><span class="dn">Продажа</span> · объявление</small><small class="num nw">${a.pct}% · ${
        usd(a.min_usd)
      }–${usd(a.max_usd)}</small></a>`
    ),
    ...bids.map((/** @type {any} */ a) =>
      `<a class="tr-lr" href="#/buyads" data-bad="${a.id}"><span><b class="num nw">#${a.id}</b><span class="st st-up">Активно</span></span><span class="num nw">${
        usd(a.remaining_usd)
      }</span><small class="nw"><span class="up">Покупка</span> · объявление</small><small class="num nw">до ${a.max_pct}%</small></a>`
    ),
    ...open.map(ord),
  ];
  $(view, "#tr-list").innerHTML = rows.length
    ? rows.join("")
    : `<p class="tr-none">${
      ui.tab === "hist" ? "Завершённых ордеров по модели нет." : "Открытых ордеров по модели нет."
    }</p>`;
}
