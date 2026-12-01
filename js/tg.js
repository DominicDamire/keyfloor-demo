// @ts-check
// Telegram WebApp hooks. Outside Telegram every call is a no-op (PRD fixed decision 4).
/** Read late: telegram-web-app.js may load after this module. @returns {any} */
const W = () => /** @type {any} */ (globalThis).Telegram?.WebApp;
const SDK = "https://telegram.org/js/telegram-web-app.js";

/** Load the official SDK, only when the page runs inside Telegram (launch params in the hash, or
 * kept in sessionStorage by the SDK after a reload) and no one loaded it yet. Call before anything
 * rewrites location.hash. A blocked telegram.org gives up after 4 s: the app still starts.
 * @returns {Promise<void>} */
export function load() {
  let inTg = /tgWebApp/.test(location.hash) || !!(/** @type {any} */ (globalThis)
    .TelegramWebviewProxy);
  try {
    inTg ||= !!sessionStorage.getItem("__telegram__initParams");
  } catch { /* storage blocked: the hash test stands */ }
  if (W() || !inTg) return Promise.resolve();
  return new Promise((done) => {
    const sc = document.createElement("script");
    sc.src = SDK;
    sc.onload = sc.onerror = () => done();
    setTimeout(done, 4000);
    document.head.append(sc);
  });
}

/** ready + expand; Style A stays light in a dark Telegram (header, background, bottom bar = --bg);
 * vertical swipe-to-close is off while the page is scrolled. */
export function ready() {
  const w = W();
  if (!w) return;
  document.documentElement.toggleAttribute("data-tg", true); // safe-area CSS only in Telegram
  w.ready?.();
  w.expand?.();
  const bg = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim() ||
    "#ffffff";
  for (const f of ["setHeaderColor", "setBackgroundColor", "setBottomBarColor"]) {
    try {
      w[f]?.(bg);
    } catch { /* older clients reject a hex colour: keep their default */ }
  }
  if (!w.disableVerticalSwipes) return;
  let off = false;
  addEventListener("scroll", (e) => {
    const t = /** @type {any} */ (e.target);
    const y = t === document ? scrollY : t?.scrollTop ?? 0;
    const want = y > 0 || scrollY > 0;
    if (want === off) return;
    off = want;
    off ? w.disableVerticalSwipes() : w.enableVerticalSwipes?.();
  }, { capture: true, passive: true });
}

/** The Telegram user (first_name, last_name?, photo_url?) or undefined. Cosmetic only: initData is
 * never sent anywhere. @returns {any} */
export const user = () => W()?.initDataUnsafe?.user;

/** Show or hide Telegram's own back button. @param {boolean} on @param {() => void} back */
export function backButton(on, back) {
  const b = W()?.BackButton;
  if (!b) return;
  b.offClick?.(back);
  if (on) {
    b.onClick?.(back);
    b.show?.();
  } else b.hide?.();
}

/** Telegram client: "macos", "tdesktop", "unigram", "ios", "android", "weba", …; "unknown" outside it. */
export const platform = () => String(W()?.platform ?? "unknown");

/** lite_pro → the view to draw: "auto" = Pro in Telegram for Mac and PC, Lite elsewhere.
 * @param {string|undefined} lp @returns {"lite"|"pro"} */
export const view = (lp) =>
  lp === "lite" || lp === "pro"
    ? lp
    : ["macos", "tdesktop", "unigram"].includes(platform())
    ? "pro"
    : "lite";

/** @param {"light"|"medium"|"heavy"} [style] */
export const haptic = (style = "light") => W()?.HapticFeedback?.impactOccurred?.(style);
