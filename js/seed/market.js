// @ts-check
// DEMO DATA: a busy live market on top of the SEED fixtures (runs last). 31 sellers, 17 buyers,
// sell ads on 62 models, buy ads, tenders, lots, 30 days of deals, deposits and withdrawals.
// Everything is relative to state.now and drawn from a seeded PRNG (never Math.random), so the
// data is identical on every build and never goes stale. Model ids are the 18 market models plus
// ids from assets/catalog/catalog.json (tests/seed-market.test.js checks each one exists).
// Unlike the other seed files this one also writes ledger rows (history), then re-sorts the
// ledger by time. Existing users 1–23 end with exactly the wallet the opening ledger gave them.
import { move, post } from "../ledger.js?v=b08917e";
import { D, DAY, quote } from "../rules/core.js?v=b08917e";
import { DEMO_ID0, DEMO_KEYS, nextId } from "../store.js?v=b08917e";
import { tokenFor } from "../rules/gateway.js?v=b08917e";
import { user as mkUser } from "./base.js?v=b08917e";

const H = 3600e3;
const $ = (/** @type {number} */ usd) => Math.round(usd * 1e6);
/** ids of the demo rows start at DEMO_ID0, so the counters the fixtures expect (next tender, lot, ad...) are untouched */
const OWN = /** @type {Record<string, number>} */ ({});
const own = (/** @type {string} */ k) => {
  if (!DEMO_KEYS.has(k)) throw new Error(`demo id key ${k} is not in DEMO_KEYS (js/store.js)`);
  return OWN[k] = (OWN[k] ?? DEMO_ID0 - 1) + 1;
};
const U = (/** @type {number} */ id, /** @type {string} */ sub) => `user:${id}:${sub}`;
const isOld = (/** @type {number} */ id) => id <= 23;

/** mulberry32 @param {number} a */
const prng = (a) => () => {
  a = (a + 0x6D2B79F5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
let r = prng(20261129);
const int = (/** @type {number} */ a, /** @type {number} */ b) => a + Math.floor(r() * (b - a + 1));
const pick = (/** @type {any[]} */ xs) => xs[Math.floor(r() * xs.length)];
const chance = (/** @type {number} */ p) => r() < p;
const round5 = (/** @type {number} */ x, /** @type {number} */ q = 5) =>
  Math.max(q, Math.round(x / q) * q);
const shuffle = (/** @type {any[]} */ xs) =>
  xs.map((x) => [r(), x]).sort((a, b) => a[0] - b[0]).map((p) => p[1]);
const hex = (/** @type {number} */ n) =>
  Array.from({ length: n }, () => int(0, 15).toString(16)).join("");
const ALNUM = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const last4 = () => Array.from({ length: 4 }, () => ALNUM[int(0, ALNUM.length - 1)]).join("");

/** [id, key provider, kind, ads, base % of official price] — 18 market models, then catalog ids. */
/** @type {[string, string, string, number, number][]} */
const MODELS = [
  ["gpt-6.2-astra", "OpenAI", "text", 7, 66],
  ["gpt-6.1-sol", "OpenAI", "text", 6, 64],
  ["gpt-6.1-terra", "OpenAI", "text", 6, 64],
  ["gpt-6-luna", "OpenAI", "text", 5, 70],
  ["gpt-image-2.6-sunburst", "OpenAI", "image", 4, 72],
  ["gpt-realtime-2.1", "OpenAI", "text", 3, 70],
  ["claude-fable-5.2", "Anthropic", "text", 6, 68],
  ["claude-opus-5.5", "Anthropic", "text", 8, 67],
  ["claude-sonnet-5.5", "Anthropic", "text", 8, 66],
  ["claude-haiku-5.5", "Anthropic", "text", 6, 69],
  ["gemini-3.1-pro", "Google", "text", 6, 69],
  ["gemini-3-pro", "Google", "text", 4, 70],
  ["gemini-3-flash", "Google", "text", 5, 71],
  ["gemini-3.1-flash-lite", "Google", "text", 4, 72],
  ["deepseek-v4-pro", "OpenRouter", "text", 5, 62],
  ["qwen3.8-27b", "OpenRouter", "text", 4, 60],
  ["llama-4-maverick", "OpenRouter", "text", 4, 58],
  ["mistral-large-4", "OpenRouter", "text", 3, 63],
  ["anthropic/claude-opus-4.5", "Anthropic", "text", 3, 68],
  ["anthropic/claude-sonnet-4.5", "Anthropic", "text", 3, 67],
  ["anthropic/claude-haiku-4.5", "Anthropic", "text", 2, 70],
  ["openai/gpt-4.1", "OpenAI", "text", 3, 66],
  ["openai/gpt-4o", "OpenAI", "text", 3, 65],
  ["openai/gpt-5", "OpenAI", "text", 3, 67],
  ["openai/gpt-4o-mini", "OpenAI", "text", 2, 72],
  ["openai/gpt-4.1-mini", "OpenAI", "text", 2, 71],
  ["google/gemini-2.5-pro", "Google", "text", 3, 69],
  ["google/gemini-2.5-flash", "Google", "text", 2, 72],
  ["google/gemini-3-flash-preview", "Google", "text", 2, 71],
  ["x-ai/grok-4.3", "SpaceXSI", "text", 2, 68],
  ["x-ai/grok-4.5", "SpaceXSI", "text", 2, 69],
  ["x-ai/grok-4.7", "SpaceXSI", "text", 2, 70],
  ["deepseek/deepseek-v3.2", "DeepSeek", "text", 3, 62],
  ["deepseek/deepseek-r1-0528", "DeepSeek", "text", 2, 63],
  ["deepseek/deepseek-v4-flash", "DeepSeek", "text", 2, 61],
  ["mistralai/codestral-2508", "Mistral", "text", 2, 66],
  ["mistralai/devstral-2512", "Mistral", "text", 2, 67],
  ["mistralai/ministral-14b-2512", "Mistral", "text", 1, 64],
  ["meta/muse-spark-1.2", "Meta", "text", 2, 66],
  ["meta/muse-glimmer-30b", "Meta", "text", 1, 65],
  ["qwen/qwen-plus", "Qwen", "text", 2, 63],
  ["qwen/qwen3-235b-a22b-2507", "Qwen", "text", 2, 62],
  ["qwen/qwen3-14b", "Qwen", "text", 1, 60],
  ["fal/fal-ai/recraft-20b", "Recraft", "image", 2, 76],
  ["fal/fal-ai/gemini-3-pro-image-preview", "Google", "image", 2, 74],
  ["fal/microsoft/mai-image-2.5", "Microsoft", "image", 1, 75],
  ["fal/xai/grok-imagine-image/edit", "xAI", "image", 1, 73],
  ["fal/fal-ai/ernie-image", "Baidu", "image", 1, 70],
  ["fal/alibaba/qwen-image-3/text-to-image", "Alibaba", "image", 1, 72],
  ["fal/fal-ai/veo3.1", "Google", "video", 2, 80],
  ["fal/fal-ai/kling-video/v2.6/pro/image-to-video", "Kling", "video", 2, 78],
  ["fal/fal-ai/wan/v2.7/text-to-video", "Alibaba", "video", 1, 76],
  ["fal/xai/grok-imagine-video/edit-video", "xAI", "video", 1, 79],
  ["fal/fal-ai/minimax/hailuo-2.3/pro/image-to-video", "MiniMax", "video", 1, 77],
  ["fal/bytedance/seedance-2.5/us/draft/complete", "ByteDance", "video", 1, 82],
  ["elevenlabs/eleven_flash_v2", "ElevenLabs", "audio", 2, 74],
  ["deepgram/base", "Deepgram", "audio", 1, 70],
  ["openai/gpt-4o-mini-transcribe", "OpenAI", "audio", 1, 72],
  ["cloudflare/@cf/openai/whisper", "Cloudflare", "audio", 1, 68],
  ["aws_polly/neural", "AWS Polly", "audio", 1, 73],
  ["mistral/voxtral-mini-2602", "Mistral", "audio", 1, 71],
  ["fal/cassetteai/music-generator", "Cassette AI", "audio", 1, 77],
];
export const DEMO_MODEL_IDS = MODELS.map((m) => m[0]);

/** [username, shop_name|null, tier] — merchant (300+ deals), verified, or new (joined < 30 days ago). */
/** @type {[string, string|null, string][]} */
const SELLERS = [
  ["prism_api", "Prism API", "merchant"],
  ["helios_tokens", "Helios Tokens", "merchant"],
  ["quanta_keys", "Quanta Keys", "merchant"],
  ["nordlight_ai", "Nordlight AI", "merchant"],
  ["byteharbor", "ByteHarbor", "merchant"],
  ["kite_compute", "Kite Compute", "merchant"],
  ["lambdashop", "LambdaShop", "merchant"],
  ["tessera_ai", "Tessera AI", "merchant"],
  ["vector_bazaar", "Vector Bazaar", "verified"],
  ["cobalt_tokens", "Cobalt Tokens", "verified"],
  ["aurora_gateway", "Aurora Gateway", "verified"],
  ["monolith_ai", "Monolith AI", "verified"],
  ["pixel_forge", "Pixel Forge", "verified"],
  ["zenith_compute", "Zenith Compute", "verified"],
  ["atlas_keys", "Atlas Keys", "verified"],
  ["rapidtokens", "RapidTokens", "new"],
  ["ilya_ml", null, "verified"],
  ["vlad.ai", null, "verified"],
  ["max_prompt", null, "verified"],
  ["sergey_dev", null, "verified"],
  ["anya_codes", null, "verified"],
  ["roman_gpu", null, "verified"],
  ["dmitry_k", null, "verified"],
  ["olga_data", null, "verified"],
  ["yura_llm", null, "verified"],
  ["tanya_ai", null, "new"],
  ["bogdan_t", null, "new"],
  ["egor.keys", null, "new"],
  ["katya_nlp", null, "new"],
  ["sasha_infra", null, "verified"],
  ["gleb_ops", null, "verified"],
];
/** @type {[string, string|null][]} */
const BUYERS = [
  ["andrey_ml", null],
  ["marina_s", null],
  ["leo_prompt", null],
  ["vika_dev", null],
  ["timur.ai", null],
  ["nastya_k", null],
  ["igor_data", null],
  ["polina_x", null],
  ["zhenya_ops", null],
  ["fedor_t", null],
  ["alina_ds", null],
  ["gosha_dev", null],
  ["studio_lumen", "ООО «Люмен»"],
  ["agency_nova", "ИП Новиков"],
  ["botfarm_ru", "ООО «Бот-Ферма»"],
  ["dasha_ui", null],
  ["kolya_py", null],
];
const BG = ["#EFE5F6", "#E3E8F7", "#E1F1EC", "#F6EBDD", "#ECEDEF", "#DFEFF5", "#F6E3E6", "#F1F4F8"];
const TIERS = ["Tier 1", "Tier 2", "Tier 3", "Tier 4", "Tier 5", "Кредиты"];
const RPM = [1000, 2000, 4000, 5000, 10000];

/** @param {any} s */
export function seed(s) {
  for (const k of Object.keys(OWN)) delete OWN[k];
  r = prng(20261129); // a fresh stream per build: same data every time
  const NOW = Date.parse(s.now);
  const iso = (/** @type {number} */ ms) => new Date(ms).toISOString();
  const ago = (/** @type {number} */ hours) => NOW - hours * H;
  const st = s.settings;
  const uOf = (/** @type {number} */ id) =>
    s.users.find((/** @type {any} */ u) => u.user_id === id);

  // ---- time-ordered event queue + running balance of OUR rows (a user's opening wallet is never spent) ----
  /** @type {Record<string, number>} */
  const run = {};
  /** @type {Record<number, number>} */
  const lastAt = {};
  /** @type {{at:number, run:(at:string)=>void}[]} */
  const ev = [];
  /** queue an action; kept sorted so actions queued while running land in order */
  const at = (/** @type {number} */ t, /** @type {(at:string)=>void} */ f) => {
    const e = { at: Math.min(t, NOW), run: f };
    let lo = 0, hi = ev.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (ev[m].at <= e.at) lo = m + 1;
      else hi = m;
    }
    ev.splice(lo, 0, e);
  };
  /** ledger move; tops the payer up first when their own history would go negative */
  const mv = (
    /** @type {string} */ kind,
    /** @type {string} */ from,
    /** @type {string} */ to,
    /** @type {number} */ amt,
    /** @type {any} */ o,
  ) => {
    if (amt <= 0) return null;
    if (from.endsWith(":available") && (run[from] || 0) < amt) {
      const gap = amt - (run[from] || 0), id = +from.split(":")[1];
      const top = isOld(id) ? gap : Math.ceil(gap / $(10)) * $(10);
      move(s, "topup", "external", from, top, {
        at: iso(Date.parse(o.at) - 1000),
        memo: "пополнение USDT",
      });
      run[from] = (run[from] || 0) + top;
    }
    const txn = move(s, kind, from, to, amt, o);
    run[from] = (run[from] || 0) - amt;
    run[to] = (run[to] || 0) + amt;
    for (const a of [from, to]) {
      const m = a.match(/^user:(\d+):/);
      if (m) lastAt[+m[1]] = Math.max(lastAt[+m[1]] || 0, Date.parse(o.at));
    }
    return txn;
  };

  // ---- users, keys ----
  const sellers = SELLERS.map(([username, shop, tier], i) => {
    const isNew = tier === "new", merchant = tier === "merchant";
    const joined = isNew ? ago(24 * int(4, 22)) : ago(24 * int(45, 700));
    const deals = merchant ? int(310, 4800) : isNew ? int(0, 24) : int(40, 290);
    const online = chance(0.68);
    const u = mkUser({
      user_id: nextId(s, "user"),
      username,
      shop_name: shop,
      avatar: (shop ?? username).replace(/[^A-Za-zА-Яа-я0-9 ]/g, "").split(" ").map((w) => w[0])
        .join("")
        .slice(0, 2).toUpperCase(),
      avatar_bg: BG[i % BG.length],
      is_seller: true,
      created_at: iso(joined),
      online,
      last_seen: iso(online ? NOW - int(0, 4) * 60e3 : NOW - int(8, 3000) * 60e3),
      stats: {
        deals,
        success_pct: Math.round((merchant ? 98.6 + r() * 1.3 : 95 + r() * 4.5) * 100) / 100,
        uptime_pct: isNew
          ? null
          : Math.round((merchant ? 99.5 + r() * 0.49 : 97.5 + r() * 1.9) * 100) / 100,
        p50_ms: int(310, 760),
        disputes: Math.floor(deals * r() * (merchant ? 0.012 : 0.04)),
        reviews_up: Math.floor(deals * 0.85),
        reviews_down: Math.floor(deals * r() * 0.03),
      },
    });
    s.users.push(u);
    return {
      u,
      isNew,
      joined,
      keys: /** @type {Map<string, any>} */ (new Map()),
      ads: /** @type {any[]} */ ([]),
    };
  });
  const buyers = BUYERS.map(([username, company], i) => {
    const u = mkUser({
      user_id: nextId(s, "user"),
      username,
      avatar: username.slice(0, 2).toUpperCase(),
      avatar_bg: BG[(i + 3) % BG.length],
      is_company: !!company,
      company_name: company,
      created_at: iso(ago(24 * int(25, 120))),
      online: chance(0.3),
      last_seen: iso(NOW - int(1, 5000) * 60e3),
    });
    s.users.push(u);
    return u;
  });
  const newBuyerIds = buyers.map((u) => u.user_id);
  const oldBuyerIds = [11, 12, 13, 14, 15, 16, 17, 18, 19, 20];

  /** the seller's key for a provider (creates it) */
  const keyFor = (/** @type {any} */ sl, /** @type {string} */ provider) => {
    let k = sl.keys.get(provider);
    if (!k) {
      k = {
        id: own("key"),
        user_id: sl.u.user_id,
        label: sl.keys.size === 0 ? "Основной" : "Ключ " + (sl.keys.size + 1),
        provider,
        tier: pick(TIERS),
        rpm_limit: pick(RPM),
        tpm_limit: null,
        key_last4: last4(),
        fingerprint: hex(64),
        status: "active",
        checked_at: sl.u.created_at,
        verified: sl.u.stats.deals > 40 || chance(0.4),
        created_at: sl.u.created_at,
        failed_at: null,
        fail_code: null,
      };
      sl.keys.set(provider, k);
      s.seller_keys.push(k);
    }
    return k;
  };

  // ---- sell ads ----
  /** @type {any[]} */
  const myAds = [];
  for (const [id, prov, kind, n, base] of MODELS) {
    const chosen = sellers.map((x) => ({ x, w: r() + (x.keys.has(prov) ? 0.35 : 0) }))
      .sort((a, b) => b.w - a.w).slice(0, n).map((o) => o.x);
    for (const x of chosen) {
      const key = keyFor(x, prov);
      const media = kind !== "text";
      const volume = round5(
        Math.exp(Math.log(media ? 60 : 150) + r() * Math.log(media ? 12 : 40)),
        10,
      );
      const min = Math.min(volume, pick(media ? [5, 10, 10, 20] : [10, 10, 20, 50, 50, 100]));
      const ad = {
        id: own("sell_ad"),
        user_id: x.u.user_id,
        models: [id],
        pct: Math.min(90, Math.max(55, Math.round((base + (r() - 0.5) * 12) * 2) / 2)),
        volume_usd: $(volume),
        min_usd: $(min),
        max_usd: $(Math.max(min, Math.min(volume, pick([200, 500, 1000, 3000, 5000])))),
        seller_key_id: key.id,
        on: chance(0.93),
      };
      x.ads.push(ad);
      myAds.push(ad);
      s.sell_ads.push(ad);
    }
  }
  // seller deposits: live volume must fit 3 × deposit; a new seller is capped at $150
  for (const x of sellers) {
    if (x.isNew) {
      const cap = $(Math.max(10, Math.floor(150 / Math.max(1, x.ads.length))));
      for (const ad of x.ads) {
        ad.volume_usd = Math.min(ad.volume_usd, cap);
        ad.min_usd = Math.min(ad.min_usd, ad.volume_usd);
        ad.max_usd = Math.min(Math.max(ad.max_usd, ad.min_usd), ad.volume_usd);
      }
    }
    const vol = x.ads.filter((/** @type {any} */ a) => a.on).reduce(
      (/** @type {number} */ n, /** @type {any} */ a) => n + a.volume_usd / 1e6,
      0,
    );
    const pledge = Math.max(50, Math.ceil(vol / 3 / 50) * 50 + 50);
    at(Date.parse(x.u.created_at), (t) => {
      mv(
        "topup",
        "external",
        U(x.u.user_id, "available"),
        $(pledge + Math.round(pledge * 0.4 + 60)),
        { at: t, memo: "пополнение USDT" },
      );
      mv("deposit_lock", U(x.u.user_id, "available"), U(x.u.user_id, "deposit"), $(pledge), {
        at: t,
        memo: "залог продавца",
      });
    });
  }
  for (const u of buyers) {
    at(
      Date.parse(u.created_at),
      (t) =>
        mv("topup", "external", U(u.user_id, "available"), $(round5(int(100, 1500), 50)), {
          at: t,
          memo: "пополнение USDT",
        }),
    );
  }

  // ---- deals (collected first; ids and money come afterwards) ----
  /** @type {any[]} */
  const deals = [];
  const adPool = myAds.filter((a) => a.on);
  // fresh deals and k_orlov's own come from the 18 market models; older deals use any ad
  const marketPool = adPool.filter((/** @type {any} */ a) => !a.models[0].includes("/"));
  const stampAgo = (/** @type {number} */ days) => {
    const d = new Date(NOW - days * DAY);
    d.setUTCHours(
      pick([9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22]) - 3,
      int(0, 59),
      int(0, 59),
      0,
    );
    return Math.min(d.getTime(), NOW - 20 * 60e3);
  };
  const randState = (/** @type {number} */ age) => {
    const x = r();
    if (age >= 8) {
      return x < 0.8 ? "closed" : x < 0.9 ? "refund" : x < 0.96 ? "seller_won" : "closed";
    }
    if (age >= 1.5) {
      return x < 0.4
        ? "use"
        : x < 0.62
        ? "closed"
        : x < 0.72
        ? "paid"
        : x < 0.8
        ? "refund"
        : x < 0.88
        ? "dispute"
        : x < 0.94
        ? "seller_won"
        : "use";
    }
    return x < 0.3 ? "paid" : x < 0.85 ? "use" : "closed";
  };
  const buyerPool = [...newBuyerIds, ...newBuyerIds, ...oldBuyerIds.slice(0, 6)];
  for (let day = 29.5; day > 0.1; day -= 1) {
    const n = int(5, 9) + (day < 6 ? 3 : 0);
    for (let i = 0; i < n; i++) {
      const age = day + r() - 0.5;
      const ad = pick(age < 0.5 ? marketPool : adPool);
      let buyer = pick(buyerPool);
      let state = randState(age);
      if (isOld(buyer)) {
        if (age < 3) buyer = pick(newBuyerIds);
        else if (state === "use" || state === "paid" || state === "dispute") state = "closed";
      }
      const V = Math.max(
        ad.min_usd,
        $(round5(Math.min(ad.max_usd / 1e6, ad.volume_usd / 1e6 * (0.05 + r() * 0.4)), 5)),
      );
      deals.push({ buyer, ad, V: Math.min(V, ad.max_usd), t0: stampAgo(age), state });
    }
  }
  // the default persona k_orlov (#1): every state
  for (
    const [age, V, state] of /** @type {[number, number, string][]} */ ([
      [27, 50, "closed"],
      [22, 100, "closed"],
      [18, 30, "refund"],
      [14, 60, "closed"],
      [9, 40, "seller_won"],
      [5.5, 80, "closed"],
      [3.2, 50, "use"],
      [1.8, 120, "use"],
      [0.9, 30, "paid"],
      [0.4, 40, "dispute"],
    ])
  ) {
    const fit = marketPool.filter((a) => a.volume_usd >= $(V) && a.max_usd >= $(V));
    const ad = pick(fit.length ? fit : marketPool);
    deals.push({ buyer: 1, ad, V: Math.max($(V), ad.min_usd), t0: stampAgo(age), state });
  }
  for (let i = 0; i < 4; i++) { // packages that ran out of time (bought 31–38 days ago)
    deals.push({
      buyer: pick(newBuyerIds),
      ad: pick(adPool),
      V: $(round5(int(20, 200))),
      t0: stampAgo(31 + i * 2),
      state: "expired",
    });
  }

  // ---- buy requests ----
  /** @type {any[]} */
  const myBuyAds = [];
  const multi = MODELS.filter((m) => m[3] >= 2);
  const BUY_STATES = [
    "active",
    "active",
    "active",
    "active",
    "active",
    "active",
    "active",
    "active",
    "active",
    "filled",
    "filled",
    "filled",
    "partial",
    "partial",
    "cancelled",
    "cancelled",
    "paused",
    "active",
  ];
  for (const status of BUY_STATES) {
    const [model, , kind, , base] = pick(multi);
    const vol = round5(kind !== "text" ? int(40, 300) : int(100, 2500), 10);
    const pct = Math.round((base - 2 - r() * 6) * 2) / 2;
    const created = stampAgo(
      status === "filled" || status === "partial" ? 3 + r() * 12 : r() * 9 + 0.1,
    );
    const buyer = status === "filled" ? pick(oldBuyerIds) : pick(newBuyerIds);
    const a = {
      id: own("ad"),
      user_id: buyer,
      model,
      max_pct: pct,
      volume_usd: $(vol),
      min_order_usd: $(Math.min(vol, pick([10, 20, 50]))),
      remaining_usd: $(vol),
      frozen_usd: 0,
      status: status === "partial" ? "active" : status,
      order_ids: /** @type {string[]} */ ([]),
      created_at: iso(created),
      cancelled: status === "cancelled",
    };
    s.buy_ads.push(a);
    myBuyAds.push(a);
    const ref = "ad:" + a.id, whole = quote($(vol), pct);
    at(
      created,
      (t) =>
        mv("freeze", U(buyer, "available"), U(buyer, "frozen"), whole, {
          at: t,
          ref,
          memo: "заморозка под заявку",
        }),
    );
    if (status === "cancelled") {
      at(
        created + 5 * H,
        (t) =>
          mv("unfreeze", U(buyer, "frozen"), U(buyer, "available"), whole, {
            at: t,
            ref,
            memo: "заявка снята",
          }),
      );
    }
    if (status === "filled" || status === "partial") {
      const sold = status === "filled" ? vol : round5(vol * 0.4, 10);
      const sl = pick(myAds.filter((x) => x.models[0] === model).concat(adPool.slice(0, 0)));
      const seller = sl ?? pick(adPool);
      const dealPct = Math.min(pct, seller.pct);
      const d = {
        buyer,
        ad: { ...seller, models: [model], pct: dealPct },
        V: $(sold),
        t0: created + int(2, 30) * H / 4,
        state: isOld(buyer) ? "closed" : pick(["closed", "use", "closed"]),
        source: "p2p_buy",
        ref,
        frozenRef: ref,
        unfreezeRest: status === "filled" ? whole - quote($(sold), dealPct) : 0,
        onId: (/** @type {string} */ id) => a.order_ids.push(id),
      };
      deals.push(d);
      a.remaining_usd = $(vol - sold);
      if (status === "filled") a.remaining_usd = 0;
    }
  }

  // ---- tenders ----
  const TEN = /** @type {[string, number, number, number][]} */ ([ // [state, created days ago, bids_until hours from now, bids]
    ["open", 1.2, 30, 2],
    ["open", 2.4, 52, 3],
    ["open", 0.3, 70, 0],
    ["open", 0.8, 40, 1],
    ["open", 1.7, 3, 3],
    ["open", 2.2, 6, 2],
    ["open", 2.9, 1.5, 1],
    ["picking", 3.2, -8, 3],
    ["picking", 3.8, -17, 2],
    ["closed", 7, -150, 3],
    ["closed", 11, -240, 2],
    ["closed", 16, -330, 3],
    ["closed", 22, -500, 2],
    ["expired", 6, -100, 2],
    ["cancelled", 4, 0, 0],
  ]);
  /** @type {any[]} */
  const myTenders = [];
  for (const [state, age, untilH, nBids] of TEN) {
    const [model, prov, , , base] = pick(multi);
    const V = round5(int(100, 1800), 50);
    const max = Math.round(base + 3 + r() * 4);
    const buyer = state === "closed" ? pick(oldBuyerIds) : pick(newBuyerIds);
    const created = NOW - age * DAY,
      until = NOW + untilH * H,
      pickUntil = until + st.tender_pick_hours * H;
    const id = own("tender"), ref = "tender:" + id, budget = quote($(V), max);
    const t = {
      id,
      user_id: buyer,
      model,
      volume_usd: $(V),
      max_pct: max,
      term_days: 30,
      bids_until: iso(until),
      pick_until: iso(pickUntil),
      budget_usd: budget,
      frozen_usd: 0,
      status: state,
      bids: /** @type {any[]} */ ([]),
      created_at: iso(created),
      closed_at: /** @type {string|null} */ (null),
      cancelled: state === "cancelled",
    };
    s.tenders.push(t);
    myTenders.push(t);
    at(
      created,
      (tt) =>
        mv("freeze", U(buyer, "available"), U(buyer, "frozen"), budget, {
          at: tt,
          ref,
          memo: "бюджет тендера",
        }),
    );
    const live = state === "open" || state === "picking";
    if (state === "open") s.schedule.push({ at: t.bids_until, kind: "tender_deadline", ref: id });
    if (live) s.schedule.push({ at: t.pick_until, kind: "tender_pick_end", ref: id });
    const chosen = shuffle(sellers.filter((x) => x.keys.has(prov) || chance(0.3))).slice(0, nBids);
    chosen.forEach((x, i) => {
      const pct = Math.max(50, max - int(1, 8)), winner = state === "closed" && i === 0;
      const bv = winner ? $(V) : $(Math.min(V, round5(V * (0.4 + r() * 0.6), 50)));
      const bidAt = Math.min(
        created + (0.2 + r() * 0.7) * (Math.min(until, NOW) - created),
        NOW - 60e3,
      );
      const b = {
        id: own("bid"),
        user_id: x.u.user_id,
        seller_key_id: keyFor(x, prov).id,
        pct,
        volume_usd: bv,
        deposit_usd: D(st, bv, pct),
        status: winner ? "picked" : live ? "active" : "released",
        order_id: /** @type {string|null} */ (null),
        created_at: iso(bidAt),
      };
      t.bids.push(b);
      /** @type {any} */
      let deal = null;
      if (winner) {
        const pickAt = until + int(1, 8) * H;
        t.closed_at = iso(pickAt);
        deal = {
          buyer,
          ad: { models: [model], pct, seller_key_id: b.seller_key_id, user_id: x.u.user_id },
          V: bv,
          t0: pickAt,
          state: pick(["closed", "use", "closed"]),
          source: "tender",
          ref,
          frozenRef: ref,
          unfreezeRest: budget - quote(bv, pct),
          onId: (/** @type {string} */ oid) => (b.order_id = oid),
        };
        if (isOld(buyer)) deal.state = "closed";
        deals.push(deal);
      }
      if (live || winner || state === "expired") {
        at(
          bidAt,
          (tt) =>
            mv(
              "deposit_lock",
              U(x.u.user_id, "available"),
              U(x.u.user_id, "deposit"),
              b.deposit_usd,
              { at: tt, ref, order_id: deal?.id ?? null, memo: "залог под ставку" },
            ),
        );
      }
      if (state === "expired") {
        at(
          pickUntil,
          (tt) =>
            mv(
              "deposit_release",
              U(x.u.user_id, "deposit"),
              U(x.u.user_id, "available"),
              b.deposit_usd,
              { at: tt, ref, memo: "возврат залога" },
            ),
        );
      }
    });
    if (state === "expired") {
      t.closed_at = iso(pickUntil);
      at(
        pickUntil,
        (tt) =>
          mv("unfreeze", U(buyer, "frozen"), U(buyer, "available"), budget, {
            at: tt,
            ref,
            memo: "бюджет разморожен",
          }),
      );
    }
    if (state === "cancelled") {
      t.closed_at = iso(created + 20 * H);
      at(
        created + 20 * H,
        (tt) =>
          mv("unfreeze", U(buyer, "frozen"), U(buyer, "available"), budget, {
            at: tt,
            ref,
            memo: "тендер отменён",
          }),
      );
    }
  }

  // ---- auction lots ----
  const LOT = /** @type {[string, number, number, number][]} */ ([ // [state, created hours ago, duration hours, bids]
    ["open", 20, 24, 3],
    ["open", 5, 24, 2],
    ["open", 40, 72, 4],
    ["open", 1, 6, 1],
    ["open", 60, 72, 5],
    ["open", 3, 24, 0],
    ["open", 0.5, 6, 2],
    ["open", 70, 72, 3],
    ["won", 60, 24, 3],
    ["won", 100, 72, 2],
    ["won", 150, 72, 4],
    ["won", 200, 72, 2],
    ["no_bids", 60, 24, 0],
    ["no_bids", 150, 72, 0],
    ["cancelled", 30, 24, 0],
  ]);
  /** @type {any[]} */
  const myLots = [];
  for (const [state, since, hours, nBids] of LOT) {
    const [model, prov, , , base] = pick(MODELS.filter((m) => m[3] >= 3));
    const x = pick(sellers.filter((q) => !q.isNew));
    const sellerId = x.u.user_id, key = keyFor(x, prov);
    const V = round5(int(100, 1500), 50), start = Math.round(base - 6 - r() * 4);
    const created = NOW - since * H, ends = created + hours * H;
    const id = own("lot"), ref = "lot:" + id, dep = D(st, $(V), start);
    const l = {
      id: ref,
      user_id: sellerId,
      seller_key_id: key.id,
      model,
      volume_usd: $(V),
      term_days: 30,
      start_pct: start,
      hours,
      deposit_usd: dep,
      ends_at: iso(ends),
      bids: /** @type {any[]} */ ([]),
      frozen_usd: 0,
      status: state,
      order_id: /** @type {string|null} */ (null),
      created_at: iso(created),
      cancelled: state === "cancelled",
    };
    s.lots.push(l);
    myLots.push(l);
    at(
      created,
      (t) =>
        mv("deposit_lock", U(sellerId, "available"), U(sellerId, "deposit"), dep, {
          at: t,
          ref,
          memo: "залог лота",
        }),
    );
    const span = Math.min(NOW, ends) - created;
    /** @type {{u:number, amt:number}|null} */
    let prev = null;
    shuffle(newBuyerIds).slice(0, nBids).forEach((bu, i) => {
      const pct = start + 1 + i * int(1, 2), amt = quote($(V), pct);
      const bt = Math.min(created + span * (0.15 + 0.7 * (i + 1) / (nBids + 1)), NOW - 60e3);
      const p0 = prev;
      at(bt, (t) => {
        if (p0) {
          mv("unfreeze", U(p0.u, "frozen"), U(p0.u, "available"), p0.amt, {
            at: t,
            ref,
            memo: "ставку перебили",
          });
        }
        mv("freeze", U(bu, "available"), U(bu, "frozen"), amt, {
          at: t,
          ref,
          memo: "ставка на лот",
        });
      });
      l.bids.unshift({
        id: own("bid"),
        user_id: bu,
        pct,
        status: i === nBids - 1 ? "leading" : "outbid",
        created_at: iso(bt),
      });
      prev = { u: bu, amt };
    });
    if (state === "open") s.schedule.push({ at: l.ends_at, kind: "lot_end", ref: id });
    if (state === "cancelled") l.ends_at = iso(created + 3 * H);
    if (state === "no_bids" || state === "cancelled") {
      at(
        state === "cancelled" ? created + 3 * H : ends,
        (t) =>
          mv("deposit_release", U(sellerId, "deposit"), U(sellerId, "available"), dep, {
            at: t,
            ref,
            memo: "возврат залога",
          }),
      );
    }
    if (state === "won") {
      const top = l.bids[0];
      top.status = "won";
      deals.push({
        buyer: top.user_id,
        ad: { models: [model], pct: top.pct, seller_key_id: key.id, user_id: sellerId },
        V: $(V),
        t0: ends,
        state: NOW - ends < 80 * H ? "use" : "closed",
        source: "auction",
        ref,
        frozenRef: ref,
        preLock: dep,
        onId: (/** @type {string} */ oid) => (l.order_id = oid),
      });
    }
  }

  // ---- order ids: the unused number nearest to a time-interpolated anchor (next stays KP-24118) ----
  const used = new Set(s.orders.map((/** @type {any} */ o) => +o.id.slice(3)));
  const ANCH = [
    [NOW - 45 * DAY, 23250],
    [Date.parse("2026-10-21T06:45:00Z"), 23455],
    [Date.parse("2026-11-14T00:00:00Z"), 23811],
    [Date.parse("2026-11-25T12:00:00Z"), 23987],
    [NOW, 24117],
  ];
  const idAt = (/** @type {number} */ t) => {
    let i = 0;
    while (i < ANCH.length - 2 && t > ANCH[i + 1][0]) i++;
    const [t0, n0] = ANCH[i], [t1, n1] = ANCH[i + 1];
    return Math.round(n0 + (n1 - n0) * Math.max(0, (t - t0) / (t1 - t0)));
  };
  deals.sort((a, b) => a.t0 - b.t0);
  for (const d of deals) {
    const n0 = Math.min(24117, idAt(d.t0));
    let n = n0;
    for (let k = 1; used.has(n) || n > 24117; k++) n = k % 2 ? n0 + (k + 1) / 2 : n0 - k / 2;
    used.add(n);
    d.id = "KP-" + n;
    d.onId?.(d.id);
  }
  // Every live package adds ~5 ledger rows per sim hour, and a Telegram WebView keeps ~5M chars,
  // so only LIVE_KEEP of the plain random deals that would still be live stay (ids above are kept,
  // so persona KP-24117 & co. are untouched; a dropped deal keeps its id slot). Persona, buy-ad/tender/lot and disputed deals
  // always stay; closed history, disputes and withdrawals are not affected.
  const LIVE_KEEP = 3;
  const droppable = (/** @type {any} */ d) =>
    !d.source && d.state !== "expired" && d.state !== "dispute" && d.buyer > 2 &&
    d.ad.user_id > 2 && (d.t0 > NOW - 3 * H || d.state === "use" || d.state === "paid");
  const cand = deals.filter(droppable);
  const isCat = (/** @type {any} */ d) => d.ad.models[0].includes("/");
  // evenly spaced picks, a third of them catalog models (a mix on the market screens)
  const spread = (/** @type {any[]} */ xs, /** @type {number} */ k) =>
    xs.filter((_, i) => Math.floor((i + 1) * k / xs.length) > Math.floor(i * k / xs.length));
  const nCat = Math.ceil(LIVE_KEEP / 3);
  const keep = new Set([
    ...spread(cand.filter(isCat), nCat),
    ...spread(cand.filter((d) => !isCat(d)), LIVE_KEEP - nCat),
  ]);
  for (const d of cand) d.drop = !keep.has(d);

  // ---- order objects, their money, disputes ----
  const newAt = (/** @type {number} */ sid, /** @type {number} */ t) =>
    Date.parse(uOf(sid).created_at) > t - st.new_seller_days * DAY;
  for (const d of deals) {
    const S = d.ad.user_id, B = d.buyer, id = d.id, pct = d.ad.pct, V = d.V, t0 = d.t0;
    const paid = quote(V, pct), dep = D(st, V, pct);
    /** @type {string} */
    let state = d.state;
    if (t0 > NOW - 3 * H && state !== "expired") state = "paid"; // too fresh to have been used
    const usedUp = state === "closed" || state === "seller_won";
    const maxEnd = Math.min(
      NOW - 40 * 60e3,
      t0 + (state === "use" || state === "dispute" ? 10 * DAY : (d.cap ?? 6 * DAY)),
    );
    /** @type {{t:number, u:number}[]} */
    const chunks = [];
    const total = state === "paid" ? 0 : usedUp ? V : Math.round(V * (0.2 + r() * 0.5));
    if (total > 0) {
      const n = int(1, usedUp ? 4 : 3);
      let left = total;
      for (let i = 0; i < n; i++) {
        const u = i === n - 1 ? left : Math.round(left / (n - i) * (0.6 + r() * 0.8));
        left -= u;
        if (u > 0) {
          chunks.push({
            t: Math.max(
              t0 + 5 * 60e3,
              Math.min(
                maxEnd,
                t0 + 20 * 60e3 + (maxEnd - t0 - 20 * 60e3) * ((i + 1) / n) * (0.7 + 0.3 * r()),
              ),
            ),
            u,
          });
        }
      }
      chunks.sort((a, b) => a.t - b.t);
    }
    const usedSum = chunks.reduce((x, c) => x + c.u, 0);
    const lastT = chunks.length ? chunks[chunks.length - 1].t : t0;
    const expires = t0 + st.package_days * DAY;
    const feePct = d.source === "auction"
      ? st.auction_fee_pct
      : d.source === "tender"
      ? st.tender_fee_pct
      : st.fee_pct;
    // charge amounts (the last charge of a used-up order takes the whole escrow rest)
    let esc = paid;
    const charges = chunks.map((c, i) => {
      const amt = usedUp && i === chunks.length - 1
        ? esc
        : Math.min(esc, Math.round(c.u * pct / 100));
      esc -= amt;
      return { t: c.t, amt, fee: Math.round(amt * feePct / 100) };
    });
    const charged = paid - esc;
    /** @type {number|null} */
    let closeT = null;
    if (usedUp) closeT = lastT;
    else if (state === "refund") closeT = Math.min(NOW - 30 * 60e3, lastT + int(2, 30) * H);
    else if (state === "expired") closeT = expires;
    const refund = state === "refund" || state === "expired" ? esc : 0;
    const key = s.seller_keys.find((/** @type {any} */ k) => k.id === d.ad.seller_key_id);
    const o = {
      id,
      buyer_id: B,
      seller_id: S,
      seller_key_id: key.id,
      models: [...d.ad.models],
      price_pct: pct,
      package_usd: V,
      paid_usd: paid,
      used_usd: usedUp ? V : usedSum,
      charged_usd: charged,
      fee_pct: feePct,
      fee_payer: st.fee_payer,
      deposit_usd: dep,
      status: closeT === null ? "active" : state === "expired" ? "expired" : "closed",
      source: d.source ?? "p2p_sell",
      ref: d.ref ?? null,
      token: tokenFor(id),
      token_revoked: closeT !== null,
      created_at: iso(t0),
      token_at: iso(t0 + int(1, 9) * 60e3),
      first_use_at: chunks.length ? iso(chunks[0].t) : null,
      last_charge_at: chunks.length ? iso(lastT) : null,
      expires_at: iso(expires),
      closed_at: closeT === null ? null : iso(closeT),
    };
    // ponytail: a dropped deal still drew its random numbers above, so every other row is as before
    if (d.drop) continue;
    s.orders.push(o);
    if (closeT === null) s.schedule.push({ at: o.expires_at, kind: "expire", ref: id });
    /** @type {number[]} */
    const locks = [];
    at(t0, (t) => {
      mv("purchase", U(B, d.frozenRef ? "frozen" : "available"), "escrow:" + id, paid, {
        at: t,
        order_id: id,
        ref: d.frozenRef ?? null,
        memo: "оплата пакета",
      });
      if (d.unfreezeRest > 0) {
        mv("unfreeze", U(B, "frozen"), U(B, "available"), d.unfreezeRest, {
          at: t,
          ref: d.frozenRef,
          memo: "остаток бюджета разморожен",
        });
      }
      const extra = dep - (d.preLock ?? 0);
      if (d.source !== "tender" && extra > 0) {
        locks.push(
          /** @type {number} */ (mv("deposit_lock", U(S, "available"), U(S, "deposit"), extra, {
            at: t,
            order_id: id,
            ref: d.source === "auction" || d.source === "p2p_buy" ? d.ref : null,
            memo: "залог под заказ",
          })),
        );
      }
    });
    for (const c of charges) {
      at(c.t, (t) => {
        const txn = post(s, "charge", [["escrow:" + id, -c.amt], [U(S, "pending"), c.amt - c.fee], [
          "platform:fee",
          c.fee,
        ]], { at: t, order_id: id, memo: "списание по использованию" });
        run[U(S, "pending")] = (run[U(S, "pending")] || 0) + c.amt - c.fee;
        const due = c.t + (newAt(S, c.t) ? st.hold_days_new : st.hold_days_trusted) * DAY;
        if (due <= NOW) {
          at(due, (t2) =>
            mv("release", U(S, "pending"), U(S, "available"), c.amt - c.fee, {
              at: t2,
              order_id: id,
              memo: "выплата после холда",
            }));
        } else s.schedule.push({ at: iso(due), kind: "release", ref: txn });
      });
    }
    if (closeT !== null) {
      if (refund > 0) {
        at(closeT + 1000, (t) =>
          mv("refund", "escrow:" + id, U(B, "available"), refund, {
            at: t,
            order_id: id,
            memo: state === "expired" ? "возврат остатка пакета" : "возврат по спору",
          }));
      }
      const relAt = closeT + st.deposit_hold_days * DAY;
      if (relAt <= NOW) {
        at(relAt, (t) =>
          mv("deposit_release", U(S, "deposit"), U(S, "available"), dep, {
            at: t,
            order_id: id,
            memo: "возврат залога",
          }));
      } else {at(closeT, () => {
          for (const txn of locks) {
            s.schedule.push({ at: iso(relAt), kind: "deposit_release", ref: txn });
          }
        });}
    }
    if (state === "dispute" || state === "refund" || state === "seller_won") {
      const open = state === "dispute", b = uOf(B), sl = uOf(S);
      const dispAt = open
        ? Math.min(NOW - 10 * 60e3, lastT + int(1, 6) * H)
        : Math.max(t0 + 10 * 60e3, lastT - int(1, 3) * H / 2);
      const note = pick([
        "Ответы медленнее заявленного",
        "Модель отвечает не так, как заявлено",
        "Ключ периодически отдаёт ошибки",
        "Качество хуже, чем в описании",
      ]);
      s.disputes.push({
        id: own("dispute"),
        order_id: id,
        kind: "quality",
        status: open ? "open" : state === "refund" ? "buyer_won" : "seller_won",
        opened_at: iso(dispAt),
        resolved_at: open ? null : iso(closeT ?? NOW),
        buyer: { user_id: B, username: b.username },
        seller: {
          user_id: S,
          username: sl.shop_name || sl.username,
          seller_key_id: key.id,
          key_last4: key.key_last4,
        },
        model: o.models[0],
        price_pct: pct,
        package_usd: V,
        paid_usd: paid,
        used_usd: o.used_usd,
        charged_usd: charged,
        escrow_left_usd: open ? esc : 0,
        max_refund_usd: open ? esc : refund,
        buyer_note: note,
        usage_ids: [],
        source: o.source,
        ref: o.ref,
        resolution: open ? null : state === "refund"
          ? {
            decision: "buyer",
            refund_usd: refund,
            actor: "admin_ops",
            note: "возврат остатка пакета",
            ledger_txn_id: null,
          }
          : {
            decision: "seller",
            refund_usd: 0,
            actor: "admin_ops",
            note: "жалоба не подтвердилась",
            ledger_txn_id: null,
          },
      });
      const line = (
        /** @type {string} */ author,
        /** @type {number} */ tt,
        /** @type {string} */ text,
      ) =>
        s.chats.push({
          id: own("msg"),
          order_id: id,
          created_at: iso(tt),
          author,
          text,
          original: text,
          has_image: false,
          image: null,
          masked: false,
        });
      line("system", dispAt, "Открыт спор · качество. Списания остановлены до решения модератора");
      line("buyer", dispAt + 60e3, note + ". Прошу проверить.");
      line(
        "seller",
        dispAt + 25 * 60e3,
        "Модель не менял, ключ рабочий. Готов уточнить детали в чате.",
      );
    }
  }

  // ---- wallet history: withdrawals ----
  const wd = (
    /** @type {number} */ uid,
    /** @type {number} */ usd,
    /** @type {string} */ status,
    /** @type {number} */ t,
  ) =>
    at(t, (tt) => {
      const network = pick(["TRC20", "TON"]),
        addr = pick(["TK", "TQ", "UQ", "TR", "TN"]) + hex(2) + "…" + last4();
      const id = own("withdrawal"),
        amt = $(usd),
        auto = amt <= st.auto_withdraw_max_usd,
        ref = "withdrawal:" + id;
      const decided = status === "rejected" ? iso(Date.parse(tt) + 3 * H) : tt;
      let txn = mv("withdraw_request", U(uid, "available"), U(uid, "withdrawing"), amt, {
        at: tt,
        ref,
        memo: `вывод USDT ${network} ${addr}`,
      });
      if (status === "paid") {
        txn = mv("withdraw_paid", U(uid, "withdrawing"), "external", amt, {
          at: tt,
          ref,
          memo: "вывод отправлен",
        });
      }
      if (status === "rejected") {
        txn = mv("withdraw_rejected", U(uid, "withdrawing"), U(uid, "available"), amt, {
          at: decided,
          ref,
          memo: "вывод отклонён: адрес не прошёл проверку",
        });
      }
      s.withdrawals.push({
        id,
        user_id: uid,
        amount_usd: amt,
        asset: "USDT",
        network,
        address_masked: addr,
        created_at: tt,
        auto,
        checks: [],
        status,
        decided_at: status === "pending" ? null : decided,
        decided_by: status === "pending" ? null : auto ? "auto" : "admin_ops",
        reason: status === "rejected" ? "адрес не прошёл проверку" : null,
        ledger_txn_id: txn,
      });
    });
  for (const x of sellers) {
    for (let i = int(1, 3); i > 0; i--) {
      wd(x.u.user_id, round5(int(30, 900), 10), "paid", stampAgo(2 + r() * 26));
    }
    if (chance(0.25)) wd(x.u.user_id, round5(int(120, 700), 10), "pending", NOW - int(1, 20) * H);
    if (chance(0.12)) wd(x.u.user_id, round5(int(30, 200), 10), "rejected", stampAgo(3 + r() * 20));
  }
  for (const u of buyers) {
    if (chance(0.5)) {
      at(
        stampAgo(2 + r() * 25),
        (t) =>
          mv("topup", "external", U(u.user_id, "available"), $(round5(int(50, 800), 50)), {
            at: t,
            memo: "пополнение USDT",
          }),
      );
    }
  }
  at(
    NOW - 24 * DAY,
    (t) => mv("topup", "external", U(1, "available"), $(400), { at: t, memo: "пополнение USDT" }),
  );
  at(
    NOW - 10 * DAY,
    (t) => mv("topup", "external", U(1, "available"), $(150), { at: t, memo: "пополнение USDT" }),
  );
  wd(1, 120, "paid", NOW - 12 * DAY);
  wd(1, 40, "rejected", NOW - 17 * DAY);

  // ---- run everything in time order ----
  for (let i = 0; i < ev.length; i++) ev[i].run(iso(ev[i].at));
  // existing users end exactly as the SEED left them: whatever the history earned them was withdrawn
  for (const [acct, amt] of Object.entries(run)) {
    const m = acct.match(/^user:(\d+):available$/);
    if (!m || !isOld(+m[1]) || amt <= 0) continue;
    const uid = +m[1], tt = iso(Math.min(NOW, (lastAt[uid] || NOW) + 30 * 60e3));
    const id = own("withdrawal"), ref = "withdrawal:" + id, addr = "TQ7m…9vXa";
    mv("withdraw_request", acct, U(uid, "withdrawing"), amt, {
      at: tt,
      ref,
      memo: `вывод USDT TRC20 ${addr}`,
    });
    const txn = mv("withdraw_paid", U(uid, "withdrawing"), "external", amt, {
      at: tt,
      ref,
      memo: "вывод отправлен",
    });
    s.withdrawals.push({
      id,
      user_id: uid,
      amount_usd: amt,
      asset: "USDT",
      network: "TRC20",
      address_masked: addr,
      created_at: tt,
      auto: amt <= st.auto_withdraw_max_usd,
      checks: [],
      status: "paid",
      decided_at: tt,
      decided_by: "admin_ops",
      reason: null,
      ledger_txn_id: txn,
    });
  }
  // ---- bid book: 3–6 live buy requests under the best ask on each of the 18 market models ----
  // Own PRNG stream and posted after the whole history ran, so every row above keeps its id and
  // txn. Each freeze is stamped after the buyer's last row, so their history never goes negative.
  r = prng(20261201);
  for (const [model, , kind, , base] of MODELS.slice(0, 18)) {
    const asks = s.sell_ads.filter((/** @type {any} */ a) => a.on && a.models.includes(model));
    let pct = Math.min(base, ...asks.map((/** @type {any} */ a) => a.pct)) - 0.5 - int(0, 2) / 2;
    for (const buyer of shuffle(newBuyerIds).slice(0, int(3, 6))) {
      const vol = round5(kind !== "text" ? int(40, 400) : int(60, 2500), 10);
      const t = Math.min(NOW - 60e3, Math.max(ago(int(1, 40)), (lastAt[buyer] || 0) + 5 * 60e3));
      const a = {
        id: own("ad"),
        user_id: buyer,
        model,
        max_pct: pct,
        volume_usd: $(vol),
        min_order_usd: $(Math.min(vol, pick([10, 20, 20, 50]))),
        remaining_usd: $(vol),
        frozen_usd: 0,
        status: "active",
        order_ids: /** @type {string[]} */ ([]),
        created_at: iso(t),
        cancelled: false,
      };
      s.buy_ads.push(a);
      myBuyAds.push(a);
      mv("freeze", U(buyer, "available"), U(buyer, "frozen"), quote($(vol), pct), {
        at: iso(t),
        ref: "ad:" + a.id,
        memo: "заморозка под заявку",
      });
      pct -= int(1, 4) / 2; // next level 0.5–2 п.п. lower
    }
  }
  // the money the objects hold is read back from the ledger, as the other seed files do
  const frozenOf = (/** @type {string} */ ref) =>
    s.ledger.filter((/** @type {any} */ x) => x.ref === ref && x.account.endsWith(":frozen"))
      .reduce((/** @type {number} */ n, /** @type {any} */ x) => n + x.amount_usd, 0);
  for (const t of myTenders) t.frozen_usd = frozenOf("tender:" + t.id);
  for (const a of myBuyAds) a.frozen_usd = frozenOf("ad:" + a.id);
  for (const l of myLots) l.frozen_usd = frozenOf(l.id);
  // history lists are time-ordered (wallet history reads the ledger newest-first by array order)
  const byTime = (/** @type {string} */ k) => (/** @type {any} */ a, /** @type {any} */ b) =>
    Date.parse(a[k]) - Date.parse(b[k]);
  for (const k of ["ledger", "orders", "chats", "disputes"]) {
    s[k].sort(byTime(k === "disputes" ? "opened_at" : "created_at"));
  }
}
