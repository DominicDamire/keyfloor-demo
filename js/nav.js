// @ts-check
// Bottom nav by view. Pro: Главная · Рынки · Торговля · Ордера · Активы. Lite: Главная · Рынок ·
// Сделки · Кошелёк. Профиль lives on the header avatar in both. Every hash a tab owns (old ones
// too: #/p2p, #/tenders, #/auction, #/market?m=…) lights that tab and is a root screen; market
// screens get the П2П · Тендеры · Аукцион strip on top.

const I = {
  home: '<path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z"/>',
  markets: '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>',
  trade: '<path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/>',
  orders:
    '<rect x="5" y="4" width="14" height="17" rx="2.5"/><path d="M9 4V2.8h6V4M9 10h6M9 14h6M9 18h3"/>',
  wallet:
    '<rect x="3" y="6" width="18" height="14" rx="2.5"/><path d="M3 10h18M16 15h2M7 6V4.5h10V6"/>',
};
const MARKET = ["#/p2p", "#/markets", "#/tenders", "#/auction"];

/** [href, label, icon, hashes it owns] per view. @type {Record<string, [string, string, string, string[]][]>} */
const TABS = {
  pro: [
    ["#/home", "Главная", I.home, ["#/home"]],
    ["#/markets", "Рынки", I.markets, MARKET],
    ["#/trade", "Торговля", I.trade, ["#/trade", "#/market"]],
    ["#/orders", "Ордера", I.orders, ["#/orders"]],
    ["#/wallet", "Активы", I.wallet, ["#/wallet"]],
  ],
  lite: [
    ["#/home", "Главная", I.home, ["#/home"]],
    ["#/p2p", "Рынок", I.markets, [...MARKET, "#/trade", "#/market"]],
    ["#/orders", "Сделки", I.orders, ["#/orders"]],
    ["#/wallet", "Кошелёк", I.wallet, ["#/wallet"]],
  ],
};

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
  if (!MARKET.includes(hash)) return "";
  if (lp === "pro" && hash === "#/markets") return ""; // pro-markets.js draws its own tab row
  const p2p = lp === "pro" ? "#/markets" : "#/p2p";
  const on = hash === "#/markets" ? "#/p2p" : hash;
  return [["#/p2p", "П2П"], ["#/tenders", "Тендеры"], ["#/auction", "Аукцион"]].map(([h, l]) =>
    `<a href="${h === "#/p2p" ? p2p : h}"${
      h === on ? ' class="on" aria-current="true"' : ""
    }>${l}</a>`
  ).join("");
}
