// Server-only trial task settlement: one trial_task row per logical job in the
// existing shipsite_events table. Browsers can never write this event: the name
// sits in SERVER_ONLY_EVENTS in backend/api.mjs, so /api/_site/events rejects it,
// and settlement is only ever called from the Worker's own route code after the
// server itself holds the evidence for the job's outcome.
//
// The policy this module implements, field by field:
//   project      the fixed project id, read from the Worker's SHIPSITE_PROJECT_ID
//                var (never a literal here, so preview and production both settle
//                under their own declared project);
//   job_id       the logical job's stable id, the same one across retries and
//                replays (for an export: its idempotency key);
//   row id       "evs_" + the first 16 lowercase hex characters of SHA-256 over
//                the UTF-8 JSON array ["trial_task", project, job_id]; the insert
//                is INSERT OR IGNORE, so a replayed job settles exactly once;
//   access       "free" | "paid", taken from the entitlement the server actually
//                reserved at its gate. A credit pack would count as paid; this
//                site's entitlement model (backend/api.mjs PLANS +
//                shipsite_subscriptions) has no pack tier, so the tier the
//                entitlement record holds decides. Never inferred from the lane,
//                a page claim, a price or the plan the page shows;
//   outcome      "ok" only for usable delivery (the export record released),
//                "error" for a settled refusal (no paid plan, plan limit used,
//                mashup not found);
//   cost_micros  the actual total USD millionths charged for the job incl.
//                retries. This product charges per subscription period, never
//                per job, so nothing is charged at settlement and a replay
//                charges nothing either: 0. Allocating a slice of the
//                subscription price per job would be inference from price and is
//                never made; an unknown amount stays null;
//   allowance    the free limit per 30 days that governed the job's reservation:
//                the free plan's limit for a free-access job, the reserved
//                entitlement plan's limit for a paid one;
//   hit          1 once per account reaching that allowance, else 0. Claimed in
//                the trial_task_first_hits table (INSERT OR IGNORE, one row per
//                account), so exactly one settled job of an account carries the
//                1 however many later jobs sit at the limit. The same pattern as
//                paid_first_uses ("once per buyer"). Unknown stays null;
//   covered_from ISO timestamp only since measurement under this policy is
//                continuous and complete. This site mixes on-device, so the free
//                lane has no server settlement at all: coverage is not complete
//                from any instant, and the field stays null (the gap is reported,
//                not papered over with a row);
//   unknowns     stay null. A settlement without trustworthy inputs (no project
//                var, no stable job id, no known access or outcome) writes no row.
//
// Exclusions (owner, samples, probes, tests): the owner's own account is
// excluded by the caller (isOwnerSession in backend/api.mjs, which knows the
// session's email). The export route takes only a validated idempotency key and
// mashup id from the request — never a browser payload — so a probe, sample or
// test marker cannot be smuggled into a settled job, and no settlement is
// invented from lane, page claims, price or the plan a page shows. Device work
// (the on-device mix itself) has no reliable server evidence here: the browser
// funnel's task_complete is client-side and is never treated as settlement.

const STABLE_JOB_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACCOUNT_KEY = /^[A-Za-z0-9_-]{1,120}$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** evs_ + first 16 lowercase hex of SHA-256 of UTF-8 JSON ["trial_task", project, job]. */
export async function trialTaskId(projectId, stableJobId) {
  const digest = await sha256Hex(JSON.stringify(["trial_task", String(projectId), String(stableJobId)]));
  return `evs_${digest.slice(0, 16)}`;
}

/** The events table and its session column, as the events route guarantees them. */
async function ensureEventTable(env) {
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS shipsite_events (id TEXT PRIMARY KEY, name TEXT, path TEXT, props TEXT, occurred_at TEXT)",
  ).run();
  const columns = await env.DB.prepare("PRAGMA table_info(shipsite_events)").all();
  if (!(columns.results || []).some((c) => c.name === "sid")) {
    await env.DB.prepare("ALTER TABLE shipsite_events ADD COLUMN sid TEXT").run();
  }
}

// hit is 1 for exactly one settled job per account: the first one whose
// settlement shows the account at its allowance. claim = INSERT OR IGNORE.
// Returns the claim's timestamp too, so an unused claim can be released.
async function claimAllowanceHit(env, accountKey) {
  if (typeof accountKey !== "string" || !ACCOUNT_KEY.test(accountKey)) return { hit: null, claimedAt: null };
  await env.DB.prepare(
    "CREATE TABLE IF NOT EXISTS trial_task_first_hits (user_id TEXT PRIMARY KEY, occurred_at TEXT)",
  ).run();
  const occurredAt = new Date().toISOString();
  const put = await env.DB.prepare(
    "INSERT OR IGNORE INTO trial_task_first_hits (user_id, occurred_at) VALUES (?, ?)",
  ).bind(accountKey, occurredAt).run();
  return { hit: put.meta?.changes === 1 ? 1 : 0, claimedAt: put.meta?.changes === 1 ? occurredAt : null };
}

/** One trial_task row per logical job, or null when there is no trustworthy settlement. */
export async function settleTrialTask(env, job = {}) {
  try {
    if (!env?.DB) return null;
    const projectId = String(env.SHIPSITE_PROJECT_ID || "");
    const stableJobId = String(job.stableJobId || "");
    if (!projectId || !STABLE_JOB_ID.test(stableJobId)) return null;
    if (job.excluded === true) return null;
    const access = job.access;
    const outcome = job.outcome;
    if (access !== "free" && access !== "paid") return null;
    if (outcome !== "ok" && outcome !== "error") return null;
    const count = (value) => (Number.isInteger(value) && value >= 0 ? value : null);
    const costMicros = count(job.costMicros);
    const allowance = count(job.allowance);
    const used = count(job.used);
    // Did this job's settlement show the account reaching its allowance? The
    // caller may state it (a refusal the allowance gate itself made, or a job
    // that never reached the gate); otherwise it is derived from the usage the
    // gate reserved against, counting this job for a delivered one.
    let reached = job.reached;
    if (reached !== true && reached !== false && used !== null && allowance !== null) {
      reached = outcome === "ok" ? used + 1 >= allowance : used >= allowance;
    }
    let hit = null;
    let claimedAt = null;
    if (reached === true) {
      const claim = await claimAllowanceHit(env, job.accountKey);
      hit = claim.hit;
      claimedAt = claim.claimedAt;
    } else if (reached === false) hit = 0;
    await ensureEventTable(env);
    const props = {
      project: projectId,
      job_id: stableJobId,
      access,
      outcome,
      cost_micros: costMicros,
      allowance,
      hit,
      covered_from: null,
    };
    const id = await trialTaskId(projectId, stableJobId);
    const result = await env.DB.prepare(
      "INSERT OR IGNORE INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, 'trial_task', ?, ?, ?, ?)",
    ).bind(
      id,
      String(job.path || "").slice(0, 200),
      JSON.stringify(props).slice(0, 4000),
      new Date().toISOString(),
      String(job.sid || "").slice(0, 64),
    ).run();
    if (result.meta?.changes !== 1) {
      // The job was already settled (a replay): its row and its hit stand as
      // they were, so this call releases the claim it could not attach.
      if (claimedAt) {
        await env.DB.prepare("DELETE FROM trial_task_first_hits WHERE user_id = ? AND occurred_at = ?")
          .bind(job.accountKey, claimedAt).run();
      }
      return null;
    }
    return id;
  } catch (error) {
    // A settlement failure must never break the job's own answer.
    console.warn("trial_task_settlement_failed", String(error));
    return null;
  }
}
