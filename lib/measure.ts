"use client";

// The site's measurement. One helper the whole site reports every event
// through (see .shipsite/plan/owner-accounts.md, "Events"):
//   1. push {name, path, at} into window.__shipsiteEvents (preview and production);
//   2. forward to the analytics platforms AnalyticsTags loads (they exist only
//      in the production build);
//   3. POST {name, path, props} to the site's events route, sendBeacon preferred.
// The site runs in aggregate mode: no session id, nothing kept in the browser.

export type TrackProps = Record<string, string | number | boolean | undefined | null>;

declare global {
  interface Window {
    __shipsiteEvents?: { name: string; path: string; at: number }[];
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
    plausible?: (name: string, options?: { props?: Record<string, unknown> }) => void;
    clarity?: (...args: unknown[]) => void;
  }
}

function clean(props: TrackProps): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(props)) {
    if (value !== undefined && value !== null && value !== "") out[key] = value;
  }
  return out;
}

export function track(name: string, props: TrackProps = {}): void {
  if (typeof window === "undefined") return;
  const path = window.location.pathname;

  try {
    const bag = window.__shipsiteEvents ?? [];
    bag.push({ name, path, at: Date.now() });
    window.__shipsiteEvents = bag;
  } catch {
    // the events bag never blocks the page
  }

  // The loaded platforms only exist in the production build; each call is
  // guarded, so a preview build forwards nothing.
  try {
    if (name === "page_view") window.gtag?.("event", "page_view", clean(props));
    else window.gtag?.("event", name, clean(props));
  } catch {
    // analytics is optional measurement, never a page dependency
  }
  try {
    window.plausible?.(name, { props: clean(props) });
  } catch {
    // same
  }
  try {
    window.clarity?.("event", name);
    window.clarity?.("set", "funnel_step", name);
  } catch {
    // same
  }

  const body = JSON.stringify({ name, path, props: clean(props) });
  try {
    if (typeof navigator !== "undefined" && navigator.sendBeacon) {
      navigator.sendBeacon("/api/_site/events", new Blob([body], { type: "application/json" }));
    } else {
      void fetch("/api/_site/events", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
        keepalive: true,
      }).then((response) => {
        void response.body?.cancel();
      });
    }
  } catch {
    // the events route is best-effort
  }
}
