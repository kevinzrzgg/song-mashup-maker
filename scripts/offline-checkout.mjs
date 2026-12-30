// Offline checkout fixture harness (local only, never shipped to visitors).
// Contract: .shipsite/plan/offline-checkout.json — {"offlineOnly":true,
// "plans":[],"reject":[...]} — empty plans: rejection tests only, plus the
// provider-level mechanics (mapping builder, request capture via a mock
// provider, signature rejection, idempotency key). No network: fetch is
// stubbed before any waffo call, so nothing leaves this process.
import { readFileSync } from "node:fs";
import { generateKeyPairSync, createSign } from "node:crypto";
import {
  WAFFO_PRODUCT_VAR_OF_TIER,
  waffoConfig,
  waffoCheckoutParams,
  waffoProviderId,
  waffoCheckout,
  waffoCheckoutHost,
  waffoCheckoutHostMatches,
  verifyWaffoWebhook,
} from "../backend/waffo.mjs";

let failures = 0;
function ok(name, condition, detail = "") {
  console.log(`${condition ? "PASS" : "FAIL"}: ${name}${detail ? ` — ${detail}` : ""}`);
  if (!condition) failures += 1;
}
function rejects(fn, code) {
  try {
    const out = fn();
    return out && out.error && out.error.code === code;
  } catch (e) {
    return String(e?.message || e) === code;
  }
}

const contractPath = new URL("../.shipsite/plan/offline-checkout.json", import.meta.url);
let contract = {};
try {
  contract = JSON.parse(readFileSync(contractPath, "utf8"));
} catch {
  contract = { reject: ["missing_price", "unknown_plan", "wrong_interval"] };
}
const offlineOnly = contract.offlineOnly !== false;
ok("contract is offline-only (no network)", offlineOnly);
ok("contract plans are empty (rejection tests only)", Array.isArray(contract.plans) && contract.plans.length === 0);

const { privateKey: mockPem } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const mockPemText = mockPem.export({ type: "pkcs8", format: "pem" }).trim();

function mockEnv(overrides = {}) {
  const env = {
    SHIPSITE_ENVIRONMENT: "preview",
    SHIPSITE_PROJECT_ID: "proj_mock_fixture",
    WAFFO_STORE_ID: "STO_MOCK_FIXTURE",
    PAYMENT_TEST_MERCHANT_ID: "MCH_MOCK_FIXTURE",
    PAYMENT_TEST_PRIVATE_KEY: mockPemText,
    WAFFO_PRODUCT_MAKER: "PROD_MAKER_MOCK",
    WAFFO_PRODUCT_MAKER_ANNUAL: "PROD_MAKER_ANNUAL_MOCK",
    WAFFO_PRODUCT_STUDIO: "PROD_STUDIO_MOCK",
    WAFFO_PRODUCT_STUDIO_ANNUAL: "PROD_STUDIO_ANNUAL_MOCK",
    WAFFO_PRODUCT_CREDITS: "",
  };
  for (const [k, v] of Object.entries(overrides)) {
    if (v === null) delete env[k];
    else env[k] = v;
  }
  return env;
}

// Mock provider: captures every request, answers without network.
let captured = [];
function installMockProvider() {
  captured = [];
  globalThis.fetch = async (url, init) => {
    captured.push({ url: String(url), headers: init?.headers || {}, body: init?.body || "" });
    return {
      ok: true,
      // The mock answers in test mode with the sandbox host the real provider
      // must use in this environment (asserted in section 5 below).
      json: async () => ({ data: { checkoutUrl: "https://checkout-sandbox.waffo.ai/session/mock" } }),
    };
  };
}

// --- 1. Exact catalog mapping per approved tier (maker, maker-annual,
// studio, studio-annual): the built checkout body must carry the tier's own
// product id, the subscription type, USD and this site's project + tier tags.
const TIERS = [
  { tier: "maker", interval: "month", expectTrial: true },
  { tier: "maker-annual", interval: "year", expectTrial: false },
  { tier: "studio", interval: "month", expectTrial: false },
  { tier: "studio-annual", interval: "year", expectTrial: false },
];
for (const { tier, interval, expectTrial } of TIERS) {
  const env = mockEnv();
  const built = waffoCheckoutParams(env, { tier, interval, buyerEmail: "buyer@example.test", project: env.SHIPSITE_PROJECT_ID });
  ok(`${tier}: mapping built`, !built.error, JSON.stringify(built.error || ""));
  if (!built.error) {
    const expectedProduct = env[WAFFO_PRODUCT_VAR_OF_TIER[tier]];
    ok(`${tier}: product id is the tier's own`, built.params.productId === expectedProduct, `${built.params.productId} vs ${expectedProduct}`);
    ok(`${tier}: productType subscription`, built.params.productType === "subscription");
    ok(`${tier}: currency USD`, built.params.currency === "USD");
    ok(`${tier}: metadata tags project + tier`, built.params.metadata.shipsite_project_id === env.SHIPSITE_PROJECT_ID && built.params.metadata.shipsite_tier_id === tier);
    ok(`${tier}: trial ${expectTrial ? "on (maker first-month-$2)" : "off"}`, Boolean(built.params.withTrial) === expectTrial);
    // Through the mock provider: the request is signed and captured, not sent.
    installMockProvider();
    const ref = `wf_${tier.replace(/-/g, "_")}`;
    await waffoCheckout(env, { ...built.params, orderMerchantExternalId: ref });
    const req = captured[0];
    ok(`${tier}: mock provider captured one request, none sent elsewhere`, captured.length === 1 && req.url.startsWith("https://api.waffo.ai/v1/actions/checkout/create-session"), req.url);
    ok(`${tier}: request carries merchant id + signature + order ref`, req.headers["x-merchant-id"] === env.PAYMENT_TEST_MERCHANT_ID && Boolean(req.headers["x-signature"]) && req.body.includes(ref));
    ok(`${tier}: test keys in use (config mode test)`, waffoConfig(env).mode === "test");
  }
}

// --- 2. Rejections required by the contract.
if (contract.reject.includes("unknown_plan")) {
  ok("reject unknown_plan (plan outside the catalog)", rejects(() => waffoCheckoutParams(mockEnv(), { tier: "pro-plus", interval: "month" }), "unknown_plan"));
}
if (contract.reject.includes("missing_price")) {
  ok("reject missing_price (product var absent)", rejects(() => waffoCheckoutParams(mockEnv({ WAFFO_PRODUCT_STUDIO: null }), { tier: "studio", interval: "month" }), "missing_price"));
  ok("reject missing_price for credits (no onetime product registered)", rejects(() => waffoCheckoutParams(mockEnv(), { tier: "credits", interval: "once" }), "missing_price"));
  ok("reject wrong_interval for credits (a month interval is not a one-off)", rejects(() => waffoCheckoutParams(mockEnv(), { tier: "credits", interval: "month" }), "wrong_interval"));
}
if (contract.reject.includes("wrong_interval")) {
  ok("reject wrong_interval (monthly tier asked yearly)", rejects(() => waffoCheckoutParams(mockEnv(), { tier: "maker", interval: "year" }), "wrong_interval"));
  ok("reject wrong_interval (annual tier asked monthly)", rejects(() => waffoCheckoutParams(mockEnv(), { tier: "studio-annual", interval: "month" }), "wrong_interval"));
  ok("reject wrong_interval (no period at all)", rejects(() => waffoCheckoutParams(mockEnv(), { tier: "maker", interval: null }), "wrong_interval"));
}
ok("reject not_for_sale (free tier)", rejects(() => waffoCheckoutParams(mockEnv(), { tier: "free", interval: "month" }), "not_for_sale"));

// --- 3. Idempotency key: stable across replays, keyed by store + mode + order.
ok("provider grant key is stable across replays", waffoProviderId("STO", "test", "wf_1") === waffoProviderId("STO", "test", "wf_1"));
ok("provider grant key differs by store/mode/order", waffoProviderId("STO", "test", "wf_1") !== waffoProviderId("STO", "live", "wf_1") && waffoProviderId("STO", "test", "wf_1") !== waffoProviderId("STO", "test", "wf_2"));

// --- 4. Webhook signature rejection: malformed header and a signature made
// with the wrong key (here, the mock's own key) must both be refused.
const eventText = JSON.stringify({ type: "subscription_order.paid", orderId: "ord_1" });
let threwMalformed = false;
let threwWrongKey = false;
try {
  verifyWaffoWebhook(eventText, "not-a-signature", "test");
} catch (e) {
  threwMalformed = e.message === "malformed_x_waffo_signature";
}
try {
  const t = Math.floor(Date.now() / 1000);
  const sig = createSign("RSA-SHA256").update(`${t}.${eventText}`).sign(mockPem).toString("base64");
  verifyWaffoWebhook(eventText, `t=${t},v1=${sig}`, "test");
} catch (e) {
  threwWrongKey = e.message === "invalid_signature";
}
ok("webhook: malformed signature header rejected", threwMalformed);
ok("webhook: signature from the wrong key rejected (invalid_signature)", threwWrongKey);

// --- 5. Hosted-checkout host vs mode: the checkout route refuses a hosted URL
// that does not sit on the host Waffo runs for the store's configured mode
// (sandbox in test, production in live) instead of redirecting the buyer.
ok("expected host for test mode is the sandbox checkout host", waffoCheckoutHost("test") === "checkout-sandbox.waffo.ai");
ok("expected host for live mode is the production checkout host", waffoCheckoutHost("live") === "checkout.waffo.ai");
ok("unknown mode has no expected host", waffoCheckoutHost("unknown") === null);
const hOk = waffoCheckoutHostMatches("test", "https://checkout-sandbox.waffo.ai/session/abc?ref=o1");
ok("test-mode sandbox checkout URL accepted", hOk.ok === true && hOk.host === "checkout-sandbox.waffo.ai" && hOk.expected === "checkout-sandbox.waffo.ai");
const hLiveOnSandbox = waffoCheckoutHostMatches("test", "https://checkout.waffo.ai/session/abc");
ok("live host URL refused in test mode", hLiveOnSandbox.ok === false && hLiveOnSandbox.host === "checkout.waffo.ai");
const hForeign = waffoCheckoutHostMatches("test", "https://checkout.evil.example/session/abc");
ok("foreign host URL refused", hForeign.ok === false && hForeign.host === "checkout.evil.example");
ok("unparsable checkout URL refused", waffoCheckoutHostMatches("test", "not a url at all").ok === false);
ok("empty checkout URL refused", waffoCheckoutHostMatches("test", "").ok === false);
const hLive = waffoCheckoutHostMatches("live", "https://checkout.waffo.ai/session/abc");
ok("live-mode production checkout URL accepted", hLive.ok === true && hLive.host === "checkout.waffo.ai");
ok("sandbox host URL refused in live mode", waffoCheckoutHostMatches("live", "https://checkout-sandbox.waffo.ai/session/abc").ok === false);
ok("unknown mode refuses any host", waffoCheckoutHostMatches("unknown", "https://checkout-sandbox.waffo.ai/session/abc").ok === false);

installMockProvider();
console.log(failures === 0 ? "OFFLINE CHECKOUT HARNESS: ALL PASS" : `OFFLINE CHECKOUT HARNESS: ${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
