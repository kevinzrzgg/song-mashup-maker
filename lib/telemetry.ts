// The site's one measurement helper. Every event the site reports goes through
// trackEvent, which (1) records it in window.__shipsiteEvents on every build,
// (2) forwards it to the analytics platforms the page loaded (production build
// only), and (3) POSTs it to the site's own Worker at /api/_site/events, which
// keeps it in the shipsite_events D1 table. The site measures in "aggregate"
// mode (runtimePrivacy.analytics), so no visit id is kept or sent anywhere.

export type EventProps = Record<string, string | number | boolean | undefined>;

type ShipsiteWindow = Window & {
  __shipsiteEvents?: { name: string; path: string; at: string; props?: EventProps }[];
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
  clarity?: ((...args: unknown[]) => void) & { q?: unknown[] };
  plausible?: (...args: unknown[]) => void;
};

function productionBuild(): boolean {
  return process.env.NEXT_PUBLIC_BUILD_ENV === "production";
}

function randomHex(bytes: number): string {
  const bag = new Uint8Array(bytes);
  window.crypto.getRandomValues(bag);
  return Array.from(bag, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

// The task attempt id: in memory for this page load only — no cookie,
// sessionStorage or localStorage — so the funnel groups first start →
// complete/error by attempt and never by press or across visits.
let attempt = "";
export function attemptId(): string {
  if (!attempt) attempt = randomHex(8);
  return attempt;
}

// page_view's entrance mark: the tab opened the site here (referrer empty or
// another host) and the page was not reloaded. Nothing is kept in the browser
// to know it.
export function entranceProps(): EventProps {
  if (typeof window === "undefined") return {};
  let from = "";
  try {
    from = document.referrer ? new URL(document.referrer).host : "";
  } catch {
    from = "";
  }
  const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  const opened = (!from || from !== window.location.host) && navigation?.type !== "reload";
  return opened ? { entrance: true } : {};
}

export function trackEvent(name: string, props: EventProps = {}): void {
  if (typeof window === "undefined") return;
  const path = window.location.pathname;
  const at = new Date().toISOString();
  const w = window as ShipsiteWindow;
  (w.__shipsiteEvents ??= []).push({ name, path, at, props });

  if (productionBuild()) {
    if (typeof w.gtag === "function") w.gtag("event", name, props);
    if (typeof w.clarity === "function") {
      w.clarity("event", name);
      w.clarity("set", "funnel_step", name);
    }
    if (typeof w.plausible === "function") w.plausible(name, { props });
  }

  const body = JSON.stringify({ name, path, props });
  try {
    if (typeof navigator.sendBeacon === "function") {
      navigator.sendBeacon("/api/_site/events", new Blob([body], { type: "application/json" }));
    } else {
      // A keepalive fetch whose response is never read stays open forever and
      // network-idle waits never fire, so cancel the body.
      void fetch("/api/_site/events", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
        keepalive: true,
      })
        .then((response) => response.body?.cancel())
        .catch(() => undefined);
    }
  } catch {
    /* measuring must never break the page */
  }
}
