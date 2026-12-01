// @ts-check
// Аукцион root (open lots + finished), lot detail (bid history, bid form, cancel, win) and
// «Выставить лот». Board: Auction.dc.html. Times are sim time; nothing ticks on wall time.
// Data: the core's /lots (min_bid, shortfall, bids with `mine`), /wallet, /keys, /cabinet via
// ctx.call / snapshot (slice 6). Lot ends run on the core clock; the screen only re-reads.
import { esc, money, shortDateTime } from "../fmt.js?v=4beb2db";
import { ctaLabel, D, quote } from "../rules/core.js?v=4beb2db";
import { usd } from "../rules/orders.js?v=4beb2db";
import { field, wire } from "./picker.js?v=4beb2db";
import { code, HOURS, leader, timeLeft } from "../rules/auction.js?v=4beb2db";

const MSK = 3 * 3600e3;
const LOGOS = [["gpt", "openai"], ["claude", "claude"], ["gemini", "gemini"], ["llama", "meta"]];
const lg = (/** @type {string} */ id) =>
  `<i class="lg lg-${LOGOS.find(([p]) => id.startsWith(p))?.[1] ?? "openrouter"}"></i>`;
/** @param {any} s @param {string} id */
export const label = (s, id) => s.models.find((/** @type {any} */ m) => m.id === id)?.label ?? id;
/** @param {any} s @param {number} id */
const userOf = (s, id) => s.users.find((/** @type {any} */ u) => u.user_id === id);
/** @param {any} s @param {number} id */
export const nameOf = (s, id) => {
  const u = userOf(s, id);
  return u.shop_name || u.username;
};
/** Russian plural. @param {number} n @param {[string, string, string]} w */
export const pl = (n, [one, few, many]) => {
  const a = n % 10, b = n % 100;
  return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
};
export const bidsTxt = (/** @type {number} */ n) =>
  n ? `${n} ${pl(n, ["ставка", "ставки", "ставок"])}` : "нет ставок";
export const HLABEL = (/** @type {number} */ h) => h === 72 ? "3 дня" : `${h} ч`;
/** Buyers see bidders masked: nik***3; the viewer sees «Вы». CONTRACT GAP: the core sends no
 * bidder ids on lots (only `mine`), so there the others show as •••. @param {any} s @param {any} b */
export const who = (s, b) => {
  if (b.mine) return "Вы";
  const n = userOf(s, b.user_id)?.username;
  if (!n) return "•••";
  return n.length > 4 ? `${n.slice(0, 3)}***${n.at(-1)}` : `${n[0]}***${n.at(-1)}`;
};
export const hms = (/** @type {string} */ iso) =>
  new Date(Date.parse(iso) + MSK).toISOString().slice(11, 19);
/** 00:05:40 under an hour, then «5 ч 45 мин», then «1 д 20 ч». @param {number} ms */
export function left(ms) {
  if (ms <= 0) return "00:00:00";
  const sec = Math.floor(ms / 1e3), h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60);
  if (h < 1) return `00:${String(m).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
  if (h < 24) return `${h} ч ${m} мин`;
  return `${Math.floor(h / 24)} д ${h % 24} ч`;
}
/** Plain coloured status text, weight 500. @param {any} s @param {any} l */
export function status(s, l) {
  if (l.status === "won") return '<span class="st">Завершён</span>';
  if (l.status === "no_bids") return '<span class="st">Без ставок</span>';
  if (l.status === "cancelled") return '<span class="st">Снят</span>';
  if (l.extended) return '<span class="st au-wn">Продлён</span>';
  return timeLeft(s, l) < 3600e3
    ? '<span class="st au-wn">Скоро конец</span>'
    : '<span class="st st-up">Идёт</span>';
}
/** The leading bid, or the winning one once the lot is over. @param {any} l */
export const topBid = (l) =>
  leader(l) ?? l.bids.find((/** @type {any} */ b) => b.status === "won") ?? null;
export const BID_ST = { leading: "лидер", outbid: "перебита", won: "победила" };
const params = () => new URLSearchParams(location.hash.split("?")[1] ?? "");
/** The seller id the viewer posts as: own shop for the person group (local demo only; the core
 * knows the caller only). @param {any} s */
export const sellerId = (s) => {
  const id = s.mode !== "api" && s.persona === 1 ? 2 : s.persona;
  return userOf(s, id)?.is_seller ? id : null;
};

export const CLOCK =
  '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
/** @param {any} s @param {any} l */
function row(s, l) {
  const top = topBid(l), open = l.status === "open";
  const soon = open && timeLeft(s, l) < 3600e3;
  return `<a class="au-lot" href="#/lot?id=${esc(l.id)}" data-lot="${esc(l.id)}">
    <span class="au-logo">${lg(l.model)}</span>
    <span class="au-c">
      <b class="au-m nw">${esc(label(s, l.model))}</b>
      <small class="nw">${esc(nameOf(s, l.user_id))} · ${code(l)}</small>
      <small class="nw">Объём <b class="num">${usd(l.volume_usd)}</b> · ${
    bidsTxt(l.bids.length)
  }</small>
    </span>
    <span class="au-r">
      <b class="disp num au-pct">${top ? top.pct : l.start_pct}%</b>
      <small>${top ? BID_ST[/** @type {"leading"} */ (top.status)] : "старт"}</small>
      ${
    open
      ? `<span class="au-left num nw${soon ? " au-soon" : ""}">${CLOCK}${
        left(timeLeft(s, l))
      }</span>`
      : status(s, l)
  }
    </span>
  </a>`;
}

/** Root tab: Идут · Скоро конец · Мои лоты · Мои ставки. */
let tab = "all";

/** Аукцион root. @param {HTMLElement} view @param {any} s */
export function auction(view, s) {
  const all = s.lots.filter((/** @type {any} */ l) => l.status === "open")
    .sort((/** @type {any} */ a, /** @type {any} */ b) => timeLeft(s, a) - timeLeft(s, b));
  const done = s.lots.filter((/** @type {any} */ l) => l.status !== "open").reverse();
  const soon = all.filter((/** @type {any} */ l) => timeLeft(s, l) < 3600e3).length;
  /** @type {Record<string, (l: any) => boolean>} */
  const by = {
    all: () => true,
    soon: (l) => timeLeft(s, l) < 3600e3,
    // the person group (1 + 2) owns its lots in both modes, as role() and the core's same()
    mine: (l) => role(s, l, {}).mine,
    bids: (l) => l.bids.some((/** @type {any} */ b) => b.mine),
  };
  const open = all.filter(by[tab]);
  const cta = `<a class="btn" id="au-new" href="#/lot-new">${ctaLabel(s, "Выставить лот")}</a>`;
  const tabs = `<div class="au-tabs" role="tablist">${
    [["all", "Идут"], ["soon", "Скоро конец"], ["mine", "Мои лоты"], ["bids", "Мои ставки"]].map((
      [k, l],
    ) =>
      `<button type="button" role="tab" data-t="${k}" aria-selected="${tab === k}"${
        tab === k ? ' class="on"' : ""
      }>${l}</button>`
    ).join("")
  }</div>`;
  view.innerHTML = `<div class="au">
    ${
    all.length
      ? `<div class="au-top"><h1 class="disp">Аукцион</h1><a class="lk au-new" id="au-new" href="#/lot-new"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>${
        ctaLabel(s, "Выставить лот")
      }</a></div>${tabs}
    <p class="h2-sub au-sum" id="au-sum">${all.length} ${
        pl(all.length, ["лот", "лота", "лотов"])
      } · ставка в % от прайса${
        soon ? ` · ${soon} ${pl(soon, ["кончится", "кончатся", "кончатся"])} в течение часа` : ""
      }</p>
    ${
        open.length
          ? `<div class="card au-list" id="au-lots">${
            open.map((/** @type {any} */ l) => row(s, l)).join("")
          }</div>`
          : '<p class="au-none">Здесь пока пусто.</p>'
      }`
      : `<div class="au-top"><h1 class="disp">Аукцион</h1></div><div class="au-empty" id="au-empty"><b>Лотов пока нет</b>${cta}</div>`
  }
    ${
    done.length
      ? `<div class="h2 au-h"><h3>Завершённые</h3></div>
    <div class="card au-list" id="au-done">${
        done.map((/** @type {any} */ l) => row(s, l)).join("")
      }</div>`
      : ""
  }
  </div>`;
  view.querySelector(".au-tabs")?.addEventListener("click", (e) => {
    const t = /** @type {HTMLElement} */ (e.target).closest("button");
    if (!t) return;
    tab = t.dataset.t ?? "all";
    auction(view, s);
  });
}

/** Lot detail: header, timer, bid history, bid form or seller actions. @param {HTMLElement} view
 * @param {any} s @param {any} ctx */
export function lot(view, s, ctx) {
  const l = s.lots.find((/** @type {any} */ x) => x.id === params().get("id"));
  if (!l) {
    view.innerHTML = '<div class="stub"><b>Лот не найден</b></div>';
    return;
  }
  const { top, open, mine, lead, canBid } = role(s, l, ctx);
  const min = l.min_bid;
  const hist = l.bids.map((/** @type {any} */ b) =>
    `<div class="au-bid" data-st="${b.status}"><b class="num">${b.pct}%</b>
      <span>${esc(who(s, b))}${
      b.created_at ? ` · ${hms(b.created_at)}` : ""
    }</span><span class="st${b.status === "outbid" ? "" : " st-up"}">${
      BID_ST[/** @type {"leading"} */ (b.status)]
    }</span><span class="num">${money(quote(l.volume_usd, b.pct))}</span></div>`
  ).join("");
  const win = l.bids.find((/** @type {any} */ b) => b.status === "won");
  const order = l.order_id && win
    ? `<section class="card au-won" id="au-won"><small class="mic">${
      win.mine ? "Вы выиграли лот" : "Победила ставка"
    } · ${win.pct}%</small><div class="au-l2"><b>Заказ ${esc(l.order_id)}</b>${
      win.mine || mine ? `<a class="lk" href="#/order?id=${esc(l.order_id)}">Открыть заказ</a>` : ""
    }</div><small>Заказ открылся сам, замороженные деньги ушли в сделку.</small></section>`
    : "";
  view.innerHTML = `<div class="au">
    <section class="card au-head">
      <span class="au-m nw au-big">${lg(l.model)}${esc(label(s, l.model))}</span>
      <small>Объём <b class="num">${usd(l.volume_usd)}</b> · пакет ${l.term_days} ${
    pl(l.term_days, ["день", "дня", "дней"])
  }</small>
      <div class="au-l2"><small>${esc(nameOf(s, l.user_id))} · ${code(l)}${
    l.hours ? ` · торги ${HLABEL(l.hours)}` : ""
  }</small> ${status(s, l)}</div>
      <div class="au-timer">
        <div><small class="mic">${open ? "До конца" : "Конец"} · ${
    timeLeft(s, l) < 86400e3 && timeLeft(s, l) > -86400e3
      ? hms(l.ends_at)
      : shortDateTime(l.ends_at)
  }</small><b class="disp num" id="au-left">${open ? left(timeLeft(s, l)) : "—"}</b></div>
        <div><small class="mic">${
    top ? `${top.status === "won" ? "Победила" : "Лидер"} · ${esc(who(s, top))}` : "Старт"
  }</small>
          <b class="disp num" id="au-lead">${top ? top.pct : l.start_pct}%</b></div>
      </div>
    </section>
    ${order}
    <section class="card au-hist"><div class="p2-h"><h3>История ставок</h3><small>${
    l.bids.length ? `${l.bids.length} · новые сверху` : "нет ставок"
  }</small></div>
      <div id="au-bids">${hist}</div></section>
    ${
    canBid
      ? `<section class="au-form">
      <label class="co-l p2-lab" for="au-p">Ваша ставка</label>
      <p class="p2-hint">от ${min}% · шаг ${s.settings.auction_bid_step_pp} п.п.</p>
      <div class="p2-in"><input id="au-p" class="num" inputmode="numeric" autocomplete="off" value="${min}"><span>%</span></div>
      <div class="p2-chips p2-pre">${
        [1, 2, 5].map((k) =>
          `<button class="chip" type="button" data-k="${k}">+${k} ${
            pl(k, ["шаг", "шага", "шагов"])
          }</button>`
        ).join("")
      }</div>
      <dl class="p2-kv">
        <div><dt>Заморозим · ${
        usd(l.volume_usd)
      } × <span id="au-pp"></span></dt><dd id="au-frz" class="num"></dd></div>
        <div><dt>Доступно</dt><dd id="au-bal" class="num"></dd></div>
        <div id="au-short-r" hidden><dt>Не хватает</dt><dd id="au-short" class="num dn"></dd></div>
      </dl>
    </section>`
      : ""
  }
    <div id="au-err" class="p2-err" role="alert" hidden></div>
    ${canBid || lead || (mine && open) ? '<div class="p2-pad"></div>' : ""}
  </div>
  ${
    canBid
      ? '<div class="p2-cta"><button class="btn l" id="au-go" type="button"></button></div>'
      : lead
      ? `<div class="p2-cta"><button class="btn l" id="au-lead-btn" type="button" disabled>Вы лидер · ${top.pct}%<small>заморожено ${
        money(l.frozen_usd)
      }</small></button></div>`
      : mine && open
      ? '<div class="p2-cta"><button class="btn l au-ghost" id="au-cancel" type="button">Снять лот</button></div>'
      : ""
  }`;
  wireLot(view, s, l, ctx, canBid);
}

/** Who the viewer is on a lot: Lite and Pro decide the bid form and «Снять лот» the same way.
 * @param {any} s @param {any} l @param {any} ctx */
export function role(s, l, ctx) {
  const top = topBid(l), open = l.status === "open" && timeLeft(s, l) > 0;
  const me = typeof s.persona === "number" ? s.persona : null;
  // the person group (1 + 2) is one owner, as the core's same() (kfmarket.py) in both modes
  const group = me !== null && me <= 2 && l.user_id <= 2;
  const mine = me !== null && (me === l.user_id || group);
  const lead = open && !!top?.mine;
  const canBid = open && me !== null && !mine && !lead && !ctx.banned;
  return { top, open, mine, lead, canBid };
}

/** The lot's writes on its ids (#au-err, #au-cancel, #au-p, .p2-pre, #au-go, #au-pp, #au-frz,
 * #au-bal, #au-short*): shared by Lite and Pro. @param {HTMLElement} view @param {any} s
 * @param {any} l @param {any} ctx @param {boolean} canBid */
export function wireLot(view, s, l, ctx, canBid) {
  const min = l.min_bid;
  const err = /** @type {HTMLElement} */ (view.querySelector("#au-err"));
  const n = String(l.id).replace("lot:", "");
  let busy = false;
  /** One write at a time (a double tap must not post twice); a refusal shows the server's text.
   * @param {string} path @param {any} body */
  const send = async (path, body) => {
    if (busy) return;
    busy = true;
    try {
      await ctx.call("POST", path, body);
    } catch (e) {
      busy = false;
      err.textContent = /** @type {Error} */ (e).message;
      err.hidden = false;
      return;
    }
    ctx.render(); // busy stays on: the screen is replaced
  };
  view.querySelector("#au-cancel")?.addEventListener("click", () => send(`/lots/${n}/cancel`, {}));
  if (!canBid) return;
  const inp = /** @type {HTMLInputElement} */ (view.querySelector("#au-p"));
  const go = /** @type {HTMLButtonElement} */ (view.querySelector("#au-go"));
  const set = (/** @type {string} */ id, /** @type {string} */ t) =>
    /** @type {HTMLElement} */ (view.querySelector(id)).textContent = t;
  const pctOf = () => Number(inp.value.trim().replace(",", "."));
  const upd = () => {
    const p = pctOf(), valid = Number.isInteger(p) && p > 0;
    const a = s.wallet?.available ?? 0;
    // preview only (the core's shortfall is for min_bid); the bid form never shows to the leader,
    // so no own frozen bid offsets it
    const amt = valid ? quote(l.volume_usd, p) : 0, gap = Math.max(0, amt - a);
    set("#au-pp", valid ? `${p}%` : "—");
    set("#au-frz", valid ? money(amt) : "—");
    set("#au-bal", valid && !gap ? `${money(a)} → ${money(a - amt)}` : money(a));
    set("#au-short", money(gap));
    /** @type {HTMLElement} */ (view.querySelector("#au-short-r")).hidden = !gap;
    go.innerHTML = !s.settings.market_open
      ? "Рынок закрыт"
      : gap
      ? `Пополнить ${money(gap)} и поставить`
      : `Поставить ${valid ? p : "—"}%<small>заморозим ${money(amt)}</small>`;
    err.hidden = true;
  };
  inp.addEventListener("input", upd);
  view.querySelector(".p2-pre")?.addEventListener("click", (e) => {
    const k = /** @type {HTMLElement} */ (e.target).closest("[data-k]")?.getAttribute("data-k");
    if (!k) return;
    inp.value = String(min + (Number(k) - 1) * s.settings.auction_bid_step_pp);
    upd();
  });
  go.addEventListener("click", () => send(`/lots/${n}/bids`, { pct: pctOf(), topup: true }));
  upd();
}

/** «Выставить лот» (seller persona). @param {HTMLElement} view @param {any} s @param {any} ctx */
export function create(view, s, ctx) {
  const S = sellerId(s);
  if (S === null) {
    view.innerHTML =
      '<div class="stub"><b>Выставить лот</b><p>Лоты выставляют продавцы: войдите как магазин.</p></div>';
    return;
  }
  // /keys and /cabinet = the seller's own (local: the shop of the person group, as sellerOf)
  const keys = s.keys.filter((/** @type {any} */ k) => k.status === "active" && k.checked_at);
  view.innerHTML = `<div class="au au-form">
    <label class="co-l p2-lab" for="ln-model">Модель</label>
    ${field(s, "ln-model", s.models[0]?.id ?? "")}
    <label class="co-l p2-lab" for="ln-key">Ключ</label>
    <select id="ln-key" class="inp"></select>
    <p class="p2-hint" id="ln-nokey" hidden>Нет активного ключа этого провайдера · <a class="lk" href="#/seller">Добавить ключ</a></p>
    <label class="co-l p2-lab" for="ln-v">Объём пакета по прайсу</label>
    <div class="p2-in"><span>$</span><input id="ln-v" class="num" inputmode="decimal" autocomplete="off" value=""></div>
    <div class="au-2">
      <div><label class="co-l p2-lab" for="ln-p">Стартовый %</label>
      <div class="p2-in"><input id="ln-p" class="num" inputmode="numeric" autocomplete="off" value=""><span>%</span></div></div>
      <div><label class="co-l p2-lab" for="ln-days">Срок пакета</label>
      <div class="p2-in"><input id="ln-days" class="num" inputmode="numeric" autocomplete="off" value="${s.settings.package_days}"><small>дней</small></div></div>
    </div>
    <label class="co-l p2-lab">Длительность торгов</label>
    <div class="p2-seg au-seg" id="ln-h">${
    HOURS.map((h) =>
      `<button type="button" data-h="${h}"${h === 24 ? ' class="on"' : ""}>${HLABEL(h)}</button>`
    ).join("")
  }</div>
    <dl class="p2-kv">
      <div><dt>Залог · ${s.settings.deposit_pct}% от объёма × старт</dt><dd id="ln-dep" class="num">—</dd></div>
      <div><dt>Доступно</dt><dd id="ln-bal" class="num"></dd></div>
    </dl>
    <div id="ln-err" class="p2-err" role="alert" hidden></div>
    <div class="p2-pad"></div>
  </div>
  <div class="p2-cta"><button class="btn l" id="ln-go" type="button">${
    ctaLabel(s, "Выставить лот")
  }</button></div>`;
  wire(view, s, "ln-model", { title: "Модель лота" });
  const q = (/** @type {string} */ id) => /** @type {any} */ (view.querySelector(id));
  let hours = 24;
  const form = () => ({
    model: q("#ln-model").value,
    volume_usd: Math.round(Number(q("#ln-v").value.trim().replace(",", ".")) * 1e6),
    start_pct: Number(q("#ln-p").value.trim()),
    term_days: Number(q("#ln-days").value.trim()),
    hours,
    seller_key_id: Number(q("#ln-key").value),
  });
  const upd = () => {
    const prov = s.models.find((/** @type {any} */ m) => m.id === q("#ln-model").value)?.provider;
    const ks = keys.filter((/** @type {any} */ k) => k.provider === prov);
    const was = q("#ln-key").value;
    q("#ln-key").innerHTML = ks.map((/** @type {any} */ k) =>
      `<option value="${k.id}"${String(k.id) === was ? " selected" : ""}>${
        esc(k.label ?? k.provider)
      } ••••${esc(k.key_last4)}</option>`
    ).join("");
    q("#ln-nokey").hidden = ks.length > 0;
    const f = form(), ok = f.volume_usd > 0 && f.start_pct > 0;
    const d = ok ? D(s.settings, f.volume_usd, f.start_pct) : 0, a = s.cabinet?.available ?? 0;
    q("#ln-dep").textContent = ok ? money(d) : "—";
    q("#ln-bal").textContent = ok ? `${money(a)} → ${money(a - d)}` : money(a);
    q("#ln-err").hidden = true;
  };
  // on the fields, not view.oninput: #view outlives this screen (the lot page typed into it)
  view.querySelectorAll("input,select").forEach((el) => el.addEventListener("input", upd));
  q("#ln-model").addEventListener("change", upd);
  q("#ln-h").addEventListener("click", (/** @type {any} */ e) => {
    const b = e.target.closest("[data-h]");
    if (!b) return;
    hours = Number(b.dataset.h);
    for (const x of q("#ln-h").children) x.classList.toggle("on", x === b);
  });
  let busy = false; // one write at a time: a double tap must not post twice
  q("#ln-go").addEventListener("click", async () => {
    if (busy) return;
    busy = true;
    try {
      const l = await ctx.call("POST", "/lots", form());
      location.hash = `#/lot?id=${l.id}`;
    } catch (e) {
      busy = false;
      const err = q("#ln-err");
      err.textContent = /** @type {Error} */ (e).message;
      err.hidden = false;
    }
  });
  upd();
}
