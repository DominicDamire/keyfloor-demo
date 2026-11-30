// @ts-check
// Telegram WebApp hooks. Outside Telegram every call is a no-op (PRD fixed decision 4).
/** @type {any} */
const W = /** @type {any} */ (globalThis).Telegram?.WebApp;

export function ready() {
  W?.ready?.();
  W?.expand?.();
}

/** Show or hide Telegram's own back button. @param {boolean} on @param {() => void} back */
export function backButton(on, back) {
  if (!W?.BackButton) return;
  W.BackButton.offClick?.(back);
  if (on) {
    W.BackButton.onClick?.(back);
    W.BackButton.show?.();
  } else W.BackButton.hide?.();
}

/** Telegram client: "macos", "tdesktop", "unigram", "ios", "android", "weba", …; "unknown" outside it. */
export const platform = () => String(W?.platform ?? "unknown");

/** lite_pro → the view to draw: "auto" = Pro in Telegram for Mac and PC, Lite elsewhere.
 * @param {string|undefined} lp @returns {"lite"|"pro"} */
export const view = (lp) =>
  lp === "lite" || lp === "pro"
    ? lp
    : ["macos", "tdesktop", "unigram"].includes(platform())
    ? "pro"
    : "lite";

/** @param {"light"|"medium"|"heavy"} [style] */
export const haptic = (style = "light") => W?.HapticFeedback?.impactOccurred?.(style);
