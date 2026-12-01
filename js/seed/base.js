// @ts-check
// SEED §b + §d: users, the 16 models (SEED price table), settings with sim defaults.
import { msk } from "../fmt.js?v=061c0ce";
import { DEFAULT_SETTINGS } from "../rules/core.js?v=061c0ce";

export const NOW = msk("2026-11-29 15:45");

/** [id, username, shop_name, avatar, avatar_bg, joined (MSK), stats|null] — SEED roster order. */
/** @type {[number, string, string|null, string, string, string, any][]} */
const SELLERS = [
  [2, "kirill_tokens", "kirill_tokens", "KT", "#EFE5F6", "2025-08-14 12:00", [
    1106,
    99.1,
    99.95,
    520,
    19,
    948,
    17,
  ]],
  [3, "NeuralVault", "NeuralVault", "NV", "#E3E8F7", "2025-02-03 12:00", [
    2418,
    99.6,
    99.98,
    380,
    15,
  ]],
  [4, "orbita_ai", "Orbita AI", "OB", "#E1F1EC", "2025-04-09 12:00", [
    3902,
    98.8,
    99.90,
    610,
    47,
  ]],
  [5, "dev_sasha", "dev_sasha", "DS", "#F6EBDD", "2026-03-06 12:00", [
    412,
    97.3,
    99.70,
    450,
    9,
  ]],
  [6, "TokenForge", "TokenForge", "TF", "#E3E8F7", "2024-11-18 12:00", [
    5870,
    99.8,
    99.99,
    410,
    23,
  ]],
  [7, "mlops_ivan", "mlops_ivan", "MI", "#ECEDEF", "2026-06-21 12:00", [
    238,
    96.0,
    99.40,
    690,
    5,
  ]],
  [8, "sigma_compute", "Sigma Compute", "SC", "#DFEFF5", "2025-05-27 12:00", [
    1980,
    99.4,
    99.97,
    350,
    22,
  ]],
  [9, "aleksey.k", "aleksey.k", "AK", "#F6E3E6", "2026-11-12 12:00", [
    89,
    100,
    99.85,
    480,
    0,
  ]],
  [10, "fastkeys_99", "fastkeys_99", "—", "#F1F4F8", "2026-09-02 12:00", [
    146,
    93.8,
    null,
    null,
    10,
  ]],
];

/** @type {[number, string, string|null][]} buyers 11–23 */
const BUYERS = [
  [11, "kostya_t", "ООО «Ромашка»"],
  [12, "tim_white", "ООО «Северный ветер»"],
  [13, "nikita_93", null],
  [14, "artem_v", null],
  [15, "ruslan.io", null],
  [16, "svetlana", null],
  [17, "oleg_dev7", null],
  [18, "mikhail", null],
  [19, "denis_44", null],
  [20, "vadim_n", null],
  [21, "ira_k", null],
  [22, "pavel.dev", null],
  [23, "lena_m", null],
];

/** @param {any} o */
export const user = (o) => ({
  shop_name: null,
  is_seller: false,
  is_company: false,
  company_name: null,
  banned: false,
  banned_at: null,
  ban_reason: null,
  online: false,
  last_seen: null,
  stats: null,
  ...o,
});

export function users() {
  /** @type {any[]} */
  const out = [user({
    user_id: 1,
    username: "k_orlov",
    avatar: "КО",
    avatar_bg: "#EBF1FF",
    created_at: msk("2025-08-14 12:00"),
    online: true,
    last_seen: NOW,
  })];
  for (const [user_id, username, shop_name, avatar, avatar_bg, joined, st] of SELLERS) {
    const [deals, success_pct, uptime_pct, p50_ms, disputes, up, down] = st;
    const offline = { dev_sasha: "15:33", "aleksey.k": "14:45" }[username];
    out.push(user({
      user_id,
      username,
      shop_name,
      avatar,
      avatar_bg,
      is_seller: true,
      created_at: msk(joined),
      online: !offline && username !== "fastkeys_99",
      last_seen: offline ? msk("2026-11-29 " + offline) : NOW,
      stats: {
        deals,
        success_pct,
        uptime_pct,
        p50_ms,
        disputes,
        reviews_up: up ?? null,
        reviews_down: down ?? null,
      },
      ...(username === "fastkeys_99"
        ? { banned: true, banned_at: msk("2026-11-21 18:30"), online: false }
        : {}),
    }));
  }
  for (const [user_id, username, company_name] of BUYERS) {
    out.push(user({
      user_id,
      username,
      avatar: username.slice(0, 2).toUpperCase(),
      avatar_bg: "#F1F4F8",
      is_company: !!company_name,
      company_name,
      created_at: msk("2026-09-01 12:00"),
    }));
  }
  return out;
}

/** SEED price table, USD per 1M tokens. */
export const MODELS = [
  ["gpt-6.2-astra", "GPT-6.2 Astra", "OpenAI", 5, 20],
  ["gpt-6.1-sol", "GPT-6.1 Sol", "OpenAI", 2.5, 10],
  ["gpt-6.1-terra", "GPT-6.1 Terra", "OpenAI", 2.5, 10],
  ["gpt-6-luna", "GPT-6 Luna", "OpenAI", 0.5, 2],
  ["gpt-image-2.6-sunburst", "GPT-Image-2.6 Sunburst", "OpenAI", 2.5, 10],
  ["gpt-realtime-2.1", "GPT-Realtime-2.1", "OpenAI", 2.5, 10],
  ["claude-fable-5.2", "Claude Fable 5.2", "Anthropic", 5, 20],
  ["claude-opus-5.5", "Claude Opus 5.5", "Anthropic", 5, 20],
  ["claude-sonnet-5.5", "Claude Sonnet 5.5", "Anthropic", 2.5, 10],
  ["claude-haiku-5.5", "Claude Haiku 5.5", "Anthropic", 0.5, 2],
  ["gemini-3.1-pro", "Gemini 3.1 Pro", "Google", 2.5, 10],
  ["gemini-3-pro", "Gemini 3 Pro", "Google", 2.5, 10],
  ["gemini-3-flash", "Gemini 3 Flash", "Google", 0.5, 2],
  ["gemini-3.1-flash-lite", "Gemini 3.1 Flash-Lite", "Google", 0.5, 2],
  ["deepseek-v4-pro", "DeepSeek V4 Pro", "OpenRouter", 0.89, 1.5069],
  ["qwen3.8-27b", "Qwen3.8 27B", "OpenRouter", 0.06, 1.96],
  ["llama-4-maverick", "Llama 4 Maverick", "OpenRouter", 0.35, 1.0],
  ["mistral-large-4", "Mistral Large 4", "OpenRouter", 0.7, 2.1],
].map(([id, label, provider, i, o]) => ({ id, label, provider, in: i, out: o }));

export const settings = () => structuredClone(DEFAULT_SETTINGS);
