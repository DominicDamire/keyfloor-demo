// @ts-check
// Sim clock: advance() runs due schedule events in time order through every rules file.
// Sim bar: clock, +1 ч / +1 день / +7 дней, «Войти как», «Сбросить данные».
import { RULES } from "./rules/index.js";
import { dateTime, esc } from "./fmt.js";
import * as store from "./store.js";
import { killPrompt } from "./rules/disputes.js";

export const HOUR = 3600e3;
export const PERSON = { name: "Кирилл Орлов", ids: [1, 2] };

/** Extra sim bar buttons later slices add (e.g. «Сымитировать запрос»). @type {{label:string, run:(s:any)=>void}[]} */
// «Убить ключ…» is built in, so the button is there on first render (no late async register)
const ACTIONS = [{ label: "Убить ключ…", run: killPrompt }];

/** Add a sim bar button; `run` executes inside store.commit. @param {string} label @param {(s:any)=>void} run */
export function registerSimAction(label, run) {
  ACTIONS.push({ label, run });
}

/**
 * Move the clock by `ms`. Each due event (at ≤ target, earliest first) sets state.now = ev.at
 * and is handed to every rules file; then the tail of the step runs with ev = null.
 * Events a handler schedules inside the window are picked up in the same advance.
 * @param {any} s @param {number} ms @param {{onAdvance?: Function}[]} [rules]
 */
export function advance(s, ms, rules = RULES) {
  let t = Date.parse(s.now);
  const to = t + ms;
  for (;;) {
    let i = -1;
    for (let j = 0; j < s.schedule.length; j++) {
      const at = Date.parse(s.schedule[j].at);
      if (at <= to && (i < 0 || at < Date.parse(s.schedule[i].at))) i = j;
    }
    if (i < 0) break;
    const ev = s.schedule.splice(i, 1)[0];
    const at = Math.max(t, Date.parse(ev.at));
    s.now = new Date(at).toISOString();
    for (const m of rules) m.onAdvance?.(s, t, at, ev);
    t = at;
  }
  s.now = new Date(to).toISOString();
  for (const m of rules) m.onAdvance?.(s, t, to, null);
}

/** «Войти как» groups: the person (buyer + own shop), the other sellers, the company, admin. @param {any} s */
export function personas(s) {
  const sellers = s.users.filter((/** @type {any} */ u) =>
    u.is_seller && !u.banned && !PERSON.ids.includes(u.user_id)
  ).map((/** @type {any} */ u) => u.user_id);
  const companies = s.users.filter((/** @type {any} */ u) =>
    ["kostya_t", "tim_white"].includes(u.username)
  ).map((
    /** @type {any} */ u,
  ) => u.user_id);
  /** @type {{label:string, ids:(number|string)[]}[]} */
  const g = [
    { label: PERSON.name, ids: PERSON.ids },
    { label: "Продавцы", ids: sellers },
    { label: "Компания", ids: companies },
    { label: "Админ", ids: ["admin_ops"] },
  ];
  return g;
}

/** @param {any} s @param {number|string} id */
function optionLabel(s, id) {
  if (id === "admin_ops") return "admin_ops";
  if (id === 1) return "@k_orlov";
  const u = s.users.find((/** @type {any} */ x) => x.user_id === id);
  return u.shop_name || u.username;
}

/** Switch persona; a seller logging in goes online. @param {any} s @param {number|string} id */
export function login(s, id) {
  s.persona = id;
  const u = s.users.find((/** @type {any} */ x) => x.user_id === id);
  if (u?.is_seller) {
    u.online = true;
    u.last_seen = s.now;
  }
}

/** Render the sim bar into `el`. @param {HTMLElement} el @param {any} s */
export function renderSimBar(el, s) {
  const opts = personas(s).map((g) =>
    `<optgroup label="${esc(g.label)}">${
      g.ids.map((id) =>
        `<option value="${id}"${String(s.persona) === String(id) ? " selected" : ""}>${
          esc(optionLabel(s, id))
        }</option>`
      ).join("")
    }</optgroup>`
  ).join("");
  // Phone: one quiet line (clock + persona); the rest sits in a bottom sheet (.sim.open).
  // Wide screens show the sheet as a static side panel (base.css).
  el.innerHTML = `
    <div class="sim-l">
      <button class="sim-o" type="button" aria-label="Тест: время и события">Тест · <b id="sim-clock" class="num nw">${
    dateTime(s.now)
  }</b></button>
      <select id="sim-persona" aria-label="Войти как" title="${
    esc(optionLabel(s, s.persona))
  }">${opts}</select>
      <button class="sim-o sim-dn" type="button" aria-hidden="true" tabindex="-1"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></button>
    </div>
    <div class="sim-bd" data-close></div>
    <div class="sim-p" role="dialog" aria-label="Тест: время и события">
      <div class="sim-h"><b>Тест: время и события</b><button class="sim-x" type="button" data-close>Готово</button></div>
      <div class="sim-k">Время</div>
      <div class="sim-r">
        <button data-adv="h" type="button">+1 ч</button>
        <button data-adv="d" type="button">+1 день</button>
        <button data-adv="w" type="button">+7 дней</button>
      </div>${
    ACTIONS.length
      ? `<div class="sim-k">События</div><div class="sim-r">${
        ACTIONS.map((a, i) => `<button data-act="${i}" type="button">${esc(a.label)}</button>`)
          .join("")
      }</div>`
      : ""
  }
      <button id="sim-reset" type="button">Сбросить данные</button>
    </div>`;
}

/** Wire the sim bar's controls once. @param {HTMLElement} el */
export function bindSimBar(el) {
  /** @type {Record<string, number>} */
  const step = { h: HOUR, d: 24 * HOUR, w: 7 * 24 * HOUR };
  el.addEventListener("click", (e) => {
    const t = /** @type {HTMLElement} */ (e.target);
    if (t.closest(".sim-o")) return void el.classList.toggle("open");
    if (t.closest("[data-close]")) return void el.classList.remove("open");
    const b = t.closest("button");
    if (!b) return;
    el.classList.remove("open"); // an action closes the sheet so its effect is visible
    const k = b.dataset.adv;
    if (k) store.commit((s) => advance(s, step[k]));
    else if (b.dataset.act) store.commit(ACTIONS[Number(b.dataset.act)].run);
    else if (b.id === "sim-reset") {
      if (confirm("Сбросить все данные к началу? Все действия пропадут.")) {
        store.reset();
      }
    }
  });
  el.addEventListener("change", (e) => {
    const t = /** @type {HTMLSelectElement} */ (e.target);
    if (t.id !== "sim-persona") return;
    const id = t.value === "admin_ops" ? "admin_ops" : Number(t.value);
    store.commit((s) => login(s, id));
  });
}
