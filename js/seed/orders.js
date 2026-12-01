// @ts-check
// SEED §c/§d orders and KP-24117's 10 usage rows (objects only). Money fields are read back
// from the opening ledger so the objects can never disagree with it.
import { bal } from "../ledger.js?v=4beb2db";
import { msk } from "../fmt.js?v=4beb2db";
import { KIRILL, KP24117_USAGE } from "./ledger.js?v=4beb2db";
import { nextTick, tokenFor } from "../rules/gateway.js?v=4beb2db";
import { DAY } from "../rules/core.js?v=4beb2db";
import { nextId } from "../store.js?v=4beb2db";

const SONNET_HAIKU = ["claude-sonnet-5.5", "claude-haiku-5.5"];
const TF = ["claude-opus-5.5", "claude-sonnet-5.5", "claude-haiku-5.5"];
const NV = ["gpt-6.1-terra", "gpt-6.1-sol", "gpt-6.2-astra"];

/** [id, seller, key last4, %, models, source, ref, closed_at MSK | null] */
/** @type {[string, string, string, number, string[], string, string|null, string|null][]} */
const ORDERS = [
  ["KP-23455", "NeuralVault", "T4c8", 64, NV, "p2p_sell", null, "2026-11-20 09:45"],
  ["KP-23811", "TokenForge", "Lk2w", 70, TF, "p2p_sell", null, "2026-11-18 12:00"],
  ...KIRILL.map((
    [id, , , , , at, closed],
  ) => /** @type {[string, string, string, number, string[], string, null, string|null]} */ ([
    id,
    "kirill_tokens",
    "9f3K",
    66,
    SONNET_HAIKU,
    "p2p_sell",
    null,
    closed ? at : null,
  ])),
  ["KP-24063", "dev_sasha", "Rt8v", 70, ["gemini-3-flash"], "p2p_buy", "ad:4", null],
  ["KP-24080", "TokenForge", "Lk2w", 70, ["claude-sonnet-5.5"], "tender", "tender:4", null],
  ["KP-24086", "NeuralVault", "T4c8", 62, ["gpt-6.1-terra"], "auction", "lot:3", null],
  ["KP-24117", "NeuralVault", "T4c8", 64, NV, "p2p_sell", null, null],
];

/** @param {any} s */
export function seed(s) {
  for (const [id, seller, last4, pct, models, source, ref, closed] of ORDERS) {
    const rows = s.ledger.filter((/** @type {any} */ r) => r.order_id === id);
    const buy = rows.find((/** @type {any} */ r) => r.kind === "purchase" && r.amount_usd < 0);
    const u = s.users.find((/** @type {any} */ x) => x.username === seller);
    const charges = rows.filter((/** @type {any} */ r) => r.kind === "charge" && r.amount_usd < 0);
    const charged = -charges.reduce(
      (/** @type {number} */ x, /** @type {any} */ r) => x + r.amount_usd,
      0,
    );
    const deposit = s.ledger.filter((/** @type {any} */ r) =>
      r.kind === "deposit_lock" && r.account === `user:${u.user_id}:deposit` &&
      (r.order_id === id || (source === "auction" && r.order_id === null && r.ref === ref))
    ).reduce((/** @type {number} */ x, /** @type {any} */ r) => x + r.amount_usd, 0);
    const paid = -buy.amount_usd;
    const created = buy.created_at;
    const expires = new Date(Date.parse(created) + s.settings.package_days * DAY).toISOString();
    const status = closed ? "closed" : "active";
    const kp = id === "KP-24117";
    s.orders.push({
      id,
      buyer_id: Number(buy.account.split(":")[1]),
      seller_id: u.user_id,
      seller_key_id: s.seller_keys.find((/** @type {any} */ k) =>
        k.user_id === u.user_id && k.key_last4 === last4
      ).id,
      models,
      price_pct: pct,
      package_usd: Math.round(paid * 100 / pct),
      paid_usd: paid,
      used_usd: Math.round(charged * 100 / pct),
      charged_usd: charged,
      fee_pct: s.settings.fee_pct,
      fee_payer: s.settings.fee_payer,
      deposit_usd: deposit,
      status,
      source,
      ref,
      token: kp ? "pz_7Hc2Qm9xWv4Lp8RtNq5ZkB0yUe6sDj1GoA2iVhw3f9a" : tokenFor(id),
      token_revoked: !!closed,
      created_at: created,
      token_at: kp ? msk("2026-11-29 14:21") : created,
      first_use_at: kp ? msk("2026-11-29 14:24") : charges[0]?.created_at ?? null,
      last_charge_at: charges.at(-1)?.created_at ?? null,
      expires_at: expires,
      closed_at: closed ? msk(closed) : null,
    });
    if (!closed) s.schedule.push({ at: expires, kind: "expire", ref: id });
    if (!closed && bal(s, "escrow:" + id) !== paid - charged) {
      throw new Error("seed/orders: escrow of " + id + " disagrees with the ledger");
    }
  }
  for (const [time, model, tin, tout] of KP24117_USAGE) {
    const m = s.models.find((/** @type {any} */ x) => x.id === model);
    const cost = Math.round(Number(tin) * m.in + Number(tout) * m.out);
    s.usage.push({
      id: nextId(s, "usage"),
      order_id: "KP-24117",
      at: msk("2026-11-29 " + time),
      model,
      in_tokens: tin,
      out_tokens: tout,
      cost_usd: cost,
      charged_usd: Math.round(cost * 64 / 100),
    });
  }
  s.schedule.push({ at: nextTick(s.now), kind: "tick", ref: null });
}
