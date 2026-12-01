// @ts-check
// Fake gateway: pz_ tokens (seeded PRNG), the hourly usage tick on the :45 grid, /check passport.
import { charge } from "./orders.js?v=b08917e";
import { nextId } from "../store.js?v=b08917e";

const H = 3600e3;
const ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

/** `pz_` + 43 chars, the same for the same order id (FNV-1a seed → mulberry32). @param {string} id */
export function tokenFor(id) {
  let h = 2166136261;
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  let a = h >>> 0;
  let out = "pz_";
  for (let i = 0; i < 43; i++) {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    out += ABC[((t ^ (t >>> 14)) >>> 0) % 62];
  }
  return out;
}

/** The first tick after `iso` on the :45 grid (MSK and UTC share minutes). @param {string} iso */
export function nextTick(iso) {
  const base = 45 * 60e3, t = Date.parse(iso);
  return new Date((Math.floor((t - base) / H) + 1) * H + base).toISOString();
}

/** One request on every active order with no open dispute, capped at the package rest. @param {any} s */
export function tick(s) {
  const { tick_in_tokens: tin, tick_out_tokens: tout } = s.settings.sim;
  for (const o of s.orders) {
    if (o.status !== "active" || Date.parse(o.created_at) >= Date.parse(s.now)) continue;
    if (s.disputes.some((/** @type {any} */ d) => d.order_id === o.id && d.status === "open")) {
      continue;
    }
    const m = s.models.find((/** @type {any} */ x) => x.id === o.models[0]);
    // no row: a catalog model while the snapshot is not loaded (offline) has no price yet
    if (!m) continue;
    // per-token models: tokens × $/1M; any other unit (second, image, ...): one unit of the official price per tick
    const full = m.unit && m.unit !== "1M_tokens"
      ? Math.round(m.in * 1e6)
      : Math.round(tin * m.in + tout * m.out);
    if (!(full > 0)) continue;
    const cost = Math.min(full, o.package_usd - o.used_usd);
    if (cost <= 0) continue;
    const k = cost / full;
    const before = o.charged_usd;
    charge(s, o, cost);
    s.usage.push({
      id: nextId(s, "usage"),
      order_id: o.id,
      at: s.now,
      model: m.id,
      in_tokens: Math.round(tin * k),
      out_tokens: Math.round(tout * k),
      cost_usd: cost,
      charged_usd: o.charged_usd - before,
    });
  }
}

/** @param {any} s @param {number} _from @param {number} _to @param {any} ev */
export function onAdvance(s, _from, _to, ev) {
  if (ev?.kind !== "tick") return;
  tick(s);
  s.schedule.push({ at: new Date(Date.parse(s.now) + H).toISOString(), kind: "tick", ref: null });
}

/**
 * `/check` passport (core 03607ff shape). 404 for an unknown token, 429 past 20 checks per sim
 * minute for one user. @param {any} s @param {string} token @param {number|string} user_id
 * @returns {{status:number, body:any}}
 */
export function check(s, token, user_id) {
  const min = Date.parse(s.now) - 60e3;
  const n =
    s.check_log.filter((/** @type {any} */ c) => c.user_id === user_id && Date.parse(c.at) > min)
      .length;
  if (n >= 20) return { status: 429, body: { error: "rate_limited" } };
  s.check_log.push({ user_id, at: s.now });
  const t = String(token ?? "").trim();
  const o = s.orders.find((/** @type {any} */ x) => x.token === t);
  if (!o) return { status: 404, body: { error: "not_found" } };
  const shop = s.users.find((/** @type {any} */ u) => u.user_id === o.seller_id);
  const key = s.seller_keys.find((/** @type {any} */ k) => k.id === o.seller_key_id);
  const rest = o.package_usd - o.used_usd;
  /** @type {Record<string, number>} */
  const daily = {};
  for (const u of s.usage) {
    if (u.order_id === o.id) {
      daily[u.at.slice(0, 10)] = (daily[u.at.slice(0, 10)] || 0) + u.cost_usd;
    }
  }
  return {
    status: 200,
    body: {
      result: {
        key_last8: t.slice(-8),
        shop_name: shop.shop_name || shop.username,
        model: o.models[0],
        status: o.token_revoked ? "revoked" : o.status,
        spent_usd: o.used_usd,
        remaining_usd: rest,
        remaining_tokens: null,
        remaining_pct: Math.round(rest / o.package_usd * 100),
        expires_at: o.expires_at,
        rpm_limit: key?.rpm_limit ?? null,
        tpm_limit: key?.tpm_limit ?? null,
        hard_limit_usd: o.package_usd,
        start_tokens: 0,
        demo: true,
      },
      daily: Object.entries(daily).map(([date, spent_usd]) => ({ date, spent_usd })),
    },
  };
}
