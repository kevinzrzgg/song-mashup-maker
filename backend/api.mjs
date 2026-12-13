/**
 * Song Mashup Maker API.
 * Listen stays in the browser. These routes save settings, count exports,
 * and release saving and WAV export only to a caller whose paid plan the
 * server has on record (Waffo Pancake checkout, webhook and billing portal).
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EVENT_NAME = /^[a-z][a-z0-9_]{0,63}$/;
const SESSION_DAYS = 30;
const OWNER_CONTACT_MAILBOX = "kevinzrzgg@gmail.com";
import { createHash, createPrivateKey, createSign } from "node:crypto";
import { WaffoPancake, WebhookEventType, verifyWebhook } from "@waffo/pancake-ts";

// The contract's tiers: the free tier mixes and downloads for free in the
// browser; every paid tier buys the metered cloud-separation lane (vocal and
// accompaniment stems separated on the server). Prices and allowances are the
// pricing contract's own numbers; /api/pay/plan reads them, so the page and
// the checkout always state the same thing.
const PLANS = {
  free: {
    id: "free",
    name: "Free",
    amount_usd: 0,
    interval: null,
    cloud_separations_monthly: 0,
    max_upload_mb: 50,
    features: [
      "Hear the overlay in the browser",
      "Download the mix free as WAV or MP3, no watermark",
      "No account required",
    ],
  },
  pro: {
    id: "pro",
    name: "Pro",
    amount_usd: 9,
    interval: "month",
    yearly_amount_usd: 90,
    cloud_separations_monthly: 50,
    max_upload_mb: 100,
    priority_queue: false,
    features: [
      "50 cloud separations a month",
      "Files up to 100 MB each",
      "Skip the wait — separation runs on the server",
    ],
  },
  "pro-annual": {
    id: "pro-annual",
    name: "Pro",
    amount_usd: 90,
    interval: "year",
    cloud_separations_monthly: 50,
    max_upload_mb: 100,
    priority_queue: false,
    features: [
      "50 cloud separations a month",
      "Files up to 100 MB each",
      "Billed $90 yearly (about $7.50 a month)",
    ],
  },
  studio: {
    id: "studio",
    name: "Studio",
    amount_usd: 19,
    interval: "month",
    yearly_amount_usd: 190,
    cloud_separations_monthly: 200,
    max_upload_mb: 500,
    priority_queue: true,
    features: [
      "200 cloud separations a month",
      "Files up to 500 MB each",
      "Priority queue on the server",
    ],
  },
  "studio-annual": {
    id: "studio-annual",
    name: "Studio",
    amount_usd: 190,
    interval: "year",
    cloud_separations_monthly: 200,
    max_upload_mb: 500,
    priority_queue: true,
    features: [
      "200 cloud separations a month",
      "Files up to 500 MB each",
      "Billed $190 yearly (about $15.83 a month)",
    ],
  },
  "pack-s": {
    id: "pack-s",
    name: "10 Cloud Separations",
    amount_usd: 9,
    interval: null,
    pack: true,
    cloud_separations_total: 10,
    max_upload_mb: 100,
    features: ["10 cloud separations", "Never expire"],
  },
  "pack-l": {
    id: "pack-l",
    name: "50 Cloud Separations",
    amount_usd: 39,
    interval: null,
    pack: true,
    cloud_separations_total: 50,
    max_upload_mb: 100,
    features: ["50 cloud separations", "Never expire"],
  },
};

// Waffo is the site's one payment channel. The merchant id is shared by both
// environments; the private key differs: PAYMENT_PRIVATE_KEY on production,
// PAYMENT_TEST_PRIVATE_KEY on the preview. Product ids arrive as WAFFO_PRODUCT_*
// vars once the store command has created the site's products in its own store;
// a missing piece is the honest not-connected state: the payment routes answer
// payment_not_connected and the pages say checkout is not connected yet.
const WAFFO_PRODUCT_VAR = {
  pro: "WAFFO_PRODUCT_PRO",
  "pro-annual": "WAFFO_PRODUCT_PRO_ANNUAL",
  studio: "WAFFO_PRODUCT_STUDIO",
  "studio-annual": "WAFFO_PRODUCT_STUDIO_ANNUAL",
  "pack-s": "WAFFO_PRODUCT_PACK_S",
  "pack-l": "WAFFO_PRODUCT_PACK_L",
};
const PLAIN_TAG = /^[a-z0-9][a-z0-9_.-]{0,39}$/;
const MOMENTS = new Set(["wait", "limit", "result", "export", "return", "page"]);

function waffoEnv(env) {
  const production = env.SHIPSITE_ENVIRONMENT === "production";
  const merchant = String(
    production ? env.PAYMENT_MERCHANT_ID : env.PAYMENT_TEST_MERCHANT_ID || env.PAYMENT_MERCHANT_ID || ""
  ).trim();
  const key = String(production ? env.PAYMENT_PRIVATE_KEY : env.PAYMENT_TEST_PRIVATE_KEY || "").trim();
  const storeId = String(env.WAFFO_STORE_ID || "").trim();
  return { production, merchant, key, storeId, mode: production ? "live" : "test" };
}

function waffoProductId(env, tier) {
  const name = WAFFO_PRODUCT_VAR[tier];
  return name ? String(env[name] || "").trim() : "";
}

function waffoConnected(env, tier) {
  const w = waffoEnv(env);
  return Boolean(w.merchant && w.key && w.storeId && (!tier || waffoProductId(env, tier)));
}

let waffoSdkPromise = null;
async function waffoClient(env) {
  const w = waffoEnv(env);
  if (!w.merchant || !w.key) return null;
  if (!waffoSdkPromise) waffoSdkPromise = import("@waffo/pancake-ts");
  const sdk = await waffoSdkPromise;
  const WaffoPancake = sdk.WaffoPancake || sdk.default?.WaffoPancake;
  if (!WaffoPancake) return null;
  return new WaffoPancake({ merchantId: w.merchant, privateKey: w.key });
}

/** One signed call to a Waffo action endpoint; the same signing the store command uses. */
async function waffoAction(env, path, payload, idempotencyKey) {
  const w = waffoEnv(env);
  if (!w.merchant || !w.key) return null;
  const body = JSON.stringify(payload || {});
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const digest = createHash("sha256").update(body).digest("base64");
  const signer = createSign("RSA-SHA256");
  signer.update(`POST\n${path}\n${timestamp}\n${digest}`);
  const signature = signer.sign(createPrivateKey(w.key), "base64");
  const headers = {
    "content-type": "application/json",
    "x-merchant-id": w.merchant,
    "x-timestamp": timestamp,
    "x-signature": signature,
  };
  if (idempotencyKey) headers["x-idempotency-key"] = idempotencyKey;
  const response = await fetch(`https://api.waffo.ai${path}`, { method: "POST", headers, body });
  const data = await response.json().catch(() => ({}));
  return response.ok ? data : { error: data?.error || data?.errors?.[0] || { message: `waffo_${response.status}` } };
}

/** A buyer counts as first-time when no paid order or active subscription is theirs. */
async function firstTimeBuyer(env, identity) {
  if (!env.DB || !identity) return true;
  try {
    const order = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM orders_plans WHERE user_id = ? AND status IN ('paid','active','refunded')"
    ).bind(identity).first();
    if (Number(order?.n || 0) > 0) return false;
    const legacy = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM subscriptions WHERE user_id = ? AND status = 'active'"
    ).bind(identity).first();
    return Number(legacy?.n || 0) === 0;
  } catch {
    return true;
  }
}

function isBrowserNavigation(request) {
  return (request.headers.get("sec-fetch-mode") || "") === "navigate" || (request.headers.get("accept") || "").includes("text/html");
}

// A caller without an account is sent to sign in (a browser) or told so (a script).
function needSignIn(request, env, back) {
  if (isBrowserNavigation(request)) {
    const returnTo = back.startsWith("/") && !back.startsWith("//") ? back : "/account/";
    return new Response(null, {
      status: 302,
      headers: { location: `/api/auth/google/start?return=${encodeURIComponent(returnTo)}`, "cache-control": "no-store" },
    });
  }
  return err(401, "unauthorized", "Sign in to continue.");
}

const SERVER_ONLY_EVENTS = new Set(["purchase", "refund", "checkout_started", "checkout_completed"]);

// The anonymous session id the browser sends with every event (lib/track.ts);
// empty when the request carries none.
function normalizeSid(value) {
  const sid = typeof value === "string" ? value.trim().slice(0, 80) : "";
  return /^[A-Za-z0-9_-]+$/.test(sid) ? sid : "";
}

function sidFromRequest(request) {
  const cookie = request.headers.get("cookie")?.split(";").map((c) => c.trim()).find((c) => c.startsWith("shipsite.sid="));
  let sid = "";
  if (cookie) {
    try { sid = decodeURIComponent(cookie.slice("shipsite.sid=".length)); } catch { sid = ""; }
  }
  return normalizeSid(sid);
}

// Adds the session column to an events table made before it existed.
async function ensureEventColumns(env) {
  const columns = await env.DB.prepare("PRAGMA table_info(shipsite_events)").all();
  if (!(columns.results || []).some((c) => c.name === "sid")) {
    await env.DB.prepare("ALTER TABLE shipsite_events ADD COLUMN sid TEXT").run();
  }
}

// Profile columns on sessions made before the identity chip existed. A missing
// column must never fail sign-in: callers fall back to the email-only insert.
async function sessionProfileColumns(env) {
  if (!env.DB) return false;
  try {
    const columns = await env.DB.prepare("PRAGMA table_info(shipsite_sessions)").all();
    const names = new Set((columns.results || []).map((c) => c.name));
    if (!names.has("user_name")) {
      await env.DB.prepare("ALTER TABLE shipsite_sessions ADD COLUMN user_name TEXT").run();
    }
    if (!names.has("user_picture")) {
      await env.DB.prepare("ALTER TABLE shipsite_sessions ADD COLUMN user_picture TEXT").run();
    }
    return true;
  } catch (error) {
    console.warn("session_profile_columns", String(error));
    return false;
  }
}

function decodeJwtPayload(jwt) {
  try {
    const part = String(jwt || "").split(".")[1];
    if (!part) return null;
    const json = atob(part.replace(/-/g, "+").replace(/_/g, "/"));
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(json, (c) => c.charCodeAt(0))));
  } catch {
    return null;
  }
}

function profileFromGoogle(info) {
  const name = String(info?.name || "").trim().slice(0, 120);
  const picture = String(info?.picture || "").trim().slice(0, 500);
  return {
    name: name && !name.includes("@") ? name : "",
    picture: /^https:\/\/[^\s]+$/i.test(picture) ? picture : "",
  };
}

async function insertSession(env, hash, sub, email, expires, profile) {
  const ready = profile && (profile.name || profile.picture) ? await sessionProfileColumns(env) : false;
  if (ready) {
    try {
      await env.DB.prepare(
        "INSERT INTO shipsite_sessions (id, token_hash, user_sub, user_email, expires_at, user_name, user_picture) VALUES (?, ?, ?, ?, ?, ?, ?)",
      ).bind(`ses_${randomHex(8)}`, hash, sub, email, expires, profile.name || null, profile.picture || null).run();
      return;
    } catch (error) {
      console.warn("session_profile_insert", String(error));
    }
  }
  await env.DB.prepare(
    "INSERT INTO shipsite_sessions (id, token_hash, user_sub, user_email, expires_at) VALUES (?, ?, ?, ?, ?)",
  ).bind(`ses_${randomHex(8)}`, hash, sub, email, expires).run();
}

const RECOVERY_PLANS = {
  pro: { label: "Get Pro — first month $1", href: "/api/pay/checkout?plan=pro" },
  "pro-annual": { label: "Get Pro — $90/year", href: "/api/pay/checkout?plan=pro-annual" },
  studio: { label: "Get Studio — $19/month", href: "/api/pay/checkout?plan=studio" },
  "studio-annual": { label: "Get Studio — $190/year", href: "/api/pay/checkout?plan=studio-annual" },
};

async function ensureRecoveryTable(env) {
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS shipsite_recovery (sid TEXT PRIMARY KEY, plan TEXT NOT NULL, opened_at TEXT NOT NULL, recovered_at TEXT)",
  ).run();
}

async function recordEvent(env, name, props, sid = "") {
  try {
    await env.DB.prepare("INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(`evs_${randomHex(8)}`, name, "/api/pay", JSON.stringify(props).slice(0, 4000), new Date().toISOString(), normalizeSid(sid)).run();
  } catch (error) {
    console.warn("event_failed", String(error));
  }
}

// An opened checkout is an abandoned one until the visitor pays or declines the
// one recovery ask. Consent (recovered_at) is written once and never reset.
async function clearRecovery(env, sid) {
  const id = normalizeSid(sid);
  if (!id) return;
  try {
    await ensureRecoveryTable(env);
    await env.DB.prepare("DELETE FROM shipsite_recovery WHERE sid = ?").bind(id).run();
  } catch (error) {
    console.warn("recovery_clear_failed", String(error));
  }
}

async function noteAbandonedCheckout(env, sid, plan) {
  const id = normalizeSid(sid);
  if (!id || !RECOVERY_PLANS[plan]) return;
  try {
    await ensureRecoveryTable(env);
    await env.DB.prepare(
      "INSERT INTO shipsite_recovery (sid, plan, opened_at, recovered_at) VALUES (?, ?, ?, NULL) ON CONFLICT(sid) DO UPDATE SET plan = excluded.plan, opened_at = excluded.opened_at WHERE recovered_at IS NULL",
    ).bind(id, plan, new Date().toISOString()).run();
  } catch (error) {
    console.warn("recovery_note_failed", String(error));
  }
}

async function subscriptionFor(env, userSub) {
  if (!userSub) return null;
  const row = await env.DB.prepare(
    "SELECT * FROM shipsite_subscriptions WHERE user_id = ? AND status = 'active' ORDER BY updated_at DESC LIMIT 1",
  ).bind(userSub).first();
  return row || null;
}

function monthStart() {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}

async function usageFor(env, userSub) {
  if (!userSub) return { saves: 0, exports: 0 };
  const since = monthStart();
  const saves = await env.DB.prepare("SELECT COUNT(*) AS n FROM mashups WHERE user_id = ? AND created_at >= ?").bind(userSub, since).first();
  const exports = await env.DB.prepare("SELECT COUNT(*) AS n FROM export_events WHERE user_id = ? AND created_at >= ?").bind(userSub, since).first();
  return { saves: Number(saves?.n || 0), exports: Number(exports?.n || 0) };
}

function limitsOf(plan) {
  return { saved_mashups: plan.saves_limit, wav_exports_per_month: plan.exports_limit, batch_files: plan.batch_files };
}

// What a paid action is released against: the caller's plan and what is left of it.
async function entitlementFor(env, session) {
  const sub = await subscriptionFor(env, session?.sub);
  const tier = sub?.tier && PLANS[sub.tier] ? sub.tier : "free";
  const plan = PLANS[tier];
  const used = await usageFor(env, session?.sub);
  return { tier, plan, used };
}

async function grantSubscription(env, userSub, tier, periodEnd, providerId, sessionId, customerId) {
  if (!userSub || !PLANS[tier] || tier === "free") return false;
  await env.DB.prepare(
    `INSERT INTO shipsite_subscriptions (id, user_id, tier, status, current_period_end, provider_id, checkout_session_id, customer_id, updated_at)
     VALUES (?, ?, ?, 'active', ?, ?, ?, ?, ?)
     ON CONFLICT(provider_id) DO UPDATE SET tier = excluded.tier, status = 'active', current_period_end = excluded.current_period_end,
       checkout_session_id = excluded.checkout_session_id, customer_id = excluded.customer_id, updated_at = excluded.updated_at`,
  ).bind(`sub_${randomHex(8)}`, userSub, tier, periodEnd ? String(periodEnd) : null, providerId, sessionId || null, customerId || null, Date.now()).run();
  return true;
}

function json(body, status = 200, extra = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra },
  });
}

function htmlPage(title, body, extra) {
  const safe = (value) => String(value).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  const links = extra
    ? `<p><a href="${safe(extra.href)}">${safe(extra.label)}</a></p>`
    : `<p><a href="/">Back to Song Mashup Maker</a></p>`;
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safe(title)}</title></head><body><header><a href="/">${safe(title)}</a></header><main><h1>${safe(title)}</h1><p>${safe(body)}</p>${links}</main></body></html>`,
    { status: 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
  );
}

function err(status, error, detail) {
  return json({ error, detail }, status);
}

function cookieValue(request, name) {
  const raw = request.headers.get("cookie") || "";
  const hit = raw.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  return hit ? decodeURIComponent(hit.slice(name.length + 1)) : "";
}

async function sha256(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function hex(bytes) {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomHex(count) {
  const bytes = new Uint8Array(count);
  crypto.getRandomValues(bytes);
  return hex(bytes);
}

function salesPaused() {
  return false;
}

async function sessionFrom(request, env) {
  if (!env.DB) return null;
  const token = cookieValue(request, "shipsite_session");
  if (!token) return null;
  const hash = await sha256(token);
  let row = null;
  try {
    row = await env.DB.prepare(
      "SELECT id, user_sub, user_email, expires_at, user_name, user_picture FROM shipsite_sessions WHERE token_hash = ? LIMIT 1",
    ).bind(hash).first();
  } catch {
    row = await env.DB.prepare(
      "SELECT id, user_sub, user_email, expires_at FROM shipsite_sessions WHERE token_hash = ? LIMIT 1",
    ).bind(hash).first();
  }
  if (!row) return null;
  if (String(row.expires_at) <= new Date().toISOString()) return null;
  return {
    id: row.id,
    sub: row.user_sub,
    email: row.user_email,
    name: row.user_name ? String(row.user_name) : "",
    picture: row.user_picture ? String(row.user_picture) : "",
  };
}

function originOf(request, env) {
  return new URL(request.url).origin;
}

// Waffo Pancake (the payment platform). The environment decides which merchant keys
// the Worker charges with — the preview's test keys, production's live ones — never
// which key happens to be bound, so production always charges with the live keys.
function waffoMode(env) {
  return env.SHIPSITE_ENVIRONMENT === "production" ? "live" : "test";
}

function waffoCredentials(env) {
  const mode = waffoMode(env);
  const merchantId = (mode === "live" ? env.PAYMENT_MERCHANT_ID : env.PAYMENT_TEST_MERCHANT_ID) || "";
  const privateKey = (mode === "live" ? env.PAYMENT_PRIVATE_KEY : env.PAYMENT_TEST_PRIVATE_KEY) || "";
  return { mode, merchantId, privateKey };
}

function waffo(env) {
  const creds = waffoCredentials(env);
  if (!creds.merchantId || !creds.privateKey) return null;
  return new WaffoPancake({ merchantId: creds.merchantId, privateKey: creds.privateKey });
}

// Each tier's own product id variable on this site's Waffo store. The values differ by
// environment ([env.preview.vars] holds the test ids, [env.production.vars] the live
// ones); production never falls back to a preview id.
const PRICE_VAR_OF_TIER = {
  pro: "WAFFO_PRODUCT_PRO",
  "pro-annual": "WAFFO_PRODUCT_PRO_ANNUAL",
  studio: "WAFFO_PRODUCT_STUDIO",
  "studio-annual": "WAFFO_PRODUCT_STUDIO_ANNUAL",
  "pack-s": "WAFFO_PRODUCT_PACK_S",
  "pack-l": "WAFFO_PRODUCT_PACK_L",
};

function envPriceIds(env) {
  return Object.fromEntries(Object.entries(PRICE_VAR_OF_TIER).map(([tier, variable]) => [tier, env[variable] || ""]));
}

// The site account behind an order's buyer email: their most recent session row.
async function userSubForEmail(env, email) {
  const lower = String(email || "").toLowerCase();
  if (!lower || !env.DB) return null;
  try {
    const hit = await env.DB.prepare("SELECT user_sub FROM shipsite_sessions WHERE lower(user_email) = ? ORDER BY expires_at DESC LIMIT 1").bind(lower).first();
    return hit?.user_sub || null;
  } catch {
    return null;
  }
}

async function rateLimit(env, key) {
  if (!env.DB) return false;
  const now = new Date();
  const windowStart = new Date(now);
  windowStart.setUTCMinutes(0, 0, 0);
  const start = windowStart.toISOString();
  const cutoff = new Date(now.getTime() - 48 * 3600 * 1000).toISOString();
  await env.DB.prepare("DELETE FROM rate_limit_buckets WHERE window_start < ?").bind(cutoff).run();
  const row = await env.DB.prepare(
    "SELECT hit_count FROM rate_limit_buckets WHERE bucket_key = ?",
  ).bind(key).first();
  const hits = Number(row?.hit_count || 0);
  if (hits >= 30) return true;
  if (row) {
    await env.DB.prepare("UPDATE rate_limit_buckets SET hit_count = hit_count + 1 WHERE bucket_key = ?").bind(key).run();
  } else {
    await env.DB.prepare(
      "INSERT INTO rate_limit_buckets (bucket_key, hit_count, window_start) VALUES (?, 1, ?)",
    ).bind(key, start).run();
  }
  return false;
}

async function storeContact(env, id, pathValue, payload, created) {
  const statements = [
    "INSERT INTO shipsite_contact_messages (id, path, payload, created_at) VALUES (?, ?, ?, ?)",
    "INSERT INTO shipsite_contact_messages (id, created_at, email, message, payload) VALUES (?, ?, ?, ?, ?)",
  ];
  let last = "insert_failed";
  for (const sql of statements) {
    try {
      if (sql.includes("email")) {
        const body = JSON.parse(payload);
        await env.DB.prepare(sql).bind(id, created, String(body.email || ""), String(body.message || ""), payload).run();
      } else {
        await env.DB.prepare(sql).bind(id, pathValue, payload, created).run();
      }
      return { ok: true };
    } catch (error) {
      last = error instanceof Error ? error.message : "insert_failed";
    }
  }
  try {
    await env.DB.prepare(
      "CREATE TABLE IF NOT EXISTS shipsite_contact_messages (id TEXT PRIMARY KEY, path TEXT, payload TEXT, created_at TEXT)",
    ).run();
    await env.DB.prepare(
      "INSERT INTO shipsite_contact_messages (id, path, payload, created_at) VALUES (?, ?, ?, ?)",
    ).bind(id, pathValue, payload, created).run();
    return { ok: true };
  } catch (error) {
    return { ok: false, detail: error instanceof Error ? error.message : last };
  }
}

async function contactLimit(env, request) {
  if (!env.DB) return false;
  const visit = request.headers.get("x-shipsite-qa-visit") || "";
  const key = visit
    ? `contact:${visit}`
    : `contact:${request.headers.get("cf-connecting-ip") || "anon"}`;
  const now = new Date();
  const start = new Date(now);
  start.setUTCHours(0, 0, 0, 0);
  const row = await env.DB.prepare(
    "SELECT hit_count FROM rate_limit_buckets WHERE bucket_key = ?",
  ).bind(key).first();
  if (Number(row?.hit_count || 0) >= 8) return true;
  if (row) {
    await env.DB.prepare("UPDATE rate_limit_buckets SET hit_count = hit_count + 1 WHERE bucket_key = ?").bind(key).run();
  } else {
    await env.DB.prepare(
      "INSERT INTO rate_limit_buckets (bucket_key, hit_count, window_start) VALUES (?, 1, ?)",
    ).bind(key, start.toISOString()).run();
  }
  return false;
}

function planPayload(tier, used, env) {
  const plan = PLANS[tier] || PLANS.free;
  const spent = used || { separations: 0 };
  const limits = limitsOf(plan);
  const allowance = plan.pack ? plan.cloud_separations_total || 0 : plan.cloud_separations_monthly || 0;
  const left = Math.max(0, allowance - (spent.separations || 0));
  const tierPrice = (item) =>
    item.id.endsWith("-annual")
      ? `$${item.amount_usd} a year`
      : item.pack
        ? `$${item.amount_usd} one-time`
        : `$${item.amount_usd} a month`;
  const intro = (item) =>
    item.id === "pro"
      ? { first_period_amount_usd: 1, then_amount_usd: 9, interval: "month", label: "$1 for the first month, then $9 a month" }
      : null;
  const plans = Object.values(PLANS).map((item) => ({
    id: item.id,
    name: item.name,
    amount_usd: item.amount_usd,
    interval: item.interval,
    billing_period: item.interval || "none",
    yearly_amount_usd: item.yearly_amount_usd ?? null,
    price_label: item.amount_usd === 0 ? "Free" : tierPrice(item),
    intro: intro(item),
    ...limitsOf(item),
    features: item.features,
    checkout: item.id === "free" ? null : `/api/pay/checkout?plan=${item.id}`,
  }));
  return {
    paid: plan.id !== "free",
    plan: plan.id === "free" ? null : plan.id,
    limits,
    used: spent,
    cloud_separations_monthly: plan.pack ? 0 : plan.cloud_separations_monthly || 0,
    cloud_separations_total: plan.pack ? plan.cloud_separations_total : null,
    cloud_separations_limit: allowance,
    cloud_separations_used: spent.separations || 0,
    cloud_separations_remaining: left,
    remaining: { cloud_separations: left },
    plans,
    current: {
      id: plan.id,
      ...limits,
      used: spent,
      remaining: { cloud_separations: left },
    },
    offers: [],
  };
}

async function readBody(request, max = 16384) {
  const text = await request.text();
  if (text.length > max) return { tooLarge: true };
  if (!text) return { body: {} };
  try {
    const body = JSON.parse(text);
    if (!body || typeof body !== "object" || Array.isArray(body)) return { invalid: true };
    return { body, text };
  } catch {
    return { invalid: true };
  }
}

function hasAudio(body) {
  const raw = JSON.stringify(body);
  return /data:audio|audio\/|base64|file_bytes|wav_data/i.test(raw);
}

export async function handleApi(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;
  if (!path.startsWith("/api/") && path !== "/account/" && path !== "/account") return null;
  if (!env.DB && path !== "/api/pay/plan") return err(503, "store_unavailable", "The site store is not connected.");

  if (path === "/api/auth/config" && method === "GET") {
    return json({ sign_in_ready: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) });
  }

  if (path === "/api/auth/google/start" && method === "GET") {
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
      if (isBrowserNavigation(request)) return htmlPage("Sign-in", "Sign-in is not connected on this site yet. Hearing the overlay needs no account.");
      return json({ error: "google_auth_not_configured" }, 503);
    }
    const state = randomHex(16);
    const back = url.searchParams.get("return") || "";
    const returnTo = back.startsWith("/") && !back.startsWith("//") ? back.slice(0, 300) : "/account/";
    const redirect = `${originOf(request, env)}/api/auth/google/callback`;
    const start = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    start.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
    start.searchParams.set("redirect_uri", redirect);
    start.searchParams.set("response_type", "code");
    start.searchParams.set("scope", "openid email profile");
    start.searchParams.set("state", state);
    start.searchParams.set("prompt", "select_account");
    return new Response(null, {
      status: 302,
      headers: {
        location: start.toString(),
        "set-cookie": `shipsite_oauth=${state}.${encodeURIComponent(returnTo)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`,
      },
    });
  }

  if (path === "/api/auth/google/callback" && method === "GET") {
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
      return json({ error: "google_auth_not_configured" }, 503);
    }
    const code = url.searchParams.get("code") || "";
    const state = url.searchParams.get("state") || "";
    const oauthCookie = cookieValue(request, "shipsite_oauth");
    const dot = oauthCookie.indexOf(".");
    const cookieState = dot === -1 ? "" : oauthCookie.slice(0, dot);
    const cookieReturn = dot === -1 ? "" : oauthCookie.slice(dot + 1);
    // A cancelled or failed sign-in never shows the visitor a raw JSON error:
    // send them back to the pricing page with a reason they can read.
    const backTo = (why) => new Response(null, {
      status: 302,
      headers: { location: `${originOf(request, env)}/pricing/?signin=${why}`, "cache-control": "no-store" },
    });
    if (url.searchParams.get("error")) return backTo("cancelled");
    if (!code || !state || state !== cookieState) {
      return backTo("failed");
    }
    let returnTo = "/account/";
    try {
      const candidate = decodeURIComponent(cookieReturn || "");
      if (candidate.startsWith("/") && !candidate.startsWith("//")) returnTo = candidate.slice(0, 300);
    } catch {}
    const redirect = `${originOf(request, env)}/api/auth/google/callback`;
    const tokenRes = await fetch("https://accounts.google.com/o/oauth2/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: redirect,
        grant_type: "authorization_code",
      }),
    });
    if (!tokenRes.ok) return backTo("failed");
    const token = await tokenRes.json();
    // The id_token comes straight from the token endpoint over TLS to this
    // authenticated client, so its payload is trusted without a network round
    // trip to a userinfo host (Google's own guidance for this flow).
    const info = decodeJwtPayload(token?.id_token);
    if (!info?.sub) return backTo("failed");
    const sessionToken = randomHex(32);
    const hash = await sha256(sessionToken);
    const expires = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
    await insertSession(env, hash, String(info.sub), String(info.email || ""), expires, profileFromGoogle(info));
    const headers = new Headers({ location: returnTo, "cache-control": "no-store" });
    headers.append(
      "set-cookie",
      `shipsite_session=${sessionToken}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`
    );
    headers.append("set-cookie", "shipsite_oauth=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0");
    return new Response(null, { status: 302, headers });
  }

  if ((path === "/account/" || path === "/account") && method === "GET") {
    const session = await sessionFrom(request, env);
    if (!session) return new Response(null, { status: 302, headers: { location: "/", "cache-control": "no-store", "set-cookie": "shipsite_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0" } });
    const ent = await entitlementFor(env, session);
    const plan = { ...planPayload(ent.tier, ent.used), plan: ent.tier === "free" ? null : ent.tier };
    const esc = (v) => String(v).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
    const name = plan.plan ? (PLANS[plan.plan] || {}).name || plan.plan : "Free";
    const paid = plan.plan ? "<p>Renewals and cancellation run in the billing portal.</p>" : "<p>Free plan. <a href=\"/pricing/\">See the paid plans</a> to save mixes and export WAV.</p>";
    const checkoutNote = new URL(request.url).searchParams.get("checkout") === "already"
      ? "<p>This account already has an active paid plan, so a new checkout was not opened.</p>"
      : "";
    const body = `<main><h1>Your account</h1><p>Signed in as ${esc(session.email)}.</p>${checkoutNote}<p>Plan: <strong>${esc(name)}</strong>. Saved mixes used this month: ${plan.saves_used} of ${plan.saves_limit}. WAV exports used this month: ${plan.exports_used} of ${plan.exports_limit}.</p>${paid}<p><a href="/api/pay/portal">Manage billing</a> · <a href="/api/auth/logout">Sign out</a></p><p><a href="/">Back to the maker</a></p></main>`;
    return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Your account — Song Mashup Maker</title><style>body{font-family:system-ui,sans-serif;margin:0;color:#1d1d1f;background:#fafaf8}main{max-width:560px;margin:10vh auto;padding:0 20px;line-height:1.5}a{color:#0b57d0}</style></head><body>${body}</body></html>`, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
  }
  if (path === "/api/auth/logout" && method === "GET" && isBrowserNavigation(request)) {
    const token = cookieValue(request, "shipsite_session");
    if (token && env.DB) await env.DB.prepare("DELETE FROM shipsite_sessions WHERE token_hash = ?").bind(await sha256(token)).run();
    return new Response(null, { status: 302, headers: { location: "/", "cache-control": "no-store", "set-cookie": "shipsite_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0" } });
  }
  if (path === "/api/auth/me" && method === "GET") {
    const session = await sessionFrom(request, env);
    if (!session) return json({ signedIn: false });
    const sub = await subscriptionFor(env, session.sub);
    return json({
      signedIn: true,
      email: session.email,
      name: session.name || "",
      picture: session.picture || "",
      tier: sub?.tier || "free",
    });
  }

  if (path === "/api/paid-use" && method === "POST") {
    // A paid feature used on a signed-in paid plan: the page reports it here so
    // "used after paying" is counted once per buyer, from the server.
    const session = await sessionFrom(request, env);
    if (!session) return err(401, "unauthorized", "Sign in to continue.");
    const parsed = await readBody(request, 2048);
    if (parsed.invalid || parsed.tooLarge) return err(400, "invalid_body", "That use record is not valid.");
    const feature = String(parsed.body?.feature || "");
    if (!/^[a-z0-9_]{1,40}$/.test(feature)) return err(400, "invalid_body", "That use record is not valid.");
    const recorded = await recordPaidUse(env, session, feature, sidFromRequest(request));
    if (!recorded) return err(403, "plan_required", "A paid plan is required.");
    return json(recorded);
  }

  if ((path === "/api/auth/logout" || path === "/api/auth/sign-out") && method === "POST") {
    const token = cookieValue(request, "shipsite_session");
    if (token && env.DB) {
      await env.DB.prepare("DELETE FROM shipsite_sessions WHERE token_hash = ?").bind(await sha256(token)).run();
    }
    return json({ signedIn: false }, 200, {
      "set-cookie": "shipsite_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0",
    });
  }

  if (path === "/api/_site/contact" && method === "POST") {
    const contentType = request.headers.get("content-type") || "";
    let email = "";
    let message = "";
    let name = "";
    let from = "/contact/";
    const extra = {};
    if (contentType.includes("application/x-www-form-urlencoded") || contentType.includes("multipart/form-data")) {
      const form = await request.formData().catch(() => null);
      if (!form) return err(400, "invalid_body", "That message is not valid.");
      email = String(form.get("email") || "");
      message = String(form.get("message") || "");
      name = String(form.get("name") || "");
      from = String(form.get("path") || from);
      for (const [key, value] of form.entries()) {
        if (typeof value === "string") extra[key] = value;
      }
    } else {
      const parsed = await readBody(request);
      if (parsed.tooLarge) return err(413, "body_too_large", "Request is too large.");
      if (parsed.invalid) return err(400, "invalid_body", "That message is not valid.");
      email = String(parsed.body.email || "");
      message = String(parsed.body.message || "");
      name = String(parsed.body.name || "");
      from = String(parsed.body.path || from);
      Object.assign(extra, parsed.body);
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || message.trim().length < 2) {
      return err(400, "invalid_body", "Add an email and a message.");
    }
    if (!env.DB) return err(503, "store_unavailable", "The site store is not connected.");
    const limited = await contactLimit(env, request).catch(() => false);
    if (limited) return err(429, "rate_limited", "Too many messages. Try again later.");
    const id = `msg_${randomHex(8)}`;
    const created = new Date().toISOString();
    const payload = JSON.stringify({ ...extra, name, email, message }).slice(0, 8000);
    const pathValue = from.slice(0, 200);
    const stored = await storeContact(env, id, pathValue, payload, created);
    if (!stored.ok) {
      console.error("contact_failed", stored.detail);
      return err(503, "contact_unavailable", "The message was not stored. Try again.");
    }
    if (env.CONTACT_MAIL) {
      const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
      const mail = {
        from: "hello@song-mashup-maker.com",
        to: [{ name: "Song Mashup Maker", email: OWNER_CONTACT_MAILBOX }],
        subject: `New message from ${from} - Song Mashup Maker`,
        html: `<p><b>From:</b> ${esc(name || "(no name)")} &lt;${esc(email)}&gt;</p><p><b>Page:</b> ${esc(from)}</p><p><b>Message:</b></p><p style="white-space:pre-wrap">${esc(message)}</p><p>Message id: ${id}</p>`,
      };
      try {
        await env.CONTACT_MAIL.send(mail);
      } catch (e) {
        console.error("contact_mail_failed", String(e));
      }
    }
    return json({ ok: true, stored: true, id });
  }

  if (path === "/api/_site/events" && method === "POST") {
    await env.DB.prepare(
      "CREATE TABLE IF NOT EXISTS shipsite_events (id TEXT PRIMARY KEY, name TEXT, path TEXT, props TEXT, occurred_at TEXT)",
    ).run();
    await ensureEventColumns(env);
    const parsed = await readBody(request, 8192);
    if (parsed.tooLarge) return err(413, "body_too_large", "Request is too large.");
    if (parsed.invalid) return err(400, "invalid_body", "That event is not valid.");
    const name = String(parsed.body.name || parsed.body.event || "");
    const page = String(parsed.body.path || "/");
    const props = parsed.body.props && typeof parsed.body.props === "object" ? parsed.body.props : {};
    if (!EVENT_NAME.test(name)) return err(400, "invalid_event", "That event name is not accepted.");
    if (SERVER_ONLY_EVENTS.has(name)) return err(400, "server_event", "That event is written by the server only.");
    // first_paid_use reaches the owner's tags from the page once the server has
    // written it for this buyer; a page alone cannot count it.
    if (name === "first_paid_use") {
      const who = await sessionFrom(request, env);
      const counted = who ? await env.DB.prepare("SELECT user_id FROM paid_first_uses WHERE user_id = ?").bind(who.sub).first() : null;
      if (!counted) return err(400, "server_event", "That event is written by the server only.");
    }
    // The session id joins one visitor's page_view, task_start and task_complete
    // into one funnel; a missing one is stored empty, never invented.
    await env.DB.prepare(
      "INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?)",
    ).bind(`evt_${randomHex(8)}`, name, page.slice(0, 200), JSON.stringify(props).slice(0, 4000), new Date().toISOString(), normalizeSid(parsed.body.sid)).run();
    return json({ ok: true });
  }

  if (path === "/api/pay/status" && method === "GET") {
    const key = stripeKey(env);
    return json({ keysBound: Boolean(key), mode: key.startsWith("sk_live_") || key.startsWith("rk_live_") ? "live" : "test" });
  }

  if (path === "/api/pay/plans" && method === "GET") {
    const intro = (item) =>
      item.id === "maker"
        ? { first_period_amount_usd: 1, then_amount_usd: item.amount_usd, interval: "month", label: "$1 for the first month, then $9 a month" }
        : null;
    return json({
      plans: Object.values(PLANS).map((item) => ({
        id: item.id,
        name: item.name,
        amount_usd: item.amount_usd,
        interval: item.interval,
        price_label: item.amount_usd === 0 ? "Free" : item.id.endsWith("-annual") ? `${item.amount_usd} a year` : `${item.amount_usd} a month`,
        intro: intro(item),
        ...limitsOf(item),
        features: item.features,
      })),
    });
  }

  if (path === "/api/pay/plan" && method === "GET") {
    const who = await sessionFrom(request, env);
    const checkoutSession = url.searchParams.get("session_id") || "";
    if (checkoutSession) {
      const row = await env.DB.prepare("SELECT tier, status FROM shipsite_subscriptions WHERE checkout_session_id = ? AND user_id = ?")
        .bind(checkoutSession, who?.sub || "").first();
      return json({ status: row ? "paid" : "open", plan: row?.tier || null, paid: Boolean(row) });
    }
    return json(planPayload(await entitlementFor(env, who), who, env));
  }

  if (path === "/api/pay/checkout" && method === "GET") {
    const plan = url.searchParams.get("plan") || "";
    if (!PLANS[plan] || plan === "free") return htmlPage("Checkout", "That plan is not for sale.");
    const key = stripeKey(env);
    // The STRIPE_PRICE_* vars hold this environment's own price ids (test ids on the
    // preview, live ids in [env.production.vars]); production never falls back to the
    // preview's price id — a tier with no recorded id is found by its tag below.
    let priceId = env[PRICE_VAR_OF_TIER[plan]] || "";
    if (!key) return htmlPage("Checkout", "Checkout is not connected yet. Please try again later.");
    const sameProject = (id) => { const norm = (x) => String(x || "").replace(/-/g, "_"); return !env.SHIPSITE_PROJECT_ID || norm(id) === norm(env.SHIPSITE_PROJECT_ID); };
    if (!priceId) {
      // No id recorded for this environment: the tier's own tagged price on the account.
      // Stripe's Search API is the one that filters by metadata; a list with a metadata query is not filtered.
      const annual = plan.endsWith("-annual");
      const found = await stripe(env, "GET", "/prices/search?query=" + encodeURIComponent(`metadata['shipsite_tier_id']:'${plan}'`) + "&limit=100");
      priceId = !found || found.error ? "" : (found.data || []).find((p) => p.active !== false && p.currency === "usd" && p.unit_amount > 0 && p.recurring?.interval === (annual ? "year" : "month") && sameProject(p.metadata?.shipsite_project_id))?.id || "";
    }
    if (!priceId) {
      await recordEvent(env, "checkout_error", { plan, stage: "price", error: "price_missing" }, sidFromRequest(request));
      return htmlPage("Checkout", "Checkout is not connected yet. Please try again later.");
    }
    // A purchase belongs to the buyer's account, so a signed-out visitor signs in
    // first; the callback then lands straight back on this same checkout URL (same
    // plan, same funnel tags) and the Stripe session opens with no second press.
    const who = await sessionFrom(request, env);
    if (!who) {
      const returnTo = `/api/pay/checkout${url.search}`;
      await recordEvent(env, "sign_in_requested", { plan, stage: "checkout" }, sidFromRequest(request));
      await noteAbandonedCheckout(env, sidFromRequest(request), plan);
      return new Response(null, {
        status: 302,
        headers: { location: `/api/auth/google/start?return=${encodeURIComponent(returnTo)}`, "cache-control": "no-store" },
      });
    }
    // A visitor who already pays does not get a second Checkout Session, and never
    // the first-month promotion code again. The billing portal is the next step;
    // with no customer on file they land on their account instead.
    const activePaid = await env.DB.prepare(
      "SELECT customer_id, tier FROM shipsite_subscriptions WHERE user_id = ? AND status = 'active' AND tier != 'free' ORDER BY updated_at DESC LIMIT 1",
    ).bind(who.sub).first();
    if (activePaid) {
      if (activePaid.customer_id) {
        const portal = await stripe(env, "POST", "/billing_portal/sessions", {
          customer: activePaid.customer_id,
          return_url: `${originOf(request, env)}/account/`,
        });
        if (portal && !portal.error && portal.url) {
          return new Response(null, { status: 303, headers: { location: portal.url, "cache-control": "no-store" } });
        }
        console.error("stripe_portal_failed", JSON.stringify(portal));
        return htmlPage(
          "You already have a plan",
          "This account already has an active paid plan. The billing portal did not open, so manage it from your account.",
          { href: "/account/?checkout=already", label: "Go to your account" },
        );
      }
      return new Response(null, { status: 302, headers: { location: "/account/?checkout=already", "cache-control": "no-store" } });
    }
    const sfr = url.searchParams.get("sfr") || "";
    const funnel = [
      ["sfr", /^[0-9a-f]{16}$/.test(sfr) ? sfr : null],
      ...["offer", "variant", "moment"].map((name) => [name, PLAIN_TAG.test(url.searchParams.get(name) || "") ? url.searchParams.get(name) : null]),
    ];
    const meta = { shipsite_project_id: env.SHIPSITE_PROJECT_ID || "", shipsite_tier_id: plan, shipsite_plan: plan };
    for (const [name, value] of funnel) if (value) meta[`shipsite_${name}`] = value;
    // Stripe takes metadata as key-value fields, not one JSON string (the 502 on preview).
    const metaFields = (prefix) => Object.fromEntries(Object.entries(meta).map(([k, v]) => [`${prefix}${k}`, v]));
    const customer = await env.DB.prepare("SELECT customer_id FROM shipsite_subscriptions WHERE user_id = ? AND customer_id IS NOT NULL ORDER BY updated_at DESC LIMIT 1").bind(who.sub).first();
    const promo = plan === "maker" && (env.STRIPE_PROMO_MAKER_FIRST_MONTH || "")
      ? { "discounts[0][promotion_code]": env.STRIPE_PROMO_MAKER_FIRST_MONTH }
      : {};
    // The owner's intro price on the Maker monthly plan: the first period is $1,
    // then $9 a month. The coupon sits behind a first-time-customer promotion code
    // (STRIPE_PROMO_MAKER_FIRST_MONTH, bound in both environments), so a returning
    // buyer pays full price. The visitor never types a code.
    const sessionFields = {
      mode: "subscription",
      "line_items[0][price]": priceId,
      "line_items[0][quantity]": "1",
      ...(customer?.customer_id ? { customer: customer.customer_id } : who?.email ? { customer_email: who.email } : {}),
      ...(who?.sub ? { client_reference_id: who.sub } : {}),
      ...promo,
      ...metaFields("metadata["),
      ...metaFields("subscription_data[metadata]["),
      // The visitor's anonymous session rides on the checkout, so the webhook's
      // paid confirmation (which carries no cookie) joins the same funnel.
      ...(sidFromRequest(request) ? { "metadata[shipsite_sid]": sidFromRequest(request) } : {}),
      success_url: `${originOf(request, env)}/api/pay/return?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${originOf(request, env)}/pricing/`,
      // Abandoned checkout is recovered once, through Stripe: the session expires in
      // two hours and its expired event carries a recovery URL. consent_collection
      // [promotions] is not sent: this account's country rejects that field and the
      // whole session fails with it (the first-month price is applied as a promotion
      // code above, which needs no consent collection).
      "after_expiration[recovery][enabled]": "true",
      expires_at: String(Math.floor(Date.now() / 1000) + 2 * 60 * 60),
    };
    let sessionOut = await stripe(env, "POST", "/checkout/sessions", sessionFields);
    // One retry, and only for the two errors a visitor can still pay past: a
    // first-month code that is not eligible for this customer (already redeemed,
    // first-time only, invalid for them) is dropped so they pay the regular price,
    // and a stored customer Stripe no longer has is dropped in favour of the email.
    if (sessionOut?.error) {
      const message = String(sessionOut.error.message || "");
      const param = String(sessionOut.error.param || "");
      const code = String(sessionOut.error.code || "");
      const promoRejected = Boolean(promo["discounts[0][promotion_code]"]) && (
        param.includes("promotion_code")
        || /promotion code|promo(?:tion)? code|coupon/i.test(message)
      );
      const customerGone = Boolean(sessionFields.customer) && (
        code === "resource_missing"
        || /no such customer/i.test(message)
      );
      if (promoRejected || customerGone) {
        const retry = { ...sessionFields };
        if (promoRejected) delete retry["discounts[0][promotion_code]"];
        if (customerGone) {
          delete retry.customer;
          if (who?.email) retry.customer_email = who.email;
        }
        sessionOut = await stripe(env, "POST", "/checkout/sessions", retry);
      }
    }
    if (!sessionOut || sessionOut.error) {
      console.error("stripe_checkout_failed", JSON.stringify(sessionOut));
      await recordEvent(env, "checkout_error", { plan, stage: "stripe", error: String(sessionOut?.error?.message || "stripe_checkout_failed").slice(0, 200) }, sidFromRequest(request));
      await noteAbandonedCheckout(env, sidFromRequest(request), plan);
      return htmlPage("Checkout", "The payment platform did not open a checkout. Please try again in a moment.");
    }
    // "checkout" is the plain key event the owner's event record is read by; checkout_started keeps the funnel's name.
    await recordEvent(env, "checkout", { plan, moment: meta.shipsite_moment || "page", stage: "started" }, sidFromRequest(request));
    await recordEvent(env, "checkout_started", { plan, moment: meta.shipsite_moment || "page" }, sidFromRequest(request));
    await noteAbandonedCheckout(env, sidFromRequest(request), plan);
    return new Response(null, { status: 303, headers: { location: sessionOut.url, "cache-control": "no-store" } });
  }

  if (path === "/api/pay/return" && method === "GET") {
    const checkoutSession = url.searchParams.get("session_id") || "";
    if (!checkoutSession) return new Response(null, { status: 302, headers: { location: "/account/?checkout=cancelled", "cache-control": "no-store" } });
    const out = await stripe(env, "GET", `/checkout/sessions/${encodeURIComponent(checkoutSession)}?expand[]=subscription&expand[]=customer_details`);
    if (out && !out.error && out.payment_status === "paid") {
      const tier = out.metadata?.shipsite_tier_id || TIER_OF_PRICE_VAR[Object.entries(envPriceIds(env)).find(([, id]) => id === out.price?.id)?.[0]];
      // Checkout no longer requires a site account, so the session id may carry no
      // client_reference_id: fall back to the visitor's site session, then to the
      // email Stripe collected, so the plan lands on the right account.
      let userSub = out.client_reference_id || null;
      let newSessionToken = null;
      if (!userSub && PLANS[tier] && tier !== "free") {
        const who = await sessionFrom(request, env);
        if (who) {
          userSub = who.sub;
        } else {
          const email = String(out.customer_details?.email || "").toLowerCase();
          if (email) {
            const hit = await env.DB.prepare("SELECT user_sub FROM shipsite_sessions WHERE lower(user_email) = ? ORDER BY expires_at DESC LIMIT 1").bind(email).first();
            if (hit?.user_sub) {
              userSub = hit.user_sub;
              // Sign the returning buyer in so they land on /account/ already signed in.
              newSessionToken = randomHex(32);
              await insertSession(
                env,
                await sha256(newSessionToken),
                String(hit.user_sub),
                email,
                new Date(Date.now() + SESSION_DAYS * 86400000).toISOString(),
                null,
              );
            }
          }
        }
      }
      const periodEnd = out.subscription?.current_period_end || null;
      const amount = out.amount_total != null ? out.amount_total / 100 : null;
      if (userSub && PLANS[tier] && tier !== "free") {
        await grantSubscription(env, userSub, tier, periodEnd, out.subscription?.id || out.id, out.id, out.customer || null);
        await recordEvent(env, "checkout_completed", { plan: tier, amount_usd: amount, currency: out.currency || "usd", via: "return", ...(!/^(sk|rk)_live_/.test(stripeKey(env)) ? { test: true } : {}) }, sidFromRequest(request) || out.metadata?.shipsite_sid || "");
        await clearRecovery(env, sidFromRequest(request) || out.metadata?.shipsite_sid || "");
        if (newSessionToken) {
          const headers = new Headers({ location: "/account/?checkout=success", "cache-control": "no-store" });
          headers.append("set-cookie", `shipsite_session=${newSessionToken}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`);
          return new Response(null, { status: 302, headers });
        }
        return new Response(null, { status: 302, headers: { location: "/account/?checkout=success", "cache-control": "no-store" } });
      }
      return htmlPage("Purchase complete", "Your payment went through. Sign in with the email you used at checkout to see your plan on this account.");
    }
    return new Response(null, { status: 302, headers: { location: "/account/?checkout=pending", "cache-control": "no-store" } });
  }

  if (path === "/api/pay/webhook" && method === "POST") {
    const key = stripeKey(env);
    const signature = request.headers.get("stripe-signature") || "";
    const payloadText = await request.text();
    if (!env.STRIPE_WEBHOOK_SECRET || !signature || !(await verifyStripeSignature(payloadText, signature, env.STRIPE_WEBHOOK_SECRET))) {
      return err(400, "invalid_signature", "The webhook signature did not verify.");
    }
    let event;
    try { event = JSON.parse(payloadText); } catch { return err(400, "invalid_payload", "The webhook body is not JSON."); }
    const inserted = await env.DB.prepare("INSERT OR IGNORE INTO shipsite_webhook_events (id, created_at) VALUES (?, ?)").bind(String(event.id || randomHex(8)), Date.now()).run();
    if (!inserted.meta.changes) return json({ received: true, applied: false, reason: "duplicate" });
    await applyStripeEvent(env, event);
    return json({ received: true, applied: true });
  }

  if (path === "/api/pay/portal" && method === "GET") {
    const who = await sessionFrom(request, env);
    if (!who) return needSignIn(request, env, "/account/");
    const sub = await subscriptionFor(env, who.sub);
    if (!sub?.customer_id) return htmlPage("Billing", "There is no paid plan to manage on this account.");
    const out = await stripe(env, "POST", "/billing_portal/sessions", {
      customer: sub.customer_id,
      return_url: `${originOf(request, env)}/account/`,
    });
    if (!out || out.error) return err(502, "portal_failed", "The payment platform did not open the billing portal. Try again in a moment.");
    return new Response(null, { status: 303, headers: { location: out.url, "cache-control": "no-store" } });
  }

  const session = await sessionFrom(request, env);

  if (path === "/api/entitlements" && method === "GET") {
    if (!session) return err(401, "unauthorized", "Sign in to continue.");
    return json(planPayload(await entitlementFor(env, session), session));
  }

  if (path === "/api/mashups" && method === "GET") {
    if (!session) return err(401, "unauthorized", "Sign in to continue.");
    const cursor = url.searchParams.get("cursor");
    let after = "9999-12-31T23:59:59.999Z";
    if (cursor) {
      const owned = await env.DB.prepare(
        "SELECT created_at FROM mashups WHERE id = ? AND user_id = ?",
      ).bind(cursor, session.sub).first();
      if (!owned) return err(400, "invalid_cursor", "That page cursor is not valid.");
      after = owned.created_at;
    }
    const rows = await env.DB.prepare(
      "SELECT id, mode, fwd, level, speed, pitch, file1_name, file2_name, duration_ms, created_at FROM mashups WHERE user_id = ? AND created_at < ? ORDER BY created_at DESC LIMIT 201",
    ).bind(session.sub, after).all();
    const list = rows.results || [];
    const page = list.slice(0, 200);
    return json({ mashups: page, next_cursor: list.length > 200 ? page[page.length - 1].id : null });
  }

  const mashupMatch = path.match(/^\/api\/mashups\/([^/]+)$/);
  if (mashupMatch && method === "DELETE") {
    if (!session) return err(401, "unauthorized", "Sign in to continue.");
    if (await rateLimit(env, `del:${session.sub}`)) return err(429, "rate_limited", "Too many requests. Try again in an hour.");
    const id = decodeURIComponent(mashupMatch[1]);
    const owned = await env.DB.prepare(
      "SELECT id FROM mashups WHERE id = ? AND user_id = ?",
    ).bind(id, session.sub).first();
    if (!owned) return err(404, "not_found", "That mashup was not found.");
    await env.DB.prepare("DELETE FROM mashups WHERE id = ? AND user_id = ?").bind(id, session.sub).run();
    return json({ id, deleted: true });
  }

  if (path === "/api/mashups" && method === "POST") {
    if (!session) return err(401, "unauthorized", "Sign in to continue.");
    if (await rateLimit(env, `save:${session.sub}`)) return err(429, "rate_limited", "Too many requests. Try again in an hour.");
    const parsed = await readBody(request);
    if (parsed.tooLarge) return err(413, "body_too_large", "Request is too large.");
    if (parsed.invalid) return err(400, "invalid_body", "Those mix settings are not valid.");
    const body = parsed.body;
    if (hasAudio(body)) return err(400, "audio_not_accepted", "Audio is not uploaded. Save settings only.");
    const allowed = ["idempotency_key", "mode", "fwd", "level", "speed", "pitch", "file1_name", "file2_name", "duration_ms"];
    if (Object.keys(body).some((key) => !allowed.includes(key))) {
      return err(400, "invalid_body", "Those mix settings are not valid.");
    }
    const level = Number(body.level);
    const speed = Number(body.speed);
    const pitch = Number(body.pitch);
    const duration = Number(body.duration_ms);
    const ok = UUID.test(String(body.idempotency_key || ""))
      && (body.mode === "overlay" || body.mode === "sequence")
      && (body.fwd === "f1" || body.fwd === "f2")
      && Number.isInteger(level) && level >= 0 && level <= 100
      && Number.isFinite(speed) && speed >= 0.5 && speed <= 2
      && Number.isInteger(pitch) && pitch >= -1200 && pitch <= 1200
      && typeof body.file1_name === "string" && body.file1_name.length >= 1 && body.file1_name.length <= 200
      && typeof body.file2_name === "string" && body.file2_name.length >= 1 && body.file2_name.length <= 200
      && Number.isInteger(duration) && duration >= 0 && duration <= 86400000;
    if (!ok) return err(400, "invalid_body", "Those mix settings are not valid.");
    const hash = await sha256(JSON.stringify({
      mode: body.mode, fwd: body.fwd, level, speed, pitch,
      file1_name: body.file1_name, file2_name: body.file2_name, duration_ms: duration,
    }));
    const existing = await env.DB.prepare(
      "SELECT id, body_hash, mode, fwd, level, speed, pitch, file1_name, file2_name, duration_ms, created_at FROM mashups WHERE id = ? AND user_id = ?",
    ).bind(body.idempotency_key, session.sub).first();
    if (existing) {
      if (existing.body_hash !== hash) return err(409, "idempotency_conflict", "That save key was already used with different settings.");
      return json(rowOut(existing), 200);
    }
    const gate = await paidGate(env, session, "saves");
    if (gate) return gate;
    await env.DB.prepare(
      "INSERT INTO mashups (id, user_id, mode, fwd, level, speed, pitch, file1_name, file2_name, duration_ms, body_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).bind(body.idempotency_key, session.sub, body.mode, body.fwd, level, speed, pitch, body.file1_name, body.file2_name, duration, hash, new Date().toISOString()).run();
    return json(rowOut({ id: body.idempotency_key, mode: body.mode, fwd: body.fwd, level, speed, pitch, file1_name: body.file1_name, file2_name: body.file2_name, duration_ms: duration, created_at: new Date().toISOString() }), 201);
  }

  if (path === "/api/pay/recovery" && method === "GET") {
    const sid = sidFromRequest(request);
    if (!sid) return json({ pending: false });
    await ensureRecoveryTable(env);
    const row = await env.DB.prepare("SELECT plan, recovered_at FROM shipsite_recovery WHERE sid = ?").bind(sid).first();
    const offer = row && !row.recovered_at ? RECOVERY_PLANS[row.plan] : null;
    if (!offer) return json({ pending: false });
    return json({ pending: true, plan: row.plan, label: offer.label, href: offer.href });
  }

  if (path === "/api/pay/recovery" && method === "POST") {
    const sid = sidFromRequest(request);
    if (!sid) return json({ ok: true, pending: false });
    const parsed = await readBody(request, 2048);
    if (parsed.tooLarge || parsed.invalid) return err(400, "invalid_body", "That recovery answer is not valid.");
    await ensureRecoveryTable(env);
    const row = await env.DB.prepare("SELECT plan, recovered_at FROM shipsite_recovery WHERE sid = ?").bind(sid).first();
    if (!row || row.recovered_at) return json({ ok: true, pending: false });
    const consent = parsed.body.consent === true || parsed.body.consent === "yes";
    if (consent) {
      await env.DB.prepare("UPDATE shipsite_recovery SET recovered_at = ? WHERE sid = ? AND recovered_at IS NULL").bind(new Date().toISOString(), sid).run();
      await recordEvent(env, "checkout_recovered", { plan: row.plan, consent: "yes" }, sid);
      const offer = RECOVERY_PLANS[row.plan];
      return json({ ok: true, pending: false, plan: row.plan, href: offer?.href || "" });
    }
    await env.DB.prepare("DELETE FROM shipsite_recovery WHERE sid = ? AND recovered_at IS NULL").bind(sid).run();
    await recordEvent(env, "checkout_recovery_declined", { plan: row.plan, consent: "no" }, sid);
    return json({ ok: true, pending: false });
  }

  if (path === "/api/exports" && method === "POST") {
    if (!session) return err(401, "unauthorized", "Sign in to continue.");
    if (await rateLimit(env, `export:${session.sub}`)) return err(429, "rate_limited", "Too many requests. Try again in an hour.");
    const parsed = await readBody(request);
    if (parsed.tooLarge) return err(413, "body_too_large", "Request is too large.");
    if (parsed.invalid) return err(400, "invalid_body", "That export record is not valid.");
    const body = parsed.body;
    if (hasAudio(body)) return err(400, "audio_not_accepted", "Audio is not uploaded. Save settings only.");
    if (Object.keys(body).some((key) => key !== "idempotency_key" && key !== "mashup_id")) {
      return err(400, "invalid_body", "That export record is not valid.");
    }
    if (!UUID.test(String(body.idempotency_key || ""))) return err(400, "invalid_body", "That export record is not valid.");
    if (body.mashup_id !== null && body.mashup_id !== undefined && typeof body.mashup_id !== "string") {
      return err(400, "invalid_body", "That export record is not valid.");
    }
    const hash = await sha256(JSON.stringify({ mashup_id: body.mashup_id ?? null }));
    const existing = await env.DB.prepare(
      "SELECT id, body_hash, mashup_id, created_at FROM export_events WHERE id = ? AND user_id = ?",
    ).bind(body.idempotency_key, session.sub).first();
    if (existing) {
      if (existing.body_hash !== hash) return err(409, "idempotency_conflict", "That export key was already used with a different mashup.");
      return json({ id: existing.id, mashup_id: existing.mashup_id, created_at: existing.created_at }, 200);
    }
    if (body.mashup_id) {
      const owned = await env.DB.prepare(
        "SELECT id FROM mashups WHERE id = ? AND user_id = ?",
      ).bind(body.mashup_id, session.sub).first();
      if (!owned) return err(404, "not_found", "That mashup was not found.");
    }
    const gate = await paidGate(env, session, "exports");
    if (gate) return gate;
    const createdAt = new Date().toISOString();
    await env.DB.prepare(
      "INSERT INTO export_events (id, user_id, mashup_id, body_hash, created_at) VALUES (?, ?, ?, ?, ?)",
    ).bind(body.idempotency_key, session.sub, body.mashup_id ?? null, hash, createdAt).run();
    await recordEvent(env, "export", { plan: (await subscriptionFor(env, session.sub))?.tier || null, feature: "wav_export", format: "wav", via: "account" }, sidFromRequest(request));
    await recordPaidUse(env, session, "wav_export", sidFromRequest(request));
    return json({ id: body.idempotency_key, mashup_id: body.mashup_id ?? null, created_at: createdAt }, 201);
  }

  return err(404, "not_found", "That address is not a page.");

  // The step "used after paying": written for a signed-in visitor on an active
  // paid plan, each time a paid feature runs, and first_paid_use once per
  // buyer (whatever the page, the device or the plan bought since).
  async function recordPaidUse(env, who, feature, sid) {
    const sub = await subscriptionFor(env, who.sub);
    if (!sub || sub.tier === "free") return null;
    await env.DB.prepare(
      "CREATE TABLE IF NOT EXISTS paid_first_uses (user_id TEXT PRIMARY KEY, plan TEXT, occurred_at TEXT)",
    ).run();
    await recordEvent(env, "paid_use", { plan: sub.tier, feature }, sid);
    const first = await env.DB.prepare("INSERT OR IGNORE INTO paid_first_uses (user_id, plan, occurred_at) VALUES (?, ?, ?)")
      .bind(who.sub, sub.tier, new Date().toISOString()).run();
    const firstUse = first.meta?.changes === 1;
    if (firstUse) await recordEvent(env, "first_paid_use", { plan: sub.tier, feature }, sid);
    return { first: firstUse, plan: sub.tier };
  }

  // A paid action is released only against an active paid plan with room left this month.
  async function paidGate(env, who, kind) {
    const { tier, plan, used } = await entitlementFor(env, who);
    if (tier === "free") return err(403, "plan_required", "A paid plan is required to save or export.");
    if (used[kind] >= plan[`${kind}_limit`]) return err(403, "plan_limit", `This plan's ${kind} for the month are used. The count restarts next month.`);
    return null;
  }
}

async function applyStripeEvent(env, event) {
  const type = event.type;
  const object = event.data?.object || {};
  if (type === "checkout.session.completed" && object.payment_status === "paid") {
    const userSub = object.client_reference_id;
    const tier = object.metadata?.shipsite_tier_id || TIER_OF_PRICE_VAR[object.metadata?.shipsite_price_var];
    if (!userSub || !PLANS[tier] || tier === "free") return;
    const subscriptionId = typeof object.subscription === "string" ? object.subscription : object.subscription?.id;
    let periodEnd = null;
    let customerId = object.customer || null;
    if (subscriptionId) {
      const sub = await stripe(env, "GET", `/v1/subscriptions/${encodeURIComponent(subscriptionId)}`);
      periodEnd = sub.current_period_end || null;
      if (typeof sub.customer === "string") customerId = sub.customer;
    }
    await grantSubscription(env, userSub, tier, periodEnd ? String(periodEnd) : null, subscriptionId || object.id, object.id, customerId);
    const amount = object.amount_total != null ? object.amount_total / 100 : (PLANS[tier].amount_usd || 0);
    // A test-mode payment's events carry test: true.
    const testMode = !/^(sk|rk)_live_/.test(stripeKey(env));
    await recordEvent(env, "checkout_completed", { plan: tier, amount_usd: amount, via: "webhook", ...(testMode ? { test: true } : {}) }, object.metadata?.shipsite_sid || "");
    await clearRecovery(env, object.metadata?.shipsite_sid || "");
  } else if (type === "customer.subscription.updated" || type === "customer.subscription.deleted") {
    const row = await env.DB.prepare("SELECT id, user_id FROM shipsite_subscriptions WHERE provider_id = ?").bind(object.id).first();
    if (!row) return;
    const status = type === "customer.subscription.deleted" || object.status === "canceled" || object.status === "incomplete_expired" ? "canceled" : object.status === "past_due" ? "past_due" : "active";
    await env.DB.prepare("UPDATE shipsite_subscriptions SET status = ?, current_period_end = ?, updated_at = ? WHERE id = ?")
      .bind(status, object.current_period_end ? String(object.current_period_end) : null, Date.now(), row.id).run();
  } else if (type === "invoice.paid" && object.subscription) {
    const tier = object.metadata?.shipsite_tier_id;
    await recordEvent(env, "invoice_paid", { plan: tier || null, amount_usd: object.amount_paid ? object.amount_paid / 100 : 0 });
  } else if (type === "charge.refunded") {
    await recordEvent(env, "refund", { amount_usd: object.amount_refunded ? object.amount_refunded / 100 : 0 });
  }
}

function rowOut(row) {
  return {
    id: row.id,
    mode: row.mode,
    fwd: row.fwd,
    level: row.level,
    speed: row.speed,
    pitch: row.pitch,
    file1_name: row.file1_name,
    file2_name: row.file2_name,
    duration_ms: row.duration_ms,
    created_at: row.created_at,
  };
}
