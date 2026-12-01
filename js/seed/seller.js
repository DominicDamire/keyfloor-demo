// @ts-check
// SEED §b/§d seller keys and sell ads (objects only), fingerprints (sha256 of the fixture
// plaintexts, which live only in tests), validator rejects and backfill groups.
import { msk } from "../fmt.js?v=061c0ce";

const $ = (/** @type {number} */ usd) => Math.round(usd * 1e6);

/** [username, label, provider, tier, rpm, last4, status, verified, checked?] */
/** @type {[string, string|null, string, string|null, number|null, string, string, boolean, boolean?][]} */
const KEYS = [
  ["kirill_tokens", "Основной", "Anthropic", "Tier 4", 4000, "9f3K", "active", true],
  ["kirill_tokens", "Резерв", "Anthropic", "Tier 4", 4000, "Q7m2", "active", true],
  ["kirill_tokens", "Новый", "Anthropic", "Tier 3", 2000, "b2Lx", "active", false, false],
  ["kirill_tokens", "Старый", "Anthropic", "Tier 2", 1000, "x81D", "failing", true],
  ["NeuralVault", "nv1", "OpenAI", "Tier 5", 10000, "T4c8", "active", true],
  ["orbita_ai", null, "Google", "Кредиты", 1000, "G5d2", "active", true],
  ["orbita_ai", null, "Anthropic", "Кредиты", 1000, "F7a1", "active", true],
  ["dev_sasha", null, "Google", "Tier 2", 1000, "Rt8v", "active", true],
  ["TokenForge", null, "Anthropic", "Tier 4", 4000, "Lk2w", "active", true],
  ["mlops_ivan", null, "OpenAI", "Tier 3", 5000, "Wm4c", "active", false],
  ["sigma_compute", null, "OpenAI", "Tier 5", 10000, "Wm4c", "active", true],
  ["aleksey.k", null, "Google", "Tier 1", 2000, "Rt8v", "active", true],
  ["fastkeys_99", null, "OpenAI", null, null, "s9Qe", "active", true],
];

/** sha256 hex of the SEED §d fixture plaintexts, by "username-last4" (backfill groups share one). */
/** @type {Record<string, string>} */
const FP = {
  "kirill_tokens-9f3K": "4337b250a126aa6f2a665ce5901816afae603fdb99c7cd0c1a5eb5bc255ce3a6",
  "kirill_tokens-Q7m2": "ec78a152abefaa5bf7c15c92f256db3a6b7215dda17265e03b38284647eb2e7a",
  "kirill_tokens-b2Lx": "6f72c3193a613d372de34e6b19c014810553933e5a6077199fda119533ae1576",
  "kirill_tokens-x81D": "99a9fed54c4fd1ce1d57437b7d7407f3c77aff14b1e321fdc556841d39f90e13",
  "NeuralVault-T4c8": "f50a76f8a9682dd0fd4aa37de4feba9f834158649a35bb1b20b994a0e2de4f33",
  "orbita_ai-G5d2": "df83c4527c410b735a530ee266dab482218d1d79dc0db518488a2962464656ee",
  "orbita_ai-F7a1": "74193a16d4b965fce4507849af79427793ee787b018aec4296ff2aed89387efb",
  "dev_sasha-Rt8v": "d2a0623fc46fd8c39b7b70b7617cca1f14051620ea13405c2335b78c25714280",
  "TokenForge-Lk2w": "35e8090f398e03bffe32564cc595334f683163abec5c74e40d75609079b7b968",
  "mlops_ivan-Wm4c": "a44d82aa7d83d0e23a69db842909f458972746409a484f53206a64b4b6b0abde",
  "sigma_compute-Wm4c": "a44d82aa7d83d0e23a69db842909f458972746409a484f53206a64b4b6b0abde",
  "aleksey.k-Rt8v": "d2a0623fc46fd8c39b7b70b7617cca1f14051620ea13405c2335b78c25714280",
  "fastkeys_99-s9Qe": "70533d546075ba9fd07d225da97a3a2cd8c8adf9bdc8945a8585fde42a2b863d",
};

/** SEED §d validator log: [at MSK, username, provider, last4, reason, pz_origin, duplicate of]. */
/** @type {[string, string, string, string, string, any, string|null][]} */
const REJECTS = [
  // CONTRACT GAP: SEED gives no order # for the «Puzzle shop» origin
  ["2026-11-29 10:12", "dev_sasha", "Anthropic", "H2vq", "pz_token", {
    shop_name: "Puzzle shop",
    order_id: "[placeholder]",
  }, null],
  ["2026-11-28 19:40", "mlops_ivan", "Anthropic", "Lk2w", "duplicate", null, "TokenForge-Lk2w"],
  ["2026-11-27 14:05", "aleksey.k", "OpenAI", "p0Zt", "pz_token", null, null],
];

/** SEED §d backfill groups by "username-last4". */
const BACKFILL = [["sigma_compute-Wm4c", "mlops_ivan-Wm4c"], ["dev_sasha-Rt8v", "aleksey.k-Rt8v"]];

/** [username, key last4, models, %, min, max, volume, on] — roster order; kirill Ad 1 on, Ad 2 off. */
/** @type {[string, string, string[], number|null, number, number, number, boolean][]} */
const ADS = [
  [
    "NeuralVault",
    "T4c8",
    ["gpt-6.1-terra", "gpt-6.1-sol", "gpt-6.2-astra"],
    64,
    10,
    2000,
    6000,
    true,
  ],
  ["kirill_tokens", "9f3K", ["claude-sonnet-5.5", "claude-haiku-5.5"], 66, 20, 500, 3200, true],
  ["kirill_tokens", "Q7m2", ["claude-opus-5.5"], 72, 50, 500, 500, false],
  ["orbita_ai", "G5d2", ["gemini-3.1-flash-lite", "claude-fable-5.2"], 67.5, 50, 5000, 12000, true],
  ["dev_sasha", "Rt8v", ["gemini-3.1-pro", "gemini-3-flash"], 69, 10, 200, 900, true],
  [
    "TokenForge",
    "Lk2w",
    ["claude-opus-5.5", "claude-sonnet-5.5", "claude-haiku-5.5"],
    70,
    100,
    10000,
    25000,
    true,
  ],
  ["mlops_ivan", "Wm4c", ["gpt-6.1-terra"], 71, 10, 100, 640, true],
  ["sigma_compute", "Wm4c", ["gpt-6.1-sol", "gpt-6.2-astra"], 72, 50, 3000, 15600, true],
  ["aleksey.k", "Rt8v", ["gemini-3-flash"], 74, 10, 150, 150, true],
  ["fastkeys_99", "s9Qe", ["gpt-6.1-sol"], null, 0, 0, 0, false],
];

/** @param {any} s */
export function seed(s) {
  const uid = (/** @type {string} */ n) => s.users.find((/** @type {any} */ u) => u.username === n);
  for (const [name, label, provider, tier, rpm, last4, status, verified, checked = true] of KEYS) {
    const u = uid(name);
    const x81D = last4 === "x81D";
    s.seller_keys.push({
      id: s.seq.key++,
      user_id: u.user_id,
      label,
      provider,
      tier,
      rpm_limit: rpm,
      tpm_limit: null,
      key_last4: last4,
      fingerprint: FP[`${name}-${last4}`],
      status,
      checked_at: checked ? u.created_at : null,
      verified,
      created_at: u.created_at,
      failed_at: x81D ? msk("2026-11-24 03:15") : null,
      fail_code: x81D ? 401 : null,
    });
  }
  for (const [name, last4, models, pct, min, max, vol, on] of ADS) {
    const u = uid(name);
    s.sell_ads.push({
      id: s.seq.sell_ad++,
      user_id: u.user_id,
      models,
      pct,
      volume_usd: $(vol),
      min_usd: $(min),
      max_usd: $(max),
      seller_key_id: s.seller_keys.find((/** @type {any} */ k) =>
        k.user_id === u.user_id && k.key_last4 === last4
      ).id,
      on,
    });
  }
  const keyOf = (/** @type {string} */ ref) => {
    const [name, last4] = [ref.slice(0, ref.lastIndexOf("-")), ref.slice(ref.lastIndexOf("-") + 1)];
    return s.seller_keys.find((/** @type {any} */ k) =>
      k.user_id === uid(name).user_id && k.key_last4 === last4
    );
  };
  for (const [at, name, provider, last4, reason, pz_origin, of] of REJECTS) {
    const k = of ? keyOf(of) : null;
    s.validator_rejects.push({
      id: s.seq.reject++,
      created_at: msk(at),
      user_id: uid(name).user_id,
      reason,
      source: "add",
      provider,
      key_last4: last4,
      pz_origin,
      duplicate_of: k
        ? {
          seller_key_id: k.id,
          user_id: k.user_id,
          username: uid(String(of).split("-")[0]).username,
        }
        : null,
    });
  }
  for (const g of BACKFILL) s.backfill_groups.push(g.map((ref) => keyOf(ref).id));
}
