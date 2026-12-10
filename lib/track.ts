// The site's own events: pushed to the owner's tags when they are set and
// written to the site's events table (POST /api/_site/events) with the shape
// the data view reads: { name, path, props, sid }.
export type TrackProps = Record<string, string | number | boolean | null | undefined>;

const SESSION_KEY = "shipsite.sid";

export function sessionId(): string {
  try {
    let sid = sessionStorage.getItem(SESSION_KEY);
    if (!sid) {
      sid = Math.random().toString(36).slice(2) + Date.now().toString(36);
      sessionStorage.setItem(SESSION_KEY, sid);
    }
    return sid;
  } catch {
    return "none";
  }
}

function push(name: string, props: TrackProps) {
  const w = window as unknown as { dataLayer?: unknown[] };
  if (Array.isArray(w.dataLayer)) w.dataLayer.push({ event: name, ...props });
  const gtag = (window as unknown as { gtag?: (...a: unknown[]) => void }).gtag;
  if (typeof gtag === "function") gtag("event", name, props);
  // Clarity: the event names the step in the recording, the tag lets Studio
  // open the recordings of one funnel step (task_start, checkout, ...).
  const w2 = window as unknown as { clarity?: (...a: unknown[]) => void };
  if (typeof w2.clarity === "function") {
    window.clarity?.("event", name);
    window.clarity?.("set", "funnel_step", name);
  }
}

export function track(name: string, props: TrackProps = {}) {
  if (typeof window === "undefined") return;
  push(name, props);
  const sid = sessionId();
  // The same id also rides in a cookie, so an event the server writes on this
  // visitor's request (a checkout, a paid export) joins the same funnel.
  try {
    document.cookie = `shipsite.sid=${sid}; path=/; max-age=31536000; SameSite=Lax`;
  } catch {
    // cookies unavailable: the event body still carries the id
  }
  const body = JSON.stringify({ name, path: location.pathname, props, sid });
  const send = () =>
    fetch("/api/_site/events", { method: "POST", body, headers: { "content-type": "application/json" }, keepalive: true }).catch(() => undefined);
  const beaconed = document.visibilityState === "hidden" && navigator.sendBeacon("/api/_site/events", new Blob([body], { type: "application/json" }));
  if (!beaconed) void send();
}

// A paid feature was used (the WAV export). The Worker writes paid_use and,
// once per buyer, first_paid_use ("used after paying"); the owner's tags get
// first_paid_use only when the Worker says this was the first.
export function trackPaidUse(feature: string) {
  if (typeof window === "undefined") return;
  fetch("/api/paid-use", { method: "POST", body: JSON.stringify({ feature }), headers: { "content-type": "application/json" }, keepalive: true })
    .then((r) => (r.ok ? r.json() : null))
    .then((d: { first?: boolean; plan?: string } | null) => {
      if (d?.first) track("first_paid_use", { plan: d.plan, feature });
    })
    .catch(() => undefined);
}

// The first page view of a browser tab, or one from another host, is an entrance.
export function trackPageView() {
  if (typeof window === "undefined") return;
  const first = !sessionStorage.getItem("shipsite.entered");
  const fromOtherHost = document.referrer ? new URL(document.referrer).host !== location.host : false;
  if (first) sessionStorage.setItem("shipsite.entered", "1");
  track("page_view", { entrance: first || fromOtherHost });
}
