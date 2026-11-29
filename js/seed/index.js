// @ts-check
// Builds the SEED state. Imports every seed file; object seeds (later slices) may export
// seed(state) and run after the ledger. They add objects only, never ledger rows.
import { MODELS, NOW, settings, users } from "./base.js";
import { seedLedger } from "./ledger.js";
import * as orders from "./orders.js";
import * as seller from "./seller.js";
import * as buyads from "./buyads.js";
import * as tenders from "./tenders.js";
import * as auction from "./auction.js";
import * as chat from "./chat.js";
import * as wallet from "./wallet.js";
import { DATA_VERSION } from "../store.js";

/** @type {{seed?: (s:any)=>void}[]} */
const OBJECTS = [seller, orders, buyads, tenders, auction, chat, wallet];

/** @returns {any} */
export function buildSeed() {
  const s = {
    data_version: DATA_VERSION,
    now: NOW,
    persona: 1,
    lite_pro: "auto",
    seq: {
      order: 24118,
      tender: 6,
      lot: 5,
      ad: 5,
      sell_ad: 1,
      key: 1,
      user: 24,
      txn: 1,
      item: 1,
      dispute: 1,
      msg: 1,
      withdrawal: 1,
      notif: 1,
      reject: 1,
    },
    settings: settings(),
    settings_events: [],
    models: structuredClone(MODELS),
    users: users(),
    seller_keys: [],
    sell_ads: [],
    buy_ads: [],
    tenders: [],
    lots: [],
    disputes: [],
    withdrawals: [],
    validator_rejects: [],
    backfill_groups: [],
    orders: [],
    usage: [],
    chats: [],
    schedule: [],
    notifications: [],
    check_log: [],
    ledger: [],
  };
  seedLedger(s);
  for (const m of OBJECTS) m.seed?.(s);
  s.schedule.sort((/** @type {any} */ a, /** @type {any} */ b) =>
    Date.parse(a.at) - Date.parse(b.at)
  );
  return s;
}
