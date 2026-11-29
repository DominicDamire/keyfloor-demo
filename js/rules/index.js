// @ts-check
// Every rules file. Each may export onAdvance(state, from, to, ev): sim.advance() calls it for
// each due schedule event (ev = that event, state.now = ev.at) and once for the tail of the
// step (ev = null). from/to are ms timestamps of the sub-interval being run.
import * as core from "./core.js";
import * as orders from "./orders.js";
import * as gateway from "./gateway.js";
import * as seller from "./seller.js";
import * as buyads from "./buyads.js";
import * as tenders from "./tenders.js";
import * as auction from "./auction.js";
import * as disputes from "./disputes.js";
import * as wallet from "./wallet.js";
import * as admin from "./admin.js";

/** @type {{onAdvance?: (s:any, from:number, to:number, ev:any)=>void, [k: string]: unknown}[]} */
export const RULES = [
  core,
  orders,
  gateway,
  seller,
  buyads,
  tenders,
  auction,
  disputes,
  wallet,
  admin,
];
