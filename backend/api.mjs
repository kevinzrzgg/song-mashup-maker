// Song Mashup Maker API. Audio never leaves the browser. These routes store
// titles, settings and entitlements only.

const TIERS = {
  maker: { mashups: 5, wav: true },
  studio: { mashups: 30, wav: true },
};

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra },
  });
}

function htmlPage(title, body) {
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head><body><header><a href="/">Song Mashup Maker</a></header><main><h1>${title}</h1><p>${body}</p><p><a href="/">Back to the mixer</a></p></main></body></html>`,
    { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
  );
}

function cookieHeader(request) {
  const raw = request.headers.get("cookie") || "";
  const out = {};
  for (const part of raw.split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

async function sessionUser(request, env) {
  if (!env.DB) return null;
  const id = cookieHeader(request).smm_session;
  if (!id) return null;
  const row = await env.DB.prepare(
    "SELECT u.id, u.email, u.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ? AND s.expires_at > ?",
  ).bind(id, Date.now()).first();
  return row || null;
}

function sessionCookie(id, secure) {
  const max = 60 * 60 * 24 * 30;
  return `smm_session=${id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${max}${secure ? "; Secure" : ""}`;
}

function clearCookie() {
  return "smm_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0";
}

async function activeSub(env, userId) {
  if (!userId || !env.DB) return null;
  return env.DB.prepare(
    "SELECT tier, period, status, current_period_end FROM subscriptions WHERE user_id = ? AND status = 'active' ORDER BY updated_at DESC LIMIT 1",
  ).bind(userId).first();
}

function periodStart(end) {
  const endMs = Number(end) || Date.now();
  return endMs - 30 * 24 * 60 * 60 * 1000;
}

export async function handleApi(request, env, url) {
  const path = url.pathname;
  if (!path.startsWith("/api/")) return null;
  const method = request.method;

  if (path === "/api/auth/session" && method === "GET") {
    const user = await sessionUser(request, env);
    return json({ user: user ? { id: user.id, email: user.email, name: user.name } : null });
  }

  if (path === "/api/auth/sign-out" && method === "POST") {
    const id = cookieHeader(request).smm_session;
    if (id && env.DB) await env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(id).run();
    return json({ ok: true }, 200, { "set-cookie": clearCookie() });
  }

  if (path === "/api/auth/google/start" && method === "GET") {
    if (!env.GOOGLE_CLIENT_ID) return htmlPage("Sign-in is not connected", "Google sign-in is not connected on this site yet. You can still hear a mix without an account.");
    const state = crypto.randomUUID();
    const redirect = `${url.origin}/api/auth/google/callback`;
    const next = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    next.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
    next.searchParams.set("redirect_uri", redirect);
    next.searchParams.set("response_type", "code");
    next.searchParams.set("scope", "openid email profile");
    next.searchParams.set("state", state);
    return new Response(null, {
      status: 302,
      headers: {
        location: next.toString(),
        "set-cookie": `smm_oauth=${state}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600${url.protocol === "https:" ? "; Secure" : ""}`,
      },
    });
  }

  if (path === "/api/auth/google/callback" && method === "GET") {
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.DB) {
      return htmlPage("Sign-in is not connected", "Google sign-in is not connected on this site yet.");
    }
    const state = url.searchParams.get("state") || "";
    const saved = cookieHeader(request).smm_oauth || "";
    if (!state || state !== saved) return htmlPage("Sign-in did not finish", "The sign-in check did not match. Start again from Sign in.");
    const code = url.searchParams.get("code");
    if (!code) return htmlPage("Sign-in did not finish", "Google did not return a code. Start again from Sign in.");
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: `${url.origin}/api/auth/google/callback`,
        grant_type: "authorization_code",
      }),
    });
    if (!tokenRes.ok) return htmlPage("Sign-in did not finish", "Google did not confirm this sign-in. Try again.");
    const token = await tokenRes.json();
    const infoRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { authorization: `Bearer ${token.access_token}` },
    });
    if (!infoRes.ok) return htmlPage("Sign-in did not finish", "Google did not share an email. Try again.");
    const info = await infoRes.json();
    if (!info.email) return htmlPage("Sign-in did not finish", "Google did not share an email. Try again.");
    const now = Date.now();
    const existing = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(info.email).first();
    const userId = existing?.id || crypto.randomUUID();
    if (existing) {
      await env.DB.prepare("UPDATE users SET name = ?, updated_at = ? WHERE id = ?").bind(info.name || "", now, userId).run();
    } else {
      await env.DB.prepare("INSERT INTO users (id, email, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)").bind(userId, info.email, info.name || "", now, now).run();
    }
    const sid = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)").bind(sid, userId, now + 30 * 24 * 60 * 60 * 1000, now).run();
    return new Response(null, {
      status: 302,
      headers: {
        location: "/account/",
        "set-cookie": sessionCookie(sid, url.protocol === "https:"),
      },
    });
  }

  if (path === "/api/contact" && method === "POST") {
    if (!env.DB) return htmlPage("Contact is not ready", "The contact store is not connected yet. Try again later.");
    let email = "";
    let message = "";
    const type = request.headers.get("content-type") || "";
    if (type.includes("application/json")) {
      const body = await request.json().catch(() => ({}));
      email = String(body.email || "");
      message = String(body.message || "");
    } else {
      const form = await request.formData();
      email = String(form.get("email") || "");
      message = String(form.get("message") || "");
    }
    if (!email.includes("@") || message.trim().length < 2) {
      return json({ ok: false, error: "need_fields" }, 400);
    }
    await env.DB.prepare("INSERT INTO contact_messages (id, email, message, created_at) VALUES (?, ?, ?, ?)").bind(crypto.randomUUID(), email.slice(0, 200), message.slice(0, 4000), Date.now()).run();
    return json({ ok: true });
  }

  if (path === "/api/pay/plan" && method === "GET") {
    return json({
      sales: "paused",
      plans: [
        { id: "free", price_usd: 0, mashups: 0, wav: false, period: null },
        { id: "maker", price_usd: 12, mashups: 5, wav: true, period: "month" },
        { id: "maker-yearly", price_usd: 120, mashups: 5, wav: true, period: "year" },
        { id: "studio", price_usd: 29, mashups: 30, wav: true, period: "month" },
        { id: "studio-yearly", price_usd: 290, mashups: 30, wav: true, period: "year" },
      ],
    });
  }

  if (path === "/api/pay/checkout" && method === "GET") {
    return htmlPage("Sales are paused", "New plans are paused. Hearing a mix stays free. A plan you already hold keeps working until it ends.");
  }

  if (path === "/api/pay/return" && method === "GET") {
    return htmlPage("Back from checkout", "If a plan was confirmed, it shows on your mashups page. Hearing a mix stays free either way.");
  }

  if (path === "/api/pay/portal" && method === "GET") {
    return htmlPage("Billing is paused", "New billing is paused. Cancel or refund an existing plan on the payment platform, or write from the contact page.");
  }

  if (path === "/api/pay/webhook" && method === "POST") {
    return json({ error: "payments_paused" }, 503);
  }

  if (path === "/api/entitlements" && method === "GET") {
    const user = await sessionUser(request, env);
    const sub = user ? await activeSub(env, user.id) : null;
    const base = TIERS[sub?.tier] || null;
    if (!base) return json({ plan: "free", wav: false, mashups_left: 0, period_end: null });
    const start = periodStart(sub.current_period_end);
    const used = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM mashups WHERE user_id = ? AND created_at >= ?",
    ).bind(user.id, start).first();
    const left = Math.max(0, base.mashups - Number(used?.n || 0));
    return json({ plan: sub.tier, wav: true, mashups_left: left, period_end: sub.current_period_end });
  }

  if (path === "/api/mashups" && method === "GET") {
    const user = await sessionUser(request, env);
    if (!user) return json({ error: "sign_in_required" }, 401);
    const rows = await env.DB.prepare(
      "SELECT id, title, file_a, file_b, mode, lead, level, speed, pitch, offset_a, offset_b, created_at FROM mashups WHERE user_id = ? ORDER BY created_at DESC",
    ).bind(user.id).all();
    return json({ mashups: rows.results || [] });
  }

  if (path === "/api/mashups" && method === "POST") {
    const user = await sessionUser(request, env);
    if (!user) return json({ error: "sign_in_required" }, 401);
    const sub = await activeSub(env, user.id);
    const base = TIERS[sub?.tier];
    if (!base) return json({ error: "plan_required" }, 402);
    const start = periodStart(sub.current_period_end);
    const used = await env.DB.prepare("SELECT COUNT(*) AS n FROM mashups WHERE user_id = ? AND created_at >= ?").bind(user.id, start).first();
    if (Number(used?.n || 0) >= base.mashups) return json({ error: "allowance_used" }, 402);
    const body = await request.json().catch(() => null);
    if (!body || !body.file_a || !body.file_b) return json({ error: "need_files" }, 400);
    const id = crypto.randomUUID();
    const now = Date.now();
    await env.DB.prepare(
      "INSERT INTO mashups (id, user_id, title, file_a, file_b, mode, lead, level, speed, pitch, offset_a, offset_b, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).bind(
      id, user.id, String(body.title || "Untitled mix").slice(0, 120),
      String(body.file_a).slice(0, 180), String(body.file_b).slice(0, 180),
      body.mode === "sequential" ? "sequential" : "overlay",
      body.lead === "f2" ? "f2" : "f1",
      Number(body.level) || 80, Number(body.speed) || 1, Number(body.pitch) || 0,
      Number(body.offset_a) || 0, Number(body.offset_b) || 0, now,
    ).run();
    return json({ id, created_at: now }, 201);
  }

  const mashupDelete = path.match(/^\/api\/mashups\/([A-Za-z0-9-]+)$/);
  if (mashupDelete && method === "DELETE") {
    const user = await sessionUser(request, env);
    if (!user) return json({ error: "sign_in_required" }, 401);
    await env.DB.prepare("DELETE FROM mashups WHERE id = ? AND user_id = ?").bind(mashupDelete[1], user.id).run();
    return json({ ok: true });
  }

  if (path === "/api/exports" && method === "POST") {
    const user = await sessionUser(request, env);
    if (!user) return json({ error: "sign_in_required" }, 401);
    const sub = await activeSub(env, user.id);
    if (!TIERS[sub?.tier]) return json({ error: "plan_required" }, 402);
    const body = await request.json().catch(() => ({}));
    const id = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO exports (id, user_id, mashup_id, created_at) VALUES (?, ?, ?, ?)").bind(id, user.id, body.mashup_id || null, Date.now()).run();
    return json({ ok: true, export_id: id, format: "wav" });
  }

  if (path.startsWith("/api/")) return json({ error: "not_found" }, 404);
  return null;
}
