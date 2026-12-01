// @ts-check
// Every rules file. Each may export onAdvance(state, from, to, ev): sim.advance() calls it for
// each due schedule event (ev = that event, state.now = ev.at) and once for the tail of the
// step (ev = null). from/to are ms timestamps of the sub-interval being run.
import * as core from "./core.js?v=4beb2db";
import * as orders from "./orders.js?v=4beb2db";
import * as gateway from "./gateway.js?v=4beb2db";
import * as seller from "./seller.js?v=4beb2db";
import * as buyads from "./buyads.js?v=4beb2db";
import * as tenders from "./tenders.js?v=4beb2db";
import * as auction from "./auction.js?v=4beb2db";
import * as disputes from "./disputes.js?v=4beb2db";
import * as wallet from "./wallet.js?v=4beb2db";
import * as admin from "./admin.js?v=4beb2db";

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
