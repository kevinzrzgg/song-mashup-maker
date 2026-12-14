// backend/waffo.mjs — the site's own Waffo (Pancake) payment client.
//
// Replaces the Stripe client for every money path (checkout session, webhook,
// customer portal). Signs each request the way Waffo's own SDK does —
// RSA-SHA256 over "POST\n<path>\n<timestamp>\n<sha256 of body, base64>" —
// but with WebCrypto, because Workers have no node:crypto createSign.
//
// Keys are picked by the environment the Worker runs in ([env.preview] builds
// run test payments, [env.production] charges live), never by which keys are
// present: SHIPSITE_ENVIRONMENT === "production" means live.

const API_ORIGIN = "https://api.waffo.ai";
const encoder = new TextEncoder();

const TIER_PRODUCT_VARS = [
  ["maker", "WAFFO_PRODUCT_MAKER"],
  ["maker-annual", "WAFFO_PRODUCT_MAKER_ANNUAL"],
  ["studio", "WAFFO_PRODUCT_STUDIO"],
  ["studio-annual", "WAFFO_PRODUCT_STUDIO_ANNUAL"],
];

// The pricing contract's tiers, so /api/pay/status can name what checkout charges.
export function payMode(env) {
  return env.SHIPSITE_ENVIRONMENT === "production" ? "live" : "test";
}

export function merchantOf(env) {
  return payMode(env) === "live" ? env.PAYMENT_MERCHANT_ID : env.PAYMENT_TEST_MERCHANT_ID;
}

export function privatePemOf(env) {
  return payMode(env) === "live" ? env.PAYMENT_PRIVATE_KEY : env.PAYMENT_TEST_PRIVATE_KEY;
}

export function keysBound(env) {
  return Boolean(merchantOf(env) && privatePemOf(env));
}

// { tier: productId } from wrangler.toml vars; a tier without an id is not sold.
export function envProductIds(env) {
  const out = {};
  for (const [tier, name] of TIER_PRODUCT_VARS) {
    if (typeof env[name] === "string" && env[name]) out[tier] = env[name];
  }
  return out;
}

// The first-month-$1 offer is a Waffo promotion code on the Maker products,
// restricted to one redemption per customer (the platform's "first purchase
// only" equivalent). Checkout applies it when the visitor has never paid.
export function promoCodeFor(env) {
  return typeof env.WAFFO_PROMO_MAKER_FIRST === "string" && env.WAFFO_PROMO_MAKER_FIRST ? env.WAFFO_PROMO_MAKER_FIRST : "";
}

function pemToDer(pem) {
  const body = String(pem || "").replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const raw = atob(body);
  const der = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) der[i] = raw.charCodeAt(i);
  return der;
}

function bytesToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function base64ToBytes(text) {
  const raw = atob(text);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

async function importPrivateKey(pem) {
  return crypto.subtle.importKey(
    "pkcs8",
    pemToDer(pem),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
}

// One signed POST. Returns the response's `data` object, or { error } on failure.
export async function waffoPost(env, path, payload, idempotencyKey) {
  if (!keysBound(env)) return { error: "keys_not_bound" };
  const body = JSON.stringify(payload);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const digest = bytesToBase64(await crypto.subtle.digest("SHA-256", encoder.encode(body)));
  let signature;
  try {
    const key = await importPrivateKey(privatePemOf(env));
    signature = bytesToBase64(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, encoder.encode(`POST\n${path}\n${timestamp}\n${digest}`)));
  } catch {
    return { error: "signing_failed" };
  }
  const headers = {
    "content-type": "application/json",
    "x-merchant-id": merchantOf(env),
    "x-timestamp": timestamp,
    "x-signature": signature,
  };
  if (idempotencyKey) headers["x-idempotency-key"] = idempotencyKey;
  const response = await fetch(API_ORIGIN + path, { method: "POST", headers, body });
  const answer = await response.json().catch(() => ({}));
  if (!response.ok || (Array.isArray(answer.errors) && answer.errors.length)) {
    return {
      error: (Array.isArray(answer.errors) && answer.errors[0]?.message) || answer.error || `waffo_${response.status}`,
      status: response.status,
    };
  }
  return answer.data || {};
}

// Webhook verification (Waffo's scheme): X-Waffo-Signature "t=<unix>,v1=<base64>",
// signature over "<t>.<raw body>" with Waffo's own public key, five minutes of slack.
export async function verifyWebhook(env, rawBody, header) {
  if (!env.WAFFO_WEBHOOK_PUBLIC_KEY || !header) return false;
  const match = /^t=([^,]+),v1=([A-Za-z0-9+/=]+)$/.exec(String(header).trim());
  if (!match) return false;
  const [, t, v1] = match;
  if (Math.abs(Math.floor(Date.now() / 1000) - Number(t)) > 300) return false;
  let key;
  try {
    key = await crypto.subtle.importKey(
      "spki",
      pemToDer(env.WAFFO_WEBHOOK_PUBLIC_KEY),
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
  } catch {
    return false;
  }
  try {
    return crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, base64ToBytes(v1), encoder.encode(`${t}.${rawBody}`));
  } catch {
    return false;
  }
}

// Look one order up (the checkout's success page lands here with its session id).
export async function orderById(env, orderId) {
  const query = `query($id: ID!) { order(id: $id) { id status currency total buyerEmail merchantExternalId metadata { key value } subscription { id currentPeriodEnd status } items { productId } } }`;
  const out = await waffoPost(env, "/v1/graphql", { query, variables: { id: orderId } });
  if (out.error) return out;
  return out.order || {};
}
