// @ts-check
// SEED §d disputes and chat lines (objects only). Order event lines (paid, token, first use,
// closed) are derived from the order in rules/disputes.js timeline(); stored rows here are the
// dispute openings and the buyer/seller lines from AdminOps.dc.html.
import { bal } from "../ledger.js?v=4beb2db";
import { msk } from "../fmt.js?v=4beb2db";
import { nextId } from "../store.js?v=4beb2db";
import { mask, maxRefund } from "../rules/disputes.js?v=4beb2db";

const $ = (/** @type {number} */ usd) => Math.round(usd * 1e6);

/** [order, opened MSK, note, lines [author, MSK, text, image?]] */
/** @type {[string, string, string, [string, string, string, boolean?][]][]} */
const OPEN = [
  ["KP-24092", "2026-11-29 13:05", "Модель отвечает медленнее заявленного", [
    [
      "buyer",
      "2026-11-29 13:05",
      "С 12:40 ответы заметно хуже, будто модель подменили на более дешёвую. Прошу вернуть деньги.",
      true,
    ],
    [
      "seller",
      "2026-11-29 13:20",
      "Модель не менял, все запросы идут через один ключ ••••9f3K. Если удобнее, решим напрямую: t.me/kirill_tokens или +7 900 000-00-00",
    ],
  ]],
  ["KP-24111", "2026-11-29 15:10", "Ответы обрываются на середине", [
    [
      "buyer",
      "2026-11-29 15:10",
      "На длинном контексте модель теряет начало переписки и отвечает невпопад. Мой телеграм @denis_dev, если так быстрее.",
    ],
  ]],
];

/** Resolved history: [order, buyer, seller, last4, MSK, refund $ | null, package $ | null, %]. */
/** @type {[string, string, string, string, string, number|null, number|null, number][]} */
const HISTORY = [
  ["KP-23941", "ira_k", "kirill_tokens", "x81D", "2026-11-24 03:15", 18.48 + 6.6, 50, 66],
  ["KP-23938", "pavel.dev", "kirill_tokens", "x81D", "2026-11-24 03:15", 9.9 + 2.64, 20, 66],
  // CONTRACT GAP: SEED gives no refund for the KP-23902 stream cut → null ([placeholder])
  ["KP-23902", "lena_m", "NeuralVault", "T4c8", "2026-11-23 22:05", null, null, 64],
];

/** @param {any} s */
export function seed(s) {
  const user = (/** @type {string} */ n) =>
    s.users.find((/** @type {any} */ u) => u.username === n || u.shop_name === n);
  const line = (
    /** @type {string} */ order_id,
    /** @type {string} */ author,
    /** @type {string} */ at,
    /** @type {string} */ text,
    img = false,
  ) => {
    const m = author === "system" ? { text, masked: false } : mask(text);
    s.chats.push({
      id: nextId(s, "msg"),
      order_id,
      created_at: msk(at),
      author,
      text: m.text,
      original: text,
      has_image: img,
      image: null, // seeded screenshot: the chat draws a stand-in
      masked: m.masked,
    });
  };
  for (const [id, at, note, lines] of OPEN) {
    const o = s.orders.find((/** @type {any} */ x) => x.id === id);
    const b = s.users.find((/** @type {any} */ u) => u.user_id === o.buyer_id);
    const sl = s.users.find((/** @type {any} */ u) => u.user_id === o.seller_id);
    const k = s.seller_keys.find((/** @type {any} */ x) => x.id === o.seller_key_id);
    s.disputes.push({
      id: nextId(s, "dispute"),
      order_id: id,
      kind: "quality",
      status: "open",
      opened_at: msk(at),
      resolved_at: null,
      buyer: { user_id: b.user_id, username: b.username },
      seller: {
        user_id: sl.user_id,
        username: sl.shop_name || sl.username,
        seller_key_id: k.id,
        key_last4: k.key_last4,
      },
      model: o.models[0],
      price_pct: o.price_pct,
      package_usd: o.package_usd,
      paid_usd: o.paid_usd,
      used_usd: o.used_usd,
      charged_usd: o.charged_usd,
      escrow_left_usd: bal(s, "escrow:" + id),
      max_refund_usd: maxRefund(s, o),
      buyer_note: note,
      usage_ids: [],
      source: o.source,
      ref: o.ref,
      resolution: null,
    });
    line(id, "system", at, "Открыт спор · качество. Списания остановлены до решения модератора");
    for (const [a, t, text, img] of lines) line(id, a, t, text, !!img);
  }
  for (const [id, buyer, seller, last4, at, refund, pkg, pct] of HISTORY) {
    const b = user(buyer), sl = user(seller);
    const k = s.seller_keys.find((/** @type {any} */ x) =>
      x.user_id === sl.user_id && x.key_last4 === last4
    );
    const r = refund === null ? null : $(refund);
    s.disputes.push({
      id: nextId(s, "dispute"),
      order_id: id,
      kind: "auto",
      status: "buyer_won",
      opened_at: msk(at),
      resolved_at: msk(at),
      buyer: { user_id: b.user_id, username: b.username },
      seller: {
        user_id: sl.user_id,
        username: sl.shop_name || sl.username,
        seller_key_id: k?.id ?? null,
        key_last4: last4,
      },
      model: id === "KP-23902" ? "gpt-6.1-terra" : "claude-sonnet-5.5",
      price_pct: pct,
      package_usd: pkg === null ? null : $(pkg),
      paid_usd: pkg === null ? null : $(pkg * pct / 100),
      used_usd: null,
      charged_usd: null,
      escrow_left_usd: 0,
      max_refund_usd: r,
      buyer_note: "",
      usage_ids: [],
      source: "p2p_sell",
      ref: null,
      resolution: {
        decision: "buyer",
        refund_usd: r,
        actor: "gateway",
        note: id === "KP-23902" ? "обрыв потока, закрыт автоматически" : "ключ …x81D не отвечает",
        ledger_txn_id: null,
      },
    });
  }
}
