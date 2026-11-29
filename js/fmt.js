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
