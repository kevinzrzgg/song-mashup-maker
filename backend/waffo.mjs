/**
 * Waffo pay helpers for Song Mashup Maker.
 * The owner's payment platform is Waffo ($SHIPSITE_PAYMENT_PROVIDER): API-key
 * auth with RSA-SHA256 request signing, a hosted checkout and RSA-signed
 * webhooks. Keys are the owner's PAYMENT_MERCHANT_ID / PAYMENT_PRIVATE_KEY
 * (live, production Worker) and PAYMENT_TEST_MERCHANT_ID /
 * PAYMENT_TEST_PRIVATE_KEY (test, preview Worker); the environment picks which
 * pair checkout charges with, never "whichever key it finds".
 * Products: WAFFO_PRODUCT_* vars hold this site's own verified product ids in
 * the site's store (WAFFO_STORE_ID), tagged shipsite_project_id.
 * Signing scheme proven against the live test store (run_d7b4100f probes):
 *   POST\n<path>\n<unix seconds>\n<base64(sha256(body))>, RSA-SHA256, base64.
 */
import { createHash, createSign, createVerify, createPrivateKey, createPublicKey } from "node:crypto";

const WAFFO_API = "https://api.waffo.ai";

export const WAFFO_PRODUCT_VAR_OF_TIER = {
  maker: "WAFFO_PRODUCT_MAKER",
  "maker-annual": "WAFFO_PRODUCT_MAKER_ANNUAL",
  studio: "WAFFO_PRODUCT_STUDIO",
  "studio-annual": "WAFFO_PRODUCT_STUDIO_ANNUAL",
  credits: "WAFFO_PRODUCT_CREDITS",
};

export function waffoConfig(env) {
  const live = env.SHIPSITE_ENVIRONMENT === "production";
  const merchant = String(live ? env.PAYMENT_MERCHANT_ID : env.PAYMENT_TEST_MERCHANT_ID || "").trim();
  const privateKey = String(live ? env.PAYMENT_PRIVATE_KEY : env.PAYMENT_TEST_PRIVATE_KEY || "").trim();
  const storeId = String(env.WAFFO_STORE_ID || "").trim();
  if (!merchant || !privateKey || !storeId) return null;
  return { mode: live ? "live" : "test", merchant, privateKey, storeId };
}

export function productsOf(env) {
  const products = {};
  for (const [tier, varName] of Object.entries(WAFFO_PRODUCT_VAR_OF_TIER)) {
    const id = String(env[varName] || "").trim();
    if (id) products[tier] = id;
  }
  return products;
}

// Builds the checkout/create-session body for one approved tier from this
// site's own catalog. Pure: no network, so the offline harness can assert the
// exact mapping and the rejections without reaching Waffo.
// Reject codes: unknown_plan | not_for_sale | missing_price | wrong_interval.
export function waffoCheckoutParams(env, { tier, interval, buyerEmail, project, metadata = {} }) {
  if (!WAFFO_PRODUCT_VAR_OF_TIER[tier] || tier === "free") {
    return { error: { code: tier === "free" ? "not_for_sale" : "unknown_plan" } };
  }
  if (tier === "credits") {
    // The credit pack is a one-time purchase, not a subscription period.
    if (interval !== "once") return { error: { code: "wrong_interval" } };
  } else {
    if (interval !== "month" && interval !== "year") return { error: { code: "wrong_interval" } };
    const annual = tier.endsWith("-annual");
    if (annual !== (interval === "year")) return { error: { code: "wrong_interval" } };
  }
  const varName = WAFFO_PRODUCT_VAR_OF_TIER[tier];
  const productId = String(env[varName] || "").trim();
  if (!productId) return { error: { code: "missing_price", detail: varName } };
  return {
    params: {
      productId,
      productType: tier === "credits" ? "onetime" : "subscription",
      currency: "USD",
      buyerEmail,
      metadata: { ...metadata, shipsite_project_id: project, shipsite_tier_id: tier },
      // Maker monthly's approved first-period term: the first month is $2 via
      // Waffo's trial cycle; the annual plans and Studio have no trial.
      ...(tier === "maker" ? { withTrial: true } : {}),
    },
  };
}

// The atomic idempotency key for a grant, keyed by store, mode and order: the
// same value feeds the return route and the signed webhook, so a replay (a
// buyer reopening the return URL, a duplicate callback) upserts one row.
export function waffoProviderId(storeId, mode, orderId) {
  return `waffo:${storeId}:${mode}:${orderId}`;
}

function waffoPrivateKey(raw) {
  const text = String(raw || "").trim().replace(/\\n/g, "\n");
  if (!text) return null;
  if (text.includes("-----BEGIN")) {
    try { return createPrivateKey(text); } catch { /* fall through */ }
  }
  const base64 = text.includes("-----BEGIN")
    ? text.replace(/-----BEGIN [A-Z ]+-----/g, "").replace(/-----END [A-Z ]+-----/g, "").replace(/\s+/g, "")
    : text.replace(/\s+/g, "");
  for (const label of ["PRIVATE KEY", "RSA PRIVATE KEY"]) {
    try {
      return createPrivateKey(`-----BEGIN ${label}-----\n${base64}\n-----END ${label}-----`);
    } catch { /* try the next DER layout */ }
  }
  return null;
}

async function waffo(env, path, body) {
  const cfg = waffoConfig(env);
  if (!cfg) return { error: { message: "waffo_not_configured" } };
  const key = waffoPrivateKey(cfg.privateKey);
  if (!key) return { error: { message: "waffo_key_unusable" } };
  const payload = JSON.stringify(body ?? {});
  const ts = String(Math.floor(Date.now() / 1000));
  const bodyHash = createHash("sha256").update(payload).digest("base64");
  const signatureInput = `POST\n${path}\n${ts}\n${bodyHash}`;
  let signature;
  try {
    signature = createSign("RSA-SHA256").update(signatureInput).sign(key).toString("base64");
  } catch (e) {
    return { error: { message: "waffo_sign_failed" } };
  }
  let response;
  try {
    response = await fetch(`${WAFFO_API}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-merchant-id": cfg.merchant,
        "x-timestamp": ts,
        "x-signature": signature,
      },
      body: payload,
    });
  } catch (e) {
    return { error: { message: "waffo_unreachable" } };
  }
  const data = await response.json().catch(() => ({}));
  return response.ok ? data : { error: data?.error || { message: `waffo_${response.status}` } };
}

// A hosted checkout session. `params` follows Waffo's checkout/create-session
// contract: productId, productType ("subscription"|"onetime"), currency,
// buyerEmail, orderMerchantExternalId (this site's own order id, echoed on the
// webhook and queryable server-side), metadata, successUrl (used as-is, so the
// site's own order id rides in it), withTrial (maker's first-month-$2 trial).
export function waffoCheckout(env, params) {
  return waffo(env, "/v1/actions/checkout/create-session", params);
}

// The customer-facing billing portal: issue a portal session token for the
// buyer's store identity and append it to the portal URL.
export async function waffoPortal(env, buyerIdentity) {
  const out = await waffo(env, "/v1/actions/auth/issue-session-token", {
    storeId: String(env.WAFFO_STORE_ID || "").trim(),
    buyerIdentity,
    purpose: "portal",
  });
  const portalUrl = out?.data?.portalUrl || out?.portalUrl;
  const token = out?.data?.token || out?.token;
  return portalUrl ? `${portalUrl}#token=${token || ""}` : null;
}

// Read a payment or order back server-side (bounded, by this site's own order
// reference or a Waffo order id) so return-route fulfillment never trusts the
// redirect URL alone.
// Waffo's hosted checkout lives on a dedicated host per mode: the sandbox
// host in test mode, the production host in live mode. A session URL returned
// for one mode but hosted on the other's host is not this store's checkout
// (wrong store, wrong environment or a spoofed response) and is refused before
// the buyer is redirected anywhere.
export const WAFFO_CHECKOUT_HOSTS = { test: "checkout-sandbox.waffo.ai", live: "checkout.waffo.ai" };

export function waffoCheckoutHost(mode) {
  return WAFFO_CHECKOUT_HOSTS[mode] || null;
}

export function waffoCheckoutHostMatches(mode, checkoutUrl) {
  const expected = WAFFO_CHECKOUT_HOSTS[mode] || null;
  if (!expected) return { ok: false, host: "", expected: null };
  let host = "";
  try {
    host = new URL(String(checkoutUrl || "")).host || "";
  } catch {
    return { ok: false, host: String(checkoutUrl || "").slice(0, 100), expected };
  }
  return { ok: host === expected, host, expected };
}

export function waffoPaymentsByRef(env, merchantRef) {
  return waffo(env, "/v1/graphql", {
    query: `query ($storeId: String!, $ref: String!) { payments(storeId: $storeId, filter: { orderMerchantExternalId: { eq: $ref } }) { id orderId status currency total orderMerchantExternalId orderMetadata } }`,
    variables: { storeId: String(env.WAFFO_STORE_ID || "").trim(), ref: merchantRef },
  });
}

export function waffoSubscriptionOrder(env, orderId) {
  return waffo(env, "/v1/graphql", {
    query: `query ($id: String!) { subscriptionOrder(id: $id) { id status buyerEmail currency currentPeriodEnd subscriptionProductId orderMetadata } }`,
    variables: { id: orderId },
  });
}

export function waffoOnetimeOrder(env, orderId) {
  return waffo(env, "/v1/graphql", {
    query: `query ($id: String!) { onetimeOrder(id: $id) { id status buyerEmail currency total subscriptionProductId orderMetadata } }`,
    variables: { id: orderId },
  });
}

// Waffo's platform webhook public keys (test and live), as shipped in
// @waffo/pancake-ts: every store's HTTP webhook is signed with one of them.
const WAFFO_PLATFORM_PUBLIC_KEYS = {
  test: `-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAxnmRY6yMMA3lVqmAU6ZG
b1sjL/+r/z6E+ZjkXaDAKiqOhk9rpazni0bNsGXwmftTPk9jy2wn+j6JHODD/WH/
SCnSfvKkLIjy4Hk7BuCgB174C0ydan7J+KgXLkOwgCAxxB68t2tezldwo74ZpXgn
F49opzMvQ9prEwIAWOE+kV9iK6gx/AckSMtHIHpUesoPDkldpmFHlB2qpf1vsFTZ
5kD6DmGl+2GIVK01aChy2lk8pLv0yUMu18v44sLkO5M44TkGPJD9qG09wrvVG2wp
OTVCn1n5pP8P+HRLcgzbUB3OlZVfdFurn6EZwtyL4ZD9kdkQ4EZE/9inKcp3c1h4
xwIDAQAB
-----END PUBLIC KEY-----`,
  prod: `-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAz+xApdTIb4ua+DgZKQ54
iBsD82ybyhGCLRETONW4Jgbb3A8DUM1LqBk6r/CmTOCHqLalTQHNigvP3R5zkDNX
iRJ6gA4MJ/+8K0+mnEE2RISQzN+Qu65TNd6svb+INm/kMaftY4uIXr6y6kchtTJ
dwnQhcKdAL2v7h7IFnkVelQsKxDdb2PqX8xX/qwd01iXvMcpCCaXovUwZsxH2QN5
ZKBTseJivbhUeyJCco4fdUyxOMHe2ybCVhyvim2uxAl1nkvL5L8RCWMCAV55LLo0
9OhmLahz/DYNu13YLVP6dvIT09ZFBYU6Owj1NxdinTynlJCFS9VYwBgmftosSE1U
dwIDAQAB
-----END PUBLIC KEY-----`,
};

// Verifies X-Waffo-Signature: t=<unix seconds>,v1=<base64 sig> over "<t>.<body>",
// then returns the parsed event. Throws on any mismatch.
export function verifyWaffoWebhook(payloadText, signatureHeader, mode) {
  const match = /^t=(\d+),\s*v1=([A-Za-z0-9+/=]+)$/.exec(String(signatureHeader || "").trim());
  if (!match) throw new Error("malformed_x_waffo_signature");
  const [, t, v1] = match;
  const ageMs = Date.now() - Number(t) * 1000;
  if (ageMs > 10 * 60 * 1000 || ageMs < -5 * 60 * 1000) throw new Error("timestamp_outside_tolerance");
  const key = createPublicKey(WAFFO_PLATFORM_PUBLIC_KEYS[mode === "live" ? "prod" : "test"]);
  const ok = createVerify("RSA-SHA256").update(`${t}.${payloadText}`).verify(key, Buffer.from(v1, "base64"));
  if (!ok) throw new Error("invalid_signature");
  return JSON.parse(payloadText);
}
