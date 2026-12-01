// @ts-check
// Pro «Рынки» (#/markets), Binance Markets on the phone: search, Избранное · Все · Тендеры ·
// Аукцион, provider chips under Все, a model table sortable by name, offers, volume, best % and
// change; a row opens #/trade?m=id, a star keeps the model in localStorage `keyfloor.favs`.
// Rows are pro.js markets() (same reads, both modes); Тендеры / Аукцион are pro-tenders.js tables.
// Refero references: 98f0411f-7f45-4faf-913e-7774f36958f0 (Coinbase futures list + search),
// 0494c950-742d-4a82-b12a-82acd85fcf36 (Coinbase Advanced: search, filters, pairs),
// 3c5ced12-0257-468a-ac82-8fd6c06e5a5c (Family: sort header over a token list),
// a5beaeaa-42fa-4a38-823a-dcfcf908b39b (Family: star a token), 6b10687a-eed8-4737-bf16-c359f72d4751
// (Coinbase: searchable asset list, numbers right-aligned).
//
// CONTRACT GAP (pro-markets): no price history in the state or the market API (pro.js GAP 1–2):
// no 24h change exists, so the change column is the board's 7-day seed series (p2p.js TICK), shown
// only for the models that have one; every other row hides that cell.
import { esc } from "../fmt.js?v=061c0ce";
import { chg, kusd, markets as rowsOf } from "./pro.js?v=061c0ce";
import { lg, logo } from "./p2p.js?v=061c0ce";
import { auction, tenders } from "./pro-tenders.js?v=061c0ce";
import * as picker from "./picker.js?v=061c0ce";

const FAV = "keyfloor.favs";
const TABS = [["fav", "Избранное"], ["all", "Все"], ["tenders", "Тендеры"], ["auction", "Аукцион"]];
/** @typedef {import("./pro.js?v=061c0ce").Market} Market */
/** Sort keys: [header label, value of a row (null = no value, always last)].
 * @type {Record<string, [string, (r: Market) => number|string|null]>} */
const COLS = {
  name: ["Модель", (r) => r.label],
  offers: ["Предл.", (r) => r.offers],
  vol: ["Объём", (r) => r.volume],
  best: ["Лучшая", (r) => r.best],
  chg: ["7 дн", (r) => r.best === null ? null : r.c7],
};
const coll = new Intl.Collator("ru");
const STAR =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/></svg>';
const LOUPE =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/></svg>';

// screen state lives across re-renders (a write elsewhere redraws the route)
let tab = "all", q = "", prov = "", sort = { k: "", dir: 1 };

/** @returns {string[]} */
function favs() {
  try {
    const v = JSON.parse(localStorage.getItem(FAV) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return []; // ponytail: blocked or broken storage = no favourites, never a crash
  }
}
/** @param {string[]} v */
function saveFavs(v) {
  try {
    localStorage.setItem(FAV, JSON.stringify(v));
  } catch { /* private mode: the star lasts this page only */ }
}

/** The rows this tab, search and chip show, in the picked order. @param {Market[]} all */
function pickRows(all) {
  const f = favs(), n = q.trim().toLowerCase();
  let rows = all.filter((r) =>
    (tab !== "fav" || f.includes(r.id)) && (tab !== "all" || !prov || r.provider === prov) &&
    (!n || `${r.label} ${r.id} ${r.provider}`.toLowerCase().includes(n))
  );
  if (sort.k) {
    const val = COLS[sort.k][1];
    rows = [...rows].sort((a, b) => {
      const x = val(a), y = val(b);
      if (x === null || y === null) return (x === null ? 1 : 0) - (y === null ? 1 : 0);
      const d = typeof x === "string" ? coll.compare(x, String(y)) : x - Number(y);
      return d * sort.dir;
    });
  }
  return rows;
}

/** A sortable header button. @param {string} k */
const sortBtn = (k) => {
  const on = sort.k === k, dir = sort.dir > 0 ? "asc" : "desc";
  return `<button type="button" data-sort="${k}"${on ? ` data-dir="${dir}" class="on"` : ""}>${
    COLS[k][0]
  }${on ? (sort.dir > 0 ? " ↑" : " ↓") : ""}</button>`;
};
const ariaSort = (/** @type {string[]} */ ks) =>
  ks.includes(sort.k) ? ` aria-sort="${sort.dir > 0 ? "ascending" : "descending"}"` : "";

/** @param {Market} r @param {boolean} fav @param {boolean} hasChg */
function row(r, fav, hasChg) {
  const c = COLS.chg[1](r);
  return `<div class="pm-r${r.best === null ? " mu" : ""}" role="row" data-m="${esc(r.id)}">
    <span class="pm-nm" role="cell"><button type="button" class="pm-st${
    fav ? " on" : ""
  }" data-fav aria-pressed="${fav}" aria-label="${
    fav ? "Убрать из избранного" : "В избранное"
  }">${STAR}</button>${lg(logo(r.id))}<span><a href="#/trade?m=${
    encodeURIComponent(r.id)
  }" data-k="name" data-v="${esc(r.label)}"><b>${
    esc(r.label)
  }</b></a><small class="num nw" data-k="offers" data-v="${r.offers}">${
    r.offers ? `${r.offers} предл.` : "нет предложений"
  }</small></span></span>
    <span class="pm-c num nw" role="cell" data-k="vol" data-v="${r.volume}">${
    r.volume ? kusd(r.volume) : "—"
  }</span>
    <span class="pm-c pm-b num nw" role="cell" data-k="best"${
    r.best === null ? "" : ` data-v="${r.best}"`
  }>${r.best === null ? "—" : r.best.toFixed(1) + "%"}</span>
    ${
    hasChg
      ? `<span class="pm-c" role="cell">${
        c === null ? "" : `<span data-k="chg" data-v="${c}">${chg(Number(c))}</span>`
      }</span>`
      : ""
  }
  </div>`;
}

/** The model table (Избранное / Все). @param {HTMLElement} box @param {any} s */
function table(box, s) {
  const all = rowsOf(s).filter((r) => picker.isMarket(r.id)); // the catalogue is behind «Все N моделей»
  const hasChg = all.some((r) => COLS.chg[1](r) !== null);
  if (!hasChg && sort.k === "chg") sort = { k: "", dir: 1 };
  const rows = pickRows(all), f = favs();
  const provs = [
    ...new Set(
      s.models.filter((/** @type {any} */ m) => picker.isMarket(m.id)).map((/** @type {any} */ m) =>
        m.provider
      ),
    ),
  ]; // catalogue order
  const empty = tab === "fav" && !all.some((r) => f.includes(r.id));
  box.innerHTML = `${
    tab === "all"
      ? `<div class="pm-prov" id="pm-prov" role="group" aria-label="Провайдер">${
        ["", ...provs].map((p) =>
          `<button type="button" class="chip${prov === p ? " on" : ""}" data-prov="${
            esc(p)
          }" aria-pressed="${prov === p}">${esc(p || "Все")}</button>`
        ).join("")
      }</div><button type="button" class="lk pm-all" id="pm-all"><span>Все <span id="pm-n">${
        picker.countText(s)
      }</span> моделей</span></button>`
      : ""
  }
    <div class="pm-tb${hasChg ? "" : " nc"}" id="pm-list" role="table" aria-label="Модели">
      <div class="pm-h" id="pm-head" role="row"${
    rows.length ? "" : " hidden"
  }><span role="columnheader"${ariaSort(["name", "offers"])}>${sortBtn("name")}<i>/</i>${
    sortBtn("offers")
  }</span><span role="columnheader"${ariaSort(["vol"])}>${
    sortBtn("vol")
  }</span><span role="columnheader"${ariaSort(["best"])}>${sortBtn("best")}</span>${
    hasChg ? `<span role="columnheader"${ariaSort(["chg"])}>${sortBtn("chg")}</span>` : ""
  }</div>
      ${rows.map((r) => row(r, f.includes(r.id), hasChg)).join("")}
    </div>
    ${
    empty
      ? '<p class="pr-none pm-pad" id="pm-empty">Отметьте модель звёздочкой, и она будет здесь. <a class="lk" href="#/markets" data-tab="all">Все модели</a></p>'
      : rows.length
      ? ""
      : `<p class="pr-none pm-pad" id="pm-none">Ничего не найдено${
        q.trim() ? ` по «${esc(q.trim())}»` : ""
      }</p>`
  }
    <p class="pr-foot">% от официального прайса: 64% значит $0.64 за каждый $1 использования.</p>`;
  if (tab === "all") {
    picker.total(s).then((n) => {
      const el = box.querySelector("#pm-n");
      if (el) el.textContent = String(n);
    }).catch(() => {}); // the count stays as drawn
  }
}

/** @param {HTMLElement} view @param {any} s */
export function markets(view, s) {
  // the tab lives in the hash (#/markets?t=tenders); plain #/markets is «Все»
  const t = new URLSearchParams(location.hash.split("?")[1] ?? "").get("t") ?? "";
  tab = TABS.some(([k]) => k === t) ? t : "all";
  const model = tab === "fav" || tab === "all";
  view.innerHTML = `${
    model
      ? `<label class="pm-q">${LOUPE}<input id="pm-q" type="search" placeholder="Модель или провайдер" autocomplete="off" aria-label="Поиск модели" value="${
        esc(q)
      }"></label>`
      : ""
  }
    <div class="pr-tabs pm-tabs" role="tablist" id="pm-tabs">${
    TABS.map(([k, l]) =>
      `<button type="button" role="tab" data-tab="${k}" aria-selected="${tab === k}"${
        tab === k ? ' class="on"' : ""
      }>${l}</button>`
    ).join("")
  }</div>
    <div id="pm-body"></div>`;
  const body = /** @type {HTMLElement} */ (view.querySelector("#pm-body"));
  if (tab === "tenders") tenders(body, s);
  else if (tab === "auction") auction(body, s);
  else table(body, s);

  view.oninput = (e) => {
    const t = /** @type {HTMLInputElement} */ (e.target);
    if (t.id !== "pm-q") return;
    q = t.value;
    table(body, s); // only the table: the field keeps focus and caret
  };
  view.onclick = (e) => {
    const t = /** @type {HTMLElement} */ (e.target);
    const el = /** @type {HTMLElement|null} */ (t.closest(
      "[data-tab], [data-prov], [data-sort], [data-fav], #pm-all, .pm-r[data-m]",
    ));
    if (!el || !view.contains(el)) return;
    const d = el.dataset;
    if (el.id === "pm-all") {
      picker.open(s, {
        title: "Все модели",
        onPick: (id) => {
          location.hash = "#/trade?m=" + encodeURIComponent(String(id));
        },
      });
    } else if (d.tab !== undefined) {
      e.preventDefault();
      history.replaceState(null, "", d.tab === "all" ? "#/markets" : `#/markets?t=${d.tab}`);
      markets(view, s);
    } else if (d.prov !== undefined) {
      prov = d.prov;
      table(body, s);
    } else if (d.sort) {
      sort = sort.k === d.sort
        ? { k: d.sort, dir: -sort.dir }
        : { k: d.sort, dir: d.sort === "name" ? 1 : -1 };
      table(body, s);
    } else if (d.fav !== undefined) {
      const m = /** @type {HTMLElement} */ (el.closest("[data-m]")).dataset.m ?? "";
      const f = favs();
      saveFavs(f.includes(m) ? f.filter((x) => x !== m) : [...f, m]);
      table(body, s);
    } else if (d.m) {
      e.preventDefault(); // the name link and the rest of the row go to the same place
      location.hash = `#/trade?m=${encodeURIComponent(d.m)}`;
    }
  };
}
