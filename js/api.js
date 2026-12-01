// @ts-check
// Data adapter: screens speak the core market API (paths + reply shapes of /api/market/v1).
// mode "api" = fetch through the same-origin /api/ proxy; mode "local" = local-api.js runs the
// same paths on the localStorage engine (the GitHub Pages build). Screens never branch on it.
import * as store from "./store.js?v=b08917e";
import { ApiError, loadSnap, localCall, localCatalog, withCatalog } from "./local-api.js?v=b08917e";

export { ApiError };

const BASE = "/api/market/v1";
const MODE_KEY = "keyfloor.mode";
const SESSION_KEY = "keyfloor.session";
const PERSONA_KEY = "keyfloor.persona";

/** @type {"api"|"local"} */
export let mode = "local";

/** @param {() => any} fn */
const tryStore = (fn) => {
  try {
    return fn();
  } catch {
    return null;
  }
};

/** Pick the mode once at boot: *.github.io = local → ?mode= override → probe the proxy. */
export async function boot() {
  const q = new URLSearchParams(location.search).get("mode");
  if (q === "api" || q === "local") tryStore(() => sessionStorage.setItem(MODE_KEY, q));
  const forced = tryStore(() => sessionStorage.getItem(MODE_KEY));
  // Pages has no core behind it: local even with a stray ?mode=api in a shared link
  if (location.hostname.endsWith(".github.io")) mode = "local";
  else if (forced === "api" || forced === "local") mode = forced;
  else {
    try {
      const r = await fetch(BASE + "/personas", { signal: AbortSignal.timeout(1500) });
      // a JSON 200 or 401 means the core is there; a JSON 404 is a core without DEMO_MODE
      if (!r.ok && r.status !== 401) throw new Error(String(r.status));
      await r.json();
      mode = "api";
    } catch {
      mode = "local";
    }
  }
  if (mode === "api" && !tryStore(() => sessionStorage.getItem(SESSION_KEY))) {
    // CONTRACT GAP 5: /personas needs a session, so the first boot logs in as the seed persona 1
    await login(Number(tryStore(() => sessionStorage.getItem(PERSONA_KEY))) || 1);
  }
  return mode;
}

/** «Войти как». @param {number|string} user_id */
export function login(user_id) {
  return call("POST", "/login", { user_id });
}

/** Core error body → the Russian text. @param {number} status @param {any} b */
function errorText(status, b) {
  const d = b?.detail;
  if (Array.isArray(d)) return "Проверьте поля"; // pydantic's English msgs never reach the user
  if (status === 409 && (d === "advance_running" || d === "wiping")) {
    return "Идёт пересчёт, повторите через минуту";
  }
  if (status === 429) return "Слишком много запросов, подождите минуту";
  return (typeof d === "string" && d) || b?.message || b?.error || `Ошибка ${status}`;
}

/**
 * One call in either mode → reply JSON, or throws ApiError.
 * @param {string} method @param {string} path e.g. "/buy", "/buy_error?ad_id=1&v=5" @param {any} [body]
 * @returns {Promise<any>}
 */
export async function call(method, path, body) {
  if (mode === "local") return localCall(method, path, body);
  for (let retry = 0;; retry++) {
    const sid = tryStore(() => sessionStorage.getItem(SESSION_KEY)) ?? "";
    /** @type {Response} */
    let r;
    try {
      r = await fetch(BASE + path, {
        method,
        headers: {
          "X-Demo-Session": sid,
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new ApiError(0, "Нет связи с сервером. Проверьте интернет и повторите");
    }
    // JSON replies; /statement?csv=1 answers text/csv
    const b = /json/.test(r.headers.get("content-type") ?? "")
      ? await r.json().catch(() => null)
      : await r.text();
    if (r.ok) {
      if (path === "/login") {
        tryStore(() => sessionStorage.setItem(SESSION_KEY, b.session));
        tryStore(() => sessionStorage.setItem(PERSONA_KEY, String(body.user_id)));
      }
      return b;
    }
    if (r.status === 401 && path !== "/login" && retry === 0) {
      // the core keeps sessions in memory: after its restart log in again as the same persona
      await login(Number(tryStore(() => sessionStorage.getItem(PERSONA_KEY))) || 1);
      continue;
    }
    throw new ApiError(
      r.status,
      errorText(r.status, b),
      typeof b?.detail === "string" ? b.detail : "",
    );
  }
}

/**
 * The core's public model catalog, GET /api/v1/catalog (kind, provider, q, offset, limit) →
 * {total, offset, limit, items: [{id, name, provider, provider_slug, kind, logo_url, …}]}.
 * Local mode serves the same shape from the static snapshot (local-api.js localCatalog).
 * CONTRACT GAP: the catalog has no provider list (facets); pickers build it from /models.
 * @param {{kind?: string, provider?: string, q?: string, offset?: number, limit?: number}} p
 * @returns {Promise<{total: number, offset: number, limit: number, items: any[]}>}
 */
export async function catalog(p) {
  if (mode === "local") return localCatalog(p);
  const q = new URLSearchParams(
    Object.entries(p).filter(([, v]) => v !== "" && v != null).map(([k, v]) => [k, String(v)]),
  );
  /** @type {Response} */
  let r;
  try {
    r = await fetch("/api/v1/catalog?" + q);
  } catch {
    throw new ApiError(0, "Нет связи с сервером. Проверьте интернет и повторите");
  }
  if (!r.ok) throw new ApiError(r.status, `Ошибка ${r.status}`);
  return r.json();
}

/** Market model id → kind (text|image|video|audio), from the static snapshot in both modes.
 * CONTRACT GAP: /models does not serve capabilities/kind; kinds for market models come from the
 * snapshot (tools/snapshot-catalog.py reads the core's models.json). @returns {Promise<Record<string, string>>} */
export const marketKinds = () => loadSnap().then((d) => d.market_kinds ?? {}, () => ({}));

/** Mark one notification read (POST /notifications/{id}/read) → the feed {items, unread}.
 * @param {number} id */
export const markRead = (id) => call("POST", `/notifications/${id}/read`, {});

/** Reads every API-mode screen leans on (core M5): the public settings, the model catalogue, the
 * market clock. Local mode has them in its state. */
const CORE = { settings: "/settings", models: "/models", clock: "/clock" };

/** ":id" in a path → the hash param of that name ("#/order?id=KP-1"). @param {string} path */
function fill(path) {
  const q = new URLSearchParams(location.hash.split("?")[1] ?? "");
  let miss = false;
  const p = path.replace(/:(\w+)/g, (_, k) => {
    const v = q.get(k);
    if (!v) miss = true;
    return encodeURIComponent(v ?? "");
  });
  return miss ? null : p;
}

/**
 * The view state a screen renders: the replies of `reads` ({name: path}) in parallel, plus
 * `persona` (= me.user_id), `mode` and `now`. Local mode lays them over the local state, so
 * screens not on the API yet keep every field they read today.
 * @param {Record<string, string>} reads
 */
export async function snapshot(reads) {
  if (mode === "api") reads = { ...CORE, ...reads };
  const names = Object.keys(reads);
  const got = await Promise.all(names.map((n) => {
    const p = fill(reads[n]);
    return p
      ? call("GET", p).catch((
        e,
      ) => (e instanceof ApiError && (e.status === 404 || e.status === 403) // 403: admin_ops on /cabinet
        ? null
        : Promise.reject(e))
      )
      : null;
  }));
  /** @type {any} */
  const out = Object.fromEntries(names.map((n, i) => [n, got[i]]));
  const local = store.get();
  const sn = mode === "local" ? await loadSnap().catch(() => null) : null;
  const s = mode === "local"
    ? { ...local, ...out, models: sn ? withCatalog(local.models, sn) : local.models }
    : {
      ...out,
      // GET /models: integer micro-USD per 1M → the local catalogue's shape (label, $ in/out)
      // GET /models: a token row has in/out_per_1m_usd, any other unit has unit_price_usd (micro-USD per
      // `unit`); null price = not tradable (core: model_not_priced / model_free)
      models: out.models.map((/** @type {any} */ m) => {
        const tok = m.unit == null || m.unit === "1M_tokens";
        const px = (/** @type {number|null|undefined} */ x) => x == null ? null : x / 1e6;
        return {
          id: m.id,
          label: m.name,
          provider: m.provider,
          in: px(tok ? m.in_per_1m_usd : m.unit_price_usd),
          out: tok ? px(m.out_per_1m_usd) : null,
          unit: m.unit ?? "1M_tokens",
          kind: m.kind,
        };
      }),
      // sellers' keys as the screens look them up by id: other sellers' from /sell_ads (••••last4 + tier + key_verified),
      // the caller's own from /keys or /cabinet, last the order's own
      // key_last4/key_tier (kept after its ad is off, M6).
      seller_keys: [
        ...(out.keys ?? out.cabinet?.keys ?? []),
        ...(out.sell_ads ?? []).map((/** @type {any} */ a) => ({
          id: a.seller_key_id,
          key_last4: a.key_last4,
          tier: a.key_tier,
          verified: a.key_verified,
        })),
        ...[out.order, ...(out.orders ?? [])].filter(Boolean).map((/** @type {any} */ o) => ({
          id: o.seller_key_id,
          key_last4: o.key_last4,
          tier: o.key_tier,
        })),
      ],
      now: out.clock.server_time, // GET /clock: the core's market time drives every countdown
    };
  // GET /notifications → {items, unread} (both modes): screens get the list + the badge count
  if (Array.isArray(s.notifications?.items)) {
    s.unread = s.notifications.unread;
    s.notifications = s.notifications.items;
  }
  s.local = local; // the store state this view was cut from (flash lines key on it)
  s.persona = out.me?.user_id ?? local.persona;
  s.mode = mode;
  return s;
}
