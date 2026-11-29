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

/** @param {"light"|"medium"|"heavy"} [style] */
export const haptic = (style = "light") => W?.HapticFeedback?.impactOccurred?.(style);
