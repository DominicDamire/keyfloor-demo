// @ts-check
// Pro view of Кошелёк (#/wallet) and Кабинет продавца (#/seller): Binance «Assets / Funding»
// density on the same reads as Lite. Every write is Lite's: top up / withdraw / statement files
// are Lite's own forms (#/wallet?m=…, drawn by wallet.js), and the cabinet posts the same core
// calls with the same busy guard (POST /keys, /keys/{id}/revoke, /sell_ads/{id}/on). Seller keys
// are only ever shown as ••••last4.
//
// CONTRACT GAP (pro-wallet):
//  1. GET /history rows carry no «баланс после» (only /statement rows do): no balance column;
//  2. no per-ad sales (sold volume, orders filled) and no per-key spend in /cabinet or /keys:
//     the ads and keys tables show limits and load, not turnover;
//  3. no seller turnover by period (day / week / month): stats are the user's deals and
//     success %, plus the payouts list summed here.
import { esc, maskKey, money, shortDateTime } from "../fmt.js?v=b08917e";
import { ctaLabel } from "../rules/core.js?v=b08917e";
import { usd } from "../rules/orders.js?v=b08917e";
import { KIND_LABEL, SUB_LABEL } from "../rules/wallet.js?v=b08917e";
import { GROUPS, lastFlash, W_ST, wallet as liteWallet } from "./wallet.js?v=b08917e";
import { dayLabel, KCLS, notSeller, pl, seller as sellerOf } from "./seller.js?v=b08917e";

const q = (
  /** @type {HTMLElement} */ v,
  /** @type {string} */ sel,
) => /** @type {HTMLInputElement} */ (v.querySelector(sel));
/** "29 ноя, 15:45" → two table lines. @param {string} iso */
const when = (iso) => {
  const [d, t] = shortDateTime(iso).split(", ");
  return `<span class="pw-dt num"><b class="nw">${d}</b><small>${t}</small></span>`;
};
const sgn = (/** @type {number} */ v) =>
  `<b class="num nw${v > 0 ? " up" : ""}">${v > 0 ? "+" : ""}${money(v)}</b>`;
/** A table head row. @param {string} cls @param {string[]} cols */
const head = (cls, cols) =>
  `<div class="pw-th ${cls}" role="row">${
    cols.map((c) => `<span role="columnheader">${c}</span>`).join("")
  }</div>`;

// ---- #/wallet ----
let tab = "all";
let per = "this"; // statement period: this | last month
let stReq = 0;

/** @param {HTMLElement} view @param {any} s @param {any} ctx */
export function wallet(view, s, ctx) {
  // forms and the admin stub stay Lite's: the same engine, busy guards and refusal texts
  if (s.persona === "admin_ops" || /[?&]m=/.test(location.hash)) {
    view.onclick = null;
    return liteWallet(view, s, ctx);
  }
  const uid = s.persona, b = s.wallet;
  const flash = lastFlash(s);
  const ws = s.withdrawals.filter((/** @type {any} */ w) => w.user_id === uid).slice().reverse();
  const dis = ctx.banned ? ' aria-disabled="true" tabindex="-1"' : "";
  const locked = b.total - b.available;
  const escr = s.orders.filter((/** @type {any} */ o) => o.buyer_id === uid && o.escrow_usd > 0)
    .map((/** @type {any} */ o) => o.id);
  const nWd = ws.filter((/** @type {any} */ w) => w.status === "pending").length;
  const seller = b.pending !== 0 || b.deposit !== 0; // Lite's rule for the seller rows
  /** [account, label, note] — where the locked part sits */
  const parts = [
    ["deals", "В сделках", escr.length ? "эскроу " + escr.join(", ") : ""],
    ["withdrawing", "Выводится", nWd ? `заявок на проверке: ${nWd}` : ""],
    ["frozen", "Заморожено", ""],
    ...(seller ? [["pending", "В холде", "выплаты продавцу"], ["deposit", "Залог", ""]] : []),
  ];
  view.innerHTML = `
    <div class="pw-eq">
      <div><small>Всего на счёте, USD</small><b id="pw-total" class="disp num nw">${
    money(b.total)
  }</b></div>
      <div class="pw-acts">
        <a id="pw-top" class="btn" href="#/wallet?m=topup"${dis}>Пополнить</a>
        <a id="pw-out" class="btn pw-sec" href="#/wallet?m=withdraw"${dis}>Вывести</a>
      </div>
    </div>
    <p id="pw-flash" class="pw-flash" aria-live="polite"${flash ? "" : " hidden"}>${esc(flash)}</p>
    <div class="pw-tb" id="pw-bal" role="table" aria-label="Балансы">
      ${head("pw-c4", ["Актив", "Доступно", "Заблок.", "Всего"])}
      <div class="pw-tr pw-c4" role="row"><span role="cell"><b>USD</b><small>USDT</small></span><b id="pw-av" role="cell" class="num nw">${
    money(b.available)
  }</b><b id="pw-lk" role="cell" class="num nw">${
    money(locked)
  }</b><b id="pw-tt" role="cell" class="num nw">${money(b.total)}</b></div>
    </div>
    <div class="pw-h"><b>Заблокировано</b><span class="mic">счёт · сумма · доля</span></div>
    <div class="pw-tb" id="pw-lock" role="table" aria-label="Заблокировано">${
    parts.map(([k, l, note]) =>
      `<div class="pw-tr pw-c3" role="row" data-acc="${k}"><span role="cell"><b>${l}</b>${
        note ? `<small class="nw">${esc(note)}</small>` : ""
      }</span><b role="cell" class="num nw">${money(b[k])}</b><span role="cell" class="num">${
        locked > 0 ? Math.round(b[k] / locked * 100) + "%" : "—"
      }</span></div>`
    ).join("")
  }</div>
    ${
    ws.length
      ? `<div class="pw-h"><b>Выводы</b><span class="mic">${ws.length}</span></div>
    <div class="pw-tb" id="pw-wd" role="table" aria-label="Выводы">${
        head("pw-c3d", ["Дата", "Сеть · адрес", "Сумма"])
      }${
        ws.map((/** @type {any} */ w) =>
          `<div class="pw-tr pw-c3d" role="row" data-id="${w.id}">${
            when(w.created_at)
          }<span role="cell"><b class="nw">${esc(w.network)}</b><small class="mono nw">${
            esc(w.address_masked)
          } · ${w.auto ? "авто" : "ручной"}</small></span><span role="cell" class="pw-r">${
            sgn(-w.amount_usd)
          }<small class="st ${W_ST[w.status][1]}">${W_ST[w.status][0]}</small></span></div>`
        ).join("")
      }</div>`
      : ""
  }
    ${histBlock(s)}`;
  statement(view, ctx);
  wire(view, () => wallet(view, s, ctx));
}

/** Активы › История: the history rows and the statement on their own.
 * @param {HTMLElement} view @param {any} s @param {any} ctx */
export function history(view, s, ctx) {
  view.innerHTML = histBlock(s);
  statement(view, ctx);
  wire(view, () => history(view, s, ctx));
}

/** History kind tabs and statement period taps redraw the screen they sit in.
 * @param {HTMLElement} view @param {() => void} redraw */
function wire(view, redraw) {
  view.onclick = (e) => {
    const t = /** @type {HTMLElement} */ (e.target);
    const h = /** @type {HTMLElement|null} */ (t.closest("[data-t]"));
    const p = /** @type {HTMLElement|null} */ (t.closest("[data-p]"));
    if (h) tab = h.dataset.t ?? "all";
    else if (p) per = p.dataset.p ?? "this";
    else return;
    redraw();
  };
}

/** «История операций» (kind tabs, rows; `ref_label` is the core's human text for `ref`) and
 * «Выписка» (period, totals): the overview's tail and the История tab. @param {any} s */
function histBlock(s) {
  const hist = s.history;
  const kinds = (/** @type {string} */ k) => GROUPS.find((g) => g[0] === k)?.[2] ?? [];
  const shown = tab === "all"
    ? hist
    : hist.filter((/** @type {any} */ r) => kinds(tab).includes(r.kind));
  return `
    <div class="pw-h"><b>История операций</b><span class="mic">${hist.length}</span></div>
    <div class="pr-tabs pw-tabs" role="tablist" id="pw-ht">${
    GROUPS.map(([k, l, ks]) =>
      `<button type="button" role="tab" data-t="${k}" aria-selected="${tab === k}"${
        tab === k ? ' class="on"' : ""
      }>${l} <span class="num">${
        k === "all"
          ? hist.length
          : hist.filter((/** @type {any} */ r) => ks.includes(r.kind)).length
      }</span></button>`
    ).join("")
  }</div>
    ${
    shown.length
      ? `<div class="pw-tb" id="pw-hist" role="table" aria-label="История">${
        head("pw-c3d", ["Дата", "Операция · счёт", "Сумма"])
      }${
        shown.map((/** @type {any} */ r) =>
          `<div class="pw-tr pw-c3d" role="row" data-kind="${esc(r.kind)}">${
            when(r.created_at)
          }<span role="cell"><b class="nw">${
            KIND_LABEL[r.kind] ?? esc(r.kind)
          }</b><small class="nw">${SUB_LABEL[r.account.split(":")[2]] ?? ""}${
            r.order_id || r.ref ? " · " + esc(r.order_id || r.ref_label || r.ref) : ""
          }</small></span>${sgn(r.amount_usd)}</div>`
        ).join("")
      }</div>`
      : '<p class="pr-none">Операций нет.</p>'
  }
    <div class="pw-h"><b>Выписка</b><span class="seg pw-per" role="radiogroup" aria-label="Период">${
    [["this", "Этот месяц"], ["last", "Прошлый"]].map(([k, l]) =>
      `<button type="button" role="radio" data-p="${k}" aria-checked="${per === k}"${
        per === k ? ' class="on"' : ""
      }>${l}</button>`
    ).join("")
  }</span></div>
    <div id="pw-st"><p class="pr-none">Загружаем…</p></div>
    <p class="pr-foot"><a id="pw-files" class="lk" href="#/wallet?m=statement">PDF, CSV и свой период</a></p>`;
}

/** GET /statement for the month; an older reply never paints over a newer one.
 * @param {HTMLElement} view @param {any} ctx */
function statement(view, ctx) {
  const my = ++stReq;
  const paint = (/** @type {string} */ html) => {
    const box = view.querySelector("#pw-st");
    if (my === stReq && box) box.innerHTML = html;
  };
  ctx.call("GET", `/statement?shift=${per === "last" ? "-1" : "0"}`).then(
    (/** @type {any} */ st) =>
      paint(
        `<p id="pw-st-no" class="pw-no num nw">Выписка №${esc(st.number)}</p>
    <div class="pw-kv"><span><small>На начало</small><b id="pw-st-open" class="num nw">${
          money(st.opening)
        }</b></span><span><small>На конец</small><b id="pw-st-close" class="num nw">${
          money(st.closing)
        }</b></span><span><small>Операций</small><b id="pw-st-n" class="num nw">${st.rows.length}</b></span></div>
    <div class="pw-tb" id="pw-st-sum" role="table" aria-label="Выписка по счетам">${
          head("pw-c3s", ["Счёт", "Начало", "Конец"])
        }${
          st.summary.map((/** @type {any} */ x) =>
            `<div class="pw-tr pw-c3s" role="row" data-k="${esc(x.key)}"><span role="cell">${
              esc(x.label)
            }</span><span role="cell" class="num nw">${
              money(x.open)
            }</span><b role="cell" class="num nw">${money(x.close)}</b></div>`
          ).join("")
        }</div>`,
      ),
    (/** @type {Error} */ e) => paint(`<p class="pr-none" role="alert">${esc(e.message)}</p>`),
  );
}

// ---- #/seller ----
const ui = {
  /** @type {number|null} */ owner: null,
  adding: false,
  /** @type {number|null} */ confirm: null,
  /** @type {string} */ msg: "",
  ok: false,
  /** @type {Record<number, string>} */ adErr: {},
};

/** @param {HTMLElement} view @param {any} s @param {any} ctx */
export function seller(view, s, ctx) {
  const u = sellerOf(s);
  if (!u) return void (view.innerHTML = notSeller);
  if (ui.owner !== u.user_id) {
    Object.assign(ui, { owner: u.user_id, adding: false, confirm: null, msg: "", adErr: {} });
  }
  const c = s.cabinet, st = s.settings, max = st.max_orders_per_key;
  const label = (/** @type {string} */ id) =>
    s.models.find((/** @type {any} */ m) => m.id === id)?.label ?? id;
  const provs = [...new Set(s.models.map((/** @type {any} */ m) => m.provider))];
  const paid = c.payouts.reduce((/** @type {number} */ n, /** @type {any} */ p) => n + p.amount, 0);
  const deals = u.stats?.deals;
  /** [id, label, value, sub?] */
  const bal = [
    ["ps-pend", "В ожидании", c.pending, "холд до выплаты"],
    ["ps-avail", "Доступно к выводу", c.available, ""],
    ["ps-wd", "Выводится", c.withdrawing, ""],
    ["ps-dep", "Залог", c.deposit, ""],
    ["ps-dep-ord", "— в заказах", c.in_orders, ""],
    ["ps-dep-free", "— свободно", c.deposit_free, ""],
    ["ps-lim", "Лимит объявлений", c.limit, `${st.volume_multiplier} × залог`],
    ["ps-in-ads", "— в объявлениях", c.in_ads, ""],
    ["ps-lim-free", "— свободно", c.limit_free, ""],
  ];
  const keyOf = (/** @type {number} */ id) =>
    c.keys.find((/** @type {any} */ k) => k.id === id) ??
      s.keys.find((/** @type {any} */ k) => k.id === id);
  const off = ctx.banned;
  view.innerHTML = `<div id="ps">
    <div class="pw-eq"><div><small class="nw">${esc(u.shop_name || u.username)} · ${
    u.online ? "онлайн" : "не в сети"
  }</small><b class="disp num nw" id="ps-total">${money(c.available)}</b></div>
      <div class="pw-acts"><a class="btn" href="#/wallet?m=withdraw"${
    off ? ' aria-disabled="true" tabindex="-1"' : ""
  }>Вывести</a><a class="btn pw-sec" href="#/my-ads">Объявления</a></div></div>
    <p class="pw-meta num" id="ps-stats">Доступно к выводу${
    deals != null
      ? ` · ${deals.toLocaleString("ru-RU")} ${
        pl(deals, ["сделка", "сделки", "сделок"])
      } · ${u.stats.success_pct}% выполнено`
      : ""
  }</p>
    <div class="pw-tb" id="ps-bal" role="table" aria-label="Баланс продавца">${
    head("pw-c2", ["Счёт", "Сумма"])
  }${
    bal.map(([id, l, v, sub]) =>
      `<div class="pw-tr pw-c2${
        String(l).startsWith("—") ? " pw-sub" : ""
      }" role="row"><span role="cell">${l}${
        sub ? ` <small>${sub}</small>` : ""
      }</span><b id="${id}" role="cell" class="num nw">${
        String(id).startsWith("ps-lim") || id === "ps-in-ads" ? usd(Number(v)) : money(Number(v))
      }</b></div>`
    ).join("")
  }</div>

    <div class="pw-h"><b>Ключи</b><span class="mic">до ${max} заказов на ключ</span></div>
    <div class="pw-tb" id="ps-keys" role="table" aria-label="Ключи">${
    head("pw-ck", ["Ключ · тариф", "Заказы", "Статус"])
  }${
    s.keys.map((/** @type {any} */ k) =>
      `<div class="pw-tr pw-ck" role="row" data-last4="${
        esc(k.key_last4)
      }"><span role="cell"><b class="nw">${
        esc(k.label ?? "Без названия")
      } <span class="num pw-mask">${maskKey(esc(k.key_last4))}</span></b><small class="nw">${
        esc(
          [k.provider, k.tier, k.rpm_limit ? `${k.rpm_limit} RPM` : null].filter(Boolean).join(
            " · ",
          ),
        )
      }</small></span><span role="cell" class="num nw">${k.load} / ${max}</span><span role="cell" class="pw-r"><b class="st ${
        KCLS[k.word] ?? ""
      }">${esc(k.word)}</b><span class="nw">${
        k.word === "Активен" && k.verified ? "<small>проверен</small>" : ""
      }${
        k.status === "revoked" || off
          ? ""
          : `<button class="pw-tx" type="button" data-revoke="${k.id}">Отозвать</button>`
      }</span></span></div>${
        ui.confirm === k.id
          ? `<div class="pw-conf" role="alert"><span>На ключе ${k.load} ${
            k.load === 1 ? "активный заказ" : "активных заказа"
          }. Отозвать?</span><button class="btn" type="button" data-rv-yes="${k.id}">Отозвать</button><button class="pw-tx" type="button" data-rv-no>Отмена</button></div>`
          : ""
      }`
    ).join("") || '<p class="pr-none">Ключей нет.</p>'
  }</div>
    ${
    ui.msg
      ? `<p id="ps-k-msg" class="pw-msg ${ui.ok ? "up" : "dn"}" role="status">${esc(ui.msg)}</p>`
      : ""
  }
    ${
    ui.adding
      ? `<div class="pw-add" id="ps-add"><select id="ps-k-prov" class="inp" aria-label="Провайдер">${
        provs.map((p) => `<option${p === "Anthropic" ? " selected" : ""}>${esc(p)}</option>`).join(
          "",
        )
      }</select><input id="ps-k-label" class="inp" maxlength="40" autocomplete="off" placeholder="Название" aria-label="Название"><input id="ps-k-val" class="inp num" autocomplete="off" spellcheck="false" placeholder="sk-…" aria-label="Ключ провайдера"><button id="ps-k-add" class="btn" type="button">${
        ctaLabel(s, "Проверить и добавить")
      }</button><p class="pr-foot">Храним только отпечаток и последние 4 символа.</p></div>`
      : `<button id="ps-add-open" class="pw-tx pw-addb" type="button"${off ? " disabled" : ""}>+ ${
        ctaLabel(s, "Добавить ключ")
      }</button>`
  }

    <div class="pw-h"><b>Объявления на продажу</b><a class="lk" href="#/my-ads">Изменить</a></div>
    <div class="pw-tb" id="ps-ads" role="table" aria-label="Объявления">${
    head("pw-ca", ["%", "Модели · объём · ключ", "Статус"])
  }${
    c.ads.map((/** @type {any} */ a) => {
      const k = keyOf(a.seller_key_id);
      return `<div class="pw-tr pw-ca${
        a.on ? "" : " pw-off"
      }" role="row" data-id="${a.id}"><b role="cell" class="num">${
        a.pct ?? "—"
      }%</b><span role="cell"><b class="nw">${
        a.models.map((/** @type {string} */ m) => esc(label(m))).join(", ")
      }</b><small class="num nw">${usd(a.volume_usd)} · ${usd(a.min_usd)}–${usd(a.max_usd)} · ${
        k ? maskKey(esc(k.key_last4)) : "—"
      }</small></span><span role="cell" class="pw-r"><b class="st ${a.on ? "st-up" : "st-mu"}">${
        a.on ? "Включено" : "Выключено"
      }</b><button class="pw-tx" type="button" data-toggle="${a.id}"${off ? " disabled" : ""}>${
        a.on ? "Выключить" : "Включить"
      }</button></span></div>${
        ui.adErr[a.id] ? `<p class="pw-msg dn ad-err" role="alert">${esc(ui.adErr[a.id])}</p>` : ""
      }`;
    }).join("") || '<p class="pr-none">Объявлений на продажу нет.</p>'
  }</div>

    <div class="pw-h"><b>Выплаты</b><span class="mic num" id="ps-paid">${c.payouts.length} · ${
    money(paid)
  }</span></div>
    ${
    c.payouts.length
      ? `<div class="pw-tb" id="ps-pays" role="table" aria-label="Выплаты">${
        head("pw-c3d", ["Дата", "Заказ · пакет", "Сумма"])
      }${
        c.payouts.map((/** @type {any} */ p) =>
          `<div class="pw-tr pw-c3d" role="row" data-id="${esc(p.order_id)}">${
            when(p.at)
          }<span role="cell"><b class="num nw">${esc(p.order_id)}</b><small class="num nw">${
            p.package_usd ? `пакет ${usd(p.package_usd)}` : ""
          }</small></span>${sgn(p.amount)}</div>`
        ).join("")
      }</div>`
      : '<p class="pr-none">Выплат пока нет.</p>'
  }
    ${
    c.buckets.length
      ? `<div class="pw-h"><b>В ожидании по дням</b><span class="mic">холд ${st.hold_days_trusted} / ${st.hold_days_new} дн.</span></div>
    <div class="pw-tb" id="ps-days" role="table" aria-label="В ожидании по дням">${
        c.buckets.map((/** @type {any} */ b) =>
          `<div class="pw-tr pw-c2" role="row" data-day="${
            esc(dayLabel(b.day))
          }"><span role="cell">${esc(dayLabel(b.day))}</span><b role="cell" class="num nw">${
            money(b.amount)
          }</b></div>`
        ).join("")
      }</div>`
      : ""
  }
  </div>`;

  const again = () => seller(view, s, ctx);
  let busy = false;
  view.onclick = async (e) => {
    const t = /** @type {HTMLElement} */ (e.target);
    const rv = t.closest("[data-revoke]"), yes = t.closest("[data-rv-yes]");
    const tg = /** @type {HTMLElement|null} */ (t.closest("[data-toggle]"));
    if (busy) return; // one write at a time: a double tap must not post twice
    if (t.closest("#ps-add-open")) {
      Object.assign(ui, { adding: true, msg: "" });
      again();
      q(view, "#ps-k-val").focus();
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
        else Object.assign(ui, { msg: m, ok: false });
      }
      ctx.render();
    } else if (tg) {
      const id = Number(tg.dataset.toggle);
      const ad = c.ads.find((/** @type {any} */ a) => a.id === id);
      busy = true;
      delete ui.adErr[id];
      try {
        await ctx.call("POST", `/sell_ads/${id}/on`, { on: !ad.on });
      } catch (err) {
        ui.adErr[id] = /** @type {Error} */ (err).message;
      }
      ctx.render();
    } else if (t.closest("#ps-k-add")) {
      if (!st.market_open || off) return;
      const val = q(view, "#ps-k-val");
      const raw = val.value;
      val.value = ""; // the plaintext leaves the DOM before the call; only ••••last4 comes back
      if (!raw.trim()) return;
      busy = true;
      try {
        const r = await ctx.call("POST", "/keys", {
          key: raw,
          provider: q(view, "#ps-k-prov").value,
          label: q(view, "#ps-k-label").value,
        });
        Object.assign(ui, {
          adding: false,
          ok: true,
          msg: `Ключ ${maskKey(r.key.key_last4)}: Активен · Проверен`,
        });
      } catch (err) {
        Object.assign(ui, { ok: false, msg: /** @type {Error} */ (err).message });
      }
      ctx.render();
    }
  };
}
