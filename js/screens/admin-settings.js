// @ts-check
// Admin (admin_ops, desktop): Параметры (every PRD H setting + model prices + было → стало log),
// Симулятор (sim users, kill key, sim constants, event log), Проводки (Σ, filters, balances).
// Sub-pages ride on the query: #/admin · #/admin?t=sim · #/admin?t=ledger.
import { esc, maskKey, money, shortDateTime } from "../fmt.js?v=b08917e";
import { sum } from "../ledger.js?v=b08917e";
import { keyLoad, shopName } from "../rules/orders.js?v=b08917e";
import { killKey } from "../rules/disputes.js?v=b08917e";
import { sha256 } from "../rules/seller.js?v=b08917e";
import { adminNav } from "./admin-ops.js?v=b08917e";
import {
  balances,
  createSimUser,
  FIELDS,
  getField,
  GROUPS,
  ledgerRows,
  meta,
  parse,
  PAYER,
  saveSettings,
  show,
  simSecret,
  simUserError,
  SUBS,
  toInput,
} from "../rules/admin.js?v=b08917e";

/** Form drafts and errors survive a re-render; a result line shows until the next commit. */
/** @type {Record<string, string>} */
let draft = {};
/** @type {Record<string, string>} */
let errs = {};
let flash = "";
/** @type {any} */
let flashFor = null;
let simErr = "";
/** @type {any} */
let simDraft = { role: "seller", username: "", amount: "", model: "claude-sonnet-5.5", pct: "" };
/** @type {number|null} */
let killArm = null;
let filt = { account: "", order_id: "", ref: "" };

const EVENT = /** @type {Record<string, string>} */ ({
  advance: "Сдвиг времени",
  tick: "Запросы по заказам",
  release: "Выплата из холда",
  deposit_release: "Возврат залога",
  key_check: "Проверка ключа",
  lot_end: "Конец лота",
  tender_deadline: "Дедлайн тендера",
  tender_pick_end: "Конец выбора ставок",
  expire: "Срок пакета",
});
const SUB = /** @type {Record<string, string>} */ ({
  available: "Доступно",
  pending: "В ожидании",
  deposit: "Залог",
  frozen: "Заморожено",
  withdrawing: "Выводится",
});

/** @param {number} n @param {[string, string, string]} f */
const plural = (n, f) =>
  n + " " +
  (n % 10 === 1 && n % 100 !== 11
    ? f[0]
    : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20)
    ? f[1]
    : f[2]);

/** One form control for a field. @param {any} s @param {string} f */
function control(s, f) {
  const { kind, unit } = meta(s, f);
  const v = draft[f] ?? toInput(kind, getField(s, f));
  const bad = errs[f] ? ' aria-invalid="true"' : "";
  if (kind === "payer" || kind === "bool") {
    const opts = kind === "payer"
      ? Object.entries(PAYER)
      : [["true", "Открыт"], ["false", "Закрыт"]];
    return `<select class="ad-in" data-f="${f}"${bad}>${
      opts.map(([k, l]) => `<option value="${k}"${k === v ? " selected" : ""}>${l}</option>`).join(
        "",
      )
    }</select>`;
  }
  const pre = unit === "$" || unit === "$/1M" ? '<i class="ad-u">$</i>' : "";
  const post = unit && unit !== "$" && unit !== "$/1M" ? `<i class="ad-u">${esc(unit)}</i>` : "";
  return `<span class="ad-box">${pre}<input class="ad-in num" data-f="${f}" value="${
    esc(v)
  }" inputmode="decimal" autocomplete="off"${bad}>${post}</span>`;
}

/** @param {any} s @param {string} g */
function group(s, g) {
  const [, title, sub] = /** @type {any} */ (GROUPS.find((x) => x[0] === g));
  const rows = FIELDS.filter((f) => f[1] === g).map(([f, , label]) =>
    `<div class="ad-row"><label class="ad-l">${esc(label)}<small class="mono">${
      esc(f)
    }</small></label>${control(s, f)}<small class="ad-err" id="err-${f.replace(/\W/g, "-")}">${
      esc(errs[f] ?? "")
    }</small></div>`
  ).join("");
  return `<section class="ad-card ad-g" data-g="${g}"><h3>${esc(title)} <span>${
    esc(sub)
  }</span></h3>${rows}</section>`;
}

/** @param {any} s */
function saveBar(s) {
  const bad = Object.keys(errs).length;
  const line = bad
    ? `Исправьте ${plural(bad, ["поле", "поля", "полей"])} с ошибкой`
    : flashFor === s.local && flash
    ? flash
    : "Изменения применяются к новым сделкам";
  return `<div class="ad-bar${bad ? " bad" : ""}"><span id="ad-bar">${esc(line)}</span>
    <button class="btn btn-o" type="button" data-act="undo">Отменить</button>
    <button id="ad-save" class="btn" type="button" data-act="save">Сохранить</button></div>`;
}

/** @param {any} s */
function settingsPage(s) {
  const { tick_in_tokens: tin, tick_out_tokens: tout } = s.settings.sim;
  const prices = s.models.filter((/** @type {any} */ m) => !m.cat).map((/** @type {any} */ m) =>
    `<tr data-model="${esc(m.id)}"><td><b>${esc(m.label)}</b><small class="mono">${
      esc(m.id)
    }</small></td><td>${esc(m.provider)}</td><td>${
      control(s, `models:${m.id}:in`)
    }<small class="ad-err">${esc(errs[`models:${m.id}:in`] ?? "")}</small></td><td>${
      control(s, `models:${m.id}:out`)
    }<small class="ad-err">${esc(errs[`models:${m.id}:out`] ?? "")}</small></td><td class="num">$${
      ((tin * m.in + tout * m.out) / 1e6).toFixed(4)
    }</td></tr>`
  ).join("");
  const log = [...s.settings_events].reverse().map((/** @type {any} */ e) =>
    `<tr><td class="nw">${esc(shortDateTime(e.created_at))}</td><td>${esc(e.actor)}</td><td>${
      esc(meta(s, e.field).label)
    }</td><td class="nw num">${esc(show(s, e.field, e.before))} → <b>${
      esc(show(s, e.field, e.after))
    }</b></td></tr>`
  ).join("");
  return `
    <div class="ad-t"><h1>Параметры</h1><p>Все бизнес-числа площадки в одном месте. Открытые заказы, тендеры и лоты живут по условиям, с которыми их создали.</p></div>
    ${saveBar(s)}
    <div class="ad-cols">${
    GROUPS.filter(([g]) => g !== "sim").map(([g]) => group(s, g)).join("")
  }</div>
    <section class="ad-card"><h3>Цены моделей <span>демо-прайс шлюза, $ за 1M токенов</span></h3>
      <table class="ad-tbl" id="ad-prices"><thead><tr><th>Модель</th><th>Провайдер</th><th>Вход, $ / 1M</th><th>Выход, $ / 1M</th><th>Запрос ${
    tin / 1000
  }k вход + ${tout / 1000}k выход</th></tr></thead><tbody>${prices}</tbody></table></section>
    <section class="ad-card"><h3>Журнал изменений <span>время — по часам симулятора</span></h3>
      <table class="ad-tbl" id="ad-log"><thead><tr><th>Когда</th><th>Кто</th><th>Параметр</th><th>Было → стало</th></tr></thead><tbody>${
    log || '<tr><td colspan="4" class="ad-mute">Изменений пока нет</td></tr>'
  }</tbody></table></section>`;
}

/** @param {any} s */
function simPage(s) {
  const d = simDraft, seller = d.role === "seller";
  const made = s.users.filter((/** @type {any} */ u) => u.sim).map((/** @type {any} */ u) =>
    `<li><b>${esc(u.username)}</b> · ${u.is_seller ? "продавец" : "покупатель"} · ${
      esc(shortDateTime(u.created_at))
    }</li>`
  ).join("");
  const keys = s.seller_keys.filter((/** @type {any} */ k) => k.status !== "revoked").map(
    (/** @type {any} */ k) => {
      const u = s.users.find((/** @type {any} */ x) => x.user_id === k.user_id);
      const arm = killArm === k.id;
      return `<tr data-key="${k.id}"><td>${esc(shopName(u))}</td><td>${
        esc(k.label ?? "—")
      } <span class="mono">${esc(maskKey(k.key_last4))}</span></td><td>${
        esc(k.provider)
      }</td><td class="num">${keyLoad(s, k.id)}</td><td class="ad-act">${
        arm
          ? `<button class="btn btn-dn" type="button" data-kill-yes="${k.id}">Да, убить ключ</button><button class="btn btn-o" type="button" data-kill-no>Отмена</button>`
          : `<button class="btn btn-o" type="button" data-kill="${k.id}">Убить</button>`
      }</td></tr>`;
    },
  ).join("");
  const ev = (s.sim_log ?? []).slice(-80).reverse().map((/** @type {any} */ e) =>
    `<tr><td class="nw">${esc(shortDateTime(e.at))}</td><td>${
      esc(EVENT[e.kind] ?? e.kind)
    }</td><td class="mono">${esc(e.ref ?? "")}</td></tr>`
  ).join("");
  const n = (s.sim_log ?? []).length;
  return `
    <div class="ad-t"><h1>Симулятор</h1><p>Тестовые пользователи, отключение ключа, константы запросов и журнал событий. Каждое действие — проводки по счетам, сумма всех счетов всегда ноль.</p>
      <p><a id="ad-sim-sheet" href="#" data-sim>Войти как, время и события ›</a></p></div>
    ${flashFor === s.local && flash ? `<p class="ad-flash" id="sim-flash">${esc(flash)}</p>` : ""}
    <div class="ad-cols">
    <section class="ad-card" id="sim-user"><h3>Тестовый пользователь</h3>
      <div class="ad-row"><label class="ad-l">Роль</label><select class="ad-in" id="su-role"><option value="seller"${
    seller ? " selected" : ""
  }>Продавец</option><option value="buyer"${
    seller ? "" : " selected"
  }>Покупатель</option></select></div>
      <div class="ad-row"><label class="ad-l" for="su-name">Имя</label><input class="ad-in" id="su-name" value="${
    esc(d.username)
  }" autocomplete="off"></div>
      <div class="ad-row"><label class="ad-l" for="su-amt">${
    seller ? "Залог" : "Пополнение"
  }</label><span class="ad-box"><i class="ad-u">$</i><input class="ad-in num" id="su-amt" value="${
    esc(d.amount)
  }" inputmode="decimal" autocomplete="off"></span></div>
      ${
    seller
      ? `<div class="ad-row"><label class="ad-l" for="su-model">Модель</label><select class="ad-in" id="su-model">${
        s.models.filter((/** @type {any} */ m) => !m.cat).map((/** @type {any} */ m) =>
          `<option value="${esc(m.id)}"${m.id === d.model ? " selected" : ""}>${
            esc(m.label)
          }</option>`
        ).join("")
      }</select></div>
      <div class="ad-row"><label class="ad-l" for="su-pct">% от прайса</label><span class="ad-box"><input class="ad-in num" id="su-pct" value="${
        esc(d.pct)
      }" inputmode="decimal" autocomplete="off"><i class="ad-u">%</i></span></div>`
      : ""
  }
      <p class="ad-hint">${
    seller
      ? "Залог блокируется, столько же ложится в Доступно на залоги заказов. Ключ проверен, объявление включено на весь лимит."
      : "Деньги ложатся в Доступно."
  }</p>
      <p class="ad-err" id="su-err">${esc(simErr)}</p>
      <button class="btn" type="button" id="su-go">Создать</button>
      <div class="ad-sub">Созданы в этом сценарии</div>
      <ul class="ad-list" id="su-made">${made || '<li class="ad-mute">Пока никого</li>'}</ul>
    </section>
    ${group(s, "sim")}
    </div>
    ${saveBar(s)}
    <section class="ad-card"><h3>Убить ключ <span>остаток эскроу и залог уходят покупателям, объявления и ставки снимаются</span></h3>
      <table class="ad-tbl" id="sim-keys"><thead><tr><th>Продавец</th><th>Ключ</th><th>Провайдер</th><th>Заказов</th><th></th></tr></thead><tbody>${keys}</tbody></table></section>
    <section class="ad-card"><h3>События <span id="sim-ev-n">${
    plural(n, ["событие", "события", "событий"])
  }</span></h3>
      <table class="ad-tbl" id="sim-ev"><thead><tr><th>Когда</th><th>Что</th><th>Объект</th></tr></thead><tbody>${
    ev || '<tr><td colspan="3" class="ad-mute">Сдвиньте время: +1 ч, +1 день или +7 дней</td></tr>'
  }</tbody></table></section>`;
}

/** @param {any} s */
function ledgerPage(s) {
  const rows = ledgerRows(s, filt);
  const tot = rows.reduce((/** @type {number} */ x, /** @type {any} */ r) => x + r.amount_usd, 0);
  const body = rows.slice(0, 200).map((/** @type {any} */ r) =>
    `<tr><td class="nw">${esc(shortDateTime(r.created_at))}</td><td class="mono">${
      esc(r.kind)
    }</td><td class="mono">${esc(r.account)}</td><td class="num nw ${
      r.amount_usd < 0 ? "ad-neg" : ""
    }">${money(r.amount_usd)}</td><td class="mono">${esc(r.order_id ?? r.ref ?? "")}</td><td>${
      esc(r.memo)
    }</td></tr>`
  ).join("");
  const bals = balances(s).map((/** @type {any} */ b) =>
    `<tr><td>${esc(b.user.shop_name || b.user.username)}</td>${
      SUBS.map((k) => `<td class="num nw">${money(b[k])}</td>`).join("")
    }</tr>`
  ).join("");
  const inp = (/** @type {string} */ k, /** @type {string} */ ph) =>
    `<input class="ad-in mono" id="lf-${k}" placeholder="${ph}" value="${
      esc(/** @type {any} */ (filt)[k])
    }" autocomplete="off">`;
  return `
    <div class="ad-t"><h1>Проводки</h1><p>Двойная запись в микродолларах. Минус бывает только у external и у списаний эскроу.</p></div>
    <div class="ad-card ad-sum"><span>Σ всех счетов</span><b id="led-sum" class="num">${
    money(sum(s))
  }</b></div>
    <section class="ad-card"><h3>Фильтр</h3>
      <div class="ad-filt">${inp("account", "счёт: user:1: или escrow:")}${
    inp("order_id", "заказ: KP-24117")
  }${inp("ref", "ref: tender:1")}
      <button class="btn" type="button" id="lf-go">Показать</button><button class="btn btn-o" type="button" id="lf-clear">Сбросить</button></div>
      <p class="ad-hint" id="led-count">${
    plural(rows.length, ["проводка", "проводки", "проводок"])
  } · Σ выборки ${money(tot)}${rows.length > 200 ? " · показаны последние 200" : ""}</p>
      <table class="ad-tbl" id="led-rows"><thead><tr><th>Когда</th><th>kind</th><th>Счёт</th><th>Сумма</th><th>Заказ / ref</th><th>Описание</th></tr></thead><tbody>${
    body || '<tr><td colspan="6" class="ad-mute">Ничего не найдено</td></tr>'
  }</tbody></table></section>
    <section class="ad-card"><h3>Балансы пользователей</h3>
      <table class="ad-tbl" id="led-bal"><thead><tr><th>Пользователь</th>${
    SUBS.map((k) => `<th>${SUB[k]}</th>`).join("")
  }</tr></thead><tbody>${bals}</tbody></table></section>`;
}

/** @param {HTMLElement} view @param {any} s @param {any} ctx */
export function adminSettings(view, s, ctx) {
  if (s.persona !== "admin_ops") {
    view.innerHTML =
      `<div class="stub"><b>Админка</b><p>Открывается под admin_ops: «Войти как» → admin_ops.</p></div>`;
    return;
  }
  const t = new URLSearchParams(location.hash.split("?")[1] ?? "").get("t") ?? "";
  const nav = adminNav(s, "#/admin" + (t ? "?t=" + t : ""));
  view.innerHTML = `<div class="ad" id="ad"><nav class="ad-nav" aria-label="Админка">${nav}
    <p class="ad-note">Это симулятор. Деньги, ключи и пользователи ненастоящие, время двигается вручную.</p></nav>
    <div class="ad-main">${
    t === "sim" ? simPage(s) : t === "ledger" ? ledgerPage(s) : settingsPage(s)
  }</div></div>`;
  const root = /** @type {HTMLElement} */ (view.querySelector("#ad"));
  const again = () => adminSettings(view, s, ctx);
  const val = (/** @type {string} */ id) =>
    /** @type {HTMLInputElement|null} */ (root.querySelector(id))?.value ?? "";

  root.addEventListener("click", async (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest("button");
    if (!b) return;
    if (b.dataset.act === "save") {
      /** @type {Record<string, string>} */
      const values = {};
      for (const el of root.querySelectorAll("[data-f]")) {
        const x = /** @type {HTMLInputElement} */ (el);
        values[/** @type {string} */ (x.dataset.f)] = x.value;
      }
      const dry = saveSettings(structuredClone(s), values);
      if (Object.keys(dry.errors).length) {
        draft = values;
        errs = dry.errors;
        return again();
      }
      draft = {};
      errs = {};
      const n = dry.changed.length;
      ctx.commit((/** @type {any} */ st) => {
        saveSettings(st, values);
        flash = n
          ? `Сохранено · ${plural(n, ["запись", "записи", "записей"])} в журнале`
          : "Изменений нет";
        flashFor = st;
      });
    } else if (b.dataset.act === "undo") {
      draft = {};
      errs = {};
      again();
    } else if (b.id === "su-go") {
      simDraft = {
        role: val("#su-role"),
        username: val("#su-name").trim(),
        amount: val("#su-amt"),
        model: val("#su-model") || simDraft.model,
        pct: val("#su-pct"),
      };
      const amt = parse("usd", simDraft.amount);
      const f = {
        role: simDraft.role,
        username: simDraft.username,
        amount_usd: "value" in amt ? amt.value : NaN,
        model: simDraft.model,
        pct: Number(simDraft.pct.replace(",", ".")),
      };
      simErr = simUserError(s, f);
      if (simErr) return again();
      const fp = f.role === "seller" ? await sha256(simSecret(f.username)) : "";
      ctx.commit((/** @type {any} */ st) => {
        const u = createSimUser(st, f, fp);
        flash = `Создан ${u.is_seller ? "продавец" : "покупатель"} ${u.username}`;
        flashFor = st;
      });
      simDraft = { ...simDraft, username: "", amount: "", pct: "" };
    } else if (b.dataset.kill) {
      killArm = Number(b.dataset.kill);
      again();
    } else if (b.hasAttribute("data-kill-no")) {
      killArm = null;
      again();
    } else if (b.dataset.killYes) {
      const id = Number(b.dataset.killYes);
      const k = s.seller_keys.find((/** @type {any} */ x) => x.id === id);
      const n = keyLoad(s, id);
      killArm = null;
      ctx.commit((/** @type {any} */ st) => {
        killKey(st, id, "admin_ops");
        flash = `Ключ ${maskKey(k.key_last4)} отключён: ${
          plural(n, ["заказ вернул", "заказа вернули", "заказов вернули"])
        } деньги покупателям`;
        flashFor = st;
      });
    } else if (b.id === "lf-go") {
      filt = { account: val("#lf-account"), order_id: val("#lf-order_id"), ref: val("#lf-ref") };
      again();
    } else if (b.id === "lf-clear") {
      filt = { account: "", order_id: "", ref: "" };
      again();
    }
  });
  root.querySelector("#su-role")?.addEventListener("change", () => {
    simDraft = {
      ...simDraft,
      role: val("#su-role"),
      username: val("#su-name"),
      amount: val("#su-amt"),
    };
    simErr = "";
    again();
  });
}
