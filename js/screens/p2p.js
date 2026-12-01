// @ts-check
// П2П root (Купить / Продать), the buy flow (Сумма → Оплата → Заказ открыт), order detail and
// «Мои заказы». Boards: P2P.dc.html, Buy.dc.html, Order.dc.html.
import { dateTime, esc, money, shortDateTime } from "../fmt.js?v=b08917e";
import { isMerchant, quote } from "../rules/core.js?v=b08917e";
import { listAds, shopName, usd } from "../rules/orders.js?v=b08917e";
import { myIds } from "./profile.js?v=b08917e";
import * as picker from "./picker.js?v=b08917e";

const PROVIDERS = [
  ["OpenAI", "openai"],
  ["Anthropic", "claude"],
  ["Google", "gemini"],
  ["OpenRouter", "openrouter"],
];
/** model id → maker logo (SEED «Model logos»). @param {string} id */
export const logo = (id) =>
  (/** @type {[string, string][]} */ ([
    ["gpt", "openai"],
    ["claude", "claude"],
    [
      "gemini",
      "gemini",
    ],
    ["deepseek", "deepseek"],
    ["qwen", "qwen"],
    ["llama", "meta"],
    ["mistral", "mistral"],
  ]))
    .find(([p]) => id.startsWith(p))?.[1] ?? "openrouter";
export const lg = (/** @type {string} */ name) =>
  `<i class="lg lg-${name}" aria-hidden="true"></i>`;
/** @param {any} s @param {string} id */
const label = (s, id) => s.models.find((/** @type {any} */ m) => m.id === id)?.label ?? id;
/** Logo + model name, never the logo alone. @param {any} s @param {string} id */
export const model = (s, id) => `<span class="p2-m nw">${lg(logo(id))}${esc(label(s, id))}</span>`;
// ICON: Lucide (lucide.dev, ISC licence) originals, lucide-static@0.460.0: check, badge-check, chevron-right, triangle-alert.
export const ICON = {
  check:
    '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
  merchant:
    '<svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z"/><path d="m9 12 2 2 4-4" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  chev:
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>',
  warn:
    '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>',
};
const merchantMark = '<span class="p2-mer" title="Мерчант" aria-label="Мерчант">' +
  ICON.merchant + "</span>";
const verified = `<span class="p2-ok nw">${ICON.check}Проверен</span>`;
const grp = (/** @type {number} */ n) => String(n).replace(/\B(?=(\d{3})+$)/g, " ");

/** @param {any} s @param {number} id */
const userOf = (s, id) => s.users.find((/** @type {any} */ u) => u.user_id === id);
/** «онлайн» or «12 мин назад». @param {any} s @param {any} u */
function seen(s, u) {
  if (u.online) return '<span class="p2-on">онлайн</span>';
  const min = Math.round((Date.parse(s.now) - Date.parse(u.last_seen ?? s.now)) / 60e3);
  return `<span class="p2-off nw">${
    min < 60 ? `${min} мин назад` : `${Math.round(min / 60)} ч назад`
  }</span>`;
}
export const av = (/** @type {any} */ u, size = 40) =>
  `<span class="av" style="width:${size}px;height:${size}px;font-size:${
    size > 40 ? 15 : size <= 24 ? 10 : 13
  }px;background:${esc(u.avatar_bg)}">${esc(u.avatar)}</span>`;
/** @param {any} s @param {number} id */
const keyOf = (s, id) => s.seller_keys.find((/** @type {any} */ k) => k.id === id);
const params = () => new URLSearchParams(location.hash.split("?")[1] ?? "");
/** Bottom CTA on pushed screens. @param {string} id @param {string} text @param {string} [small] */
const cta = (id, text, small = "") =>
  `<div class="p2-cta"><button id="${id}" class="btn l" type="button">${text}${
    small ? ` <small class="num">${small}</small>` : ""
  }</button></div>`;

/** Status word in its colour, weight 500, no pill. @param {any} o */
export function statusWord(o) {
  if (o.status === "active") {
    return o.used_usd > 0
      ? '<span class="st st-up">Используется</span>'
      : '<span class="st st-ac">Оплачен</span>';
  }
  return {
    closed: '<span class="st st-mu">Использован</span>',
    expired: '<span class="st st-wn">Истёк</span>',
    refunded: '<span class="st st-mu">Возвращён</span>',
  }[/** @type {"closed"} */ (o.status)] ?? esc(o.status);
}

// ---- «Цены сейчас» ----
// CONTRACT GAP: the app state keeps no price history (SEED.md «Sparklines» names no numbers), so
// the 7-day change and the series shape are the P2P board's seed series. The best % is live.
/** @type {[string, string, number][]} model id, short name (board), 7-day change % */
export const TICK = [
  ["gpt-6.1-terra", "GPT-6.1 Terra", 2.1],
  ["claude-sonnet-5.5", "Sonnet 5.5", -1.3],
  ["gemini-3.1-pro", "Gemini 3.1 Pro", 0.9],
  ["claude-opus-5.5", "Opus 5.5", 1.8],
  ["gpt-6.1-sol", "GPT-6.1 Sol", -0.6],
  ["gemini-3-flash", "Gemini 3 Flash", -2.2],
  ["gemini-3.1-flash-lite", "Flash-Lite 3.1", 0.5],
  // ponytail: demo price history, screen-side; real history needs a state field (CONTRACT GAP)
  ["gpt-6.2-astra", "GPT-6.2 Astra", 1.2],
  ["gpt-6-luna", "GPT-6 Luna", -0.8],
  ["gpt-image-2.6-sunburst", "Image 2.6 Sunburst", 0.3],
  ["gpt-realtime-2.1", "Realtime 2.1", -1.6],
  ["claude-fable-5.2", "Fable 5.2", 2.4],
  ["claude-haiku-5.5", "Haiku 5.5", -0.4],
  ["gemini-3-pro", "Gemini 3 Pro", 1.1],
  ["deepseek-v4-pro", "DeepSeek V4 Pro", -1.9],
  ["qwen3.8-27b", "Qwen3.8 27B", 0.7],
  ["llama-4-maverick", "Llama 4 Maverick", -0.2],
  ["mistral-large-4", "Mistral Large 4", 1.5],
];
/** Board's 7-point walk ending at the live best. @param {number} best @param {number} c @param {number} seed */
export function series(best, c, seed) {
  const a = best / (1 + c / 100);
  return Array.from({ length: 7 }, (_, i) => {
    const t = i / 6;
    return a + (best - a) * t +
      0.35 * Math.sin(Math.PI * t) *
        (Math.sin(i * 1.9 + seed) * 0.6 + Math.sin(i * 0.7 + seed * 2.1) * 0.4);
  });
}
/** The walk as a w×h line (Lite: 106×26). @param {number} best @param {number} c @param {number} seed */
export function spark(best, c, seed, w = 106, h = 26) {
  const v = series(best, c, seed);
  const lo = Math.min(...v), hi = Math.max(...v), k = hi - lo || 1;
  const p = v.map((y, i) => [(i * w / 6).toFixed(1), (3 + (hi - y) / k * (h - 6)).toFixed(1)]);
  const [x, y] = p[p.length - 1];
  return `<svg class="p2-spk" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline points="${
    p.join(" ")
  }" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${x}" cy="${y}" r="2.5" fill="currentColor"/></svg>`;
}
/** @param {any} s @param {any[]} ads live ads */
function prices(s, ads) {
  const cards = TICK.slice(0, 8).map(([id, short, c]) => {
    const best = Math.min(
      ...ads.filter((/** @type {any} */ a) => a.models.includes(id)).map((/** @type {any} */ a) =>
        a.pct
      ),
    );
    if (!isFinite(best)) return "";
    const cls = c >= 0 ? "up" : "dn";
    // Stacked: logo + name (ellipsis) / best % / 7d change / sparkline.
    return `<div class="tc p2-tc" data-tick="${id}"><span class="p2-tn">${lg(logo(id))}<span>${
      esc(short)
    }</span></span> <b class="p2-tp disp num nw">${
      best.toFixed(1)
    }%</b> <span class="p2-tch num nw ${cls}">${c >= 0 ? "+" : "−"}${
      Math.abs(c).toFixed(1)
    }% · 7д</span></div>`; // Lite has no charts: the sparkline is Pro's (pro-markets)
  }).join("");
  return `<div class="h2 p2-h2"><h3>Цены сейчас</h3><button type="button" class="lk" id="p2-all" data-all data-prov=""><span>Все <span id="p2-n">${
    picker.countText(s)
  }</span> моделей</span>${ICON.chev}</button></div>
    <div class="h2-sub">Лучшая цена, % от официального прайса · 7 дней</div>
    <div class="tk p2-tk" id="p2-tick">${cards}</div>`;
}

// ---- П2П root ----
let side = "buy";
let prov = "";
let pick = "";
/** Open #/p2p on a side, optionally filtered to one model (Главная's buttons and model rows).
 * @param {"buy"|"sell"} k @param {string} [provider] @param {string} [model] */
export function preset(k, provider = "", model = "") {
  side = k;
  prov = provider;
  pick = model;
}

/** @param {HTMLElement} view @param {any} s @param {any} ctx */
export function p2p(view, s, ctx) {
  const seg = `<div class="p2-seg" role="tablist">${
    [["buy", "Купить"], ["sell", "Продать"]].map(([k, l]) =>
      `<button type="button" role="tab" data-side="${k}" aria-selected="${side === k}"${
        side === k ? ' class="on"' : ""
      }>${l}</button>`
    ).join("")
  }</div>`;
  if (side === "sell") {
    // Lite sells by a sell ad only (buy requests are Pro's): the ad shows on «Купить»
    const on = (s.cabinet?.ads ?? []).filter((/** @type {any} */ a) => a.on).length;
    view.innerHTML = seg +
      `<div class="stub" id="p2-sell"><b>Продайте доступ по своему ключу</b><p>Объявление увидят покупатели во вкладке «Купить». Активных объявлений: <span class="num">${on}</span>.</p><div class="acts"><a class="btn" href="#/my-ads">Мои объявления</a><a class="btn sec" href="#/seller">Кабинет продавца</a></div></div>`;
    bindRoot(view, s, ctx);
    return;
  }
  const all = listAds(s);
  const ads = all.filter((/** @type {any} */ a) =>
    a.models.some((/** @type {string} */ m) =>
      (!prov || s.models.find((/** @type {any} */ x) => x.id === m)?.provider === prov) &&
      (!pick || m === pick)
    )
  );
  const me = myIds(s);
  const sellers = new Set(all.map((/** @type {any} */ a) => a.user_id)).size;
  const vol = all.reduce((/** @type {number} */ x, /** @type {any} */ a) => x + a.volume_usd, 0);
  const avail = s.wallet?.available ?? 0;
  // the market's own models only: catalog rows are reached through «Все N моделей»
  const provModels = prov
    ? s.models.filter((/** @type {any} */ m) => m.provider === prov && picker.isMarket(m.id))
    : [];
  const chosen = pick ? picker.modelRow(s, pick) : null;
  const offMarket = !!pick && !picker.tradable(s, pick); // no official price: nothing can be priced
  view.innerHTML = `${seg}${prices(s, all)}
    <div class="p2-chips" id="p2-prov">
      <button type="button" class="chip${prov ? "" : " on"}" data-prov="">Все модели</button>${
    PROVIDERS.map(([p, l]) =>
      `<button type="button" class="chip${prov === p ? " on" : ""}" data-prov="${p}">${
        lg(l)
      }${p}</button>`
    ).join("")
  }</div>${
    provModels.length
      ? `<div class="p2-chips" id="p2-model">${
        provModels.map((/** @type {any} */ m) =>
          `<button type="button" class="chip${pick === m.id ? " on" : ""}" data-model="${m.id}">${
            lg(logo(m.id))
          }${esc(m.label)}</button>`
        ).join("")
      }</div>`
      : ""
  }${
    chosen && !provModels.some((/** @type {any} */ m) => m.id === pick)
      ? `<div class="p2-pick" id="p2-pick">${picker.logoImg(chosen.logo, 24)}<b class="mp-nm">${
        esc(chosen.label)
      }</b><button type="button" class="lk" data-prov="">Сбросить</button></div>`
      : ""
  }
    <div class="p2-sum"><span id="p2-total" class="nw">${
    offMarket || (pick && !ads.length)
      ? "0 продавцов · нет объёма"
      : `${sellers} продавцов · объём <b class="num">${usd(vol)}</b>`
  }</span><span class="nw">Доступно <b id="p2-avail" class="num">${money(avail)}</b></span></div>
    ${
    ads.length
      ? `<div class="card p2-list" id="p2-ads">${
        ads.map((/** @type {any} */ a) => {
          const u = userOf(s, a.user_id);
          const own = me.includes(a.user_id);
          const k = keyOf(s, a.seller_key_id);
          const more = a.models.length - 1;
          // Binance-style ad row, compact: who → price + «Купить» → Лимит · Доступно → model, stats.
          // ponytail: «Купить» is a span inside the row link (no nested interactive), same href.
          return `<a class="p2-ad p2-row${own ? " own" : ""}" ${
            own ? "" : `href="#/buy?ad=${a.id}"`
          } data-ad="${a.id}" data-seller="${esc(u.username)}">
          <span class="p2-n">${av(u, 22)}<b class="nw">${esc(shopName(u))}</b>${
            isMerchant(s.settings, u) ? merchantMark : ""
          }${k?.verified ? verified : ""}<span class="sp"></span>${
            own ? '<span class="p2-own nw">Ваш магазин</span>' : seen(s, u)
          }</span>
          <span class="p2-px"><b class="disp num nw">${a.pct}%</b><small>от прайса</small>${
            own ? "" : '<span class="btn p2-buy">Купить</span>'
          }</span>
          <span class="p2-kl"><small>Лимит</small><span class="num nw">${usd(a.min_usd)} – ${
            usd(a.max_usd)
          }</span><small>Доступно</small><span class="num nw p2-vol">${
            usd(a.volume_usd)
          }</span></span>
          <span class="p2-ft"><span class="p2-ms">${model(s, a.models[0])}${
            more ? `<span class="p2-more">+${more}</span>` : ""
          }</span><span class="p2-st"><span class="num nw">${u.stats.success_pct}% успешно</span><span class="num nw">${
            grp(u.stats.deals)
          } сделок</span></span></span>
        </a>`;
        }).join("")
      }</div>`
      : offMarket
      ? `<div class="stub" id="p2-none"><p>${picker.whyNot(s, pick)}</p></div>`
      : `<div class="stub" id="p2-none"><p>${
        chosen ? "Продавцов пока нет. " + esc(chosen.label) + ":" : "Продавцов пока нет."
      } купить можно только по предложению продавца.</p>${
        pick
          ? `<div class="acts"><a class="btn" href="#/my-ads">Продать</a><a class="btn sec" href="#/trade?m=${
            encodeURIComponent(pick)
          }" data-to-pro>Открыть в Pro</a></div>`
          : '<button class="btn" type="button" data-prov="">Все модели</button>'
      }</div>`
  }`;
  bindRoot(view, s, ctx);
  picker.total(s).then((n) => {
    const el = view.querySelector("#p2-n");
    if (el) el.textContent = String(n);
  }).catch(() => {}); // the count stays as drawn
}

/** @param {HTMLElement} view @param {any} s @param {any} ctx */
function bindRoot(view, s, ctx) {
  view.onclick = (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("button");
    if (!b) return;
    if (b.dataset.all !== undefined) {
      return picker.open(s, {
        title: "Все модели",
        value: pick,
        onPick: (id) => {
          prov = "";
          pick = String(id);
          p2p(view, s, ctx);
        },
      });
    }
    if (b.dataset.side) side = b.dataset.side;
    else if (b.dataset.prov !== undefined) {
      prov = b.dataset.prov;
      pick = "";
    } else if (b.dataset.model) pick = pick === b.dataset.model ? "" : b.dataset.model;
    else return;
    p2p(view, s, ctx);
  };
}

// ---- buy flow: #/buy?ad=N → #/buy?ad=N&v=μ$ → #/buy?paid=KP-… ----
/** The pz_ token is shown in full once, right after payment. @type {{id:string, token:string}|null} */
let reveal = null;
/** Leaving the paid screen hides the token for good (Lite and Pro order screens). */
export const forget = () => void (reveal = null);
let busy = false;

/** @param {number} at @param {string[][]} steps [title, sub] */
const stepper = (at, steps) =>
  `<ol class="p2-steps">${
    steps.map(([t, sub], i) =>
      `<li class="${i < at ? "done" : i === at ? "cur" : ""}"><i>${
        i < at ? ICON.check : ""
      }</i><b>${t}</b><small class="nw">${esc(sub)}</small></li>`
    ).join("")
  }</ol>`;

/** Seller card shared by Сумма and Оплата. @param {any} s @param {any} ad @param {string} [extra] */
function sellerCard(s, ad, extra = "") {
  const u = userOf(s, ad.user_id);
  const k = keyOf(s, ad.seller_key_id);
  return `<div class="card p2-sc${u.online ? "" : " off"}">
    <div class="p2-sh">${av(u, 44)}<span class="p2-mid">
      <span class="p2-n"><b class="nw">${esc(shopName(u))}</b>${
    isMerchant(s.settings, u) ? `<span class="p2-mt nw">${ICON.merchant}Мерчант</span>` : ""
  }</span>
      ${k?.verified ? `<span class="p2-st">${verified}</span>` : ""}
      <span class="p2-st">${seen(s, u)}<span class="num nw">${
    grp(u.stats.deals)
  } сделок · ${u.stats.success_pct}%</span></span>
    </span><span class="p2-r"><b class="disp num nw">${ad.pct}%</b><small>от прайса</small></span></div>
    <div class="p2-models">${
    ad.models.map((/** @type {string} */ m) => model(s, m)).join("")
  }</div>${extra}</div>`;
}

/** @param {HTMLElement} view @param {any} s @param {any} ctx */
export function buy(view, s, ctx) {
  const q = params();
  const pid = q.get("paid");
  // local mode: the buy's own commit re-renders before the hash moves; wait for the paid render
  if (pid && !s.order && reveal?.id === pid) return;
  if (pid) return paidScreen(view, s, pid);
  // server reply wins: a re-render while «Оплатить» is in flight must not reset the screen
  if (busy) return;
  const ad = s.sell_ads.find((/** @type {any} */ a) => a.id === Number(q.get("ad")));
  if (!ad) {
    view.innerHTML =
      `<div class="stub"><p>Объявление не найдено.</p><a class="btn" href="#/p2p">К объявлениям</a></div>`;
    return;
  }
  const buyer = typeof s.persona === "number" ? s.persona : null;
  const u = userOf(s, ad.user_id);
  const v = Number(q.get("v")) || 0;
  if (!v || buyer === null) return amountStep(view, s, ctx, ad, u, buyer);
  const paid = quote(v, ad.pct);
  const k = keyOf(s, ad.seller_key_id);
  const avail = s.wallet.available;
  const until = dateTime(
    new Date(Date.parse(s.now) + s.settings.package_days * 864e5).toISOString(),
  );
  view.innerHTML = `${
    stepper(2, [["Продавец", shopName(u)], ["Сумма", usd(v)], ["Оплата", "в эскроу"]])
  }
    <div id="buy-err" class="p2-err" role="alert" hidden></div>
    ${
    sellerCard(
      s,
      ad,
      `<dl class="p2-kv" id="buy-sum">
      <div><dt>Пакет</dt><dd class="num nw">${usd(v)} по прайсу</dd></div>
      <div><dt>К оплате</dt><dd class="num nw" id="buy-pay"><b>${money(paid)}</b></dd></div>
      <div><dt>Срок</dt><dd class="nw">${s.settings.package_days} дней, до ${until}</dd></div>
      <div><dt>Ключ продавца</dt><dd class="num nw">••••${esc(k?.key_last4)} · ${
        esc(k?.tier ?? "")
      }</dd></div>
      <div><dt>Баланс</dt><dd class="num nw" id="buy-bal">${money(avail)} → ${
        money(avail - paid)
      }</dd></div>
    </dl>`,
    )
  }
    <p class="p2-note">${ICON.warn}<span>Запросы идут через ключ продавца, хранение отключено (store=false). Не отправляйте пароли, ключи и личные данные.</span></p>
    <label class="p2-agree"><input id="buy-agree" type="checkbox" checked> Согласен с правилами сделки: споры решаются по логам шлюза, вручную — только жалобы на качество ответов.</label>
    <div class="p2-pad"></div>
    ${cta("buy-pay-btn", `Оплатить ${money(paid)}`, "в эскроу")}`;
  const btn = /** @type {HTMLButtonElement} */ (view.querySelector("#buy-pay-btn"));
  const agree = /** @type {HTMLInputElement} */ (view.querySelector("#buy-agree"));
  agree.onchange = () => (btn.disabled = !agree.checked);
  btn.disabled = ctx.banned;
  btn.onclick = async () => {
    if (btn.dataset.other) {
      location.hash = "#/p2p";
      return;
    }
    if (busy) return; // toggling «Согласен» re-enables the button while the buy is in flight
    btn.disabled = true;
    busy = true;
    try {
      const o = await ctx.call("POST", "/buy", { ad_id: ad.id, v });
      reveal = { id: o.id, token: o.token };
      location.hash = `#/buy?paid=${o.id}`;
    } catch (e) {
      btn.disabled = false;
      const err = /** @type {HTMLElement} */ (view.querySelector("#buy-err"));
      err.innerHTML = `${ICON.warn}<span>${esc(/** @type {Error} */ (e).message)}</span>`;
      err.hidden = false;
      view.querySelector(".p2-sc")?.classList.add("off");
      btn.textContent = "Выбрать другого продавца";
      btn.dataset.other = "1";
      scrollTo(0, 0);
    } finally {
      busy = false;
    }
  };
}

/** @param {HTMLElement} view @param {any} s @param {any} ctx @param {any} ad @param {any} u @param {number|null} buyer */
function amountStep(view, s, ctx, ad, u, buyer) {
  const hi = Math.min(ad.max_usd, ad.volume_usd);
  // presets only inside the ad's limits and what is left; none fit → its min and max
  const fits = [5, 20, 50, 100].map((x) => x * 1e6).filter((x) => x >= ad.min_usd && x <= hi);
  const pre = fits.length ? fits : [...new Set([ad.min_usd, hi])];
  const start = Math.min(Math.max(20e6, ad.min_usd), hi);
  view.innerHTML = `${
    stepper(1, [["Продавец", shopName(u)], ["Сумма", "пакет"], ["Оплата", "в эскроу"]])
  }
    ${
    sellerCard(
      s,
      ad,
      `<div class="p2-3"><span><small>Лимиты</small><b class="num nw">${usd(ad.min_usd)} – ${
        usd(ad.max_usd)
      }</b></span><span><small>Остаток</small><b class="num nw">${
        usd(ad.volume_usd)
      }</b></span><span><small>Ключ</small><b class="num nw">${
        [keyOf(s, ad.seller_key_id)?.tier, `${u.stats.p50_ms} мс`].filter(Boolean).map(esc).join(
          " · ",
        )
      }</b></span></div>`,
    )
  }
    <label class="co-l p2-lab" for="buy-v">Пакет: сколько использования по прайсу</label>
    <div class="p2-in"><span>$</span><input id="buy-v" class="num" inputmode="decimal" autocomplete="off" value="${
    start / 1e6
  }"><small>USD</small></div>
    <div class="p2-chips p2-pre">${
    pre.map((x) => `<button type="button" class="chip" data-v="${x / 1e6}">${usd(x)}</button>`)
      .join("")
  }</div>
    <p class="p2-hint num">от ${usd(ad.min_usd)} до ${usd(ad.max_usd)} за заказ · остаток ${
    usd(ad.volume_usd)
  }</p>
    <div class="card p2-prev"><small>Вы платите</small><div><b id="buy-paid" class="disp num nw"></b><span class="nw">→ использование на <b id="buy-use" class="num"></b></span></div></div>
    <div id="buy-err" class="p2-err" role="alert" hidden></div>
    <div class="p2-pad"></div>
    ${cta("buy-next", "Далее", "")}`;
  const inp = /** @type {HTMLInputElement} */ (view.querySelector("#buy-v"));
  const err = /** @type {HTMLElement} */ (view.querySelector("#buy-err"));
  const next = /** @type {HTMLButtonElement} */ (view.querySelector("#buy-next"));
  const val = () => Math.round(Number(inp.value.replace(",", ".").replace(/\s/g, "")) * 1e6) || 0;
  const upd = () => {
    const v = val();
    /** @type {HTMLElement} */ (view.querySelector("#buy-paid")).textContent = money(
      quote(v, ad.pct),
    );
    /** @type {HTMLElement} */ (view.querySelector("#buy-use")).textContent = usd(v);
    next.innerHTML = `Далее <small class="num">${money(quote(v, ad.pct))}</small>`;
    err.hidden = true;
    for (const c of view.querySelectorAll(".p2-pre .chip")) {
      c.classList.toggle("on", Number(/** @type {HTMLElement} */ (c).dataset.v) * 1e6 === v);
    }
  };
  upd();
  inp.oninput = upd;
  view.querySelector(".p2-pre")?.addEventListener("click", (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("button");
    if (!b) return;
    inp.value = String(b.dataset.v);
    upd();
  });
  next.disabled = buyer === null || ctx.banned;
  next.onclick = async () => {
    const v = val();
    let msg;
    try {
      msg = (await ctx.call("GET", `/buy_error?ad_id=${ad.id}&v=${v}`)).error;
    } catch (e) {
      msg = /** @type {Error} */ (e).message;
    }
    if (msg) {
      err.innerHTML = `${ICON.warn}<span>${esc(msg)}</span>`;
      err.hidden = false;
      return;
    }
    location.hash = `#/buy?ad=${ad.id}&v=${v}`;
  };
}

/** «Заказ открыт»: balance after, escrow, and the token in full this one time. @param {HTMLElement} view @param {any} s @param {string} id */
function paidScreen(view, s, id) {
  const o = s.order;
  if (!o) {
    view.innerHTML = `<div class="stub"><p>Заказ не найден.</p></div>`;
    return;
  }
  const u = userOf(s, o.seller_id);
  const k = keyOf(s, o.seller_key_id);
  const full = reveal?.id === id;
  view.innerHTML = `
    <div class="card p2-ok-h"><span class="p2-tick">${ICON.check}</span><span class="p2-mid"><b class="disp">Заказ открыт</b><small class="num nw">${id} · ${
    dateTime(o.created_at)
  }</small></span><span class="st st-ac">Оплачен</span></div>
    ${
    stepper(2, [["Оплачено", shortDateTime(o.created_at).split(", ")[1]], ["Токен pz_", "выдан"], [
      "Используется",
      "до " + shortDateTime(o.expires_at).split(",")[0],
    ]])
  }
    <div class="card p2-bal"><small>Доступно · USD</small><b id="paid-avail" class="disp num nw">${
    money(s.wallet.available)
  }</b>
      <div class="p2-3"><span><small>Оплачено</small><b class="num nw">${
    money(o.paid_usd)
  }</b></span><span><small>Выводится</small><b class="num nw">${
    money(s.wallet.withdrawing)
  }</b></span><span><small>Заказ</small><b class="num nw">${id}</b></span></div></div>
    <div class="card p2-tok"><div class="h2"><h3>Токен доступа</h3>${
    full ? '<button id="tok-copy" class="btn" type="button">Скопировать</button>' : ""
  }</div>
      <code id="tok">${full ? esc(reveal?.token) : "pz_••••" + esc(o.token_last8.slice(-4))}</code>
      <small>${
    full
      ? "Показан один раз. Сохраните его: дальше видно только pz_••••" +
        esc(o.token_last8.slice(-4)) +
        "."
      : "Токен показывался один раз, сразу после оплаты."
  }</small></div>
    <dl class="card p2-kv p2-kvc">
      <div><dt>Продавец</dt><dd class="nw">${esc(shopName(u))}</dd></div>
      <div><dt>Пакет</dt><dd class="num nw">${
    usd(o.package_usd)
  } по прайсу · ${o.price_pct}%</dd></div>
      <div><dt>В эскроу</dt><dd class="num nw" id="paid-esc">${money(o.escrow_usd)}</dd></div>
      <div><dt>Действует до</dt><dd class="num nw">${dateTime(o.expires_at)}</dd></div>
      <div><dt>Ключ продавца</dt><dd class="num nw">••••${esc(k?.key_last4)}</dd></div>
    </dl>
    <div class="p2-pad"></div>
    ${cta("paid-open", `Открыть заказ ${id}`, "")}`;
  /** @type {HTMLElement} */ (view.querySelector("#paid-open")).onclick = () => {
    reveal = null;
    location.hash = `#/order?id=${id}`;
  };
  const copy = /** @type {HTMLElement|null} */ (view.querySelector("#tok-copy"));
  if (copy) {
    copy.onclick = () =>
      navigator.clipboard?.writeText(reveal?.token ?? "").then(
        () => (copy.textContent = "Скопировано"),
        () => (copy.textContent = "Выделите и скопируйте"),
      );
  }
}

// ---- order detail ----
/** Slice 4: the order's latest dispute from GET /disputes?status=all («Спор» row, none = no row).
 * @param {any} s @param {string} id */
export function disputeRow(s, id) {
  const d = (s.disputes ?? []).filter((/** @type {any} */ x) => x.order_id === id).at(-1);
  if (!d) return "";
  const word = {
    open: "Открыт · решает модератор",
    buyer_won: "Решён в пользу покупателя",
    seller_won: "Решён в пользу продавца",
  }[/** @type {"open"} */ (d.status)] ?? esc(d.status);
  return `<div><dt>Спор</dt><dd class="nw" id="ord-dispute" data-status="${
    esc(d.status)
  }">${word}</dd></div>`;
}

/** @param {HTMLElement} view @param {any} s @param {any} ctx */
export function order(view, s, ctx) {
  reveal = null;
  const id = params().get("id") ?? "";
  const o = s.order;
  if (!o) {
    view.innerHTML = `<div class="stub"><p>Заказ не найден.</p></div>`;
    return;
  }
  const seller = userOf(s, o.seller_id), buyer = userOf(s, o.buyer_id);
  const k = keyOf(s, o.seller_key_id);
  const esc0 = o.escrow_usd;
  const log = o.usage.slice().reverse();
  const pct = Math.min(100, Math.round(o.used_usd / o.package_usd * 100));
  const tok = o.token_revoked
    ? '<span class="st st-mu">отозван</span>'
    : '<span class="st st-up">активен</span>';
  view.innerHTML = `
    <div class="card p2-oh">
      <div class="p2-ot"><b class="disp num nw" id="ord-id">${id}</b><span id="ord-status">${
    statusWord(o)
  }</span></div>
      <div class="p2-sub nw">${esc(shopName(seller))} → @${esc(buyer.username)} · ${
    dateTime(o.created_at)
  }</div>
      <div class="p2-models">${
    o.models.map((/** @type {string} */ m) => model(s, m)).join("")
  }</div>
      <div class="p2-3 p2-nums">
        <span><small>Использовано</small><b class="num nw" id="ord-used">${
    money(o.used_usd)
  }</b></span>
        <span><small>Списано</small><b class="num nw" id="ord-charged">${
    money(o.charged_usd)
  }</b></span>
        <span><small>В эскроу</small><b class="num nw" id="ord-escrow">${money(esc0)}</b></span>
      </div>
      <div class="bar" aria-label="Использовано ${pct}%"><i style="width:${pct}%"></i></div>
      <div class="p2-sub num nw">${pct}% пакета ${
    usd(o.package_usd)
  } · ${o.price_pct}% от прайса</div>
    </div>
    <dl class="card p2-kv p2-kvc">
      <div><dt>Токен</dt><dd class="nw"><code id="ord-token">pz_••••${
    esc(o.token_last8.slice(-4))
  }</code> · <span id="ord-tok-st">${tok}</span></dd></div>
      <div><dt>Ключ продавца</dt><dd class="num nw">••••${esc(k?.key_last4)}${
    k?.tier ? " · " + esc(k.tier) : ""
  }</dd></div>
      <div><dt>Оплачено</dt><dd class="num nw">${money(o.paid_usd)}</dd></div>
      <div><dt>Залог продавца</dt><dd class="num nw">${money(o.deposit_usd)}</dd></div>
      <div><dt>${o.closed_at ? "Закрыт" : "Действует до"}</dt><dd class="num nw" id="ord-end">${
    dateTime(o.closed_at ?? o.expires_at)
  }</dd></div>${disputeRow(s, id)}
    </dl>
    <div class="p2-acts">
      <button id="ord-pdf" class="btn p2-ghost" type="button"${
    ["closed", "expired", "refunded"].includes(o.status) ? "" : " disabled"
  }>Чек (PDF)</button>
      <a id="ord-chat" class="btn p2-ghost" href="#/chat?order=${id}">Чат</a>
    </div>
    <div class="h2 p2-h"><h3>Использование</h3><span class="p2-sub num" id="ord-n">${log.length} запросов</span></div>
    ${
    log.length
      ? `<div class="card p2-log" id="ord-log">${
        log.map((/** @type {any} */ u) =>
          `<div class="p2-lr"><span class="num nw p2-t">${
            shortDateTime(u.at).split(", ")[1]
          }</span><span class="p2-lm">${model(s, u.model)}<small class="num nw">${
            (u.in_tokens / 1000).toFixed(1)
          }k / ${
            (u.out_tokens / 1000).toFixed(1)
          }k ток.</small></span><span class="p2-lc"><b class="num nw">${
            money(u.cost_usd)
          }</b><small class="num nw">${money(u.charged_usd)}</small></span></div>`
        ).join("")
      }</div>`
      : '<p class="p2-empty">Запросов пока не было.</p>'
  }`;
  // 07: «Чек (PDF)» on a finished order
  view.querySelector("#ord-pdf")?.addEventListener("click", () => receipt(ctx, id));
}

/** «Чек (PDF)»: GET /receipt/{id} → the PDF download (Lite and Pro order detail).
 * @param {any} ctx @param {string} id */
export async function receipt(ctx, id) {
  try {
    const [pdf, r] = await Promise.all([
      import("./pdf.js?v=b08917e"),
      ctx.call("GET", "/receipt/" + encodeURIComponent(id)),
    ]);
    pdf.download(await pdf.receiptPdf(r), `keyfloor-receipt-${id}.pdf`, "application/pdf");
  } catch (e) {
    alert(/** @type {Error} */ (e).message); // ponytail: no error slot on this card
  }
}

// ---- Мои заказы ----
let tab = "bought";

/** A «Мои заказы» row: Lite Сделки and Lite Главная's «Активные сделки». The counterparty is the
 * shop on a purchase, a masked buyer on a sale. @param {any} s @param {any} o @param {boolean} bought */
export function orderRow(s, o, bought) {
  const n = userOf(s, o.buyer_id).username;
  const who = bought ? shopName(userOf(s, o.seller_id)) : n[0] + "***" + n.at(-1);
  return `<a class="p2-or" href="#/order?id=${o.id}" data-id="${o.id}"><span class="p2-mid"><span class="p2-n"><b class="num nw">${o.id}</b>${
    statusWord(o)
  }</span><span class="p2-ms">${model(s, o.models[0])}<span class="p2-more nw">${
    esc(who)
  }</span></span></span><span class="p2-r"><b class="num nw">${
    usd(o.package_usd)
  }</b><small class="num nw">${money(o.charged_usd)} списано</small></span></a>`;
}

/** @param {HTMLElement} view @param {any} s */
export function orders(view, s) {
  reveal = null;
  const me = myIds(s);
  const bought = s.orders.filter((/** @type {any} */ o) => me.includes(o.buyer_id));
  const sold = s.orders.filter((/** @type {any} */ o) => me.includes(o.seller_id));
  const list = (tab === "bought" ? bought : sold).slice().sort((
    /** @type {any} */ a,
    /** @type {any} */ b,
  ) => Date.parse(b.created_at) - Date.parse(a.created_at));
  view.innerHTML = `<div class="p2-seg" role="tablist">${
    [["bought", `Купленные · ${bought.length}`], ["sold", `Проданные · ${sold.length}`]].map((
      [k, l],
    ) =>
      `<button type="button" role="tab" data-tab="${k}" aria-selected="${tab === k}"${
        tab === k ? ' class="on"' : ""
      }>${l}</button>`
    ).join("")
  }</div>${
    list.length
      ? `<div class="card p2-list" id="ord-list">${
        list.map((/** @type {any} */ o) => orderRow(s, o, tab === "bought"))
          .join("")
      }</div>`
      : `<div class="stub"><p>${
        tab === "bought" ? "Покупок пока нет." : "Продаж пока нет."
      }</p><a class="btn" href="#/p2p">К объявлениям</a></div>`
  }`;
  view.onclick = (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("button[data-tab]");
    if (!b) return;
    tab = /** @type {string} */ (/** @type {HTMLElement} */ (b).dataset.tab);
    orders(view, s);
  };
}
