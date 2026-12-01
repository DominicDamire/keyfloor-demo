// @ts-check
// Every rules file. Each may export onAdvance(state, from, to, ev): sim.advance() calls it for
// each due schedule event (ev = that event, state.now = ev.at) and once for the tail of the
// step (ev = null). from/to are ms timestamps of the sub-interval being run.
import * as core from "./core.js?v=061c0ce";
import * as orders from "./orders.js?v=061c0ce";
import * as gateway from "./gateway.js?v=061c0ce";
import * as seller from "./seller.js?v=061c0ce";
import * as buyads from "./buyads.js?v=061c0ce";
import * as tenders from "./tenders.js?v=061c0ce";
import * as auction from "./auction.js?v=061c0ce";
import * as disputes from "./disputes.js?v=061c0ce";
import * as wallet from "./wallet.js?v=061c0ce";
import * as admin from "./admin.js?v=061c0ce";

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
