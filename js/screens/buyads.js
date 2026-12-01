// @ts-check
// П2П · Продать (buy ads of buyers and companies), the sell screen (amount, key, deposit), the
// buy-ad form and «Мои объявления · Покупка». Board: P2P.dc.html (screens 02–03, 05–10).
// Data: GET /buy_ads {ads, mine}, /cabinet (the seller: user_id, available, keys with load),
// /wallet, /orders; writes POST /buy_ads, /buy_ads/{id}/sell|pause|resume|cancel via ctx.call.
import { esc, maskKey, money, perUnit } from "../fmt.js";
import { D, quote } from "../rules/core.js";
import { usd } from "../rules/orders.js";
import { buyerOf } from "../rules/buyads.js";
import { wallet } from "../rules/wallet.js";
import { myIds } from "./profile.js";
import { field, wire } from "./picker.js";

// ponytail: logo/avatar helpers mirror screens/p2p.js (not exported there); share them when a third screen needs them
/** model id → maker logo (SEED «Model logos»). @param {string} id */
const logo = (id) =>
  (/** @type {[string, string][]} */ ([
    ["gpt", "openai"],
    ["claude", "claude"],
    ["gemini", "gemini"],
    ["deepseek", "deepseek"],
    ["qwen", "qwen"],
    ["llama", "meta"],
    ["mistral", "mistral"],
  ])).find(([p]) => id.startsWith(p))?.[1] ?? "openrouter";
const lg = (/** @type {string} */ name) => `<i class="lg lg-${name}" aria-hidden="true"></i>`;
/** @param {any} s @param {string} id */
const modelOf = (s, id) => s.models.find((/** @type {any} */ m) => m.id === id);
/** Logo + model name (+ OpenRouter as plain text). @param {any} s @param {string} id */
const model = (s, id) => {
  const m = modelOf(s, id);
  return `<span class="p2-m nw">${lg(logo(id))}${esc(m?.label ?? id)}</span>${
    m?.provider === "OpenRouter" ? '<span class="ba-tag nw">OpenRouter</span>' : ""
  }`;
};
/** @param {any} s @param {number} id */
const userOf = (s, id) => s.users.find((/** @type {any} */ u) => u.user_id === id);
const av = (/** @type {any} */ u, size = 40) =>
  `<span class="av" style="width:${size}px;height:${size}px;font-size:13px;background:${
    esc(u.avatar_bg)
  }">${esc(u.avatar)}</span>`;
/** Buyer name: the company name when set, else the username. @param {any} u */
const buyerName = (u) =>
  `<b class="nw">${esc(u.company_name || u.username)}</b>${
    u.company_name ? '<span class="ba-co nw">Компания</span>' : ""
  }`;
const params = () => new URLSearchParams(location.hash.split("?")[1] ?? "");
const usdIn = (/** @type {HTMLInputElement} */ inp) =>
  Math.round(Number(inp.value.replace(",", ".").replace(/\s/g, "")) * 1e6) || 0;
const cta = (/** @type {string} */ id, /** @type {string} */ text) =>
  `<div class="p2-cta"><button id="${id}" class="btn l" type="button">${text}</button></div>`;
// Lucide triangle-alert (ISC licence), lucide-static@0.460.0; same as p2p.js ICON.warn
const WARN =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>';
/** @param {HTMLElement} el @param {string} msg */
const showErr = (el, msg) => {
  el.innerHTML = `${WARN}<span>${esc(msg)}</span>`;
  el.hidden = false;
};
const STATUS = {
  active: '<span class="st st-up">Активно</span>',
  paused: '<span class="st st-mu">На паузе</span>',
  filled: '<span class="st st-mu">Исполнено</span>',
};
/** The seller of this view: the /cabinet owner if a seller (local: persona 1 sells as kirill). @param {any} s */
const sellerOf = (s) =>
  s.cabinet && userOf(s, s.cabinet.user_id ?? s.persona)?.is_seller
    ? s.cabinet.user_id ?? s.persona
    : null;
/** A key can take this order: active, checked, not full (load from /cabinet). @param {any} s @param {any} k */
const keyLive = (s, k) =>
  k.status === "active" && !!k.checked_at && k.load < s.settings.max_orders_per_key;
/** The seller's keys of the ad model's provider, any status (dead ones greyed). @param {any} s @param {any} ad */
const sellKeys = (s, ad) =>
  (s.cabinet?.keys ?? []).filter((/** @type {any} */ k) =>
    k.provider === modelOf(s, ad.model)?.provider
  );
const KEY_WORD = {
  active: '<span class="st st-up">Активен</span>',
  failing: '<span class="st st-dn">Не отвечает</span>',
  revoked: '<span class="st st-mu">Отозван</span>',
};

// ---- П2П · Продать (inside the П2П root, under the Купить / Продать toggle) ----
/** @param {HTMLElement} el @param {any} s */
export function sell(el, s) {
  const sid = sellerOf(s);
  const me = myIds(s);
  const ads = s.buy_ads.ads;
  el.innerHTML = `<div class="ba-top"><span>Деньги покупателей уже заморожены</span>${
    sid ? '<a class="lk" href="#/seller">Мои ключи</a>' : ""
  }</div>
  <div class="ba-h"><b>Объявления покупателей</b><span class="num nw">${ads.length} · % ↓</span></div>
  <p class="ba-sub">Заказ откроется по % покупателя · залог ${s.settings.deposit_pct}% от суммы</p>
  ${
    ads.length
      ? `<div class="card p2-list" id="ba-list">${
        ads.map((/** @type {any} */ a) => {
          const u = userOf(s, a.user_id);
          const own = me.includes(a.user_id);
          const nokey = sid && !own &&
            !sellKeys(s, a).some((/** @type {any} */ k) => keyLive(s, k));
          return `<div class="or p2-ad ba-ad" data-ad="${a.id}">${av(u)}
          <span class="p2-mid">
            <span class="p2-n">${buyerName(u)}</span>
            <span class="p2-ms">${model(s, a.model)}</span>
            <span class="ba-lim num">остаток ${usd(a.remaining_usd)} · мин. ${
            usd(a.min_order_usd)
          }</span>${nokey ? '<em class="ba-nokey">Продать нельзя: нет ключа</em>' : ""}
          </span>
          <span class="p2-r"><b class="disp num nw">${a.max_pct}%</b>${
            own
              ? '<span class="p2-own nw">Ваше</span>'
              : sid
              ? `<button type="button" class="btn ba-sell" data-sell="${a.id}">Продать</button>`
              : ""
          }</span></div>`;
        }).join("")
      }</div>`
      : `<div class="stub" id="ba-list"><p>Объявлений на покупку нет</p></div>`
  }
  <div class="ba-top ba-foot"><span>Нет нужной цены?</span><a class="lk" href="#/buyad-new">Разместить объявление на покупку</a></div>`;
  el.onclick = (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("[data-sell]");
    if (b) location.hash = `#/sell?ad=${/** @type {HTMLElement} */ (b).dataset.sell}`;
  };
}

// ---- #/sell?ad=N: amount, key, deposit → the order opens at once ----
/** @param {HTMLElement} view @param {any} s @param {any} ctx */
export function sellTo(view, s, ctx) {
  const a = [...s.buy_ads.ads, ...s.buy_ads.mine].find((/** @type {any} */ x) =>
    x.id === Number(params().get("ad"))
  );
  const sid = sellerOf(s);
  if (!a || !sid) {
    view.innerHTML = `<div class="stub"><p>${
      a ? "Продавать могут только продавцы." : "Объявление не найдено."
    }</p><a class="btn" href="#/p2p">П2П</a></div>`;
    return;
  }
  const u = userOf(s, a.user_id), m = modelOf(s, a.model);
  const keys = sellKeys(s, a);
  const live = keys.filter((/** @type {any} */ k) => keyLive(s, k))
    .sort((/** @type {any} */ x, /** @type {any} */ y) => x.load - y.load);
  let pick = live[0]?.id ?? null;
  const per = (/** @type {number} */ x) => money(Math.round(x * 1e6 * a.max_pct / 100));
  const head = `<div class="card ba-sh">
    <div class="ba-who">${av(u, 36)}<span class="p2-mid"><span class="p2-n">${
    buyerName(u)
  }</span><span class="num nw ba-lim">BA-${a.id} · остаток ${usd(a.remaining_usd)} · мин. ${
    usd(a.min_order_usd)
  }</span></span><b class="disp num nw">${a.max_pct}%</b></div>
    <div class="ba-mod">${model(s, a.model)}<span class="sp"></span><span class="num nw">${
    m?.in > 0 ? `${per(m.in)}${m.out == null ? "" : ` / ${per(m.out)}`} ${perUnit(m)}` : ""
  }</span></div></div>`;
  if (!live.length) {
    const mine = s.cabinet.keys.filter((/** @type {any} */ k) => k.status !== "revoked");
    view.innerHTML = `${head}
      <div class="ba-nk" id="sell-nokey"><b>Нет ключа для ${esc(m?.label ?? a.model)}</b>
      <p class="num">${
      mine.length
        ? `Ваши ключи — ${
          esc(
            mine.map((/** @type {any} */ k) =>
              `${k.provider}: ${k.label ? k.label + " " : ""}${maskKey(k.key_last4)}`
            ).join(", "),
          )
        }. `
        : ""
    }Для этого объявления нужен активный ключ ${esc(m?.provider ?? "")}.</p></div>
      <div class="p2-pad"></div>${cta("sell-add", "Добавить ключ")}`;
    /** @type {HTMLElement} */ (view.querySelector("#sell-add")).onclick = () =>
      location.hash = "#/seller";
    return;
  }
  const start = Math.min(a.remaining_usd, Math.max(a.min_order_usd, 100e6));
  view.innerHTML = `${head}
    <label class="p2-lab co-l" for="sell-v">Сумма пакета</label>
    <div class="p2-in"><span>$</span><input id="sell-v" class="num" inputmode="decimal" autocomplete="off" value="${
    start / 1e6
  }"><small class="nw">от ${usd(Math.min(a.min_order_usd, a.remaining_usd))} до ${
    usd(a.remaining_usd)
  }</small></div>
    <div class="ba-mic">Ключ для ${esc(m?.label ?? a.model)}</div>
    <div class="card ba-keys" id="sell-keys" role="radiogroup">${
    keys.map((/** @type {any} */ k) => {
      const ok = keyLive(s, k);
      return `<button type="button" role="radio" class="ba-key${
        ok ? "" : " off"
      }" data-key="${k.id}"${ok ? "" : " disabled"}><i></i><span class="p2-mid"><b class="num nw">${
        k.label ? esc(k.label) + " " : ""
      }${maskKey(k.key_last4)}</b><small class="num nw">${
        esc([k.tier, k.rpm_limit && `${k.rpm_limit} RPM`].filter(Boolean).join(" · "))
      }</small></span>${
        ok
          ? `<span class="num nw">${k.load} из ${s.settings.max_orders_per_key}</span>`
          : !k.checked_at && k.status === "active"
          ? '<span class="st st-wn">Проверяется</span>'
          : k.status === "active"
          ? `<span class="num nw">${k.load} из ${s.settings.max_orders_per_key}</span>`
          : KEY_WORD[/** @type {"active"} */ (k.status)]
      }</button>`;
    }).join("")
  }</div>
    <dl class="p2-kv">
      <div><dt>Покупатель платит, из заморозки</dt><dd class="num" id="sell-paid"></dd></div>
      <div><dt>Ваш залог ${s.settings.deposit_pct}%</dt><dd class="num" id="sell-d"></dd></div>
      <div><dt>Доступно продавцу</dt><dd class="num nw" id="sell-avail"></dd></div>
      <div><dt>Выплата при полном использовании</dt><dd class="num" id="sell-net"></dd></div>
    </dl>
    <div id="sell-err" class="p2-err" role="alert" hidden></div>
    <div class="p2-pad"></div>${cta("sell-go", "Продать")}`;
  const inp = /** @type {HTMLInputElement} */ (view.querySelector("#sell-v"));
  const err = /** @type {HTMLElement} */ (view.querySelector("#sell-err"));
  const go = /** @type {HTMLButtonElement} */ (view.querySelector("#sell-go"));
  const $t = (/** @type {string} */ id, /** @type {string} */ t) =>
    /** @type {HTMLElement} */ (view.querySelector(id)).textContent = t;
  const upd = () => {
    const v = usdIn(inp);
    const paid = v === a.remaining_usd ? a.frozen_usd : quote(v, a.max_pct);
    const d = D(s.settings, v, a.max_pct), have = s.cabinet.available;
    $t("#sell-paid", money(paid));
    $t("#sell-d", money(d));
    $t("#sell-avail", `${money(have)} → ${money(have - d)}`);
    $t("#sell-net", money(paid - Math.round(paid * s.settings.fee_pct / 100)));
    go.textContent = `Продать ${usd(v)} по ${a.max_pct}%`;
    for (const b of view.querySelectorAll(".ba-key")) {
      const on = Number(/** @type {HTMLElement} */ (b).dataset.key) === pick;
      b.classList.toggle("on", on);
      b.setAttribute("aria-checked", String(on));
    }
    err.hidden = true;
  };
  upd();
  inp.oninput = upd;
  /** @type {HTMLElement} */ (view.querySelector("#sell-keys")).onclick = (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("[data-key]");
    if (!b || /** @type {HTMLButtonElement} */ (b).disabled) return;
    pick = Number(/** @type {HTMLElement} */ (b).dataset.key);
    upd();
  };
  go.disabled = ctx.banned;
  let busy = false;
  go.onclick = async () => {
    if (busy) return; // one write at a time: a double tap must not post twice
    if (pick === null) return showErr(err, "Выберите ключ"); // no live key: the core 422s on null
    busy = true;
    try {
      const r = await ctx.call("POST", `/buy_ads/${a.id}/sell`, {
        v: usdIn(inp),
        seller_key_id: pick,
      });
      location.hash = `#/order?id=${r.order.id}`;
    } catch (x) {
      busy = false;
      showErr(err, /** @type {Error} */ (x).message);
    }
  };
}

/** The wallet a buy ad freezes. Local: the person group buys as k_orlov (postAd freezes
 * buyerOf's money, as on main); API: the caller's own GET /wallet. @param {any} s */
const purse = (s) =>
  s.mode === "api"
    ? s.wallet
    : buyerOf(s) === null
    ? null
    : wallet(s, /** @type {number} */ (buyerOf(s)));

// ---- #/buyad-new: model, max %, volume, min order → freeze at once ----
/** @param {HTMLElement} view @param {any} s @param {any} ctx */
export function post(view, s, ctx) {
  const uid = buyerOf(s);
  if (uid === null) {
    view.innerHTML = `<div class="stub"><p>Объявления размещают пользователи.</p></div>`;
    return;
  }
  const w = purse(s), have = w.available, fr = w.frozen;
  view.innerHTML = `<div class="ba-v">
    <label class="p2-lab co-l" for="ba-model">Модель</label>
    ${field(s, "ba-model", s.models[0]?.id ?? "")}
    <p class="p2-hint num" id="ba-price"></p>
    <div class="ba-2">
      <div><label class="p2-lab co-l" for="ba-pct">Макс. % от прайса</label>
      <div class="p2-in"><input id="ba-pct" class="num" inputmode="decimal" autocomplete="off" placeholder="66"><small>%</small></div></div>
      <div><label class="p2-lab co-l" for="ba-min">Мин. заказ</label>
      <div class="p2-in"><span>$</span><input id="ba-min" class="num" inputmode="decimal" autocomplete="off" placeholder="50"></div></div>
    </div>
    <label class="p2-lab co-l" for="ba-vol">Объём: $ использования по прайсу</label>
    <div class="p2-in"><span>$</span><input id="ba-vol" class="num" inputmode="decimal" autocomplete="off" placeholder="500"><small>USD</small></div>
    <div class="card ba-frzc"><small class="ba-mic">Заморозим сразу</small>
      <div class="ba-big"><b class="disp num nw" id="ba-frz">$0.00</b><span class="num nw" id="ba-frz-sub"></span></div>
      <dl class="p2-kv">
        <div><dt>Доступно</dt><dd class="num nw" id="ba-av-after"></dd></div>
        <div><dt>Заморожено</dt><dd class="num nw" id="ba-fr-after"></dd></div>
      </dl></div>
    <p class="ba-sub">Продавец жмёт «Продать» — заказ открывается по вашему %, без торга. Пауза или отмена вернёт незанятое.</p>
    <div id="ba-err" class="p2-err" role="alert" hidden></div>
    <div class="p2-pad"></div>${cta("ba-go", "Разместить")}</div>`;
  wire(view, s, "ba-model", { title: "Модель заявки" });
  const q = (/** @type {string} */ id) => /** @type {HTMLInputElement} */ (view.querySelector(id));
  const err = /** @type {HTMLElement} */ (view.querySelector("#ba-err"));
  const go = /** @type {HTMLButtonElement} */ (view.querySelector("#ba-go"));
  const form = () => ({
    model: q("#ba-model").value,
    max_pct: Number(q("#ba-pct").value.replace(",", ".")) || 0,
    volume_usd: usdIn(q("#ba-vol")),
    min_order_usd: usdIn(q("#ba-min")),
  });
  const upd = () => {
    const f = form(), m = modelOf(s, f.model), frz = quote(f.volume_usd, f.max_pct);
    const best = s.sell_ads.filter((/** @type {any} */ x) => x.on && x.models.includes(f.model))
      .map((/** @type {any} */ x) => x.pct);
    q("#ba-price").textContent = `Прайс ${money((m?.in ?? 0) * 1e6)}${
      m?.out == null ? "" : ` / ${money(m.out * 1e6)}`
    } ${perUnit(m)}${best.length ? ` · продавцы сейчас от ${Math.min(...best)}%` : ""}`;
    q("#ba-frz").textContent = money(frz);
    q("#ba-frz-sub").textContent = f.volume_usd && f.max_pct
      ? `= ${usd(f.volume_usd)} × ${f.max_pct}%`
      : "";
    q("#ba-av-after").textContent = `${money(have)} → ${
      frz > have ? `не хватает ${money(frz - have)}` : money(have - frz)
    }`;
    q("#ba-fr-after").textContent = `${money(fr)} → ${money(fr + frz)}`;
    go.innerHTML = `Разместить${frz ? ` <small class="num">заморозить ${money(frz)}</small>` : ""}`;
    err.hidden = true;
  };
  upd();
  /** @type {HTMLElement} */ (view.firstElementChild).oninput = upd;
  q("#ba-model").addEventListener("change", upd); // the model sheet fires change, not input
  go.disabled = ctx.banned || !s.settings.market_open;
  if (!s.settings.market_open) go.textContent = "Рынок закрыт";
  let busy = false;
  go.onclick = async () => {
    if (busy) return; // one write at a time: a double tap must not post twice
    busy = true;
    try {
      await ctx.call("POST", "/buy_ads", form());
      location.hash = "#/buyads";
    } catch (x) {
      busy = false;
      showErr(err, /** @type {Error} */ (x).message);
    }
  };
}

// ---- #/buyads: «Мои объявления · Покупка» ----
/** The ad whose cancel is being confirmed. @type {number|null} */
let confirm = null;

/** @param {HTMLElement} view @param {any} s @param {any} ctx
 * @param {() => void} [again] redraw after a local UI change (Pro passes its own view) */
export function buyads(view, s, ctx, again = () => buyads(view, s, ctx)) {
  const uid = buyerOf(s);
  const mine = s.buy_ads.mine.filter((/** @type {any} */ a) => a.status !== "cancelled").slice()
    .reverse();
  // the buyer wallet only: the person group buys as k_orlov (local); API: the caller
  const w = purse(s);
  const sumOf = (/** @type {string} */ part) => w?.[part] ?? 0;
  const buyer = s.mode === "api" ? s.persona : uid;
  const deals = s.orders.filter((/** @type {any} */ o) =>
    o.status === "active" && o.buyer_id === buyer
  ).reduce((/** @type {number} */ x, /** @type {any} */ o) => x + o.escrow_usd, 0);
  const avail = sumOf("available");
  const card = (/** @type {any} */ a) => {
    const used = a.volume_usd - a.remaining_usd, n = a.order_ids.length;
    const need = quote(a.remaining_usd, a.max_pct);
    const acts = a.status === "filled"
      ? ""
      : confirm === a.id
      ? `<div class="ba-cf num"><b>Разморозим ${money(a.frozen_usd)}</b><span>Доступно ${
        money(avail)
      } → ${money(avail + a.frozen_usd)}</span>${
        n ? `<small>Заказы ${esc(a.order_ids.join(", "))} продолжатся.</small>` : ""
      }</div>
        <div class="ba-acts"><button type="button" class="btn" data-cancel-yes="${a.id}">Отменить и разморозить</button><button type="button" class="btn sec" data-cancel-no="${a.id}">Не отменять</button></div>`
      : `<div class="ba-acts">${
        a.status === "active"
          ? `<button type="button" class="btn sec" data-pause="${a.id}">Пауза</button>`
          : `<button type="button" class="btn" data-resume="${a.id}">Возобновить · ${
            money(need)
          }</button>`
      }<button type="button" class="btn sec dn" data-cancel="${a.id}">Отменить</button></div>`;
    return `<div class="card ba-card" data-ad="${a.id}">
      <div class="ba-ct">${model(s, a.model)}<span class="sp"></span>${
      STATUS[/** @type {"active"} */ (a.status)] ?? ""
    }</div>
      <div class="ba-big"><b class="disp num nw${
      a.status === "active" ? "" : " mu"
    }">${a.max_pct}%</b><span class="num nw">BA-${a.id} · мин. заказ ${
      usd(a.min_order_usd)
    }</span></div>
      <div class="ba-rest num"><span>Остаток <b>${usd(a.remaining_usd)}</b> из ${
      usd(a.volume_usd)
    }</span><span class="nw">${
      n
        ? `${n} ${n === 1 ? "заказ" : n < 5 ? "заказа" : "заказов"} · ${esc(a.order_ids.at(-1))}`
        : "заказов нет"
    }</span></div>
      <div class="ba-bar"><i style="width:${
      Math.round((1 - used / a.volume_usd) * 100)
    }%"></i></div>
      <div class="ba-fz num">Заморожено <b>${money(a.frozen_usd)}</b>${
      a.status === "active" ? ` = ${usd(a.remaining_usd)} × ${a.max_pct}%` : ""
    }</div>
      <div class="p2-err ba-err" role="alert" hidden></div>
      ${acts}</div>`;
  };
  view.innerHTML =
    `<div class="ba-v"><div class="p2-seg" role="tablist"><button type="button" role="tab" aria-selected="false" data-go="#/my-ads">Продажа</button><button type="button" role="tab" aria-selected="true" class="on">Покупка</button></div>
    <div id="ba-mine">
    <div class="card ba-st3">
      <div><small>Доступно</small><b class="num nw" id="ba-st-av">${money(avail)}</b></div>
      <div><small>Заморожено</small><b class="num nw" id="ba-st-fr">${
      money(sumOf("frozen"))
    }</b></div>
      <div><small>В сделках</small><b class="num nw">${money(deals)}</b></div>
    </div>
    ${
      mine.length
        ? mine.map(card).join("")
        : `<div class="card stub ba-empty"><b>Объявлений на покупку нет</b><p>Деньги замораживаются только при размещении</p><a class="btn" href="#/buyad-new">Разместить</a></div>`
    }</div>
    <div class="p2-pad"></div>${
      uid === null ? "" : cta("ba-new", "Новое объявление на покупку")
    }</div>`;
  const nb = view.querySelector("#ba-new");
  if (nb) {
    /** @type {HTMLButtonElement} */ (nb).disabled = ctx.banned || !s.settings.market_open;
    if (!s.settings.market_open) nb.textContent = "Рынок закрыт";
    /** @type {HTMLElement} */ (nb).onclick = () => location.hash = "#/buyad-new";
  }
  let busy = false;
  /** @type {HTMLElement} */ (view.firstElementChild).onclick = async (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("button");
    if (!b) return;
    const d = b.dataset;
    if (d.go) return void (location.hash = d.go);
    if (busy) return; // one write at a time: a double tap must not post twice
    if (d.cancel || d.cancelNo) {
      confirm = d.cancel ? Number(d.cancel) : null;
      return again();
    }
    const hit = /** @type {[string|undefined, string][]} */ ([
      [d.pause, "pause"],
      [d.resume, "resume"],
      [d.cancelYes, "cancel"],
    ]).find(([v]) => v !== undefined);
    if (!hit) return;
    confirm = null;
    busy = true;
    try {
      await ctx.call("POST", `/buy_ads/${hit[0]}/${hit[1]}`, {});
      ctx.render();
    } catch (x) {
      busy = false;
      const el = /** @type {HTMLElement|null} */ (b.closest("[data-ad]")?.querySelector(".ba-err"));
      if (el) showErr(el, /** @type {Error} */ (x).message);
    }
  };
}
