// @ts-check
// Кабинет продавца (AC 16–19), Мои объявления · продажа (AC 17), «Проверить ключ» (AC 54).
// Seller keys are only ever shown as ••••last4; a pasted plaintext never reaches state.
// Data: GET /cabinet, /keys; writes POST /keys, /keys/{id}/revoke, /sell_ads, PATCH /sell_ads/{id},
// POST /sell_ads/{id}/on, /passport (core market API, or local-api.js on Pages).
import { dateTime, esc, maskKey, money, shortDateTime } from "../fmt.js?v=b08917e";
import { ctaLabel, isNewSeller } from "../rules/core.js?v=b08917e";
import { usd } from "../rules/orders.js?v=b08917e";
import { av } from "./p2p.js?v=b08917e";
import { logoImg, modelRow, open } from "./picker.js?v=b08917e";

const M = 1e6;
/** Russian plural. @param {number} n @param {[string, string, string]} w */
export const pl = (n, [one, few, many]) => {
  const a = n % 10, b = n % 100;
  return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
};
const IC = {
  key:
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7.5" cy="12" r="3.5"/><path d="M11 12h10M17 12v3M20 12v2"/></svg>',
  plus:
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
};
const VF =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.500-7-10V6z"/><path d="m9 12 2 2 4-4"/></svg>';
/** Screen-local UI state; it survives the re-render that follows every commit. */
const ui = {
  /** @type {number|null} */ owner: null,
  /** @type {any} */ keyMsg: null,
  adding: false,
  /** @type {number|null} */ confirm: null,
  /** @type {any} */ form: null,
  /** @type {Record<number, string>} */ adErr: {},
  kcInput: "",
  /** @type {any} */ kc: null,
  /** @type {{persona:any, at:number}[]} */ kcAt: [],
};

/** @param {any} s @param {number} id */
const userOf = (s, id) => s.users.find((/** @type {any} */ u) => u.user_id === id);
/** @param {any} s @param {string} id */
const label = (s, id) => s.models.find((/** @type {any} */ m) => m.id === id)?.label ?? id;
export const KCLS = /** @type {Record<string, string>} */ ({
  Активен: "st-up",
  "Не отвечает": "sl-dn",
  Отозван: "st-mu",
  Проверяется: "st-ac",
});

/** The cabinet owner if a seller, else null (buyers, company, admin). The core sells as the
 * caller itself; local /cabinet names its owner (persona 1 → kirill_tokens). @param {any} s */
export function seller(s) {
  const u = s.cabinet ? userOf(s, s.cabinet.user_id ?? s.persona) : null;
  return u?.is_seller ? u : null;
}
/** Bucket day: the core sends the MSK date "2026-11-30", local rules "30 ноя". @param {string} d */
export const dayLabel = (d) =>
  /^\d{4}-\d\d-\d\d$/.test(d)
    ? dateTime(d + "T12:00:00+03:00").split(" ").slice(0, 2).join(" ")
    : d;
export const notSeller =
  `<div class="stub"><b>Только для продавцов</b><p>Войдите как продавец через «Войти как».</p></div>`;

/** Кабинет продавца. @param {HTMLElement} view @param {any} s @param {any} ctx */
export function cabinet(view, s, ctx) {
  const u = seller(s);
  if (!u) return void (view.innerHTML = notSeller);
  if (ui.owner !== u.user_id) {
    Object.assign(ui, {
      owner: u.user_id,
      keyMsg: null,
      adding: false,
      confirm: null,
      form: null,
      adErr: {},
    });
  }
  const c = s.cabinet;
  const max = s.settings.max_orders_per_key;
  const provs = [...new Set(s.models.map((/** @type {any} */ m) => m.provider))];
  const km = ui.keyMsg;
  const keys = s.keys.map((/** @type {any} */ k) => {
    const w = k.word;
    const meta = [k.provider, k.tier, k.rpm_limit ? `${k.rpm_limit} RPM` : null].filter(Boolean)
      .join(" · ");
    const conf = ui.confirm === k.id
      ? `<div class="sl-conf" role="alert"><span>На ключе ${k.load} ${
        k.load === 1 ? "активный заказ" : "активных заказа"
      }. Отозвать?</span><button class="btn" data-rv-yes="${k.id}" type="button">Отозвать</button><button class="sl-tx" data-rv-no type="button">Отмена</button></div>`
      : "";
    return `<div class="sl-key" data-last4="${esc(k.key_last4)}">
      <div class="sl-k1"><span class="sl-pv">${
      esc(k.provider.slice(0, 2).toUpperCase())
    }</span><span class="sl-kn"><b class="nw">${
      esc(k.label ?? "Без названия")
    }</b><span class="num nw sl-mask">${
      maskKey(esc(k.key_last4))
    }</span></span><span class="sp"></span><span class="sl-kst st ${KCLS[w]}">${w}</span>${
      w === "Активен" && k.verified ? '<span class="sl-ok nw">· Проверен</span>' : ""
    }</div>
      <div class="sl-k2"><span class="nw">${
      esc(meta)
    }</span><span class="sp"></span><span class="sl-kload num nw">${k.load} из ${max}</span>${
      k.status === "revoked" || ctx.banned
        ? ""
        : `<button class="sl-tx" data-revoke="${k.id}" type="button">Отозвать</button>`
    }</div>${conf}</div>`;
  }).join("");
  const add = ui.adding
    ? `<div class="sl-add">
        <label class="sl-l" for="sl-k-prov">Провайдер</label>
        <select id="sl-k-prov" class="inp">${
      provs.map((p) => `<option${p === "Anthropic" ? " selected" : ""}>${esc(p)}</option>`).join("")
    }</select>
        <label class="sl-l" for="sl-k-label">Название</label>
        <input id="sl-k-label" class="inp" maxlength="40" autocomplete="off" placeholder="Например, Запас">
        <label class="sl-l" for="sl-k-val">Ключ провайдера</label>
        <input id="sl-k-val" class="inp num" autocomplete="off" spellcheck="false" placeholder="sk-…">
        <p class="sl-note">Храним только отпечаток и последние 4 символа. Токены pz_ выставлять нельзя.</p>
        <button id="sl-k-add" class="btn l" type="button">${
      ctaLabel(s, "Проверить и добавить")
    }</button>
      </div>`
    : "";
  const addBtn = ui.adding
    ? ""
    : `<button id="sl-add-open" class="btn l sl-out" type="button"${
      ctx.banned ? " disabled" : ""
    }>${IC.key}${ctaLabel(s, "Добавить ключ")}</button>`;
  const msg = km
    ? `<div id="sl-k-msg" class="sl-msg ${km.status === 201 ? "ok" : "dn"}" role="status">${
      km.status === 201
        ? `Ключ ${maskKey(esc(km.key.key_last4))}: Активен · Проверен`
        : esc(km.message)
    }</div>`
    : "";
  const bucket = c.buckets.map((/** @type {any} */ b) =>
    `<div class="sl-b" data-day="${esc(dayLabel(b.day))}"><dt>${
      esc(dayLabel(b.day))
    }</dt><dd class="num">${money(b.amount)}</dd></div>`
  ).join("");
  const pays = c.payouts.length
    ? c.payouts.map((/** @type {any} */ p) =>
      `<div class="sl-pay" data-id="${esc(p.order_id)}"><span><b class="num">${
        esc(p.order_id)
      }</b><small class="num">${shortDateTime(p.at)}${
        p.package_usd ? ` · пакет ${usd(p.package_usd)}` : ""
      }</small></span><b class="num st-up">+${money(p.amount)}</b></div>`
    ).join("")
    : `<p class="sl-note">Выплат пока нет.</p>`;
  const used = c.limit ? Math.min(100, Math.round(c.in_ads / c.limit * 100)) : 0;

  const st = s.settings;
  const k0 = s.keys.find((/** @type {any} */ k) => k.status !== "revoked");
  const k0meta = k0
    ? [k0.provider, k0.tier, k0.rpm_limit ? `${k0.rpm_limit.toLocaleString("ru-RU")} RPM` : null]
      .filter(Boolean).join(" · ")
    : "";
  const deals = u.stats?.deals;
  const pendWd = s.withdrawals.filter((/** @type {any} */ w) =>
    w.user_id === u.user_id && w.status === "pending"
  );
  view.innerHTML = `<div class="sl" id="sl">
    <div class="sl-id">${av(u, 64)}<div class="sl-idt"><b class="disp nw sl-name">${
    esc(u.shop_name || u.username)
  }</b>${isNewSeller(s, u) ? "" : `<span class="sl-vf nw">${VF}Проверенный продавец</span>`}
      <div class="sl-on">${
    u.online ? '<span class="sl-onl">онлайн</span>' : '<span class="sl-off">не в сети</span>'
  }${k0meta ? `<span>${esc(k0meta)}</span>` : ""}</div>${
    deals != null
      ? `<div class="sl-stat num">${deals.toLocaleString("ru-RU")} ${
        pl(deals, ["сделка", "сделки", "сделок"])
      } · ${u.stats.success_pct}% выполнено</div>`
      : ""
  }</div></div>
    <div class="sl-btns">${addBtn}<a href="#/my-ads" class="btn l sl-pri sl-lnk">${IC.plus}Новое объявление</a></div>
    <section class="card sl-c"><div class="sl-lab"><i class="sl-sq sl-sq-p"></i>В ожидании</div>
      <div id="sl-pend" class="sl-big disp num nw">${money(c.pending)}</div>
      <dl class="sl-kv">${bucket}</dl>
      <p class="sl-note">Холд ${st.hold_days_trusted} ${
    pl(st.hold_days_trusted, ["день", "дня", "дней"])
  } у проверенных продавцов, у новых — ${st.hold_days_new} ${
    pl(st.hold_days_new, ["день", "дня", "дней"])
  }.</p></section>
    <section class="card sl-c"><div class="sl-lab"><i class="sl-sq sl-sq-a"></i>Доступно к выводу</div>
      <div id="sl-avail" class="sl-big disp num nw">${money(c.available)}</div>
      ${
    c.withdrawing
      ? `<p class="sl-wdl"><span><b id="sl-wd" class="num">${money(c.withdrawing)}</b> ${
        pendWd.length ? "на ручной проверке" : "выводится"
      }${pendWd.length ? ` с ${esc(shortDateTime(pendWd[0].created_at))}` : ""}</span></p>`
      : `<p class="sl-wdl">Выводится <b id="sl-wd" class="num">${money(c.withdrawing)}</b></p>`
  }
      <a class="btn l sl-wbtn" href="#/wallet?m=withdraw">Вывести</a>
      <p class="sl-note">от ${usd(st.min_withdraw_usd)}, до ${
    usd(st.auto_withdraw_max_usd)
  } — автоматически</p></section>
    <section class="card sl-c"><div class="sl-lab"><i class="sl-sq sl-sq-w"></i>Залог заблокирован</div>
      <div id="sl-dep-ord" class="sl-big disp num nw">${money(c.in_orders)}</div>
      <dl class="sl-kv">
        <div><dt>Залог</dt><dd id="sl-dep" class="num">${money(c.deposit)}</dd></div>
        <div class="sl-tot"><dt>Свободно из залога</dt><dd id="sl-dep-free" class="num">${
    money(c.deposit_free)
  }</dd></div>
      </dl></section>
    <section class="card sl-c"><div class="sl-lab"><i class="sl-sq sl-sq-i"></i>Объём объявлений</div>
      <div class="sl-big disp num nw"><span id="sl-lim-ads">${
    usd(c.in_ads)
  }</span> <small>из <span id="sl-lim">${usd(c.limit)}</span></small></div>
      <span class="sl-bar"><i style="width:${used}%"></i></span>
      <p class="sl-note">Лимит = ${st.volume_multiplier} × залог ${usd(c.deposit)}${
    c.limit < st.volume_multiplier * c.deposit
      ? `, для новых продавцов не больше ${usd(st.new_seller_volume_cap_usd)}`
      : ""
  }. Свободно <b id="sl-lim-free" class="num">${usd(c.limit_free)}</b>.</p></section>
    <section class="card sl-c"><h3 class="sl-h">Ключи</h3>
      <p class="sl-note sl-hn">На один ключ — до ${max} ${
    pl(max, ["заказа", "заказов", "заказов"])
  } сразу.</p>
      <div id="sl-keys">${keys}</div>${msg}${add}</section>
    <section class="card sl-c"><h3 class="sl-h">Выплаты по заказам</h3>
      <div id="sl-pays">${pays}</div></section>
  </div>`;

  const root = /** @type {HTMLElement} */ (view.querySelector("#sl"));
  const again = () => cabinet(view, s, ctx);
  let busy = false;
  root.addEventListener("click", async (e) => {
    const t = /** @type {HTMLElement} */ (e.target);
    const rv = t.closest("[data-revoke]"), yes = t.closest("[data-rv-yes]");
    if (busy) return; // one write at a time: a double tap must not post twice
    if (t.closest("#sl-add-open")) {
      ui.adding = true;
      ui.keyMsg = null;
      again();
      /** @type {HTMLElement} */ (view.querySelector("#sl-k-val")).focus();
    } else if (t.closest("[data-rv-no]")) {
      ui.confirm = null;
      again();
    } else if (rv || yes) {
      const id = Number(/** @type {HTMLElement} */ (rv ?? yes).dataset[rv ? "revoke" : "rvYes"]);
      busy = true;
      ui.confirm = null;
      try {
        await ctx.call("POST", `/keys/${id}/revoke`, { sure: !!yes });
      } catch (err) {
        const m = String(/** @type {Error} */ (err).message);
        if (m.startsWith("confirm:")) ui.confirm = id;
        else ui.keyMsg = { status: 0, message: m };
      }
      ctx.render();
    } else if (t.closest("#sl-k-add")) {
      if (!s.settings.market_open || ctx.banned) return;
      const val = /** @type {HTMLInputElement} */ (view.querySelector("#sl-k-val"));
      const raw = val.value;
      val.value = ""; // the plaintext leaves the DOM before the call; only ••••last4 comes back
      if (!raw.trim()) return;
      busy = true;
      try {
        const r = await ctx.call("POST", "/keys", {
          key: raw,
          provider: /** @type {HTMLSelectElement} */ (view.querySelector("#sl-k-prov")).value,
          label: /** @type {HTMLInputElement} */ (view.querySelector("#sl-k-label")).value,
        });
        ui.keyMsg = { status: 201, key: r.key };
        ui.adding = false;
      } catch (err) {
        ui.keyMsg = { status: 0, message: /** @type {Error} */ (err).message };
      }
      ctx.render();
    }
  });
}

/** @param {any} s @param {any} a */
function adRow(s, a) {
  const k = s.cabinet.keys.find((/** @type {any} */ x) => x.id === a.seller_key_id);
  const err = ui.adErr[a.id];
  return `<div class="card sl-ad${a.on ? "" : " off"}" data-id="${a.id}">
    <div class="sl-k1"><b class="disp num">${a.pct ?? "—"}%</b><span class="sl-ms">${
    a.models.map((/** @type {string} */ m) => esc(label(s, m))).join(" · ")
  }</span><span class="sp"></span><span class="st ${a.on ? "st-up" : "st-mu"} sl-ast">${
    a.on ? "Включено" : "Выключено"
  }</span></div>
    <div class="sl-k2"><span class="num">Объём ${usd(a.volume_usd)} · ${usd(a.min_usd)}–${
    usd(a.max_usd)
  } · ключ ${k ? maskKey(esc(k.key_last4)) : "—"}</span></div>
    <div class="sl-acts"><button class="btn" type="button" data-toggle="${a.id}">${
    a.on ? "Выключить" : "Включить"
  }</button><button class="sl-tx" type="button" data-edit="${a.id}">Изменить</button></div>
    <div class="sl-msg dn ad-err" role="alert"${err ? "" : " hidden"}>${esc(err ?? "")}</div>
  </div>`;
}

/** @param {any} s */
function adForm(s) {
  const f = ui.form;
  const keys = s.cabinet.keys.filter((/** @type {any} */ k) => k.status !== "revoked");
  const key = keys.find((/** @type {any} */ k) => k.id === f.seller_key_id) ?? keys[0];
  const num = (/** @type {string} */ id, /** @type {string} */ l, /** @type {any} */ v) =>
    `<label class="sl-f"><span class="sl-l">${l}</span><input id="${id}" class="inp num" inputmode="decimal" value="${
      v ?? ""
    }"></label>`;
  return `<section class="card sl-c" id="af">
    <div class="mic">${f.id ? "Изменить объявление" : "Новое объявление"}</div>
    <label class="sl-l" for="af-key">Ключ</label>
    <select id="af-key" class="inp">${
    keys.map((/** @type {any} */ k) =>
      `<option value="${k.id}"${k === key ? " selected" : ""}>${
        esc(`${k.label ?? k.provider} ${maskKey(k.key_last4)} · ${k.provider}`)
      }</option>`
    ).join("")
  }</select>
    <div class="sl-l">Модели</div>
    <button type="button" id="af-models" class="mp-fld sl-pick" aria-haspopup="dialog">${
    f.models.length
      ? `<span class="sl-chips">${
        f.models.map((/** @type {string} */ id) => {
          const r = modelRow(s, id);
          return `<span class="sl-chip">${r ? logoImg(r.logo, 20) : ""}<b class="mp-nm">${
            esc(r?.label ?? id)
          }</b></span>`;
        }).join("")
      }</span>`
      : '<span class="mp-ft"><b class="mp-nm">Выберите модели</b></span>'
  }<span class="lk mp-ch">Изменить</span></button>
    <div class="sl-grid">${num("af-pct", "% от цены", f.pct)}${
    num("af-vol", "Объём, $", f.volume)
  }${num("af-min", "Мин. заказ, $", f.min)}${num("af-max", "Макс. заказ, $", f.max)}</div>
    <div id="af-err" class="sl-msg dn" role="alert" hidden></div>
    <div class="sl-acts"><button id="af-save" class="btn l" type="button">${
    ctaLabel(s, "Сохранить")
  }</button><button id="af-cancel" class="sl-tx" type="button">Отмена</button></div>
  </section>`;
}

/** Мои объявления · продажа. @param {HTMLElement} view @param {any} s @param {any} ctx
 * @param {() => void} [again] redraw after a local UI change (Pro passes its own view) */
export function myAds(view, s, ctx, again = () => myAds(view, s, ctx)) {
  const u = seller(s);
  if (!u) return void (view.innerHTML = notSeller);
  if (ui.owner !== u.user_id) {
    Object.assign(ui, {
      owner: u.user_id,
      keyMsg: null,
      adding: false,
      confirm: null,
      form: null,
      adErr: {},
    });
  }
  const c = s.cabinet;
  const ads = c.ads;
  view.innerHTML = `<div class="sl" id="ads">
    ${
    // Продажа · Покупка: buy requests are Pro's, so Lite shows the sell ads alone
    document.documentElement.hasAttribute("data-pro")
      ? '<div class="p2-seg"><button class="on" type="button" aria-pressed="true">Продажа</button><button type="button" data-buy>Покупка</button></div>'
      : ""}
    <div class="card sl-c"><div class="p2-3"><span><small>Лимит</small><b id="ad-lim" class="num nw">${
    usd(c.limit)
  }</b></span><span><small>В объявлениях</small><b id="ad-in" class="num nw">${
    usd(c.in_ads)
  }</b></span><span><small>Свободно</small><b id="ad-free" class="num nw">${
    usd(c.limit_free)
  }</b></span></div></div>
    ${ui.form ? adForm(s) : ""}
    <div id="ad-list">${
    ads.length
      ? ads.map((/** @type {any} */ a) => adRow(s, a)).join("")
      : `<div class="stub"><p>Объявлений на продажу нет.</p></div>`
  }</div>
    ${
    ui.form
      ? ""
      : `<button id="ad-new" class="btn l sl-wide" type="button"${
        ctx.banned || !s.settings.market_open ? " disabled" : ""
      }>${ctaLabel(s, "Новое объявление")}</button>`
  }
  </div>`;
  const root = /** @type {HTMLElement} */ (view.querySelector("#ads"));
  const val = (/** @type {string} */ id) =>
    /** @type {HTMLInputElement} */ (view.querySelector("#" + id)).value.trim().replace(",", ".");
  const draft = () => {
    ui.form = {
      ...ui.form,
      seller_key_id: Number(val("af-key")),
      pct: val("af-pct"),
      volume: val("af-vol"),
      min: val("af-min"),
      max: val("af-max"),
    };
  };
  root.addEventListener("change", (e) => {
    if (/** @type {HTMLElement} */ (e.target).id !== "af-key") return;
    draft();
    ui.form.models = [];
    again();
  });
  let busy = false;
  root.addEventListener("click", async (e) => {
    const t = /** @type {HTMLElement} */ (e.target);
    if (t.closest("#af-models")) {
      draft();
      const key = s.cabinet.keys.find((/** @type {any} */ k) => k.id === ui.form.seller_key_id);
      open(s, {
        title: "Модели объявления",
        multi: true,
        provider: key?.provider,
        value: ui.form.models,
        onPick: (ids) => {
          ui.form.models = [ids].flat();
          again();
        },
      });
      return;
    }
    const tg = t.closest("[data-toggle]"), ed = t.closest("[data-edit]");
    if (busy) return; // one write at a time: a double tap must not post twice
    if (t.closest("[data-buy]")) location.hash = "#/buyads";
    else if (tg) {
      const id = Number(/** @type {HTMLElement} */ (tg).dataset.toggle);
      const ad = ads.find((/** @type {any} */ a) => a.id === id);
      busy = true;
      delete ui.adErr[id];
      try {
        await ctx.call("POST", `/sell_ads/${id}/on`, { on: !ad.on });
      } catch (err) {
        ui.adErr[id] = /** @type {Error} */ (err).message;
      }
      ctx.render();
    } else if (ed || t.closest("#ad-new")) {
      const a = ed
        ? ads.find((/** @type {any} */ x) =>
          x.id === Number(/** @type {HTMLElement} */ (ed).dataset.edit)
        )
        : null;
      ui.form = a
        ? {
          id: a.id,
          seller_key_id: a.seller_key_id,
          models: [...a.models],
          pct: a.pct,
          volume: a.volume_usd / M,
          min: a.min_usd / M,
          max: a.max_usd / M,
        }
        : { id: null, seller_key_id: null, models: [], pct: "", volume: "", min: "", max: "" };
      again();
      scrollTo(0, 0);
    } else if (t.closest("#af-cancel")) {
      ui.form = null;
      again();
    } else if (t.closest("#af-save")) {
      draft();
      const f = ui.form;
      // "" → null: the server answers what is missing (never a client pre-check)
      const m = (/** @type {string} */ v) => v === "" ? null : Math.round(Number(v) * M);
      const body = {
        models: f.models,
        pct: Number(f.pct),
        volume_usd: m(f.volume),
        min_usd: m(f.min),
        max_usd: m(f.max),
        seller_key_id: f.seller_key_id,
      };
      busy = true;
      try {
        await (f.id
          ? ctx.call("PATCH", `/sell_ads/${f.id}`, body)
          : ctx.call("POST", "/sell_ads", body));
        ui.form = null;
        ctx.render();
      } catch (err) {
        busy = false;
        ui.form = f;
        const box = /** @type {HTMLElement} */ (view.querySelector("#af-err"));
        box.textContent = /** @type {Error} */ (err).message;
        box.hidden = false;
      }
    }
  });
}

const KC_ERR = /** @type {Record<number, [string, string]>} */ ({
  404: [
    "Ключ не найден",
    "Такого ключа нет ни в одном магазине. Проверьте, что скопировали его целиком.",
  ],
  429: ["Слишком много проверок, подождите минуту", "Лимит — 20 проверок в минуту."],
});

/** «Проверить ключ»: paste a pz_ token → passport via the gateway /check. @param {HTMLElement} view
 * @param {any} s @param {any} ctx */
export function checkKey(view, s, ctx) {
  const me = s.persona;
  if (ui.kc && ui.kc.persona !== me) ui.kc = null;
  const min = Date.parse(s.now) - 60e3;
  // CONTRACT GAP: the core counts checks per minute but no reply carries the count;
  // without the local check_log the screen counts this tab's own checks
  const used = s.check_log
    ? s.check_log.filter((/** @type {any} */ c) => c.user_id === me && Date.parse(c.at) > min)
      .length
    : ui.kcAt.filter((x) => x.persona === me && x.at > Date.now() - 60e3).length;
  const r = ui.kc;
  const err = r && r.status !== 200 && (KC_ERR[r.status] ?? [esc(r.message), ""]);
  const p = r?.pass;
  const row = (/** @type {string} */ l, /** @type {string} */ id, /** @type {string} */ v) =>
    `<div><dt>${l}</dt><dd id="${id}" class="num">${v}</dd></div>`;
  view.innerHTML = `<div class="sl" id="kc">
    <p class="sl-lead">Вставьте ключ <span class="num">pz_</span> — покажем, откуда он и сколько в нём осталось.</p>
    <div class="sl-kc"><input id="kc-in" class="inp num" autocomplete="off" spellcheck="false" placeholder="pz_…" aria-label="Ключ" value="${
    esc(ui.kcInput)
  }"><button id="kc-run" class="btn l" type="button">Проверить</button></div>
    <p id="kc-used" class="sl-note num">Проверок за минуту: ${Math.min(used, 20)} из 20</p>
    ${
    err
      ? `<div id="kc-err" class="sl-msg ${r.status === 429 ? "wn" : "dn"}" role="alert"><b>${
        err[0]
      }</b>${err[1]}</div>`
      : ""
  }
    ${
    p
      ? `<section id="kc-pass" class="card sl-c">
      <div class="sl-k1"><span class="mic">Паспорт ключа</span><span class="sp"></span><span class="tag">тест</span><span id="kc-st" class="st ${
        p.status === "Активен" ? "st-up" : "sl-dn"
      }">${p.status}</span></div>
      <div id="kc-key" class="disp num sl-pk">${esc(p.key)}</div>
      <dl class="p2-kv sl-kv">
        ${row("Магазин", "kc-shop", esc(p.shop))}
        ${p.order ? row("Заказ", "kc-order", esc(p.order)) : ""}
        ${row("Продавец", "kc-seller", esc(p.seller))}
        ${row("Модель", "kc-model", esc(label(s, p.model)))}
        ${row("Лимит", "kc-lim", p.limit)}
        ${row("Потрачено", "kc-spent", p.spent)}
        <div><dt>Осталось</dt><dd class="num"><span id="kc-rem">${p.remaining}</span> · <span id="kc-pct">${p.pct}</span><span class="bar sl-bar"><i style="width:${p.pct}"></i></span></dd></div>
        ${row("Токены", "kc-tok", p.tokens)}
        ${row("Истекает", "kc-exp", p.expires)}
      </dl></section>
    <p class="sl-note">Контакт владельца не показываем. Заказ виден только покупателю и продавцу.</p>`
      : ""
  }
  </div>`;
  const inp = /** @type {HTMLInputElement} */ (view.querySelector("#kc-in"));
  let busy = false;
  const run = async () => {
    const t = inp.value.trim();
    ui.kcInput = t;
    if (!t || busy) return;
    busy = true;
    ui.kcAt.push({ persona: me, at: Date.now() });
    try {
      const res = await ctx.call("POST", "/passport", { token: t });
      ui.kc = { persona: me, status: 200, pass: res.passport };
    } catch (e) {
      const x = /** @type {any} */ (e);
      ui.kc = { persona: me, status: x.status, message: x.message, pass: null };
    }
    ctx.render();
  };
  /** @type {HTMLElement} */ (view.querySelector("#kc-run")).addEventListener("click", run);
  inp.addEventListener("keydown", (e) => {
    if (e.key === "Enter") run();
  });
}
