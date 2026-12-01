// @ts-check
// App shell: hash router (every route pre-registered as [module, export], lazy import()),
// header, the view's tab bar on roots (nav.js), «Назад» on pushed screens, banners, test sheet, window.__kf.
import * as store from "./store.js?v=4beb2db";
import { check, sum } from "./ledger.js?v=4beb2db";
import { bindSim, PERSON, renderSim } from "./sim.js?v=4beb2db";
import { esc } from "./fmt.js?v=4beb2db";
import * as tg from "./tg.js?v=4beb2db";
import * as api from "./api.js?v=4beb2db";
import * as nav from "./nav.js?v=4beb2db";

/** Reads every screen gets: header initials, the «Войти как» sheet. */
const BASE = { me: "/me", users: "/users", personas: "/personas" };
/** Главная, both views: balance, counts, top models, the feed. */
const HOME_READS = {
  wallet: "/wallet",
  orders: "/orders",
  sell_ads: "/sell_ads",
  buy_ads: "/buy_ads",
  cabinet: "/cabinet",
  tenders: "/tenders",
  lots: "/lots",
  notifications: "/notifications",
};
/** hash → [screens/<module>.js, export, title, root?, API reads {name: path}?]. A route with no
 * reads is not on the core yet: in API mode it shows «Скоро». ":x" = the hash param x.
 * @type {Record<string, [string, string, string, boolean?, Record<string, string>?]>} */
export const ROUTES = {
  // ---- pro-nav: Главная, Pro Рынки / Торговля (screens/pro-home.js) ----
  "#/home": ["pro-home", "lite", "Главная", true, HOME_READS],
  "#/markets": ["p2p", "p2p", "Рынок", true, {
    sell_ads: "/sell_ads",
    wallet: "/wallet",
    buy_ads: "/buy_ads",
    cabinet: "/cabinet",
    tenders: "/tenders", // Pro Рынки: its Тендеры / Аукцион tabs
    lots: "/lots",
  }],
  "#/trade": ["pro-trade", "trade", "Торговля", true, {
    sell_ads: "/sell_ads",
    buy_ads: "/buy_ads",
    wallet: "/wallet",
    orders: "/orders",
    cabinet: "/cabinet",
  }],
  "#/p2p": ["p2p", "p2p", "П2П", true, {
    sell_ads: "/sell_ads",
    wallet: "/wallet",
    buy_ads: "/buy_ads", // slice 5: the «Продать» side
    cabinet: "/cabinet",
  }],
  "#/tenders": ["tenders", "tenders", "Тендеры", true, { tenders: "/tenders" }], // slice 6
  "#/auction": ["auction", "auction", "Аукцион", true, { lots: "/lots" }], // slice 6
  "#/profile": ["profile", "profile", "Профиль", true, {
    wallet: "/wallet",
    orders: "/orders",
    sell_ads: "/sell_ads",
    tenders: "/tenders",
    notifications: "/notifications",
  }],
  // + cabinet, keys, tenders, lots, disputes: the Pro hubs' tabs (Продавец, Ставки, Споры, …)
  "#/wallet": ["wallet", "wallet", "Кошелёк", false, {
    wallet: "/wallet",
    history: "/history",
    orders: "/orders",
    withdrawals: "/withdrawals",
    cabinet: "/cabinet",
    keys: "/keys",
  }],
  "#/orders": ["p2p", "orders", "Мои заказы", false, {
    orders: "/orders",
    buy_ads: "/buy_ads",
    wallet: "/wallet",
    cabinet: "/cabinet",
    tenders: "/tenders",
    lots: "/lots",
    disputes: "/disputes?status=all",
  }],
  "#/buy": ["p2p", "buy", "Покупка", false, {
    sell_ads: "/sell_ads",
    wallet: "/wallet",
    order: "/orders/:paid",
  }],
  "#/order": ["p2p", "order", "Заказ", false, {
    order: "/orders/:id",
    disputes: "/disputes?status=all", // slice 4: the «Спор» row
  }],
  // ---- slice 5: buy ads ----
  "#/buyads": ["buyads", "buyads", "Объявления на покупку", false, {
    buy_ads: "/buy_ads",
    wallet: "/wallet",
    orders: "/orders",
  }],
  "#/sell": ["buyads", "sellTo", "Продать", false, { buy_ads: "/buy_ads", cabinet: "/cabinet" }],
  "#/buyad-new": ["buyads", "post", "Объявление на покупку", false, {
    wallet: "/wallet",
    sell_ads: "/sell_ads",
    buy_ads: "/buy_ads", // the model picker
  }],
  // ---- end slice 5 ----
  "#/my-ads": ["seller", "myAds", "Мои объявления", false, {
    cabinet: "/cabinet",
    sell_ads: "/sell_ads", // the model picker
    buy_ads: "/buy_ads",
  }],
  "#/seller": ["seller", "cabinet", "Кабинет продавца", false, {
    cabinet: "/cabinet",
    keys: "/keys",
    withdrawals: "/withdrawals",
    sell_ads: "/sell_ads", // the model picker
    buy_ads: "/buy_ads",
  }],
  // ---- slice 6: tenders (auction routes below) ----
  "#/my-tenders": ["tenders", "mine", "Мои тендеры и ставки", false, { tenders: "/tenders" }],
  "#/tender": ["tenders", "detail", "Тендер", false, {
    tenders: "/tenders",
    orders: "/orders",
    keys: "/keys",
  }],
  "#/tender/new": ["tenders", "create", "Новый тендер", false, {
    wallet: "/wallet",
    sell_ads: "/sell_ads", // the model picker shows each model's offers
    buy_ads: "/buy_ads",
  }],
  "#/tender/bid": ["tenders", "bid", "Ставка", false, {
    tenders: "/tenders",
    keys: "/keys",
    cabinet: "/cabinet",
  }],
  "#/company": ["profile", "company", "Компания"],
  "#/badges": ["profile", "badges", "Бейджи"],
  "#/check": ["seller", "checkKey", "Проверить ключ", false, {}],
  "#/notifications": ["profile", "notifications", "Уведомления", false, {
    notifications: "/notifications",
  }],
  "#/settings": ["profile", "settings", "Настройки", false, {}], // the view: store.litePro
  // ---- Pro view (#/p2p draws PRO_HOME when the view is Pro) ----
  "#/market": ["pro", "market", "Рынок", false, {
    sell_ads: "/sell_ads",
    buy_ads: "/buy_ads",
    wallet: "/wallet",
  }],
  "#/support": ["profile", "support", "Поддержка"],
  "#/chat": ["chat", "chat", "Чат", false, {
    order: "/orders/:order",
    chat: "/orders/:order/chat",
    disputes: "/disputes",
  }],
  "#/admin": ["admin-settings", "adminSettings", "Настройки площадки"],
  "#/admin/ops": ["admin-ops", "adminOps", "Операции"],
  // ---- slice 6: auction ----
  "#/lot": ["auction", "lot", "Лот", false, { lots: "/lots", wallet: "/wallet" }],
  "#/lot-new": ["auction", "create", "Выставить лот", false, {
    keys: "/keys",
    cabinet: "/cabinet",
    sell_ads: "/sell_ads", // the model picker
    buy_ads: "/buy_ads",
  }],
};
const DEFAULT = "#/home";
/** Routes the Pro view draws its own way, on the same reads: [module, export].
 * @type {Record<string, [string, string]>} */
const PRO = {
  "#/home": ["pro-home", "home"],
  "#/markets": ["pro-markets", "markets"],
  "#/wallet": ["pro-hubs", "wallet"],
  "#/seller": ["pro-wallet", "seller"],
  "#/orders": ["pro-hubs", "orders"],
  "#/order": ["pro-orders", "order"],
  "#/buyads": ["pro-orders", "buyads"],
  "#/my-ads": ["pro-orders", "myAds"],
  "#/tenders": ["pro-tenders", "tenders"],
  "#/tender": ["pro-tenders", "tender"],
  "#/auction": ["pro-tenders", "auction"],
  "#/lot": ["pro-tenders", "lot"],
};
/** One line under «Скоро» so a stub still says what will live there. @type {Record<string, string>} */
const STUB_HINT = { "#/p2p": "Купить и продать доступ к моделям по ключу." };

const svg = (/** @type {string} */ d, w = 22) =>
  `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

/** @type {Record<string, Promise<any>>} */
const mods = {};
// a failed import (offline, or a stale module from the last deploy) is not kept: the next visit retries
const load = (/** @type {string} */ m) =>
  mods[m] ??= import(`./screens/${m}.js?v=4beb2db`).catch((e) => {
    delete mods[m];
    throw e;
  });

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));

/** Initials for the header: the person group shows КО as buyer, KT as shop. @param {any} s */
function initials(s) {
  if (s.persona === "admin_ops") return "AD";
  return s.users.find((/** @type {any} */ u) => u.user_id === s.persona)?.avatar ?? "—";
}

/** Header avatar: in Telegram the person group wears the Telegram user's initials (and photo); purely
 * cosmetic, the persona's data is unchanged. Other personas keep theirs. @param {any} s */
function face(s) {
  const t = tg.user();
  if (!t?.first_name || !PERSON.ids.includes(s.persona)) return esc(initials(s));
  const ini = (t.first_name[0] + (t.last_name?.[0] ?? "")).toUpperCase();
  const ph = /^https:\/\//.test(t.photo_url ?? "")
    ? `<img src="${esc(t.photo_url)}" alt="" onerror="this.remove()">`
    : "";
  return `${esc(ini)}${ph}`;
}

/** Route key of a hash; "?…" carries screen params (#/order?id=KP-24117). @param {string} h */
const routeOf = (h) => ROUTES[h.split("?")[0]] ? h.split("?")[0] : DEFAULT;

function back() {
  if (history.length > 1) history.back();
  else location.hash = "#/profile";
}

let token = 0;
/** @type {any} */
const kf = {
  ready: false,
  route: "",
  mode: "local",
  state: () => store.get(),
  sum: () => sum(store.get()),
  check: () => check(store.get()),
  reset: () => store.reset(),
  litePro: () => store.litePro(),
  commit: (/** @type {(s:any)=>any} */ fn) => store.commit(fn),
  notify: store.notify,
};
/** @type {any} */ (globalThis).__kf = kf;

/** Pro has one buy screen and one markets list: old hashes move to them (query kept). @param {string} h */
function proRedirect(h) {
  const [r, q] = h.split("?");
  const to = r === "#/p2p" ? "#/markets" : r === "#/market" ? "#/trade" : "";
  return to && to + (q ? `?${q}` : "");
}

/** Draw the route. Whatever throws in it (a screen bug, a module that did not load) ends in a card
 * with «Обновить» and a console error, never a blank body under the header.
 * @returns {Promise<void>} */
function render() {
  const p = draw();
  const my = token; // draw() takes its token before its first await
  return p.catch((/** @type {unknown} */ e) => {
    console.error(e);
    if (my !== token) return; // a newer render owns the view
    const v = $("view");
    v.innerHTML =
      `<div class="stub" id="view-err"><b>Экран не загрузился</b><p>Обновите приложение.</p><button class="btn" type="button" data-reload>Обновить</button></div>`;
    v.oninput = v.onchange = null;
    v.onclick = (ev) => {
      if (/** @type {HTMLElement} */ (ev.target).closest("[data-reload]")) location.reload();
    };
    kf.route = ""; // the next render of this route clears the card
  });
}

/** @returns {Promise<void>} */
async function draw() {
  const lp = tg.view(store.litePro());
  const to = lp === "pro" && proRedirect(location.hash);
  if (to) history.replaceState(null, "", to);
  const hash = routeOf(location.hash);
  const [m0, e0, title, r0, reads] = ROUTES[hash];
  // wallet forms (#/wallet?m=…) are pushed screens in both views: «Назад», no tab bar
  const form = hash === "#/wallet" && /[?&]m=/.test(location.hash);
  const root = (r0 || !!nav.tabOf(lp, hash)) && !form;
  const [mod, exp] = lp === "pro" && PRO[hash] ? PRO[hash] : [m0, e0];
  const my = ++token;
  if (kf.route !== hash || kf.view !== lp) {
    // drop the old screen while the module loads; #view outlives screens, so its handlers too
    // (#/orders' onclick would redraw «Мои заказы» over a Тендеры tab tap)
    const v = $("view");
    v.replaceChildren();
    v.onclick = v.oninput = v.onchange = null;
  }
  const later = api.mode === "api" && !reads;
  /** @type {any} */
  let s;
  try {
    s = await api.snapshot({ ...BASE, ...(later ? {} : reads) });
  } catch (e) {
    if (my !== token) return;
    $("view").innerHTML = `<div class="stub"><b>${esc(title)}</b><p>${
      esc(/** @type {Error} */ (e).message)
    }</p></div>`;
    kf.route = hash;
    return;
  }
  if (my !== token) return;
  // the model pickers' first paint knows the «Все N моделей» count and the market models' kinds;
  // a deep link to a catalog id ("provider/model") is looked up so its screen can show it
  const pk = ["p2p", "pro-markets", "pro-trade"].includes(mod) ? await load("picker") : null;
  await pk?.prime(s);
  const dm = new URLSearchParams(location.hash.split("?")[1] ?? "").get("m") ?? "";
  if (pk && hash === "#/trade" && dm.includes("/")) await pk.resolve(dm);
  if (my !== token) return;
  if (lp === "lite" && (hash === "#/trade" || hash === "#/market")) {
    // Lite has no order book: #/trade?m=X (old #/market?m=X) is its buy flow (#/p2p) on that model
    const m = dm;
    const prov = s.models.find((/** @type {any} */ x) => x.id === m)?.provider ?? "";
    (await load("p2p"))?.preset("buy", prov ?? "", pk?.modelRow(s, m) ? m : "");
    history.replaceState(null, "", "#/p2p");
    return render();
  }
  document.documentElement.toggleAttribute("data-admin", hash.startsWith("#/admin"));
  // Lite's forms drawn inside Pro (wallet ?m=…, my-ads, buyads) take Pro density from this
  document.documentElement.toggleAttribute("data-pro", lp === "pro");
  renderSim($("sim"), s);

  const u = s.users.find((/** @type {any} */ x) => x.user_id === s.persona);
  const ban = $("banner");
  const lines = [];
  if (u?.banned) {
    lines.push(u.ban_reason ? `Аккаунт заблокирован: ${u.ban_reason}` : "Аккаунт заблокирован");
  }
  if (!s.settings.market_open) lines.push("Рынок закрыт: новые сделки временно не создаются");
  ban.textContent = lines.join(" · ");
  ban.hidden = !lines.length;

  // «Lite · Pro» on every root header, both views (.seg, Dir-A); the choice persists in LP_KEY
  const seg = `<span class="seg ah-lp" role="radiogroup" aria-label="Вид">${
    ["lite", "pro"].map((k) =>
      `<button type="button" role="radio" data-lp="${k}" aria-checked="${lp === k}"${
        lp === k ? ' class="on"' : ""
      }>${k === "pro" ? "Pro" : "Lite"}</button>`
    ).join("")
  }</span>`;
  // Профиль lives on the avatar (no tab), both views
  const me = `<a class="me" href="#/profile" aria-label="Профиль"${
    hash === "#/profile" ? ' aria-current="page"' : ""
  }>${face(s)}</a>`;
  // a tab root's header reads as its lit tab, both views (Рынок, not «П2П»; Сделки, not «Мои заказы»)
  const rootTitle = nav.tabOf(lp, hash)?.[1] ?? title;
  $("ah").innerHTML = root
    ? `<img src="./assets/brand/keyfloor-3-option-a.svg" alt="KeyFloor" height="22"><span class="ah-t">${
      esc(rootTitle)
    }</span><span class="sp"></span>${seg}${me}`
    : `<a class="back" href="#" data-back>${
      svg('<path d="m15 6-6 6 6 6"/>', 20)
    }Назад</a><span class="ttl">${esc(title)}</span><span class="sp"></span>${me}`;
  const tb = $("tb");
  tb.hidden = !root;
  tb.innerHTML = nav.bar(lp, hash, svg);
  const mk = $("mk");
  mk.innerHTML = nav.strip(lp, hash);
  mk.hidden = !mk.innerHTML;
  document.body.classList.toggle("pushed", !root);
  tg.backButton(!nav.tabOf(lp, hash) || form, back); // Telegram's own «Назад»: off on tab roots only

  const view = $("view");
  const m = await load(mod);
  if (my !== token) return;
  const fn = m?.[exp];
  if (lp === "lite" && nav.PRO_ONLY.includes(hash)) {
    // no silent redirect: say where it lives; the button opens this same hash in Pro
    view.innerHTML = `<div class="stub" id="pro-only"><b>Это есть в Pro</b><p>«${
      esc(title)
    }» — в режиме Pro. В Lite только покупка, продажа, сделки и кошелёк.</p><button class="btn" type="button" data-to-pro>Открыть в Pro</button></div>`;
  } else if (later && hash.startsWith("#/admin")) {
    view.innerHTML = `<div class="stub"><b>${
      esc(title)
    }</b><p>Админка площадки живёт в ядре.</p><a class="btn" href="/admin/market">Открыть админку</a></div>`;
  } else if (typeof fn === "function" && !later) {
    // render: re-read the route after a write (API mode has no store.commit to trigger it)
    fn(view, s, { commit: store.commit, call: api.call, render, back, banned: !!u?.banned });
  } else {
    view.innerHTML = `<div class="stub"><b>${esc(title)}</b><p>Скоро.</p>${
      STUB_HINT[hash] ? `<p>${esc(STUB_HINT[hash])}</p>` : ""
    }</div>`;
  }
  kf.route = hash;
  kf.view = lp;
}

async function main() {
  await tg.load(); // before the hash is rewritten: the SDK reads its launch params from it
  const reseeded = store.init(localStorage);
  kf.mode = await api.boot();
  if (reseeded) {
    const n = $("notice");
    n.textContent = store.RESEED_NOTICE;
    n.hidden = false;
  }
  // a failed save is loud: the bar says the changes will not survive a reload
  const onSave = () => {
    const n = $("notice");
    if (!store.saveFailed()) {
      if (n.textContent === store.SAVE_NOTICE) n.hidden = true;
      return;
    }
    n.textContent = store.SAVE_NOTICE;
    n.hidden = false;
  };
  store.subscribe(onSave);
  onSave();
  bindSim($("sim"), (id) => api.login(id).then(render, (e) => alert(e.message)));
  $("ah").addEventListener("click", (e) => {
    const t = /** @type {HTMLElement} */ (e.target);
    if (t.closest("[data-back]")) {
      e.preventDefault();
      back();
    }
    const b = /** @type {HTMLElement|null} */ (t.closest("[data-lp]"));
    if (b && b.dataset.lp && b.dataset.lp !== kf.view) store.setLitePro(b.dataset.lp);
  });
  if (routeOf(location.hash) !== location.hash.split("?")[0]) {
    history.replaceState(null, "", DEFAULT);
  }
  // «Открыть в Pro» (Lite's Pro-only card, П2П's no-sellers row): Pro on that hash (or this one)
  $("view").addEventListener("click", (e) => {
    const a = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (e.target).closest(
      "[data-to-pro]",
    ));
    if (!a) return;
    e.preventDefault();
    const h = a.getAttribute("href");
    if (h && h !== location.hash) location.hash = h;
    store.setLitePro("pro");
  });
  store.subscribe(() => render());
  addEventListener("hashchange", () => {
    if (routeOf(location.hash) !== location.hash.split("?")[0]) {
      history.replaceState(null, "", DEFAULT);
    }
    scrollTo(0, 0);
    render();
  });
  tg.ready();
  await render();
}

// ready either way: a failed boot shows why instead of hanging the e2e wait for 30 s
main().catch((e) => {
  $("view").innerHTML = `<div class="stub"><b>Приложение не запустилось</b><p>${
    esc(/** @type {Error} */ (e)?.message ?? String(e))
  }</p></div>`;
}).finally(() => (kf.ready = true));
