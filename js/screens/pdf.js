// @ts-check
// Real Cyrillic PDFs: «Выписка» and «Чек (PDF)». pdf-lib + fontkit + Inter are vendored in
// app/vendor/ and loaded by a script tag on the first PDF. Every page carries the stamp.
import { dateTime, money } from "../fmt.js";
import { receipt, STAMP } from "../rules/wallet.js";

/** @type {Promise<any>|null} */
let libs = null;
/** @param {string} src */
const script = (src) =>
  new Promise((ok, fail) => {
    const el = document.createElement("script");
    el.src = src;
    el.onload = ok;
    el.onerror = () => fail(new Error("не загрузился " + src));
    document.head.append(el);
  });

function load() {
  libs ??= (async () => {
    await script("./vendor/pdf-lib.min.js");
    await script("./vendor/fontkit.umd.min.js");
    const [reg, semi] = await Promise.all(
      ["Regular", "SemiBold"].map((n) =>
        fetch(`./vendor/Inter-${n}.ttf`).then((r) => r.arrayBuffer())
      ),
    );
    const g = /** @type {any} */ (globalThis);
    return { lib: g.PDFLib, fontkit: g.fontkit, reg, semi };
  })().catch((e) => {
    libs = null;
    throw e;
  });
  return libs;
}

const W = 595.28, H = 841.89, M = 40;
/** PDF text: plain spaces (no-break spaces display the same). @param {unknown} v */
const t = (v) => String(v ?? "").replace(/\s/g, " ");
/** "1 ноя 2026" @param {string} iso */
const date = (iso) => dateTime(iso).split(",")[0];

/**
 * A4 writer: header + stamp on every page, rows that wrap onto new pages.
 * @param {string} title
 * @param {(w: any) => void} draw
 * @returns {Promise<Uint8Array>}
 */
async function build(title, draw) {
  const { lib, fontkit, reg, semi } = await load();
  const { PDFDocument, rgb } = lib;
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const R = await doc.embedFont(reg, { subset: true });
  const B = await doc.embedFont(semi, { subset: true });
  doc.setTitle(title);
  doc.setCreator("KeyFloor simulator");
  const C = {
    ink: rgb(0.04, 0.05, 0.07),
    mut: rgb(0.42, 0.45, 0.5),
    red: rgb(0.75, 0.13, 0.13),
    ln: rgb(0.88, 0.89, 0.91),
  };
  /** @type {any} */
  let page;
  let y = 0;
  /** @param {number} x @param {number} yy @param {unknown} s @param {any} [o] */
  const text = (x, yy, s, o = {}) => {
    const f = o.bold ? B : R, size = o.size ?? 9, str = t(s);
    const xx = o.right ? x - f.widthOfTextAtSize(str, size) : x;
    page.drawText(str, { x: xx, y: yy, size, font: f, color: o.color ?? C.ink });
  };
  const rule = (/** @type {number} */ yy) =>
    page.drawLine({
      start: { x: M, y: yy },
      end: { x: W - M, y: yy },
      thickness: 0.6,
      color: C.ln,
    });
  const newPage = () => {
    page = doc.addPage([W, H]);
    text(M, H - M - 12, "KeyFloor", { bold: true, size: 15 });
    text(W - M, H - M - 10, title, { right: true, color: C.mut });
    text(M, H - M - 30, STAMP, { bold: true, size: 9.5, color: C.red });
    rule(H - M - 38);
    text(M, M - 14, STAMP, { size: 8, color: C.red });
    y = H - M - 58;
  };
  const w = {
    C,
    text,
    // under the row just written (its baseline is y+14), above the next row's glyphs
    rule: () => rule(y + 10),
    /** @param {number} h */
    ensure(h) {
      if (y - h < M + 8) newPage();
    },
    /** @param {number} h */
    gap(h) {
      y -= h;
    },
    /** One line of cells [x, text, opts]. @param {[number, unknown, any?][]} cells @param {number} [h] */
    row(cells, h = 14) {
      w.ensure(h);
      for (const [x, s, o] of cells) text(x, y, s, o);
      y -= h;
    },
    /** @param {string} s */
    h2(s) {
      w.ensure(40);
      y -= 8;
      text(M, y, s, { bold: true, size: 11 });
      y -= 16;
    },
  };
  newPage();
  draw(w);
  const pages = doc.getPages();
  pages.forEach((/** @type {any} */ p, /** @type {number} */ i) => {
    page = p;
    text(W - M, M - 14, `стр. ${i + 1} из ${pages.length}`, { right: true, size: 8, color: C.mut });
  });
  return doc.save();
}

/** Trigger a browser download. @param {any} data @param {string} name @param {string} type */
export function download(data, name, type) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10e3);
}

/** «Выписка» PDF from wallet.statement(). @param {any} st */
export function statementPdf(st) {
  const last = new Date(Date.parse(st.to) - 1).toISOString();
  return build(`Выписка № ${st.number}`, (w) => {
    const L = M, mut = { color: w.C.mut };
    w.row([[L, "Выписка по счёту", { bold: true, size: 16 }]], 22);
    w.row([[L, "Номер", mut], [L + 110, st.number]]);
    w.row([[L, "Пользователь", mut], [L + 110, `@${st.user.username} · id ${st.user.user_id}`]]);
    w.row([[L, "Компания", mut], [L + 110, st.user.company_name ?? "—"]]);
    w.row([[L, "Период", mut], [L + 110, `${date(st.from)} — ${date(last)}`]]);
    w.row([[L, "Сформирована", mut], [L + 110, `${dateTime(st.generated_at)} (МСК)`]]);
    w.row([[L, "Остаток на начало", mut], [L + 110, money(st.opening) + " (доступно)", {
      bold: true,
    }]]);
    w.row([[L, "Остаток на конец", mut], [L + 110, money(st.closing) + " (доступно)", {
      bold: true,
    }]]);

    w.h2("Сводка по счетам");
    const R1 = W - M - 130, R2 = W - M;
    w.row([[L, "Счёт", mut], [R1, "На начало", { ...mut, right: true }], [R2, "На конец", {
      ...mut,
      right: true,
    }]]);
    w.rule();
    for (const x of st.summary) {
      w.row([[L, x.label], [R1, money(x.open), { right: true }], [R2, money(x.close), {
        right: true,
      }]]);
    }

    w.h2(`Операции · ${st.rows.length}`);
    const X = [L, L + 82, L + 190, L + 268, W - M - 92, W - M];
    const head = () => {
      w.row([
        [X[0], "Дата", mut],
        [X[1], "Тип", mut],
        [X[2], "Заказ / объект", mut],
        [
          X[3],
          "Счёт",
          mut,
        ],
        [X[4], "Сумма", { ...mut, right: true }],
        [X[5], "Баланс после", {
          ...mut,
          right: true,
        }],
      ]);
      w.rule();
    };
    head();
    for (const r of st.rows) {
      w.ensure(14);
      w.row([
        [X[0], dateTime(r.at).replace(" 2026,", ",")],
        [X[1], r.label],
        [X[2], r.object || "—"],
        [X[3], r.sub_label],
        [X[4], money(r.amount), { right: true }],
        [X[5], money(r.after), { right: true }],
      ]);
    }
    if (!st.rows.length) w.row([[L, "За период операций нет", mut]]);

    w.h2("Итого по типам");
    w.row([[L, "Тип", mut], [R1, "Строк", { ...mut, right: true }], [R2, "Σ по «Доступно»", {
      ...mut,
      right: true,
    }]]);
    w.rule();
    for (const k of st.totals) {
      w.row([[L, k.label], [R1, k.count, { right: true }], [R2, money(k.amount), {
        right: true,
      }]]);
    }
    w.gap(10);
    w.row([[L, "«Баланс после» — остаток на счёте «Доступно» после строки.", mut]]);
  });
}

/** «Чек (PDF)» for a finished order. @param {any} s @param {string} id */
export function receiptPdf(s, id) {
  const r = receipt(s, id);
  if (!r) return Promise.reject(new Error("Чек есть только у завершённого заказа"));
  const o = r.order;
  return build(`Чек ${o.id}`, (w) => {
    const L = M, V = M + 150;
    w.row([[L, `Чек по заказу ${o.id}`, { bold: true, size: 16 }]], 24);
    /** @type {[string, string][]} */
    const kv = [
      ["Продавец", r.seller],
      ["Покупатель", "@" + r.buyer],
      ["Модели", o.models.join(", ")],
      ["Пакет", money(o.package_usd) + ` по цене ${o.price_pct}% от прайса`],
      ["Создан", dateTime(o.created_at) + " (МСК)"],
      ["Завершён", o.closed_at ? dateTime(o.closed_at) + " (МСК)" : "—"],
      ["Оплачено", money(r.paid)],
      ["Использовано по прайсу", money(o.used_usd)],
      ["Списано продавцу", money(r.charged)],
      ["Возвращено покупателю", money(r.returned)],
      ["Сформирован", dateTime(r.generated_at) + " (МСК)"],
    ];
    for (const [k, v] of kv) {
      w.row([[L, k, { color: w.C.mut }], [V, v, k === "Оплачено" ? { bold: true } : {}]], 16);
    }
  });
}
