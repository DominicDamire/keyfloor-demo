// @ts-check
// Кошелёк (Профиль → Кошелёк): flat balance card, history, top up, withdraw, «Выписка» PDF + CSV.
// Sub-screens ride on the query: #/wallet?m=topup | withdraw | statement.
import { dateTime, esc, money, shortDateTime } from "../fmt.js";
import { KIND_LABEL, NETWORKS, SUB_LABEL } from "../rules/wallet.js";

/** Last action's result line on the card screen. */
let flash = "";
/** "next" after a write; then the balances the card first painted it with: the line shows
 * until the money moves again (a commit may paint the card twice, so not keyed on `s`). */
let flashFor = "";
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

/** History filter: key, label, ledger kinds. @type {[string, string, string[]][]} */
const GROUPS = [
  ["all", "Все", []],
  ["dep", "Депозиты", ["topup"]],
  ["buy", "Покупки", ["purchase", "charge"]],
  ["ret", "Возвраты", ["refund", "compensation"]],
  ["wd", "Выводы", ["withdraw_request", "withdraw_paid", "withdraw_rejected"]],
];
let tab = "all";
/** Russian plural. @param {number} n @param {[string, string, string]} w */
const pl = (n, [one, few, many]) => {
  const a = n % 10, b = n % 100;
  return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
};
const svg = (/** @type {string} */ d) =>
  `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
/** @type {Record<string, string>} */
const IC = {
  in: svg('<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>'),
  out: svg('<path d="M12 20V9M7 14l5-5 5 5M5 4h14"/>'),
  dep: svg('<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>'),
  buy: svg('<path d="M6 8h12l-1 12H7zM9 8V6a3 3 0 0 1 6 0v2"/>'),
  ret: svg('<path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"/>'),
  wd: svg('<path d="M12 20V9M7 14l5-5 5 5M5 4h14"/>'),
  x: svg('<path d="M4 12h16M12 4v16"/>'),
};

/** @param {HTMLElement} view @param {any} s @param {any} ctx */
export function wallet(view, s, ctx) {
  if (s.persona === "admin_ops") {
    view.innerHTML = `<div class="stub"><p>У admin_ops нет кошелька.</p></div>`;
    return;
  }
  const uid = s.persona;
  const m = new URLSearchParams(location.hash.split("?")[1] ?? "").get("m");
  if (m === "topup") return topupView(view, s, ctx);
  if (m === "withdraw") return withdrawView(view, s, ctx);
  if (m === "statement") return statementView(view, s, ctx);
  const key = s.persona + JSON.stringify(s.wallet);
  if (flashFor === "next") flashFor = key;

  const b = s.wallet;
  const ws = s.withdrawals.filter((/** @type {any} */ w) => w.user_id === uid).slice().reverse();
  const hist = s.history;
  const dis = ctx.banned ? ' aria-disabled="true" tabindex="-1"' : "";
  // «В сделках» caption: the buyer's orders whose escrow still holds money
  const esc_ = s.orders.filter((/** @type {any} */ o) => o.buyer_id === uid && o.escrow_usd > 0)
    .map((/** @type {any} */ o) => o.id);
  const nWd = ws.filter((/** @type {any} */ w) => w.status === "pending").length;
  const tile = (
    /** @type {string} */ id,
    /** @type {string} */ k,
    /** @type {string} */ l,
    /** @type {number} */ v,
    /** @type {string} */ cap,
  ) =>
    `<div class="wl-tile"><div class="wl-tl"><i class="wl-sq wl-${k}"></i>${l}</div><div id="${id}" class="wl-tv disp num nw">${
      money(v)
    }</div><small>${cap}</small></div>`;
  const seg = (/** @type {string} */ k, /** @type {number} */ v) =>
    v > 0 ? `<i class="wl-${k}" style="flex-grow:${v}"></i>` : "";
  const kv = (/** @type {string} */ id, /** @type {string} */ l, /** @type {number} */ v) =>
    `<div><dt>${l}</dt><dd id="${id}" class="num nw">${money(v)}</dd></div>`;
  const seller = b.pending !== 0 || b.deposit !== 0;
  const groups = GROUPS.map((
    [k, l, kinds],
  ) => [
    k,
    l,
    k === "all"
      ? hist.length
      : hist.filter((/** @type {any} */ r) => kinds.includes(r.kind)).length,
  ]);
  const shown = tab === "all"
    ? hist
    : hist.filter((/** @type {any} */ r) =>
      (GROUPS.find((g) => g[0] === tab)?.[2] ?? []).includes(r.kind)
    );
  view.innerHTML = `
    <p class="wl-sub">Баланс хранится в USD. Пополнение и вывод — в USDT.</p>
    <div class="card wl-card">
      <div class="wl-l">Всего на счёте</div>
      <div id="wl-total" class="wl-big disp num nw">${money(b.total)}</div>
      <div class="wl-acts">
        <a id="wl-top" class="btn l wl-pri" href="#/wallet?m=topup"${dis}>${IC.in}Пополнить</a>
        <a id="wl-out" class="btn l wl-sec" href="#/wallet?m=withdraw"${dis}>${IC.out}Вывести</a>
      </div>
      <div class="wl-bar" aria-hidden="true">${seg("av", b.available)}${seg("dl", b.deals)}${
    seg("wd", b.withdrawing)
  }</div>
      <div class="wl-tiles">
        ${tile("wl-avail", "av", "Доступно", b.available, "Для покупок и вывода")}
        ${
    tile(
      "wl-deals",
      "dl",
      "В сделках",
      b.deals,
      esc_.length ? "Эскроу по " + esc(esc_.join(", ")) : "Открытых сделок нет",
    )
  }
        ${
    tile(
      "wl-wd",
      "wd",
      "Выводится",
      b.withdrawing,
      nWd ? `${nWd} ${pl(nWd, ["заявка", "заявки", "заявок"])} · ручная проверка` : "Заявок нет",
    )
  }
      </div>
      <dl class="wl-g">${kv("wl-frozen", "Заморожено", b.frozen)}${
    seller ? kv("wl-pend", "В холде", b.pending) + kv("wl-dep", "Залог", b.deposit) : ""
  }</dl>
    </div>
    <p id="wl-flash" class="wl-flash" aria-live="polite"${flashFor === key ? "" : " hidden"}>${
    flashFor === key ? esc(flash) : ""
  }</p>
    ${
    ws.length
      ? `<div class="wl-h"><h3>Выводы</h3></div><div id="wl-ws" class="card wl-list">${
        ws.map((/** @type {any} */ w) =>
          `<div class="wl-r" data-id="${w.id}"><i class="wl-ic wl-i-wd">${IC.out}</i><span><b>${w.asset} ${
            esc(w.network)
          } · <code>${esc(w.address_masked)}</code></b><small class="num nw">${
            shortDateTime(w.created_at)
          } · ${
            w.auto ? "автовывод" : "ручной"
          }</small></span><span class="wl-a"><b class="num nw">${
            money(-w.amount_usd)
          }</b><small class="st ${W_ST[w.status][1]}">${W_ST[w.status][0]}</small></span></div>`
        ).join("")
      }</div>`
      : ""
  }
    <div class="wl-h"><h3>История операций</h3><a id="wl-st" class="lk" href="#/wallet?m=statement">Выписка</a></div>
    <div class="wl-tabs" role="tablist">${
    groups.map(([k, l, n]) =>
      `<button type="button" role="tab" data-t="${k}" aria-selected="${tab === k}"${
        tab === k ? ' class="on"' : ""
      }>${l} <span class="num">${n}</span></button>`
    ).join("")
  }</div>
    ${
    shown.length
      ? `<div id="wl-hist" class="card wl-list">${
        shown.map((/** @type {any} */ r) => {
          const sub = r.account.split(":")[2];
          const g = GROUPS.find((x) => x[0] !== "all" && x[2].includes(r.kind))?.[0] ?? "x";
          return `<div class="wl-r"><i class="wl-ic wl-i-${g}">${IC[g] ?? IC.x}</i><span><b>${
            KIND_LABEL[r.kind]
          }</b><small class="num nw">${shortDateTime(r.created_at)} · ${SUB_LABEL[sub]}${
            r.order_id || r.ref ? " · " + esc(r.order_id ?? r.ref) : ""
          }</small></span><span class="wl-a"><b class="num nw${
            r.amount_usd > 0 ? " wl-plus" : ""
          }">${r.amount_usd > 0 ? "+" : ""}${money(r.amount_usd)}</b></span></div>`;
        }).join("")
      }</div><p class="wl-foot">Показано операций: ${shown.length} из ${hist.length}.</p>`
      : '<div class="stub"><p>Операций пока нет.</p></div>'
  }`;
  view.querySelector(".wl-tabs")?.addEventListener("click", (e) => {
    const t = /** @type {HTMLElement} */ (e.target).closest("button");
    if (!t) return;
    tab = t.dataset.t ?? "all";
    wallet(view, s, ctx);
  });
}

/** @param {HTMLElement} view @param {string} sel */
const q = (view, sel) => /** @type {HTMLInputElement} */ (view.querySelector(sel));

/** A write from a form: the button waits, a refusal's text goes to `err`, success → card.
 * @param {HTMLElement} view @param {any} ctx @param {string} btn @param {string} err
 * @param {string} path @param {any} body @param {(r: any) => string} done → flash line */
async function send(view, ctx, btn, err, path, body, done) {
  const b = q(view, btn);
  b.disabled = true;
  try {
    flash = done(await ctx.call("POST", path, body));
    flashFor = "next";
    location.replace("#/wallet");
  } catch (e) {
    q(view, err).textContent = /** @type {Error} */ (e).message;
    b.disabled = false;
  }
}

/** @param {HTMLElement} view @param {any} s @param {any} ctx */
function topupView(view, s, ctx) {
  view.innerHTML = `
    <div class="card wl-f">
      <div class="wl-l">Пополнение USDT</div>
      <p class="co-note">Доступно <b id="tp-av" class="num nw">${
    money(s.wallet.available)
  }</b>. Тестовые деньги приходят сразу.</p>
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
    // not a number → 0: the refusal text is the server's («Введите сумму больше $0»)
    const amount = Number.isNaN(v) ? 0 : v;
    send(
      view,
      ctx,
      "#tp-go",
      "#tp-err",
      "/topup",
      { amount },
      () => `Пополнено на ${money(amount)}`,
    );
  });
}

/** @param {HTMLElement} view @param {any} s @param {any} ctx */
function withdrawView(view, s, ctx) {
  const st = s.settings;
  view.innerHTML = `
    <div class="card wl-f">
      <div class="wl-l">Вывод USDT</div>
      <p class="co-note">Доступно <b id="wd-av" class="num nw">${money(s.wallet.available)}</b></p>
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
      <label class="co-flag wl-2fa"><input id="wd-2fa" type="checkbox"> Код 2FA при выводе <small>пока только для вида</small></label>
      <div id="wd-err" class="co-msg" aria-live="polite"></div>
      <button id="wd-go" class="btn l" type="button"${
    ctx.banned ? " disabled" : ""
  }>Вывести</button>
    </div>`;
  q(view, "#wd-go").addEventListener("click", () => {
    const v = parse(q(view, "#wd-v").value);
    const body = {
      amount: Number.isNaN(v) ? 0 : v,
      network: q(view, "#wd-net").value,
      address: q(view, "#wd-addr").value,
    };
    send(
      view,
      ctx,
      "#wd-go",
      "#wd-err",
      "/withdrawals",
      body,
      (w) =>
        w.auto
          ? `Вывод ${money(w.amount_usd)} отправлен автоматически`
          : `Вывод ${money(w.amount_usd)} ждёт ручной проверки`,
    );
  });
}

/** Latest statement request: an older reply never paints over a newer one. */
let stReq = 0;

/** GET /statement for the chosen period, then paint. @param {HTMLElement} view @param {any} s @param {any} ctx */
function statementView(view, s, ctx) {
  const today = new Date(Date.parse(s.now) + 3 * 3600e3).toISOString().slice(0, 10);
  from ||= today.slice(0, 8) + "01";
  to ||= today;
  // CONTRACT GAP: GET /statement?shift=0|-1 answers 422 (a Literal[0, -1] query param never
  // matches the string "0"), so this / last month go as from/to: the MSK month of s.now.
  const d = new Date(Date.parse(s.now) + 3 * 3600e3);
  const mo = d.getUTCMonth() + (per === "last" ? -1 : 0);
  const ymd = (/** @type {number} */ day) =>
    new Date(Date.UTC(d.getUTCFullYear(), mo + (day ? 0 : 1), day)).toISOString().slice(0, 10);
  const qs = "/statement?" +
    new URLSearchParams(per === "custom" ? { from, to } : { from: ymd(1), to: ymd(0) });
  const my = ++stReq;
  ctx.call("GET", qs).then(
    (/** @type {any} */ st) => paintStatement(view, s, ctx, my, qs, st, ""),
    (/** @type {Error} */ e) => paintStatement(view, s, ctx, my, qs, null, e.message),
  );
}

/** @param {HTMLElement} view @param {any} s @param {any} ctx @param {number} my
 * @param {string} qs @param {any} st @param {string} err */
function paintStatement(view, s, ctx, my, qs, st, err) {
  if (my !== stReq || !/[?&]m=statement/.test(location.hash)) return;
  const today = new Date(Date.parse(s.now) + 3 * 3600e3).toISOString().slice(0, 10);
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
        st.summary.map((/** @type {any} */ x) =>
          `<tr data-k="${x.key}"><td>${x.label}</td><td class="num nw">${
            money(x.open)
          }</td><td class="num nw">${money(x.close)}</td></tr>`
        ).join("")
      }</tbody></table>
      <p class="co-note">В PDF — каждая строка с «баланс после», итоги по типам и пометка «не финансовый документ» на каждой странице.</p>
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
    statementView(view, s, ctx);
  });
  for (const id of ["#st-from", "#st-to"]) {
    view.querySelector(id)?.addEventListener("change", () => {
      from = q(view, "#st-from").value;
      to = q(view, "#st-to").value;
      statementView(view, s, ctx);
    });
  }
  if (!st) return;
  const day = (/** @type {number} */ ms) => new Date(ms + 3 * 3600e3).toISOString().slice(0, 10);
  const name = `keyfloor-statement-${st.user.username}-${day(Date.parse(st.from))}_${
    day(Date.parse(st.to) - 1)
  }`;
  const out = st;
  q(view, "#st-csv").addEventListener("click", async () => {
    try {
      const [{ download }, csv] = await Promise.all([
        import("./pdf.js"),
        ctx.call("GET", qs + "&csv=1"),
      ]);
      download("﻿" + csv, name + ".csv", "text/csv;charset=utf-8");
    } catch (e) {
      q(view, "#st-err").textContent = /** @type {Error} */ (e).message;
    }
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
