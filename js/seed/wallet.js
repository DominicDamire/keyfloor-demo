// @ts-check
// SEED §d withdrawals (objects only; their ledger rows live in seed/ledger.js).
import { msk } from "../fmt.js?v=061c0ce";

/** [user_id, $, status, MSK time, network, address_masked, auto] */
const W = /** @type {const} */ ([
  [1, 250, "pending", "2026-11-27 10:00", "TON", "UQB4…7kF2", false],
  [2, 600, "pending", "2026-11-29 12:05", "TRC20", "TKr8…3nPq", false],
  [1, 90, "paid", "2026-11-05 11:05", "TRC20", "TQ7m…9vXa", true],
]);

/** @param {any} s */
export function seed(s) {
  for (const [user_id, usd, status, t, network, address_masked, auto] of W) {
    const at = msk(t);
    const kind = status === "paid" ? "withdraw_paid" : "withdraw_request";
    const row = s.ledger.find((/** @type {any} */ r) =>
      r.kind === kind && r.created_at === at && r.account.startsWith(`user:${user_id}:`)
    );
    s.withdrawals.push({
      id: s.seq.withdrawal++,
      user_id,
      amount_usd: usd * 1e6,
      asset: "USDT",
      network,
      address_masked,
      created_at: at,
      auto,
      checks: [],
      status,
      decided_at: status === "paid" ? at : null,
      decided_by: status === "paid" ? "auto" : null,
      reason: null,
      ledger_txn_id: row?.txn_id ?? null,
    });
  }
}
