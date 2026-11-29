// @ts-check
// Кошелёк (Профиль → Кошелёк): flat balance card, history, top up, withdraw, «Выписка» PDF + CSV.
// Sub-screens ride on the query: #/wallet?m=topup | withdraw | statement.
import { dateTime, esc, money, shortDateTime } from "../fmt.js";
import {
  customPeriod,
  history,
  KIND_LABEL,
  monthPeriod,
  NETWORKS,
  requestWithdrawal,
  statement,
  statementCsv,
  SUB_LABEL,
  topup,
  wallet as balances,
  withdrawError,
} from "../rules/wallet.js";
import { bal } from "../ledger.js";

/** Last action's result line on the card screen. */
let flash = "";
/** The state that `flash` belongs to: the line shows only until the next commit. @type {any} */
let flashFor = null;
/** Statement period choice: this | last | custom, and the custom dates. */
let per = "this";
let from = "", to = "";

/** "100", "99,5", "1 000" → micro-USD, NaN when not a number. @param {string} v */
const parse = (v) => {
  const n = Number(v.replace(/\s/g, "").replace(",", "."));
  return v.trim() && Number.isFinite(n) ? Math.round(n * 1e6) : NaN;
};
const W_ST = /** @type {Record<string, [string, string]>} */ ({
  pending: ["ручная проверка", "st-wn"],
  paid: ["отправлено", "st-up"],
  rejected: ["отклонено", "st-mu"],
});

/** @param {HTMLElement} view @param {any} s @param {any} ctx */
export function wallet(view, s, ctx) {
  if (s.persona === "admin_ops") {
    view.innerHTML = `<div class="stub"><p>У admin_ops нет кошелька.</p></div>`;
    return;
  }
  const uid = s.persona;
  const m = new URLSearchParams(location.hash.split("?")[1] ?? "").get("m");
  if (m === "topup") return topupView(view, s, ctx, uid);
  if (m === "withdraw") return withdrawView(view, s, ctx, uid);
  if (m === "statement") return statementView(view, s, uid);

  const b = balances(s, uid);
  const cell = (/** @type {string} */ id, /** @type {string} */ l, /** @type {number} */ v) =>
    `<div><dt>${l}</dt><dd id="${id}" class="num nw">${money(v)}</dd></div>`;
  const seller = b.pending !== 0 || b.deposit !== 0;
  const ws = s.withdrawals.filter((/** @type {any} */ w) => w.user_id === uid).slice().reverse();
  const hist = history(s, uid);
  const dis = ctx.banned ? ' aria-disabled="true" tabindex="-1"' : "";
  view.innerHTML = `
    <div class="card wl-card">
      <div class="wl-l">Доступно</div>
      <div id="wl-avail" class="wl-big disp num nw">${money(b.available)}</div>
      <dl class="wl-g">
        ${cell("wl-deals", "В сделках", b.deals)}${cell("wl-frozen", "Заморожено", b.frozen)}${
    cell("wl-wd", "Выводится", b.withdrawing)
  }${seller ? cell("wl-pend", "В холде", b.pending) + cell("wl-dep", "Залог", b.deposit) : ""}${
    cell("wl-total", "Всего", b.total)
  }
      </dl>
    </div>
    <div class="wl-acts">
      <a id="wl-top" class="btn l" href="#/wallet?m=topup"${dis}>Пополнить</a>
      <a id="wl-out" class="btn l wl-sec" href="#/wallet?m=withdraw"${dis}>Вывести</a>
      <a id="wl-st" class="btn l wl-sec" href="#/wallet?m=statement">Выписка</a>
    </div>
    <p id="wl-flash" class="wl-flash" aria-live="polite"${flashFor === s ? "" : " hidden"}>${
    flashFor === s ? esc(flash) : ""
  }</p>
    ${
    ws.length
      ? `<div class="h2 wl-h"><h3>Выводы</h3></div><div id="wl-ws" class="card wl-list">${
        ws.map((/** @type {any} */ w) =>
          `<div class="wl-r" data-id="${w.id}"><span><b>${w.asset} ${esc(w.network)} · <code>${
            esc(w.address_masked)
          }</code></b><small class="num nw">${shortDateTime(w.created_at)} · ${
            w.auto ? "автовывод" : "ручной"
          }</small></span><span class="wl-a"><b class="num nw">${
            money(w.amount_usd)
          }</b><small class="st ${W_ST[w.status][1]}">${W_ST[w.status][0]}</small></span></div>`
        ).join("")
      }</div>`
      : ""
  }
    <div class="h2 wl-h"><h3>История</h3><span class="wl-n num">${hist.length} операций</span></div>
    ${
    hist.length
      ? `<div id="wl-hist" class="card wl-list">${
        hist.map((/** @type {any} */ r) => {
          const sub = r.account.split(":")[2];
          return `<div class="wl-r"><span><b>${KIND_LABEL[r.kind]}</b><small class="num nw">${
            shortDateTime(r.created_at)
          } · ${SUB_LABEL[sub]}${
            r.order_id || r.ref ? " · " + esc(r.order_id ?? r.ref) : ""
          }</small></span><span class="wl-a"><b class="num nw${
            r.amount_usd > 0 ? " wl-plus" : ""
          }">${r.amount_usd > 0 ? "+" : ""}${money(r.amount_usd)}</b></span></div>`;
        }).join("")
      }</div>`
      : '<div class="stub"><p>Операций пока нет.</p></div>'
  }`;
}

/** @param {HTMLElement} view @param {string} sel */
const q = (view, sel) => /** @type {HTMLInputElement} */ (view.querySelector(sel));

/** @param {HTMLElement} view @param {any} s @param {any} ctx @param {number} uid */
function topupView(view, s, ctx, uid) {
  view.innerHTML = `
    <div class="card wl-f">
      <div class="wl-l">Пополнение USDT</div>
      <p class="co-note">Доступно <b id="tp-av" class="num nw">${
    money(bal(s, `user:${uid}:available`))
  }</b>. В симуляторе деньги приходят сразу.</p>
      <label class="co-l" for="tp-v">Сумма, $</label>
      <input id="tp-v" class="inp num" inputmode="decimal" autocomplete="off" placeholder="0.00">
      <div id="tp-err" class="co-msg" aria-live="polite"></div>
      <button id="tp-go" class="btn l" type="button"${
    ctx.banned ? " disabled" : ""
  }>Пополнить</button>
    </div>`;
  q(view, "#tp-v").addEventListener("input", () => q(view, "#tp-err").textContent = "");
  q(view, "#tp-go").addEventListener("click", () => {
    const v = parse(q(view, "#tp-v").value);
    if (!(v > 0)) {
      q(view, "#tp-err").textContent = "Введите сумму больше $0";
      return;
    }
    ctx.commit((/** @type {any} */ st) => topup(flashFor = st, uid, v));
    flash = `Пополнено на ${money(v)}`;
    location.replace("#/wallet");
  });
}

/** @param {HTMLElement} view @param {any} s @param {any} ctx @param {number} uid */
function withdrawView(view, s, ctx, uid) {
  const st = s.settings;
  view.innerHTML = `
    <div class="card wl-f">
      <div class="wl-l">Вывод USDT</div>
      <p class="co-note">Доступно <b id="wd-av" class="num nw">${
    money(bal(s, `user:${uid}:available`))
  }</b></p>
      <label class="co-l" for="wd-net">Сеть</label>
      <select id="wd-net" class="inp">${
    NETWORKS.map((n) => `<option>${n}</option>`).join("")
  }</select>
      <label class="co-l wl-mt" for="wd-addr">Адрес кошелька</label>
      <input id="wd-addr" class="inp mono" autocomplete="off" spellcheck="false" placeholder="Вставьте адрес">
      <label class="co-l wl-mt" for="wd-v">Сумма, $</label>
      <input id="wd-v" class="inp num" inputmode="decimal" autocomplete="off" placeholder="0.00">
      <p id="wd-hint" class="co-note wl-hint">Минимум ${money(st.min_withdraw_usd)} · до ${
    money(st.auto_withdraw_max_usd)
  } уходит сразу, больше — ручная проверка</p>
      <label class="co-flag wl-2fa"><input id="wd-2fa" type="checkbox"> Код 2FA при выводе <small>только для вида в симуляторе</small></label>
      <div id="wd-err" class="co-msg" aria-live="polite"></div>
      <button id="wd-go" class="btn l" type="button"${
    ctx.banned ? " disabled" : ""
  }>Вывести</button>
    </div>`;
  q(view, "#wd-go").addEventListener("click", () => {
    const v = parse(q(view, "#wd-v").value);
    const addr = q(view, "#wd-addr").value;
    const net = q(view, "#wd-net").value;
    const err = withdrawError(s, uid, Number.isNaN(v) ? 0 : v, addr);
    if (err) {
      q(view, "#wd-err").textContent = err;
      return;
    }
    const w = ctx.commit((/** @type {any} */ x) =>
      requestWithdrawal(flashFor = x, uid, v, net, addr)
    );
    flash = w.auto
      ? `Вывод ${money(v)} отправлен автоматически`
      : `Вывод ${money(v)} ждёт ручной проверки`;
    location.replace("#/wallet");
  });
}

/** @param {HTMLElement} view @param {any} s @param {number} uid */
function statementView(view, s, uid) {
  const today = new Date(Date.parse(s.now) + 3 * 3600e3).toISOString().slice(0, 10);
  from ||= today.slice(0, 8) + "01";
  to ||= today;
  let st = null, err = "";
  try {
    const p = per === "custom" ? customPeriod(from, to) : monthPeriod(s, per === "last" ? -1 : 0);
    st = statement(s, uid, p);
  } catch (e) {
    err = /** @type {Error} */ (e).message;
  }
  const last = st ? dateTime(new Date(Date.parse(st.to) - 1).toISOString()).split(",")[0] : "";
  view.innerHTML = `
    <div class="wl-seg p2-seg" role="tablist">${
    [["this", "Этот месяц"], ["last", "Прошлый месяц"], ["custom", "Свой период"]].map(([k, l]) =>
      `<button type="button" role="tab" data-p="${k}" aria-selected="${per === k}"${
        per === k ? ' class="on"' : ""
      }>${l}</button>`
    ).join("")
  }</div>
    ${
    per === "custom"
      ? `<div class="wl-dates"><label class="co-l">С <input id="st-from" class="inp num" type="date" value="${from}" max="${today}"></label><label class="co-l">По <input id="st-to" class="inp num" type="date" value="${to}" max="${today}"></label></div>`
      : ""
  }
    <div id="st-err" class="co-msg" aria-live="polite">${esc(err)}</div>
    ${
    st
      ? `<div class="card wl-f">
      <div class="wl-l" id="st-period">${dateTime(st.from).split(",")[0]} — ${last}</div>
      <dl class="wl-kv">
        <div><dt>На начало (доступно)</dt><dd id="st-open" class="num nw">${
        money(st.opening)
      }</dd></div>
        <div><dt>На конец (доступно)</dt><dd id="st-close" class="num nw">${
        money(st.closing)
      }</dd></div>
        <div><dt>Операций</dt><dd id="st-n" class="num nw">${st.rows.length}</dd></div>
      </dl>
      <table id="st-sum" class="wl-t"><thead><tr><th>Счёт</th><th>Начало</th><th>Конец</th></tr></thead><tbody>${
        st.summary.map((x) =>
          `<tr data-k="${x.key}"><td>${x.label}</td><td class="num nw">${
            money(x.open)
          }</td><td class="num nw">${money(x.close)}</td></tr>`
        ).join("")
      }</tbody></table>
      <p class="co-note">В PDF — каждая строка с «баланс после», итоги по типам и пометка «СИМУЛЯТОР · не финансовый документ» на каждой странице.</p>
      <div class="wl-acts wl-acts2">
        <button id="st-pdf" class="btn l" type="button">Скачать PDF</button>
        <button id="st-csv" class="btn l wl-sec" type="button">Скачать CSV</button>
      </div>
    </div>`
      : ""
  }`;
  view.querySelector(".wl-seg")?.addEventListener("click", (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("button");
    if (!b) return;
    per = b.dataset.p ?? "this";
    statementView(view, s, uid);
  });
  for (const id of ["#st-from", "#st-to"]) {
    view.querySelector(id)?.addEventListener("change", () => {
      from = q(view, "#st-from").value;
      to = q(view, "#st-to").value;
      statementView(view, s, uid);
    });
  }
  if (!st) return;
  const day = (/** @type {number} */ ms) => new Date(ms + 3 * 3600e3).toISOString().slice(0, 10);
  const name = `keyfloor-statement-${st.user.username}-${day(Date.parse(st.from))}_${
    day(Date.parse(st.to) - 1)
  }`;
  const out = st;
  q(view, "#st-csv").addEventListener("click", async () => {
    const { download } = await import("./pdf.js");
    download("﻿" + statementCsv(out), name + ".csv", "text/csv;charset=utf-8");
  });
  q(view, "#st-pdf").addEventListener("click", async () => {
    const btn = q(view, "#st-pdf");
    btn.disabled = true;
    try {
      const { download, statementPdf } = await import("./pdf.js");
      download(await statementPdf(out), name + ".pdf", "application/pdf");
    } catch (e) {
      q(view, "#st-err").textContent = "PDF не собрался: " + /** @type {Error} */ (e).message;
    } finally {
      btn.disabled = false;
    }
  });
}
