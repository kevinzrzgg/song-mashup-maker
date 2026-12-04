/**
 * Song Mashup Maker API.
 * Listen stays in the browser. These routes save settings, count exports,
 * and refuse paid actions while sales are paused.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EVENT_NAME = /^[a-z][a-z0-9_]{0,63}$/;
const SESSION_DAYS = 30;
const OWNER_CONTACT_MAILBOX = "kevinzrzgg@gmail.com";
const PLANS = {
  free: {
    id: "free",
    name: "Free",
    amount_usd: 0,
    interval: null,
    saves_limit: 0,
    exports_limit: 0,
    batch_files: 2,
    features: ["Hear the overlay in the browser", "No account required"],
  },
  maker: {
    id: "maker",
    name: "Maker",
    amount_usd: 9,
    intro_amount_usd: 1,
    intro_periods: 1,
    interval: "month",
    yearly_amount_usd: 90,
    saves_limit: 15,
    exports_limit: 30,
    batch_files: 6,
    features: ["15 saved mixes a month", "30 WAV exports a month", "6 files in a batch"],
  },
  studio: {
    id: "studio",
    name: "Studio",
    amount_usd: 19,
    interval: "month",
    yearly_amount_usd: 190,
    saves_limit: 60,
    exports_limit: 120,
    batch_files: 20,
    features: ["60 saved mixes a month", "120 WAV exports a month", "20 files in a batch"],
  },
};

function json(body, status = 200, extra = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra },
  });
}

function htmlPage(title, body) {
  const safe = (value) => String(value).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${safe(title)}</title></head><body><header><a href="/">${safe(title)}</a></header><main><h1>${safe(title)}</h1><p>${safe(body)}</p><p><a href="/">Back to Song Mashup Maker</a></p></main></body></html>`,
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
  return true;
}

async function sessionFrom(request, env) {
  if (!env.DB) return null;
  const token = cookieValue(request, "shipsite_session");
  if (!token) return null;
  const hash = await sha256(token);
  const row = await env.DB.prepare(
    "SELECT id, user_sub, user_email, expires_at FROM shipsite_sessions WHERE token_hash = ? LIMIT 1",
  ).bind(hash).first();
  if (!row) return null;
  if (String(row.expires_at) <= new Date().toISOString()) return null;
  return { id: row.id, sub: row.user_sub, email: row.user_email };
}

function originOf(request, env) {
  return env.NEXT_PUBLIC_SITE_URL || new URL(request.url).origin;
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

function planPayload(tier) {
  const plan = PLANS[tier] || PLANS.free;
  const limits = {
    saves_limit: plan.saves_limit,
    exports_limit: plan.exports_limit,
    batch_files: plan.batch_files,
  };
  return {
    paid: plan.id !== "free",
    plan: plan.id,
    limits,
    used: { saves: 0, exports: 0 },
    saves_limit: plan.saves_limit,
    saves_used: 0,
    saves_remaining: plan.saves_limit,
    exports_limit: plan.exports_limit,
    exports_used: 0,
    exports_remaining: plan.exports_limit,
    batch_files: plan.batch_files,
    plans: Object.values(PLANS).map((item) => ({
      id: item.id,
      name: item.name,
      amount_usd: item.amount_usd,
      interval: item.interval,
      yearly_amount_usd: item.yearly_amount_usd ?? null,
      saves_limit: item.saves_limit,
      exports_limit: item.exports_limit,
      batch_files: item.batch_files,
      features: item.features,
    })),
    current: {
      id: plan.id,
      ...limits,
      saves_used: 0,
      saves_remaining: plan.saves_limit,
      exports_used: 0,
      exports_remaining: plan.exports_limit,
    },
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
  if (!path.startsWith("/api/")) return null;
  if (!env.DB && path !== "/api/pay/plan") return err(503, "store_unavailable", "The site store is not connected.");

  if (path === "/api/auth/google/start" && method === "GET") {
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
      return json({ error: "google_auth_not_configured" }, 503);
    }
    const state = randomHex(16);
    const redirect = `${originOf(request, env)}/api/auth/google/callback`;
    const start = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    start.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
    start.searchParams.set("redirect_uri", redirect);
    start.searchParams.set("response_type", "code");
    start.searchParams.set("scope", "openid email profile");
    start.searchParams.set("state", state);
    return new Response(null, {
      status: 302,
      headers: {
        location: start.toString(),
        "set-cookie": `shipsite_oauth=${state}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`,
      },
    });
  }

  if (path === "/api/auth/google/callback" && method === "GET") {
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
      return json({ error: "google_auth_not_configured" }, 503);
    }
    const code = url.searchParams.get("code") || "";
    const state = url.searchParams.get("state") || "";
    if (!code || state !== cookieValue(request, "shipsite_oauth")) {
      return err(400, "invalid_oauth", "Sign-in could not be confirmed.");
    }
    const redirect = `${originOf(request, env)}/api/auth/google/callback`;
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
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
    if (!tokenRes.ok) return err(502, "google_token_failed", "Google did not confirm the sign-in.");
    const token = await tokenRes.json();
    const infoRes = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { authorization: `Bearer ${token.access_token}` },
    });
    if (!infoRes.ok) return err(502, "google_profile_failed", "Google did not return a profile.");
    const info = await infoRes.json();
    const sessionToken = randomHex(32);
    const hash = await sha256(sessionToken);
    const expires = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
    await env.DB.prepare(
      "INSERT INTO shipsite_sessions (id, token_hash, user_sub, user_email, expires_at) VALUES (?, ?, ?, ?, ?)",
    ).bind(`ses_${randomHex(8)}`, hash, String(info.sub), String(info.email || ""), expires).run();
    return new Response(null, {
      status: 302,
      headers: {
        location: "/account/",
        "set-cookie": `shipsite_session=${sessionToken}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`,
      },
    });
  }

  if (path === "/api/auth/me" && method === "GET") {
    const session = await sessionFrom(request, env);
    if (!session) return json({ signedIn: false });
    return json({ signedIn: true, email: session.email });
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
    const parsed = await readBody(request, 8192);
    if (parsed.tooLarge) return err(413, "body_too_large", "Request is too large.");
    if (parsed.invalid) return err(400, "invalid_body", "That event is not valid.");
    const name = String(parsed.body.name || parsed.body.event || "");
    const page = String(parsed.body.path || "/");
    const props = parsed.body.props && typeof parsed.body.props === "object" ? parsed.body.props : {};
    if (!EVENT_NAME.test(name)) return err(400, "invalid_event", "That event name is not accepted.");
    await env.DB.prepare(
      "INSERT INTO shipsite_events (id, name, path, props, occurred_at) VALUES (?, ?, ?, ?, ?)",
    ).bind(`evt_${randomHex(8)}`, name, page.slice(0, 200), JSON.stringify(props).slice(0, 4000), new Date().toISOString()).run();
    return json({ ok: true });
  }

  if (path === "/api/pay/plan" && method === "GET") {
    return json(planPayload("free"));
  }

  if (path === "/api/pay/checkout" && method === "GET") {
    const plan = url.searchParams.get("plan") || "";
    if (salesPaused()) {
      return htmlPage("Buying is paused", "Saving and WAV export are not for sale yet. Hearing the overlay stays free.");
    }
    if (!PLANS[plan] || plan === "free") return err(400, "unknown_plan", "That plan is not for sale.");
    return htmlPage("Checkout", "Checkout is not connected yet.");
  }

  if (path === "/api/pay/return" && method === "GET") {
    return htmlPage("Back from checkout", "No purchase was completed. Hearing the overlay stays free.");
  }

  if (path === "/api/pay/webhook" && method === "POST") {
    return json({ received: true, applied: false, reason: "payments_not_connected" });
  }

  if (path === "/api/pay/portal" && method === "GET") {
    return htmlPage("Billing", "There is no paid plan to manage yet. Buying is paused.");
  }

  const session = await sessionFrom(request, env);

  if (path === "/api/entitlements" && method === "GET") {
    if (!session) return err(401, "unauthorized", "Sign in to continue.");
    if (salesPaused()) return err(503, "payments_not_connected", "Payments are not set up.");
    return json({
      plan: "free",
      saves_limit: 0,
      saves_used: 0,
      saves_remaining: 0,
      exports_limit: 0,
      exports_used: 0,
      exports_remaining: 0,
      batch_files: 2,
    });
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
    if (salesPaused()) return err(503, "payments_not_connected", "Payments are not set up.");
    return err(403, "plan_required", "A paid plan is required to save or export.");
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
    if (salesPaused()) return err(503, "payments_not_connected", "Payments are not set up.");
    return err(403, "plan_required", "A paid plan is required to save or export.");
  }

  return err(404, "not_found", "That address is not a page.");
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
