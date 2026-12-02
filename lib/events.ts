// The site's one event helper. Every analytics event goes through track():
// window.__shipsiteEvents first, then the loaded analytics platforms, then
// the Worker's POST /api/_site/events (which stores it in shipsite_events).

type EventProps = Record<string, string | number | boolean | undefined>;

export function track(name: string, props: EventProps = {}): void {
  if (typeof window === "undefined") return;
  const path = window.location.pathname || "/";
  const at = new Date().toISOString();
  const w = window as typeof window & {
    __shipsiteEvents?: Array<{ name: string; path: string; at: string }>;
    gtag?: (...args: unknown[]) => void;
    plausible?: (name: string, options: { props: EventProps }) => void;
    clarity?: (...args: unknown[]) => void;
  };
  w.__shipsiteEvents = w.__shipsiteEvents ?? [];
  w.__shipsiteEvents.push({ name, path, at });
  if (typeof w.gtag === "function") w.gtag("event", name, props);
  if (typeof w.plausible === "function") w.plausible(name, { props });
  if (typeof w.clarity === "function") w.clarity("event", name);
  const body = JSON.stringify({ name, path, props });
  try {
    if (typeof navigator.sendBeacon === "function" && navigator.sendBeacon("/api/_site/events", new Blob([body], { type: "application/json" }))) return;
  } catch {
    // fall through to fetch
  }
  void fetch("/api/_site/events", { method: "POST", body, keepalive: true })
    .then((response) => {
      void response.body?.cancel();
    })
    .catch(() => undefined);
}
