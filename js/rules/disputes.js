// @ts-check
// Order chat (masking, images, notifications), disputes (open / resolve) and kill key
// (refund escrow + compensation of the lock, pull ads, release tender bids and lots).
import { bal, move, post } from "../ledger.js";
import { esc, maskKey, money } from "../fmt.js";
import { nextId, notify, systemMessage } from "../store.js";
import { DAY } from "./core.js";
import { lockTxns, shopName, usd } from "./orders.js";
import { revokeKey } from "./seller.js";
import { refOf } from "./tenders.js";

/** @param {any} s @param {number} id */
const userOf = (s, id) => s.users.find((/** @type {any} */ u) => u.user_id === id);
/** @param {any} s @param {string} id */
const orderOf = (s, id) => s.orders.find((/** @type {any} */ o) => o.id === id);
/** @param {any} s @param {string} id */
export const openDisputeOf = (s, id) =>
  s.disputes.find((/** @type {any} */ d) => d.order_id === id && d.status === "open") ?? null;

// ---- masking: @username · t.me links · phones (≥ 10 digits with spaces, dashes, brackets, +) ----
const RE =
  /(?:https?:\/\/)?(?:www\.)?t(?:elegram)?\.me\/[\w/+-]+|(?<![\w.])@\w{2,}|\+?\(?\d[\d  ()-]{8,}\d/gi;
const hit = (/** @type {string} */ m) => !/^[+(\d]/.test(m) || m.replace(/\D/g, "").length >= 10;

/** Split `t` into [plain, masked] parts. @param {string} t @returns {[string, boolean][]} */
function parts(t) {
  /** @type {[string, boolean][]} */
  const out = [];
  let i = 0;
  for (const m of t.matchAll(RE)) {
    if (!hit(m[0])) continue;
    out.push([t.slice(i, m.index), false], [m[0], true]);
    i = /** @type {number} */ (m.index) + m[0].length;
  }
  out.push([t.slice(i), false]);
  return out.filter(([x]) => x);
}

/** @param {string} t @returns {{text:string, masked:boolean}} */
export function mask(t) {
  const p = parts(t);
  return { text: p.map(([x, m]) => m ? "•••" : x).join(""), masked: p.some(([, m]) => m) };
}

/** Admin view: the original, HTML-escaped, masked parts in <mark>. @param {string} t */
export const highlight = (t) =>
  parts(t).map(([x, m]) => m ? `<mark>${esc(x)}</mark>` : esc(x)).join("");

// ---- chat ----
const MB = 1024 * 1024;
/** @param {{type:string, size:number}} f */
export function attachError(f) {
  if (!["image/png", "image/jpeg"].includes(f.type)) return "Только картинки PNG или JPG";
  if (f.size > MB) return "Картинка больше 1 МБ";
  return null;
}

/** buyer | seller | admin (inside a dispute) | none. The person group (1, 2) is one viewer.
 * @param {any} s @param {number|string} who @param {any} o */
export function roleOf(s, who, o) {
  const me = (/** @type {number} */ id) => who === id || (id <= 2 && Number(who) <= 2);
  if (who === "admin_ops") {
    return s.disputes.some((/** @type {any} */ d) => d.order_id === o.id) ? "admin" : "none";
  }
  if (me(o.buyer_id)) return "buyer";
  if (me(o.seller_id)) return "seller";
  return "none";
}

/** System lines derived from the order's own fields (paid, token, first use, closed / expired),
 * merged in time order with the stored chat rows. @param {any} s @param {string} id */
export function timeline(s, id) {
  const o = orderOf(s, id);
  if (!o) return [];
  /** @type {any[]} */
  const ev = [];
  const sys = (/** @type {string} */ at, /** @type {string} */ text) =>
    ev.push({ id: "e" + ev.length, created_at: at, author: "system", text, original: text });
  const same = o.token_at === o.created_at;
  sys(
    o.created_at,
    `Заказ оплачен: пакет ${usd(o.package_usd)} по ${o.price_pct}%${same ? ", токен выдан" : ""}`,
  );
  if (!same) sys(o.token_at, "Токен выдан");
  if (o.first_use_at) sys(o.first_use_at, "Первый запрос через токен");
  if (o.status === "closed") sys(o.closed_at, "Пакет использован полностью, токен отозван");
  if (o.status === "expired") sys(o.closed_at, "Срок пакета истёк, остаток вернули");
  const rows = s.chats.filter((/** @type {any} */ m) => m.order_id === id);
  return [...ev, ...rows].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
}

/** What `who` sees in the chat: role and lines (html is already escaped). Parties see masked
 * text, admin the original with masked parts highlighted, others nothing.
 * @param {any} s @param {number|string} who @param {string} id */
export function view(s, who, id) {
  const o = orderOf(s, id);
  const role = o ? roleOf(s, who, o) : "none";
  if (role === "none") return { role, o, msgs: [] };
  return {
    role,
    o,
    msgs: timeline(s, id).map((m) => ({
      ...m,
      html: role === "admin" ? highlight(m.original) : esc(m.text),
    })),
  };
}

/** Send a text and / or image (data URL) line. Throws the error text.
 * @param {any} s @param {number} who @param {string} id @param {{text?:string, image?:string|null}} f */
export function sendMessage(s, who, id, f) {
  const o = orderOf(s, id);
  const role = o ? roleOf(s, who, o) : "none";
  if (role !== "buyer" && role !== "seller") throw new Error("Чат виден только сторонам заказа");
  const raw = (f.text ?? "").trim(), img = f.image ?? null;
  if (img && !/^data:image\/(png|jpeg);/.test(img)) throw new Error("Только картинки PNG или JPG");
  if (img && img.length > Math.ceil(MB * 4 / 3) + 64) throw new Error("Картинка больше 1 МБ");
  if (!raw && !img) throw new Error("Напишите сообщение");
  const m = mask(raw);
  s.chats.push({
    id: nextId(s, "msg"),
    order_id: id,
    created_at: s.now,
    author: role,
    text: m.text,
    original: raw,
    has_image: !!img,
    image: img,
    masked: m.masked,
  });
  const to = role === "buyer" ? o.seller_id : o.buyer_id;
  notify(s, to, `${id}: Новое сообщение · Открыть чат`, `#/chat?order=${id}`);
}

/** A system line that also reaches both parties' «Уведомления». @param {any} s @param {any} o @param {string} text */
function event(s, o, text) {
  systemMessage(s, o.id, text);
  for (const u of [o.buyer_id, o.seller_id]) {
    notify(s, u, `${o.id}: ${text} · Открыть чат`, `#/chat?order=${o.id}`);
  }
}

// ---- disputes ----
/** Seller's net for this order still in pending (charges in, releases and reversals out). @param {any} s @param {any} o */
const pendingNet = (s, o) =>
  s.ledger.filter((/** @type {any} */ r) =>
    r.order_id === o.id && r.account === `user:${o.seller_id}:pending`
  ).reduce((/** @type {number} */ x, /** @type {any} */ r) => x + r.amount_usd, 0);

/** «Вернуть $X»: escrow rest + the seller's pending net; the fee is not refunded (FIXES 45). @param {any} s @param {any} o */
export const maxRefund = (s, o) => bal(s, "escrow:" + o.id) + pendingNet(s, o);

/** Buyer opens a quality dispute. @param {any} s @param {number} who @param {string} id @param {string} note */
export function openDispute(s, who, id, note) {
  const o = orderOf(s, id);
  if (!o || roleOf(s, who, o) !== "buyer") throw new Error("Спор открывает покупатель заказа");
  if (o.status !== "active") throw new Error("Спор можно открыть только по активному заказу");
  if (openDisputeOf(s, id)) throw new Error("Спор уже открыт");
  if (!note.trim()) throw new Error("Опишите, что не так");
  const b = userOf(s, o.buyer_id), sl = userOf(s, o.seller_id);
  const k = s.seller_keys.find((/** @type {any} */ x) => x.id === o.seller_key_id);
  const d = {
    id: nextId(s, "dispute"),
    order_id: id,
    kind: "quality",
    status: "open",
    opened_at: s.now,
    resolved_at: null,
    buyer: { user_id: b.user_id, username: b.username },
    seller: {
      user_id: sl.user_id,
      username: shopName(sl),
      seller_key_id: o.seller_key_id,
      key_last4: k?.key_last4 ?? null,
    },
    model: o.models[0],
    price_pct: o.price_pct,
    package_usd: o.package_usd,
    paid_usd: o.paid_usd,
    used_usd: o.used_usd,
    charged_usd: o.charged_usd,
    escrow_left_usd: bal(s, "escrow:" + id),
    max_refund_usd: maxRefund(s, o),
    buyer_note: note.trim(),
    usage_ids: s.usage.filter((/** @type {any} */ u) => u.order_id === id).map((
      /** @type {any} */ u,
    ) => u.id),
    source: o.source,
    ref: o.ref,
    resolution: null,
  };
  s.disputes.push(d);
  event(s, o, "Открыт спор · качество. Списания остановлены до решения модератора");
  return d;
}

/** Refund the order's escrow rest (+ `extra` legs) to the buyer, close it as refunded, revoke
 * the token and release the order lock deposit_hold_days later (unless `keepLock`).
 * @param {any} s @param {any} o @param {[string, number][]} extra @param {boolean} keepLock */
function refundOrder(s, o, extra, keepLock) {
  const rest = bal(s, "escrow:" + o.id);
  const legs = /** @type {[string, number][]} */ ([["escrow:" + o.id, -rest], ...extra]);
  const total = -legs.reduce((x, [, a]) => x + a, 0);
  const txn = total > 0
    ? post(s, "refund", [...legs, [`user:${o.buyer_id}:available`, total]], {
      order_id: o.id,
      memo: "возврат",
    })
    : null;
  o.status = "refunded";
  o.closed_at = s.now;
  o.token_revoked = true;
  if (!keepLock) {
    const at = new Date(Date.parse(s.now) + s.settings.deposit_hold_days * DAY).toISOString();
    for (const t of lockTxns(s, o)) s.schedule.push({ at, kind: "deposit_release", ref: t });
  }
  return { txn, rest, total };
}

/** Admin decision. buyer → refund max_refund_usd (escrow rest + reversed pending net);
 * seller → ticks resume. A repeat → already_resolved.
 * @param {any} s @param {number} id @param {"buyer"|"seller"} decision @param {string} actor @param {string} [note] */
export function resolveDispute(s, id, decision, actor, note = "") {
  const d = s.disputes.find((/** @type {any} */ x) => x.id === id);
  if (!d) throw new Error("Спор не найден");
  if (d.status !== "open") throw new Error("already_resolved");
  const o = orderOf(s, d.order_id);
  let refund = 0, txn = null;
  if (decision === "buyer") {
    const pend = pendingNet(s, o);
    // the reversed net must never release later: drop this order's pending release events
    const charges = new Set(
      s.ledger.filter((/** @type {any} */ r) => r.order_id === o.id && r.kind === "charge")
        .map((/** @type {any} */ r) => r.txn_id),
    );
    s.schedule = s.schedule.filter((/** @type {any} */ e) =>
      !(e.kind === "release" && charges.has(e.ref))
    );
    const r = refundOrder(s, o, [[`user:${o.seller_id}:pending`, -pend]], false);
    refund = r.total;
    txn = r.txn;
  }
  d.status = decision === "buyer" ? "buyer_won" : "seller_won";
  d.resolved_at = s.now;
  d.max_refund_usd = refund || d.max_refund_usd;
  d.resolution = { decision, refund_usd: refund, actor, note, ledger_txn_id: txn };
  event(
    s,
    o,
    decision === "buyer"
      ? `Спор решён в пользу покупателя · возврат ${money(refund)}`
      : "Спор решён в пользу продавца · жалоба отклонена, списания продолжаются",
  );
  return d;
}

// ---- kill key ----
/** Every live order on the key: escrow rest + compensation of its lock to the buyer; the token
 * is revoked (an order has one key). Called by seller.js revokeKey. @param {any} s @param {number} key_id */
export function refundKeyOrders(s, key_id) {
  for (const o of s.orders) {
    if (o.seller_key_id !== key_id || o.status !== "active") continue;
    const acc = `user:${o.seller_id}:deposit`;
    const lock = lockTxns(s, o).reduce(
      (/** @type {number} */ x, /** @type {number} */ t) =>
        x +
        s.ledger.filter((/** @type {any} */ r) =>
          r.txn_id === t && r.account === acc && r.amount_usd > 0
        ).reduce((/** @type {number} */ y, /** @type {any} */ r) => y + r.amount_usd, 0),
      0,
    );
    const { rest } = refundOrder(s, o, [], true);
    if (lock > 0) {
      move(s, "compensation", acc, `user:${o.buyer_id}:available`, lock, {
        order_id: o.id,
        memo: "компенсация из залога",
      });
    }
    event(
      s,
      o,
      `Ключ продавца отключён · возврат ${money(rest)} + компенсация ${money(lock)}, токен отозван`,
    );
  }
}

/** Kill a seller key (AdminSim): revoke it through seller.js (ads pulled, orders refunded),
 * release its tender bids and open lots, notify every party.
 * @param {any} s @param {number} key_id @param {string} [actor] */
export function killKey(s, key_id, actor = "admin_ops") {
  const k = s.seller_keys.find((/** @type {any} */ x) => x.id === key_id);
  if (!k) throw new Error("Ключ не найден");
  if (k.status === "revoked") throw new Error("Ключ уже отозван");
  revokeKey(s, k.user_id, k.id, true);
  const S = k.user_id, name = shopName(userOf(s, S));
  for (const t of s.tenders) {
    const ref = refOf(t);
    for (const b of t.bids ?? []) {
      if (b.seller_key_id !== k.id || b.status !== "active") continue;
      move(s, "deposit_release", `user:${S}:deposit`, `user:${S}:available`, b.deposit_usd, {
        ref,
        memo: "возврат залога ставки: ключ отключён",
      });
      b.status = "released";
      notify(
        s,
        t.user_id,
        `Ставка ${name} снята: ключ продавца отключён`,
        "#/my-tenders",
      );
    }
  }
  for (const l of s.lots) {
    if (l.seller_key_id !== k.id || l.status !== "open") continue;
    const lead = l.bids.find((/** @type {any} */ b) => b.status === "leading");
    if (lead && l.frozen_usd > 0) {
      move(
        s,
        "unfreeze",
        `user:${lead.user_id}:frozen`,
        `user:${lead.user_id}:available`,
        l.frozen_usd,
        {
          ref: l.id,
          memo: "лот снят: ключ продавца отключён",
        },
      );
      notify(
        s,
        lead.user_id,
        `Лот снят: ключ продавца отключён · ${money(l.frozen_usd)} вернули`,
        `#/lot?id=${l.id}`,
      );
    }
    move(s, "deposit_release", `user:${S}:deposit`, `user:${S}:available`, l.deposit_usd, {
      ref: l.id,
      memo: "возврат залога лота",
    });
    l.frozen_usd = 0;
    l.status = "cancelled";
    l.cancelled = true;
    s.schedule = s.schedule.filter((/** @type {any} */ e) =>
      !(e.kind === "lot_end" && e.ref === l.id)
    );
  }
  notify(
    s,
    S,
    `Ключ ${
      maskKey(k.key_last4)
    } отключён (${actor}): заказы вернули покупателям, ставки и лоты сняты`,
    "#/seller",
  );
  return k;
}

/** AdminSim stand-in until 08a: a sim bar button asks for the key's last 4. @param {any} s */
function killPrompt(s) {
  const v = globalThis.prompt?.("Убить ключ продавца: последние 4 символа (например T4c8)")?.trim();
  if (!v) return;
  // ponytail: first non-revoked key with that last4; 08a picks the exact key id
  const k = s.seller_keys.find((/** @type {any} */ x) =>
    x.key_last4 === v && x.status !== "revoked"
  );
  if (k) killKey(s, k.id, "admin_ops");
}

// sim.js imports rules/index.js, so register after the module graph has loaded (browser only)
if (globalThis.document) {
  import("../sim.js").then((m) => m.registerSimAction("Убить ключ…", killPrompt));
}
