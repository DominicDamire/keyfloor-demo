// @ts-check
// Профиль root, «Компания» (AC 55) and the «Уведомления» feed (stands in for the bot).
import { esc, money, shortDateTime } from "../fmt.js?v=061c0ce";
import { PERSON } from "../sim.js?v=061c0ce";
import { sellerOf } from "../rules/seller.js?v=061c0ce";
import { isMerchant, isNewSeller } from "../rules/core.js?v=061c0ce";
import { markRead } from "../api.js?v=061c0ce";
import { view as liteProView } from "../tg.js?v=061c0ce";
import { litePro, setLitePro } from "../store.js?v=061c0ce";

const chev =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
const ic = (/** @type {string} */ d) =>
  `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

/** [href, label, icon path] — the 11 Профиль rows in ticket order. */
/** 08a: admin_ops opens the admin screens from Профиль. */
const ADMIN_ROW = [
  "#/admin",
  "Админка",
  '<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="9" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="8" cy="18" r="2"/>',
];
const MENU = [
  [
    "#/orders",
    "Мои заказы",
    '<rect x="4.5" y="3" width="15" height="18" rx="3"/><path d="M8.5 8h7M8.5 12h7M8.5 16h4"/>',
  ],
  [
    "#/my-ads",
    "Мои объявления",
    '<path d="M4 10v4h3l7 4.5v-13L7 10z"/><path d="M17.5 9a4 4 0 0 1 0 6"/>',
  ],
  [
    "#/seller",
    "Кабинет продавца",
    '<path d="M4 9.5h16L18.5 4h-13zM5.5 9.5V20h13V9.5M10 20v-5h4v5"/>',
  ],
  [
    "#/my-tenders",
    "Мои тендеры и ставки",
    // Lucide file-text (ISC licence), lucide-static@0.460.0
    '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
  ],
];
/** Option C (30.11): the test controls live only here; [data-sim] opens the sheet (sim.js). */
const SIM_ROW = ["#", "Время и события", '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'];
const MENU2 = [
  [
    "#/company",
    "Компания",
    '<path d="M4 20V6l8-3v17M12 9h8v11M7 8h2M7 12h2M7 16h2M15 13h2M15 17h2"/>',
  ],
  [
    "#/badges",
    "Бейджи",
    '<circle cx="12" cy="9" r="5"/><path d="m9 13.5-1.5 7 4.5-2.5 4.5 2.5-1.5-7"/>',
  ],
  ["#/check", "Проверить ключ", '<circle cx="8" cy="15" r="4"/><path d="m11 12 8-8M16 7l2 2"/>'],
  [
    "#/notifications",
    "Уведомления",
    '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5h4"/>',
  ],
  [
    "#/settings",
    "Настройки",
    '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/>',
  ],
  ["#/support", "Поддержка", '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9.5h8M8 12.5h5"/>'],
];

/** User ids the current persona sees: the person group shares Кошелёк and notifications. @param {any} s */
export const myIds = (s) => PERSON.ids.includes(s.persona) ? PERSON.ids : [s.persona];

/** @param {any} s @param {number|string} id */
const userOf = (s, id) => s.users.find((/** @type {any} */ u) => u.user_id === id);

/** true when the view is Pro (main.js sets data-pro on <html> before a screen draws). */
const pro = () => document.documentElement.hasAttribute("data-pro");

/** @param {HTMLElement} view @param {any} s */
export function profile(view, s) {
  const admin = s.persona === "admin_ops";
  const u = admin ? null : userOf(s, s.persona);
  const name = admin ? "admin_ops" : s.persona === 1 ? PERSON.name : u.shop_name || u.username;
  const sub = admin
    ? "Администратор площадки"
    : s.persona === 1
    ? "@k_orlov · покупатель и продавец"
    : s.persona === 2
    ? `@kirill_tokens · магазин · ${PERSON.name}`
    : u.is_seller
    ? `@${u.username} · продавец`
    : `@${u.username} · покупатель`;
  const avatar = admin ? "AD" : u.avatar;
  const bg = admin || s.persona === 1 ? "var(--act)" : u.avatar_bg;
  const fg = admin || s.persona === 1 ? "var(--ac)" : "var(--ink)";
  const company = u?.is_company && u.company_name ? u.company_name : "";
  const n = s.unread; // GET /notifications: the feed's own unread count
  const sum = summaries(s);
  const row = (/** @type {string[]} */ [h, l, d]) =>
    `<a class="li" href="${h}"${h === "#" ? ' id="pf-sim" role="button" data-sim' : ""}><span>${
      ic(d)
    }</span><b>${l}</b>${
      h === "#/notifications"
        ? `<small><span id="pf-unread" class="unread num"${n ? "" : " hidden"}>${n}</span></small>`
        : `<small>${esc(sum[h] ?? "")}</small>`
    }${chev}</a>`;

  view.innerHTML = `
    <div class="pf-top">
      <span class="av" style="width:46px;height:46px;font-size:16px;background:${bg};color:${fg};box-shadow:0 0 0 2px #fff,0 0 0 3px var(--ln2)">${
    esc(avatar)
  }</span>
      <div class="pf-id">
        <div id="pf-name" class="disp nw">${esc(name)}</div>
        <div class="nw pf-sub">${esc(sub)}</div>
        <div id="pf-company" class="nw pf-sub"${company ? "" : " hidden"}>${esc(company)}</div>
      </div>
    </div>
    <nav id="pf-menu" class="pf-menu">${
    admin ? `<div class="pf-grp">${row(ADMIN_ROW)}</div>` : walletBlock(s)
  }
      <div class="pf-grp">${
    // Lite is core only: tenders live in Pro
    MENU.filter((x) => x[0] !== "#/my-tenders" || pro()).map(row).join("")}</div>
      <div class="pf-grp">${
    // core API: the row opens «Войти как» only (clock and reset are the core admin's)
    [s.mode === "api" ? [SIM_ROW[0], "Войти как", SIM_ROW[2]] : SIM_ROW, ...MENU2].map(row)
      .join("")}</div>
    </nav>`;
}

/** Кошелёк · доступно: the same balances Кошелёк shows (rules/wallet.js). @param {any} s */
function walletBlock(s) {
  const b = s.wallet;
  const [int, cents] = money(b.available).split(".");
  const stat = (/** @type {string} */ l, /** @type {number} */ v) =>
    `<div><span class="hm">${l}</span><strong class="num nw">${money(v)}</strong></div>`;
  return `<a class="li pf-wal" href="#/wallet">
      <div class="pf-wh"><b>Кошелёк</b><span class="pf-wl">&nbsp;· доступно</span><span class="pf-op">Открыть${chev}</span></div>
      <div class="amt disp num nw">${int}<span class="c">.${cents}</span></div>
      <div class="hs">${stat("В сделках", b.deals)}${stat("Выводится", b.withdrawing)}${
    stat("Всего", b.total)
  }</div>
    </a>`;
}

/** 1 покупка / 2 покупки / 5 покупок. @param {number} n @param {[string,string,string]} w */
const plural = (n, w) =>
  `${n} ${
    w[
      n % 10 === 1 && n % 100 !== 11
        ? 0
        : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20)
        ? 1
        : 2
    ]
  }`;
/** Join the non-empty parts; "" when there is nothing to say. @param {string[]} p */
const parts = (p) => p.filter(Boolean).join(" · ");

/** Right-side row summaries, all from state; a row with no data stays empty. @param {any} s */
function summaries(s) {
  const ids = myIds(s);
  const sel = userOf(s, sellerOf(s));
  const seller = sel?.is_seller ? sel : null;
  const live = s.orders.filter((/** @type {any} */ o) => o.status === "active");
  const buys = live.filter((/** @type {any} */ o) => ids.includes(o.buyer_id)).length;
  const sales = live.filter((/** @type {any} */ o) => ids.includes(o.seller_id)).length;
  const ads = seller
    ? s.sell_ads.filter((/** @type {any} */ a) => a.user_id === seller.user_id)
    : [];
  const on = ads.filter((/** @type {any} */ a) => a.on).length;
  const tn = s.tenders.filter((/** @type {any} */ t) => ids.includes(t.user_id)).length;
  const bids = s.tenders.flatMap((/** @type {any} */ t) => t.bids)
    .filter((/** @type {any} */ b) => ids.includes(b.user_id)).length;
  const u = s.persona === "admin_ops" ? null : userOf(s, s.persona);
  return /** @type {Record<string,string>} */ ({
    "#/orders": parts([
      buys ? plural(buys, ["покупка", "покупки", "покупок"]) : "",
      sales ? plural(sales, ["продажа", "продажи", "продаж"]) : "",
    ]) || "пока нет",
    "#/my-ads": seller
      ? parts([on ? `${on} вкл` : "", ads.length - on ? `${ads.length - on} выкл` : ""]) ||
        "пока нет"
      : "",
    "#/seller": seller ? seller.shop_name || seller.username : "",
    "#/my-tenders": parts([
      tn ? plural(tn, ["тендер", "тендера", "тендеров"]) : "",
      bids ? plural(bids, ["ставка", "ставки", "ставок"]) : "",
    ]) || "пока нет",
    "#/company": u ? (u.is_company && u.company_name ? "вкл" : "выкл") : "",
    "#/badges": seller ? badges(s, seller) : "",
    "#/check": "паспорт pz_",
    "#/settings": lpWord(litePro()),
    "#/support": "чат с командой",
    // live sim clock, «29 ноя 15:45»; on the core the row is «Войти как» and the clock is the admin's
    "#": s.mode === "api" ? "" : shortDateTime(s.now).replace(",", ""),
  });
}

/** «Авто · Lite» / «Pro». The view is a device setting (store LP_KEY), the same in both modes.
 * @param {string} lp */
const lpWord = (lp) =>
  lp === "lite" || lp === "pro"
    ? (lp === "pro" ? "Pro" : "Lite")
    : `Авто · ${liteProView(lp) === "pro" ? "Pro" : "Lite"}`;

/** «Настройки»: the Lite · Pro view (язык, уведомления, 2FA come later). @param {HTMLElement} view */
export function settings(view) {
  // an unknown stored value draws as auto, so Авто is the one checked
  const lp = ["lite", "pro"].includes(litePro()) ? litePro() : "auto";
  view.innerHTML = `<div class="card set-card">
    <div class="set-row"><b>Вид</b><span class="seg set-lp" role="radiogroup" aria-label="Вид">${
    [["auto", "Авто"], ["lite", "Lite"], ["pro", "Pro"]].map(([k, l]) =>
      `<button type="button" role="radio" data-lp="${k}" aria-checked="${lp === k}"${
        lp === k ? ' class="on"' : ""
      }>${l}</button>`
    ).join("")
  }</span></div>
    <p class="set-hint" id="set-now">Сейчас: ${
    lpWord(lp)
  }. Lite — простой вид, Pro — стакан, графики и таблицы. Авто: Pro в Telegram для Mac и ПК, Lite на телефоне.</p>
  </div>`;
  view.onclick = (e) => {
    const b = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (e.target).closest(
      "[data-lp]",
    ));
    if (b?.dataset.lp) setLitePro(b.dataset.lp);
  };
}

/** «Проверенный · Мерчант 2 из 3». @param {any} s @param {any} u */
function badges(s, u) {
  const st = s.settings, x = u.stats;
  // ponytail: same three checks as core isMerchant, counted for the «N из 3» hint
  const met = x && x.deals
    ? [
      x.deals >= st.merchant_min_orders,
      x.uptime_pct != null && x.uptime_pct >= st.merchant_min_uptime_pct,
      x.disputes / x.deals * 100 <= st.merchant_max_dispute_pct,
    ].filter(Boolean).length
    : 0;
  return parts([
    isNewSeller(s, u) ? "" : "Проверенный",
    isMerchant(st, u) ? "Мерчант" : met ? `Мерчант ${met} из 3` : "",
  ]);
}

/** «Компания»: flag + name, 2–80 chars (AC 55). @param {HTMLElement} view @param {any} s @param {any} ctx */
export function company(view, s, ctx) {
  const u = s.persona === "admin_ops" ? null : userOf(s, s.persona);
  if (!u) {
    view.innerHTML = `<div class="stub"><p>У admin_ops нет профиля компании.</p></div>`;
    return;
  }
  view.innerHTML = `
    <div class="card co">
      <label class="co-flag"><input id="co-flag" type="checkbox"${u.is_company ? " checked" : ""}${
    ctx.banned ? " disabled" : ""
  }> Покупаю от имени компании</label>
      <label class="co-l" for="co-name">Название компании</label>
      <input id="co-name" class="inp" maxlength="120" autocomplete="organization" value="${
    esc(u.company_name ?? "")
  }"${u.is_company && !ctx.banned ? "" : " disabled"}>
      <div id="co-msg" class="co-msg" aria-live="polite"></div>
      <p class="co-note">Название видно в ваших объявлениях на покупку, тендерах и в админке.</p>
      <button id="co-save" class="btn l" type="button"${
    ctx.banned ? " disabled" : ""
  }>Сохранить</button>
    </div>`;
  const flag = /** @type {HTMLInputElement} */ (view.querySelector("#co-flag"));
  const inp = /** @type {HTMLInputElement} */ (view.querySelector("#co-name"));
  const msg = /** @type {HTMLElement} */ (view.querySelector("#co-msg"));
  const valid = () => {
    const len = inp.value.trim().length;
    const ok = !flag.checked || (len >= 2 && len <= 80);
    msg.textContent = ok ? "" : "Название от 2 до 80 символов";
    return ok;
  };
  flag.addEventListener("change", () => {
    inp.disabled = !flag.checked;
    if (flag.checked) inp.focus();
    msg.textContent = "";
  });
  inp.addEventListener("input", valid);
  /** @type {HTMLElement} */ (view.querySelector("#co-save")).addEventListener("click", () => {
    if (!valid()) return;
    const on = flag.checked;
    const nm = inp.value.trim();
    ctx.commit((/** @type {any} */ st) => {
      const x = userOf(st, u.user_id);
      x.is_company = on;
      x.company_name = on ? nm : null;
    });
    location.hash = "#/profile";
  });
}

/** One write at a time: a tap while a mark-read is on the wire does nothing. */
let busy = false;

/** «Уведомления»: newest first; a tap marks read and follows href. API mode adds «Прочитать все».
 * @param {HTMLElement} view @param {any} s @param {any} ctx */
export function notifications(view, s, ctx) {
  const list = s.notifications ?? []; // GET /notifications (admin_ops: 403 → none)
  view.innerHTML = list.length
    ? `${
      s.mode === "api" && s.unread
        ? `<div class="h2"><h3>Новых <span class="num" id="nf-n">${s.unread}</span></h3><button type="button" class="lk" id="nf-all">Прочитать все</button></div>`
        : ""
    }<div class="card nf">${
      list.map((/** @type {any} */ n) =>
        `<a href="${esc(n.href ?? "#/profile")}" data-id="${n.id}"${
          n.read ? "" : ' class="new"'
        }><span>${esc(n.text)}</span><small class="num nw">${n.read ? "" : "<em>новое</em> · "}${
          shortDateTime(n.at)
        }</small></a>`
      ).join("")
    }</div>`
    : `<div class="stub"><p>Уведомлений пока нет.</p></div>`;
  view.querySelector(".nf")?.addEventListener("click", async (e) => {
    const a = /** @type {HTMLAnchorElement|null} */ (
      /** @type {HTMLElement} */ (e.target).closest("a[data-id]")
    );
    if (!a) return;
    e.preventDefault();
    if (busy) return;
    busy = true;
    const href = a.getAttribute("href") ?? "#/profile";
    // ponytail: a refused mark-read still follows the link (the dot stays, nothing else is lost)
    await (a.classList.contains("new") ? markRead(Number(a.dataset.id)) : null)?.catch(() => {});
    busy = false;
    location.hash = href;
  });
  view.querySelector("#nf-all")?.addEventListener("click", async (e) => {
    const b = /** @type {HTMLButtonElement} */ (e.currentTarget);
    if (busy) return;
    busy = b.disabled = true;
    try {
      await ctx.call("POST", "/notifications/read", {});
      ctx.render();
    } catch (err) {
      b.textContent = /** @type {Error} */ (err).message;
      b.disabled = false;
    } finally {
      busy = false;
    }
  });
}
