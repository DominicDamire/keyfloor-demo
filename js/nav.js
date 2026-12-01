// @ts-check
// Bottom nav by view. Pro: Главная · Рынок · Торговля · Сделки · Кошелёк (same names as Lite). Lite: Главная · Рынок ·
// Сделки · Кошелёк. Профиль lives on the header avatar in both. Every hash a tab owns (old ones
// too: #/p2p, #/tenders, #/auction, #/market?m=…) lights that tab and is a root screen; market
// screens get the П2П · Тендеры · Аукцион strip on top (Pro only).

// Icons: Lucide (lucide.dev, ISC licence) originals, lucide-static@0.460.0.
const I = {
  home:
    '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  markets:
    '<path d="M9 5v4"/><rect width="4" height="6" x="7" y="9" rx="1"/><path d="M9 15v2"/><path d="M17 3v2"/><rect width="4" height="8" x="15" y="5" rx="1"/><path d="M17 13v3"/><path d="M3 3v16a2 2 0 0 0 2 2h16"/>',
  trade:
    '<path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/>',
  orders:
    '<rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4"/><path d="M12 16h4"/><path d="M8 11h.01"/><path d="M8 16h.01"/>',
  wallet:
    '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
};
const MARKET = ["#/p2p", "#/markets", "#/tenders", "#/auction"];

/** [href, label, icon, hashes it owns] per view. @type {Record<string, [string, string, string, string[]][]>} */
const TABS = {
  pro: [
    ["#/home", "Главная", I.home, ["#/home"]],
    ["#/markets", "Рынок", I.markets, MARKET],
    ["#/trade", "Торговля", I.trade, ["#/trade", "#/market"]],
    ["#/orders", "Сделки", I.orders, ["#/orders"]],
    ["#/wallet", "Кошелёк", I.wallet, ["#/wallet"]],
  ],
  lite: [
    ["#/home", "Главная", I.home, ["#/home"]],
    ["#/p2p", "Рынок", I.markets, ["#/p2p", "#/markets", "#/trade", "#/market"]],
    ["#/orders", "Сделки", I.orders, ["#/orders"]],
    ["#/wallet", "Кошелёк", I.wallet, ["#/wallet"]],
  ],
};

/** Lite is core only (buy, sell ad, deals, wallet): these hashes draw «Это есть в Pro» there. */
export const PRO_ONLY = [
  "#/tenders",
  "#/auction",
  "#/my-tenders",
  "#/tender",
  "#/tender/new",
  "#/tender/bid",
  "#/lot",
  "#/lot-new",
  "#/buyads",
  "#/buyad-new",
  "#/sell",
];

/** The tab a route lights in this view, or undefined. @param {string} lp @param {string} hash */
export const tabOf = (lp, hash) => TABS[lp].find((t) => t[3].includes(hash));

/** Bottom bar markup. @param {string} lp @param {string} hash @param {(d:string)=>string} svg */
export const bar = (lp, hash, svg) => {
  const on = tabOf(lp, hash);
  return TABS[lp].map((t) =>
    `<a href="${t[0]}"${t === on ? ' class="on" aria-current="page"' : ""}><span>${
      svg(t[2])
    }</span>${t[1]}</a>`
  ).join("");
};

/** П2П · Тендеры · Аукцион over a market screen, "" elsewhere. @param {string} lp @param {string} hash */
export function strip(lp, hash) {
  if (lp === "lite" || !MARKET.includes(hash)) return ""; // Lite is core only: plain P2P
  if (lp === "pro" && hash === "#/markets") return ""; // pro-markets.js draws its own tab row
  const p2p = lp === "pro" ? "#/markets" : "#/p2p";
  const on = hash === "#/markets" ? "#/p2p" : hash;
  return [["#/p2p", "П2П"], ["#/tenders", "Тендеры"], ["#/auction", "Аукцион"]].map(([h, l]) =>
    `<a href="${h === "#/p2p" ? p2p : h}"${
      h === on ? ' class="on" aria-current="true"' : ""
    }>${l}</a>`
  ).join("");
}
