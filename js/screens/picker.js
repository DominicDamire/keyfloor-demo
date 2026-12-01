// @ts-check
// The one model picker (bottom sheet) every flow opens: Торговля, Lite «Все N моделей», Рынки,
// the tender / buy request / lot forms and the sell-ad form. Two sources in one list:
// - the market's own models (s.models: the ones offers and requests are made for), matched here;
// - the core's catalog (GET /api/v1/catalog via api.catalog), paged, searched and filtered by
//   the core (local mode: the static snapshot, same reply).
// Pro gets dense rows, Lite larger ones; names wrap, never an ellipsis.
import * as api from "../api.js?v=4beb2db";
import * as store from "../store.js?v=4beb2db";
import * as tg from "../tg.js?v=4beb2db";
import { esc, NO_FREE, NO_PRICE } from "../fmt.js?v=4beb2db";
import { kusd, markets } from "./pro.js?v=4beb2db";
import { logo } from "./p2p.js?v=4beb2db";

const PAGE = 30;
const KINDS = [["", "Все"], ["text", "Текст"], ["image", "Картинки"], ["video", "Видео"], [
  "audio",
  "Аудио",
]];
const KIND = Object.fromEntries(KINDS);

/** Catalog rows seen this session, by id (labels and logos for ids outside s.models).
 * @type {Map<string, any>} */
const seen = new Map();

/**
 * A /models row is the market's own model unless it is a catalog row. CONTRACT GAP: /models has
 * no field telling them apart (models_out merges models.json and data/catalog.json); the catalog's
 * ids are always "provider/model" (build_catalog.py), models.json's never are. Local mode's
 * s.models holds only the market's models.
 * @param {string} id
 */
export const isMarket = (id) => !id.includes("/");

/** Every catalog model with an official price is tradable (buy, request, tender, lot, sell ad).
 * A model with no official price (OpenRouter ":free" rows: 0 or null) cannot be priced as a % of
 * anything: the one line and no action. */
export { NO_FREE, NO_PRICE };
/** The line for a model that cannot be traded: free ($0/$0) or no price. @param {any} s @param {string} id */
export const whyNot = (s, id) => {
  const m = s.models.find((/** @type {any} */ x) => x.id === id);
  return m?.free || m?.in === 0 ? NO_FREE : NO_PRICE;
};
/** @param {any} s @param {string} id */
export const tradable = (s, id) => s.models.find((/** @type {any} */ m) => m.id === id)?.in > 0;

// CONTRACT GAP: /models does not serve capabilities/kind; kinds for market models come from the snapshot
// (catalog.json "market_kinds", written by tools/snapshot-catalog.py from the core's models.json).
/** @type {Record<string, string>} */
let kinds = {};
/** @type {Promise<void>|null} */
let kindsLoaded = null;
/** Load the market models' kinds once (a static file, both modes). */
const loadKinds = () => kindsLoaded ??= api.marketKinds().then((k) => void (kinds = k));
/** @param {string} id */
const kindOf = (id) => kinds[id] ?? "text"; // not in the snapshot: an LLM, the market's usual model

/** @param {string} id */
const marketLogo = (id) => `assets/logos/${logo(id)}.svg`;

/** Only the core's logo route and the app's own assets may be an <img src>; anything else is
 * dropped. @param {unknown} u */
const safeLogo = (u) =>
  typeof u === "string" && !u.includes("..") &&
    (u.startsWith("/api/v1/catalog/logo/") || u.startsWith("assets/"))
    ? u
    : "";

/** The logo <img>, or nothing when the url is not allow-listed.
 * @param {unknown} src @param {number} size */
export const logoImg = (src, size) => {
  const u = safeLogo(src);
  return u ? `<img class="mp-lg" src="${esc(u)}" alt="" width="${size}" height="${size}">` : "";
};

/** One catalog row seen on a screen (a deep link, a pick), by exact id: the model's own row for
 * modelRow(). True when the catalog has it. @param {string} id */
export async function resolve(id) {
  if (seen.has(id)) return true;
  const r = await api.catalog({ q: id, limit: 5 }).catch(() => ({ items: [] }));
  const x = r.items.find((/** @type {any} */ i) => i.id === id);
  if (x) seen.set(id, x);
  return !!x;
}

/** {id, label, provider, kind, logo} for any id: the market's row, else a catalog row seen.
 * @param {any} s @param {string} id */
export function modelRow(s, id) {
  const c = seen.get(id);
  const m = s.models.find((/** @type {any} */ x) => x.id === id);
  if (c) {
    return { id, label: c.name, provider: c.provider, kind: c.kind, logo: safeLogo(c.logo_url) };
  }
  if (m) {
    return { id, label: m.label, provider: m.provider, kind: kindOf(id), logo: marketLogo(id) };
  }
  return null;
}

/** @type {number|null} */
let counted = null;
const ownCount = (/** @type {any} */ s) =>
  s.models.filter((/** @type {any} */ m) => isMarket(m.id)).length;
/** The count once it is known, else null: API mode's /models already holds every catalog row, so
 * its length is the total (no extra request). @param {any} s */
const knownCount = (s) =>
  counted ??= api.mode === "api" && s.models.length > ownCount(s) ? s.models.length : null;
/** The «Все N моделей» number every screen draws: the total when known, else the market's own
 * count until total() is back. @param {any} s */
export const countText = (s) => String(knownCount(s) ?? ownCount(s));
/** Total models the pickers can show: the market's own + the whole catalog; asked once.
 * @param {any} s */
export async function total(s) {
  return knownCount(s) ?? (counted = ownCount(s) + (await api.catalog({ limit: 1 })).total);
}
/** Before a screen that shows «Все N моделей» or a market model's kind first paints: its count and
 * kinds are known, so nothing redraws. @param {any} s */
export const prime = (s) => Promise.all([loadKinds(), total(s)]).catch(() => {});

/** Providers for the filter: CONTRACT GAP (no facets in /api/v1/catalog), so from /models in API
 * mode (it holds every catalog row) and from the snapshot's providers in local mode. @param {any} s */
async function providers(s) {
  const names = new Set(s.models.map((/** @type {any} */ m) => m.provider));
  if (api.mode === "local") {
    for (const r of (await api.catalog({ limit: 1000 })).items) names.add(r.provider);
  }
  return [...names].sort((a, b) => a.localeCompare(b));
}

/**
 * A form's model field: a button whose .value is the model id (forms read it like a select).
 * @param {any} s @param {string} domId @param {string} value @param {string} [cls]
 */
export function field(s, domId, value, cls = "") {
  return `<button type="button" id="${domId}" class="mp-fld ${cls}" value="${
    esc(value)
  }" ${'aria-haspopup="dialog"'}>${fieldInner(s, value)}</button>`;
}

/** @param {any} s @param {string} value */
function fieldInner(s, value) {
  const m = value ? modelRow(s, value) : null;
  return m
    ? `${logoImg(m.logo, 24)}<span class="mp-ft"><b class="mp-nm">${esc(m.label)}</b><small>${
      esc(m.provider)
    }</small></span><span class="lk mp-ch">Изменить</span>`
    : '<span class="mp-ft"><b class="mp-nm">Выберите модель</b></span><span class="lk mp-ch">Выбрать</span>';
}

/**
 * Wire field(): a tap opens the picker; a pick sets .value and fires "change" (bubbling) so the
 * form's own upd() runs. @param {HTMLElement} view @param {any} s @param {string} domId
 * @param {Omit<Opts, "onPick"|"value">} [o]
 */
export function wire(view, s, domId, o = {}) {
  const b = /** @type {HTMLButtonElement|null} */ (view.querySelector("#" + domId));
  if (!b) return;
  b.addEventListener("click", () =>
    open(s, {
      ...o,
      value: b.value,
      onPick: (id) => {
        b.value = String(id);
        b.innerHTML = fieldInner(s, b.value);
        b.dispatchEvent(new Event("change", { bubbles: true }));
      },
    }));
}

/**
 * @typedef {{title?: string, value?: string|string[], multi?: boolean, provider?: string,
 *   marketOnly?: boolean, onPick: (id: string|string[]) => void}} Opts
 * provider: a fixed provider (the sell-ad key's); marketOnly: only the market's models (a key
 * sells them). A row with no official price is shown but cannot be picked.
 */

/** Open the sheet. @param {any} s @param {Opts} o */
export function open(s, o) {
  document.querySelector("#mp")?.remove();
  const pro = tg.view(store.litePro()) === "pro";
  const mk = markets(s);
  const byId = new Map(mk.map((x) => [x.id, x]));
  const byModel = new Map(s.models.map((/** @type {any} */ m) => [m.id, m.in]));
  const picked = new Set([o.value ?? []].flat().filter(Boolean));
  const st = {
    q: "",
    kind: "",
    prov: o.provider ?? "",
    offset: 0,
    total: 0,
    seq: 0,
    resetting: false,
  };
  /** @type {any[]} */
  let rows = [];
  const el = document.createElement("div");
  el.id = "mp";
  el.className = `mp ${pro ? "pro" : "lite"}`;
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-modal", "true");
  el.setAttribute("aria-label", o.title ?? "Выбор модели");
  el.innerHTML = `<div class="mp-sh">
    <div class="mp-hd"><b>${esc(o.title ?? "Модель")}</b><button type="button" class="mp-x lk">${
    o.multi ? "Отмена" : "Закрыть"
  }</button></div>
    <input id="mp-q" class="mp-q" type="search" placeholder="Поиск: название, провайдер" autocomplete="off" enterkeyhint="search" aria-label="Поиск модели">
    <div class="mp-f">${
    o.marketOnly
      ? ""
      : `<div id="mp-kind" class="mp-kind" role="group" aria-label="Тип">${
        KINDS.map(([k, l]) =>
          `<button type="button" data-kind="${k}" aria-pressed="${k === ""}">${l}</button>`
        ).join("")
      }</div>`
  }${
    o.provider
      ? `<span class="mp-fx">${esc(o.provider)}</span>`
      : '<select id="mp-prov" class="mp-prov" aria-label="Провайдер"><option value="">Все провайдеры</option></select>'
  }</div>
    <p id="mp-n" class="mp-n num" aria-live="polite"></p>
    <div id="mp-list" class="mp-l"></div>
    <button type="button" id="mp-more" class="mp-more" hidden>Показать ещё</button>
    ${o.multi ? '<button type="button" id="mp-done" class="btn mp-done"></button>' : ""}
  </div>`;
  document.body.append(el);
  const $ = (/** @type {string} */ q) => /** @type {HTMLElement} */ (el.querySelector(q));
  const list = $("#mp-list"), more = $("#mp-more"), n = $("#mp-n");
  if (!o.provider && !o.marketOnly) {
    providers(s).then((ps) => {
      $("#mp-prov").insertAdjacentHTML(
        "beforeend",
        ps.map((p) => `<option value="${esc(p)}">${esc(p)}</option>`).join(""),
      );
    });
  } else if (!o.provider) {
    $("#mp-prov").insertAdjacentHTML(
      "beforeend",
      [...new Set(mk.filter((x) => isMarket(x.id)).map((x) => x.provider))].sort().map((p) =>
        `<option value="${esc(p)}">${esc(p)}</option>`
      ).join(""),
    );
  }
  const done = () => {
    const d = el.querySelector("#mp-done");
    if (d) d.textContent = picked.size ? `Готово · ${picked.size}` : "Готово";
  };
  done();

  /** A row is tradable when the market's own row or the catalog row has an official price. */
  const priced = (/** @type {any} */ r) =>
    byModel.has(r.id) ? byModel.get(r.id) > 0 : r.pin == null ? true : r.pin > 0;
  /** One row. @param {{id:string, label:string, provider:string, kind:string, logo:string}} r */
  const row = (r) => {
    const x = byId.get(r.id);
    const off = x?.offers
      ? `<b class="num">${/** @type {number} */ (x.best).toFixed(1)}%</b><small>от прайса</small>`
      : "нет предложений";
    const shut = !priced(r);
    return `<button type="button" class="mp-r" data-pm="${esc(r.id)}" aria-pressed="${
      picked.has(r.id)
    }"${shut ? " disabled" : ""}>${
      logoImg(r.logo, 24).replace("<img ", '<img loading="lazy" ')
    }<span class="mp-t"><b class="mp-nm">${esc(r.label)}</b><small>${
      esc(
        [r.provider, r.kind && KIND[r.kind], x?.offers && `доступно до ${kusd(x.volume)}`]
          .filter(Boolean).join(" · "),
      )
    }${shut ? `<br>${whyNot(s, r.id)}` : ""}</small></span><span class="mp-p${
      x?.offers ? "" : " mp-no"
    }">${off}</span></button>`;
  };
  const own = () => {
    const ql = st.q.toLowerCase(), pl = st.prov.toLowerCase();
    return mk.filter((x) =>
      isMarket(x.id) && (!st.kind || kindOf(x.id) === st.kind) &&
      (!pl || x.provider.toLowerCase() === pl) &&
      (!ql || `${x.id} ${x.label} ${x.provider}`.toLowerCase().includes(ql))
    ).map((x) => ({ ...x, kind: kindOf(x.id), logo: marketLogo(x.id) }));
  };
  /** @type {ReturnType<typeof setTimeout>|undefined} */
  let t;
  /** @param {boolean} reset */
  const load = async (reset) => {
    if (!reset && st.resetting) return; // «Показать ещё» of the old filter: its rows are stale
    const tok = ++st.seq;
    if (reset) {
      clearTimeout(t); // a chip / provider inside the search debounce: the typed text counts now
      st.q = /** @type {HTMLInputElement} */ ($("#mp-q")).value.trim();
      st.offset = 0;
      st.resetting = true;
      more.hidden = true; // no «Показать ещё» until the new filter's first page is in
    }
    await loadKinds();
    const mine = reset ? own() : [];
    /** @type {{total:number, items:any[]}} */
    let page = { total: 0, items: [] };
    if (!o.marketOnly) {
      try {
        page = await api.catalog({
          kind: st.kind,
          provider: st.prov.toLowerCase(),
          q: st.q,
          offset: st.offset,
          limit: PAGE,
        });
      } catch (e) {
        if (tok === st.seq) {
          n.textContent = /** @type {Error} */ (e).message;
          st.resetting = false;
        }
        return;
      }
    }
    if (tok !== st.seq) return; // a newer search is on its way
    for (const r of page.items) seen.set(r.id, r);
    const cat = page.items.map((r) => ({
      id: r.id,
      label: r.name,
      provider: r.provider,
      kind: r.kind,
      logo: safeLogo(r.logo_url),
      pin: r.price_in_micro_usd,
    }));
    if (reset) {
      rows = [...mine, ...cat];
      st.total = mine.length + page.total;
      list.innerHTML = rows.map(row).join("") ||
        '<p class="mp-none">Ничего не нашлось. Измените запрос или фильтры.</p>';
    } else {
      rows.push(...cat);
      list.insertAdjacentHTML("beforeend", cat.map(row).join(""));
    }
    st.offset += PAGE;
    st.resetting = false;
    n.textContent = `${st.total} ${plural(st.total)}`;
    more.hidden = o.marketOnly || st.offset >= page.total;
  };
  el.addEventListener("input", (e) => {
    if (/** @type {HTMLElement} */ (e.target).id !== "mp-q") return;
    clearTimeout(t);
    t = setTimeout(() => load(true), 250);
  });
  el.addEventListener("change", (e) => {
    if (/** @type {HTMLElement} */ (e.target).id !== "mp-prov") return;
    st.prov = /** @type {HTMLSelectElement} */ (e.target).value;
    load(true);
  });
  const close = () => {
    el.remove();
    document.removeEventListener("keydown", esc_);
  };
  const esc_ = (/** @type {KeyboardEvent} */ e) => e.key === "Escape" && close();
  document.addEventListener("keydown", esc_);
  el.addEventListener("click", (e) => {
    const h = /** @type {HTMLElement} */ (e.target);
    const k = /** @type {HTMLElement|null} */ (h.closest("[data-kind]"));
    const r = /** @type {HTMLButtonElement|null} */ (h.closest("[data-pm]"));
    if (h === el || h.closest(".mp-x")) close();
    else if (k) {
      st.kind = k.dataset.kind ?? "";
      for (const b of el.querySelectorAll("[data-kind]")) {
        b.setAttribute("aria-pressed", String(b === k));
      }
      load(true);
    } else if (h.closest("#mp-more")) load(false);
    else if (r && !r.disabled) {
      const id = r.dataset.pm ?? "";
      if (!o.multi) {
        close();
        return o.onPick(id);
      }
      picked.has(id) ? picked.delete(id) : picked.add(id);
      r.setAttribute("aria-pressed", String(picked.has(id)));
      done();
    } else if (h.closest("#mp-done")) {
      close();
      o.onPick([...picked]);
    }
  });
  load(true);
  // Pro (desktop Telegram) types at once; Lite on a phone would get the keyboard over the list
  if (pro) /** @type {HTMLInputElement} */ ($("#mp-q")).focus({ preventScroll: true });
}

/** @param {number} k */
function plural(k) {
  const a = k % 10, b = k % 100;
  return a === 1 && b !== 11
    ? "модель"
    : a >= 2 && a <= 4 && (b < 12 || b > 14)
    ? "модели"
    : "моделей";
}
