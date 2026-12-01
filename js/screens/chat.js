// @ts-check
// Order chat (#/chat?order=KP-…): system lines, masked text, images, «Открыть спор» for the
// buyer, the dispute notice; admin sees the original with masked parts highlighted (in a dispute).
import { esc, money, shortDateTime } from "../fmt.js?v=4beb2db";
import { attachError } from "../rules/disputes.js?v=4beb2db";
import { shopName, usd } from "../rules/orders.js?v=4beb2db";
import { statusWord } from "./p2p.js?v=4beb2db";

const WHO = { buyer: "Покупатель", seller: "Продавец" };
const CLIP =
  '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m20 11.5-8.2 8.2a5 5 0 0 1-7.1-7.1l8.6-8.6a3.4 3.4 0 0 1 4.8 4.8l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l7.9-7.9"/></svg>';

/** @param {any} m @param {string} role */
function line(m, role) {
  const t = `<small class="num nw">${shortDateTime(m.created_at)}</small>`;
  if (m.author === "system") return `<div class="ch-sys"><span>${m.html}</span>${t}</div>`;
  const mine = m.author === role;
  const side = role === "admin"
    ? (m.author === "buyer" ? "ch-them" : "ch-me")
    : mine
    ? "ch-me"
    : "ch-them";
  const who = mine ? "Вы" : WHO[/** @type {"buyer"} */ (m.author)];
  const img = m.image
    ? `<img src="${esc(m.image)}" alt="Картинка: ${who}">`
    : m.has_image
    ? '<span class="ch-shot">скриншот.png</span>'
    : "";
  const hid = m.masked && role !== "admin" ? '<em class="ch-hid">контакты скрыты</em>' : "";
  return `<div class="ch-m ${side}" data-author="${m.author}"><small><b>${who}</b> · ${
    shortDateTime(m.created_at).split(", ")[1]
  }</small>${m.html ? `<p>${m.html}</p>` : ""}${img}${hid}</div>`;
}

/** @param {HTMLElement} view @param {any} s @param {any} ctx */
export function chat(view, s, ctx) {
  const id = new URLSearchParams(location.hash.split("?")[1] ?? "").get("order") ?? "";
  // GET /orders/{id} and GET /orders/{id}/chat → {role, msgs}: a 404 (not a party) comes as null
  const v = s.chat;
  if (!s.order) {
    view.innerHTML = `<div class="stub"><p>Заказ не найден.</p></div>`;
    return;
  }
  if (!v) {
    view.innerHTML = `<div class="stub"><b>Чат закрыт</b><p>${
      s.persona === "admin_ops"
        ? "Модератор видит чат заказа только в споре."
        : "Чат виден только сторонам заказа."
    }</p></div>`;
    return;
  }
  const o = s.order;
  const d = s.disputes?.find((/** @type {any} */ x) => x.order_id === id && x.status === "open");
  const shop = esc(shopName(s.users.find((/** @type {any} */ u) => u.user_id === o.seller_id)));
  const buyer = s.users.find((/** @type {any} */ u) => u.user_id === o.buyer_id);
  const other = { buyer: shop, seller: "Покупатель", admin: `${shop} → @${esc(buyer.username)}` }[
    /** @type {"buyer"} */ (v.role)
  ];
  const party = v.role === "buyer" || v.role === "seller";
  view.innerHTML = `
    <div class="card ch-o">
      <div class="ch-ot"><a class="disp num nw" href="#/order?id=${id}" id="ch-id">${id}</a>${
    statusWord(o)
  }</div>
      <div class="ch-sub num">${other} · пакет ${usd(o.package_usd)} · ${o.price_pct}%</div>
    </div>
    ${
    d
      ? `<div class="ch-nt" id="ch-dispute"><b>Открыт спор: качество.</b> <span class="num nw">${
        shortDateTime(d.opened_at)
      }</span> · решает модератор KeyFloor. Списания остановлены${
        v.role === "admin" ? ` · «Вернуть ${money(d.max_refund_usd)}»` : ""
      }.</div>`
      : ""
  }
    ${
    v.role === "buyer" && !d && o.status === "active"
      ? `<details class="ch-dp" id="ch-dp"><summary>Что-то не работает? <span class="lk">Открыть спор</span></summary>
        <textarea id="ch-note" class="inp ch-ta" rows="3" placeholder="Что не так с ответами модели"></textarea>
        <button id="ch-dp-send" class="btn" type="button">Отправить жалобу</button>
        <p class="ch-err" id="ch-dp-err" hidden></p></details>`
      : ""
  }
    ${
    v.role === "admin"
      ? '<p class="ch-leg">Админ видит оригинал. Подсвечено то, что скрыто от сторон: <mark>контакт</mark> → стороны видели <b>•••</b></p>'
      : ""
  }
    <div class="ch-log" id="ch-log" role="log" aria-label="Чат заказа">${
    v.msgs.map((/** @type {any} */ m) => line(m, v.role)).join("")
  }</div>
    ${
    party
      ? `<div class="ch-pad"></div>
    <form class="ch-cmp" id="ch-form" autocomplete="off">
      <p class="ch-err" id="ch-err" hidden></p>
      <div class="ch-row">
        <label class="ch-att" title="Картинка PNG или JPG до 1 МБ">${CLIP}<input type="file" id="ch-file" accept="image/png,image/jpeg" hidden><span class="sr">Прикрепить картинку</span></label>
        <input class="inp" id="ch-text" placeholder="Сообщение" aria-label="Сообщение">
        <button class="btn l" id="ch-send" type="submit">Отправить</button>
      </div>
    </form>`
      : ""
  }`;
  requestAnimationFrame(() => scrollTo(0, document.body.scrollHeight));

  const err = (/** @type {string} */ sel, /** @type {string} */ t) => {
    const e = /** @type {HTMLElement} */ (view.querySelector(sel));
    e.textContent = t;
    e.hidden = false;
  };
  const path = `/orders/${encodeURIComponent(id)}`;
  let busy = false;
  /** One write, then the screen re-reads. @param {string} p @param {any} body @param {string} sel */
  const run = async (p, body, sel) => {
    if (busy) return; // one write at a time: a double tap must not post twice
    busy = true;
    try {
      await ctx.call("POST", path + p, body);
      ctx.render();
    } catch (e) {
      busy = false;
      err(sel, /** @type {Error} */ (e).message);
    }
  };
  view.querySelector("#ch-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = /** @type {HTMLInputElement} */ (view.querySelector("#ch-text")).value;
    run("/chat", { text }, "#ch-err");
  });
  view.querySelector("#ch-file")?.addEventListener("change", (e) => {
    const f = /** @type {HTMLInputElement} */ (e.target).files?.[0];
    if (!f) return;
    const bad = attachError(f);
    if (bad) return err("#ch-err", bad);
    const r = new FileReader();
    r.onload = () => run("/chat", { image: String(r.result) }, "#ch-err");
    r.readAsDataURL(f);
  });
  view.querySelector("#ch-dp-send")?.addEventListener("click", () => {
    const note = /** @type {HTMLTextAreaElement} */ (view.querySelector("#ch-note")).value;
    run("/dispute", { note }, "#ch-dp-err");
  });
}
