// @ts-check
// Display helpers. State keeps integer micro-USD and ISO UTC; everything here is display only.

const NB = " ";
const MSK = 3 * 3600e3; // ponytail: Moscow has no DST, a fixed +3 h offset is exact
const MON = [
  "янв",
  "фев",
  "мар",
  "апр",
  "мая",
  "июн",
  "июл",
  "авг",
  "сен",
  "окт",
  "ноя",
  "дек",
];

/** Thousands with a no-break space: 1235 → "1 235". @param {number} n */
const grp = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, NB);

/** micro-USD → "$1 235.70", half-up to cents, "−$32.00" for negatives. @param {number} micro */
export function money(micro) {
  const neg = micro < 0;
  const cents = Math.floor((Math.abs(micro) + 5000) / 10000);
  const s = "$" + grp(Math.floor(cents / 100)) + "." +
    String(cents % 100).padStart(2, "0");
  return neg ? "−" + s : s;
}

/** 64 → "64%", 67.5 → "67.5%". @param {number} p */
export const pct = (p) => p + "%";

/** @param {string} iso */
function parts(iso) {
  const d = new Date(Date.parse(iso) + MSK);
  return {
    d: d.getUTCDate(),
    m: MON[d.getUTCMonth()],
    y: d.getUTCFullYear(),
    hh: String(d.getUTCHours()).padStart(2, "0"),
    mm: String(d.getUTCMinutes()).padStart(2, "0"),
  };
}

/** ISO → "29 ноя 2026, 15:45" (MSK). @param {string} iso */
export function dateTime(iso) {
  const p = parts(iso);
  return `${p.d} ${p.m} ${p.y}, ${p.hh}:${p.mm}`;
}

/** ISO → "29 ноя, 15:45" (MSK). @param {string} iso */
export function shortDateTime(iso) {
  const p = parts(iso);
  return `${p.d} ${p.m}, ${p.hh}:${p.mm}`;
}

/** "2026-11-29 15:45" or "… 15:45:40" MSK → ISO UTC. @param {string} s */
export function msk(s) {
  return new Date(Date.parse(s.replace(" ", "T") + (s.length === 16 ? ":00" : "") + "Z") - MSK)
    .toISOString();
}

/** A seller key is only ever shown as ••••last4. @param {string} last4 */
export const maskKey = (last4) => "••••" + last4;

/** Escape text for innerHTML templates. @param {unknown} v */
export const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      /** @type {Record<string,string>} */ ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[c],
  );

/** The core's catalog `unit` -> "za ...". A market model has no unit: it is priced per 1M tokens. */
const PER = /** @type {Record<string,string>} */ ({
  "1M_tokens": "за 1M токенов",
  second: "за секунду",
  image: "за изображение",
  megapixel: "за мегапиксель",
  "1000_characters": "за 1000 символов",
  video: "за видео",
  minute: "за минуту",
  request: "за запрос",
  generation: "за генерацию",
});
/** @param {any} m a model row {in, out, unit?} */
export const perUnit = (m) => PER[m?.unit ?? "1M_tokens"] ?? "за единицу";
/** $ (a float) at `p` % → "$x", rounded to whole micro-USD. @param {number} x @param {number} p */
const usdAt = (x, p) => `$${Math.round(Math.round(x * 1e6) * p / 100) / 1e6}`;
/** Official price of a model with its unit: «$3 / $15 за 1M токенов», «$0.0012 за секунду»;
 * with `p`, that price at p % (what a seller gets, a buyer pays per unit).
 * @param {any} m @param {number} [p] */
export const priceText = (m, p = 100) =>
  m?.in > 0 ? `${usdAt(m.in, p)}${m.out == null ? "" : ` / ${usdAt(m.out, p)}`} ${perUnit(m)}` : "";

/** Why a model cannot be traded (the core: model_not_priced / model_free). */
export const NO_PRICE = "Цена для этой модели пока не задана — торговля скоро";
export const NO_FREE = "Бесплатной моделью торговать нельзя: у неё нет цены";
