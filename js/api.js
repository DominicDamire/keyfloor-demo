// @ts-check
// Data adapter: screens speak the core market API (paths + reply shapes of /api/market/v1).
// mode "api" = fetch through the same-origin /api/ proxy; mode "local" = local-api.js runs the
// same paths on the localStorage engine (the GitHub Pages build). Screens never branch on it.
import * as store from "./store.js";
import { ApiError, localCall } from "./local-api.js";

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

// CONTRACT GAP 7: the core has no mark-read write (GET /notifications only), so in API mode the
// read flags live in this tab (sessionStorage, per persona); local mode keeps them in the store.
const readKey = () => "keyfloor.read." + (tryStore(() => sessionStorage.getItem(PERSONA_KEY)) ?? 1);
/** @returns {number[]} */
const readIds = () => tryStore(() => JSON.parse(sessionStorage.getItem(readKey()) ?? "[]")) ?? [];

/** Mark a notification read in either mode. @param {number} id */
export function markRead(id) {
  if (mode === "local") {
    store.commit((s) => {
      const n = s.notifications.find((/** @type {any} */ x) => x.id === id);
      if (n) n.read = true;
    });
  } else tryStore(() => sessionStorage.setItem(readKey(), JSON.stringify([...readIds(), id])));
}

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
  const s = mode === "local" ? { ...local, ...out } : {
    ...out,
    // CONTRACT GAP 1: settings (market_open, package_days, merchant_*) — GET /settings is 403
    settings: local.settings,
    // CONTRACT GAP 2: model catalogue (label, provider) — GET /models is 404
    models: local.models,
    // CONTRACT GAP 3: seller key last4 + tier of another seller's ad — not in /sell_ads
    seller_keys: local.seller_keys,
    // CONTRACT GAP 6: demo clock — /api/v1/demo/clock needs X-Internal-Token; the seed sits on the wall clock
    now: new Date().toISOString(),
    // CONTRACT GAP: withdrawals list for Кошелёк — the core has POST /withdrawals only
    withdrawals: [],
  };
  if (mode === "api" && Array.isArray(s.notifications)) {
    const seen = readIds();
    s.notifications = s.notifications.map((/** @type {any} */ n) => ({
      ...n,
      read: n.read || seen.includes(n.id),
    }));
  }
  s.local = local; // the store state this view was cut from (flash lines key on it)
  s.persona = out.me?.user_id ?? local.persona;
  s.mode = mode;
  return s;
}
