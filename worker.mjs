// CSP script-src (CSP_SCRIPT_SRC wrangler var):
//   unset / anything else -> no script-src of either kind (the default). The
//                            enforced header still carries base-uri,
//                            object-src, frame-src, frame-ancestors and
//                            form-action on every response.
//   "enforce"             -> script-src joins the enforced header, by an
//                            explicit per-site decision.
// The default used to be Content-Security-Policy-Report-Only with no report
// endpoint: it enforced nothing, reported nowhere, and every browser logged a
// console error about it on every page, which the QA tester reported as the
// site's defect (Mashup Creator run_0a7bd2d5-2e9-infra-qa, 2026-11-14).
// Enforcing by default is not safe yet: the sites' ad and analytics tags load
// scripts the allowlist cannot foresee, and a blocked script is a broken tool
// or lost revenue that nothing on the page reports.
// The enforce allowlist comes from dist/__shipsite/csp.json (written by the
// postbuild generate-csp-manifest.mjs): per-route sha256 hashes for inline
// scripts plus the sanctioned external script hosts, with 'wasm-unsafe-eval'
// and blob: for the in-browser tools (WebAssembly decoders, blob-URL workers
// and audio worklets). A missing manifest or an unmapped route fails open: no
// script-src is sent for that response, with a console note so the gap is
// observable.
import { handleShipsiteAuth } from "./lib/shipsite-auth.mjs";
import { handleShipsiteRelay } from "./lib/shipsite-relay.mjs";
import { handleApi, fulfillStripeEvent } from "./backend/api.mjs";

const cspManifestCache = new WeakMap();

function loadCspManifest(env, requestUrl) {
  let cached = cspManifestCache.get(env.ASSETS);
  if (!cached) {
    cached = env.ASSETS.fetch(new URL("/__shipsite/csp.json", requestUrl))
      .then(async (response) => {
        if (!response.ok) throw new Error(`status_${response.status}`);
        const manifest = await response.json();
        if (!manifest || typeof manifest !== "object" || typeof manifest.routes !== "object" || manifest.routes === null) {
          throw new Error("malformed_manifest");
        }
        return manifest;
      })
      .catch((error) => {
        console.warn(`csp-manifest-unavailable: withholding script-src (fail-open): ${error?.message ?? error}`);
        return null;
      });
    cspManifestCache.set(env.ASSETS, cached);
  }
  return cached;
}

// Request pathname -> manifest route key. Must stay behavior-identical to
// routeKeyForDistPath in scripts/generate-csp-manifest.mjs.
export function cspRouteKey(pathname) {
  let path = pathname;
  if (path.endsWith("/index.html")) path = path.slice(0, -"/index.html".length);
  else if (path.endsWith(".html")) path = path.slice(0, -".html".length);
  while (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  return path === "" ? "/" : path;
}

// huggingface.co answers a model download whose Referer is a *.workers.dev
// page with a 404 and no CORS header, while the same request with no Referer,
// or with a custom-domain or pages.dev Referer, gets its CDN redirect and
// Access-Control-Allow-Origin (measured 2026-11-17). Under
// strict-origin-when-cross-origin every preview's on-device model failed to
// load and the tool fell back silently (Mashup Creator HTDemucs). A page on
// workers.dev (previews, dev Workers, a site with no domain yet) therefore
// sends no Referer off its own origin; a site on its own domain keeps the
// default policy, so ad networks, partners' referral reports and API keys
// restricted by referrer still see where the visitor came from. Must stay
// behavior-identical to referrerPolicyFor in worker.backend.mjs.
export function referrerPolicyFor(requestUrl) {
  let host = "";
  try { host = new URL(requestUrl).hostname.toLowerCase(); } catch { /* unparsable: strictest */ return "same-origin"; }
  return host === "workers.dev" || host.endsWith(".workers.dev") ? "same-origin" : "strict-origin-when-cross-origin";
}

// Search hygiene the asset layer leaves out (claude-seo audit of Beat Maker,
// 2026-11-18). Must stay behavior-identical to the same functions in
// worker.backend.mjs.
// - A visitor or crawler on plain http is sent to https once, permanently.
//   HSTS only works after a first https visit, and http answered 200, so
//   every page also existed at a second, insecure URL. Local hosts
//   (wrangler dev, the local stack) keep http.
export function httpsRedirectFor(requestUrl) {
  let url;
  try { url = new URL(requestUrl); } catch { return null; }
  if (url.protocol !== "http:") return null;
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || /^[\d.]+$/.test(host) || host.startsWith("[")) return null;
  url.protocol = "https:";
  return url.toString();
}

// - A page or crawler request is moved with 301. Any other method (a
//   webhook or form POST sent to http) gets 308, because a 301 lets the
//   client resend it as a GET without its body.
export function httpsRedirectStatus(method) {
  return method === "GET" || method === "HEAD" ? 301 : 308;
}

// - The asset layer's trailing-slash redirect (/pricing -> /pricing/) is a
//   307, which says "temporary"; the slash URL is the canonical one for
//   good, so the redirect says so (308 keeps the method like 307 does).
// In production the Worker's own workers.dev host sends visitors to the
// site's origin (NEXT_PUBLIC_SITE_URL), same path and query, so the domain
// keeps the visitors and the ranking. The preview never redirects.
export function productionOriginRedirectFor(requestUrl, env) {
  if (env?.SHIPSITE_ENVIRONMENT !== "production" || !env?.NEXT_PUBLIC_SITE_URL) return null;
  const url = new URL(requestUrl);
  if (!url.hostname.endsWith(".workers.dev")) return null;
  let origin;
  try { origin = new URL(env.NEXT_PUBLIC_SITE_URL).origin; } catch { return null; }
  if (origin === url.origin) return null;
  return origin + url.pathname + url.search;
}

export function permanentRedirectStatus(status) {
  return status === 307 ? 308 : status;
}

// - Next's hashed build output (/_next/static/), and the platform files
//   emit-static-assets.mjs names by their hash (/__shipsite/static/), never
//   change under their name, yet they were served max-age=0, so every page
//   view re-checked every script and stylesheet. Hashed files are cached for
//   a year, on a 304 too, since a revalidation answer replaces the cached
//   headers.
export function cacheControlFor(pathname, status) {
  return (status === 200 || status === 304) && (pathname.startsWith("/_next/static/") || pathname.startsWith("/__shipsite/static/")) ? "public, max-age=31536000, immutable" : null;
}

// A deploy can outrun the edge cache: the pages name a new hashed stylesheet
// the asset layer no longer holds, and until the new build's assets propagate
// the browser gets a 404 for CSS the page cannot render without. The first
// production delivery of a public hashed stylesheet is therefore kept in the
// edge cache (cache API, never private or no-store responses), and a 404 for
// the exact same public hashed path is answered from that copy. Only public,
// unvarying, unauthenticated GETs of hashed CSS paths take part; a query
// string, a Range or an Authorization header, a non-production environment or
// any other path is passed through untouched, and cache trouble never blocks
// the asset's own delivery.
export async function retainedStyle(request, response, env, ctx) {
  const url = new URL(request.url);
  if (env.SHIPSITE_ENVIRONMENT !== "production" || request.method !== "GET" || url.search ||
      request.headers.has("Authorization") || request.headers.has("Range") ||
      !/^\/(?:_next\/static\/(?:chunks|css)|__shipsite\/static)\/(?:recipe\.)?[a-z0-9_-]{8,}\.css$/i.test(url.pathname)) return response;
  try {
    const cache = globalThis.caches?.default;
    if (!cache) return response;
    if (response.status === 404) {
      const old = await cache.match(url.href);
      if (old?.status === 200 && old.headers.get("X-Shipsite-Style") === "1" && /^text\/css\b/i.test(old.headers.get("Content-Type"))) return old;
    }
    if (ctx?.waitUntil && response.status === 200 && /^text\/css\b/i.test(response.headers.get("Content-Type")) &&
        !response.headers.has("Set-Cookie") && !/private|no-store/i.test(response.headers.get("Cache-Control"))) {
      const copy = new Response(response.clone().body, { headers: {
        "Content-Type": "text/css; charset=utf-8", "Cache-Control": "public, max-age=2592000, immutable", "X-Shipsite-Style": "1",
      } });
      ctx.waitUntil(cache.put(url.href, copy).catch(() => {}));
    }
  } catch { /* Cache availability never blocks asset delivery. */ }
  return response;
}

// The production Worker also answers the site's www alias (Cloudflare serves
// the apex and www as Workers custom domains). Both hosts serving the pages
// splits the site's signals and its cache; the canonical origin in
// NEXT_PUBLIC_SITE_URL is the one visitors and crawlers should keep. A static
// public page fetched on the alias host is therefore moved to the canonical
// host with the same path, once and permanently. Only production takes part:
// the preview, the dev Worker and the workers.dev host (handled by
// productionOriginRedirectFor above) never redirect. Everything that is not a
// plain static page is skipped — the API, sign-in and account routes, payment
// and webhook paths, anything with an OAuth or session query parameter, a
// non-https or port-bearing URL, and a canonical origin that is itself unset,
// non-https, port-bearing, a path, or a *.workers.dev / *.pages.dev / local
// host — so no authenticated, paid or platform-managed traffic is ever moved.
export function publicHostRedirect(request, env) {
  if (env.SHIPSITE_ENVIRONMENT !== "production" || !["GET", "HEAD"].includes(request.method)) return null;
  const url = new URL(request.url);
  let site;
  try { site = new URL(env.NEXT_PUBLIC_SITE_URL); } catch { return null; }
  if (site.protocol !== "https:" || site.port || site.pathname !== "/" || url.port || url.protocol !== "https:" ||
      !site.hostname.includes(".") || /(?:^|\.)(?:workers\.dev|pages\.dev|localhost)$/.test(site.hostname)) return null;
  const twin = site.hostname.startsWith("www.") ? site.hostname.slice(4) : "www." + site.hostname;
  if (url.hostname !== twin || !/^\/(?:[a-z0-9-]+\/)*[a-z0-9-]*$|^\/(?:robots\.txt|sitemap\.xml)$/i.test(url.pathname) ||
      /\/(?:api|auth|oauth|callback|login|logout|sign-?in|sign-?up|account|billing|checkout|pay|payment|webhook|admin)(?:\/|$)/i.test(url.pathname) ||
      /(?:^|[?&])(?:code|token|state|session_id)=/i.test(url.search)) return null;
  url.hostname = site.hostname;
  return url.href;
}

export default {
  async fetch(request, env, ctx) {
    const secureUrl = httpsRedirectFor(request.url);
    if (secureUrl) return new Response(null, { status: httpsRedirectStatus(request.method), headers: { Location: secureUrl, "Cache-Control": "public, max-age=3600" } });
    const originUrl = productionOriginRedirectFor(request.url, env);
    if (originUrl) return new Response(null, { status: 301, headers: { Location: originUrl, "Cache-Control": "public, max-age=3600" } });
    const url = new URL(request.url);
    // "/refund" is an orphan address old links and search results still hold.
    // The refund policy lives at "/refunds/"; move the singular form there so
    // the URL resolves instead of answering the assets layer's 404.
    if (url.pathname === "/refund" || url.pathname === "/refund/") {
      return new Response(null, {
        status: 308,
        headers: { Location: new URL("/refunds/", url).href, "Cache-Control": "public, max-age=3600" },
      });
    }
    // The platform's Shipsite sign-in bridge owns /api/auth/* when the broker
    // pair is bound; when unbound it returns null and this site's own Google
    // handlers in backend/api.mjs serve the same routes. The relay receives
    // verified payment events and fulfils them with the same fulfillStripeEvent
    // the site's own webhook uses. Both run before any static fallback, 404 or
    // handleApi dispatch.
    const authResponse = await handleShipsiteAuth(request, env, { projectId: env.SHIPSITE_PROJECT_ID });
    if (authResponse) return authResponse;

    const relayResponse = await handleShipsiteRelay(request, env, { projectId: env.SHIPSITE_PROJECT_ID, fulfill: (event, e) => fulfillStripeEvent(event, e) });
    if (relayResponse) return relayResponse;

    if (url.pathname === "/api" || url.pathname.startsWith("/api/") || url.pathname === "/account/" || url.pathname === "/account") {
      const apiResponse = await handleApi(request, env, url);
      if (apiResponse) return apiResponse;
    }
    // Static public pages only, after the custom routes above: the alias host
    // (www) of the canonical origin moves to the canonical host, same path.
    // Skips the API, sign-in, payment and preview paths by its own rules.
    const alias = publicHostRedirect(request, env);
    if (alias) {
      return new Response(null, {
        status: 301,
        headers: { Location: alias, "Cache-Control": "public, max-age=3600" },
      });
    }

    // The public ASSETS response, with the hashed-stylesheet cache restoration
    // applied first so the delivered response (restored or fresh) is the one
    // the security headers below land on.
    const response = await retainedStyle(request, await env.ASSETS.fetch(request), env, ctx);
    const headers = new Headers(response.headers);
    const cacheControl = cacheControlFor(new URL(request.url).pathname, response.status);
    if (cacheControl) headers.set("Cache-Control", cacheControl);
    // The assets layer answers a miss (404) with no Content-Type header at
    // all. Paired with the nosniff header this worker always sets, firefox
    // reports any such script/style miss as `blocked due to MIME type ("")
    // mismatch` — which reads like a serving bug and buried a propagation
    // 404 behind a MIME mystery (run_2873ca24-9c0-infra, 2026-08-12). A body
    // without a declared type is served as plain text, so the block message
    // names an honest type and the 404 stays diagnosable as a 404.
    if (!headers.has("Content-Type")) headers.set("Content-Type", "text/plain; charset=utf-8");
    const preview = env.SHIPSITE_ENVIRONMENT === "preview";
    headers.set("Content-Security-Policy", `base-uri 'self'; object-src 'none'; frame-src 'self' https://www.youtube-nocookie.com; frame-ancestors ${preview ? "https://shipsite.ai https://www.shipsite.ai" : "'none'"}; form-action 'self' https://accounts.google.com https://connect.stripe.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:`);
    headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains; preload");
    headers.set("X-Content-Type-Options", "nosniff");
    if (!preview) headers.set("X-Frame-Options", "DENY");
    else headers.delete("X-Frame-Options");
    headers.set("Referrer-Policy", referrerPolicyFor(request.url));
    headers.set("Permissions-Policy", "camera=(), microphone=(self), geolocation=()");
    if (env.CF_VERSION_METADATA?.id) headers.set("X-Shipsite-Worker-Version", env.CF_VERSION_METADATA.id);
    const enforceScriptSrc = String(env.CSP_SCRIPT_SRC ?? "").toLowerCase() === "enforce";
    if (enforceScriptSrc && (headers.get("Content-Type") ?? "").toLowerCase().includes("text/html")) {
      const manifest = await loadCspManifest(env, request.url);
      // Unknown paths serve the exported 404 page, so its hashes are the
      // right ones for every 404 response regardless of the requested path.
      const routeKey = response.status === 404 ? "/404" : cspRouteKey(new URL(request.url).pathname);
      const hashes = manifest?.routes?.[routeKey];
      if (Array.isArray(hashes)) {
        const hosts = Array.isArray(manifest.hosts) ? manifest.hosts : [];
        const scriptSrc = ["script-src 'self' 'wasm-unsafe-eval' blob:", ...hosts, ...hashes.map((hash) => `'${hash}'`)].join(" ");
        headers.set("Content-Security-Policy", `${headers.get("Content-Security-Policy")}; ${scriptSrc}; worker-src 'self' blob:`);
      } else if (manifest) {
        console.warn(`csp-route-unmapped:${routeKey} — withholding script-src (fail-open)`);
      }
    }
    const status = permanentRedirectStatus(response.status);
    return new Response(response.body, { status, statusText: status === response.status ? response.statusText : "Permanent Redirect", headers });
  },
  // Domain mail: forward to the owner first, then keep a copy for the Studio inbox.
  async email(message, env, ctx) {
    let forwarded = true;
    try { await message.forward(env.SHIPSITE_MAIL_FORWARD_TO); } catch (error) { forwarded = false; console.warn("mail_forward_failed", String(error)); }
    let raw = "";
    try {
      const reader = message.raw.getReader();
      const parts = [];
      let size = 0;
      while (size < 65536) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
        size += value.byteLength;
      }
      reader.cancel().catch(() => {});
      const bytes = new Uint8Array(Math.min(size, 65536));
      let at = 0;
      for (const part of parts) {
        const take = part.subarray(0, bytes.length - at);
        bytes.set(take, at);
        at += take.length;
        if (at >= bytes.length) break;
      }
      raw = new TextDecoder().decode(bytes);
    } catch {}
    const attachments = [...raw.matchAll(/filename\*?=(?:"([^"]{1,200})"|([^;\r\n]{1,200}))/gi)].map((m) => (m[1] || m[2]).trim()).slice(0, 20);
    const keep = (async () => {
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS shipsite_contact_messages (id TEXT PRIMARY KEY, path TEXT, payload TEXT, created_at TEXT)").run();
      await env.DB.prepare("INSERT INTO shipsite_contact_messages (id, path, payload, created_at) VALUES (?, ?, ?, ?)")
        .bind("msg_" + crypto.randomUUID().replace(/-/g, "").slice(0, 16), "mail:" + message.to,
          JSON.stringify({ channel: "email", from: message.from, to: message.to, forwarded, attachments, raw }), new Date().toISOString())
        .run();
    })();
    if (forwarded) { ctx.waitUntil(keep.catch((error) => console.warn("mail_copy_failed", String(error)))); return; }
    try { await keep; } catch (error) { console.warn("mail_copy_failed", String(error)); message.setReject("Temporary delivery failure, please try again later"); }
  },
};
