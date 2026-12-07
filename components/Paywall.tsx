"use client";

import { useEffect, useRef, useState } from "react";
import { track } from "@/lib/track";

// The site's standard limit card. Rendered inline at the control the visitor
// just used when the free plan's batch limit stops them (free keeps 2 files in
// a batch; Maker raises it to 6). One entry offer, one large filled primary
// button straight to that plan's checkout, and the free workaround as a line.
const BULLETS = ["Save 15 mashups", "Export WAV", "Batch up to 6 files"];

export function LimitCard({ which }: { which: 1 | 2 }) {
  const ref = useRef<HTMLDivElement>(null);
  const [sheet, setSheet] = useState(false);
  const [bottom, setBottom] = useState(12);
  const reported = useRef(false);

  // On a narrow screen, when the card would run past the viewport or cover the
  // tool's primary action, it becomes a bottom sheet that stops above that
  // button instead of over it.
  useEffect(() => {
    // Layout around the card keeps settling for a moment after it mounts
    // (file wells grow as the picked files decode), so measure a few times.
    let raf = 0;
    const measure = () => {
      const card = ref.current;
      const go = document.getElementById("go");
      if (!card || !card.isConnected) return;
      const box = card.getBoundingClientRect();
      const overGo = go ? box.top < go.getBoundingClientRect().bottom && box.bottom > go.getBoundingClientRect().top : false;
      if (window.innerWidth <= 900 && (box.bottom > window.innerHeight - 8 || overGo)) {
        setSheet(true);
        setBottom(go ? Math.max(12, window.innerHeight - go.getBoundingClientRect().top + 8) : 12);
      }
    };
    measure();
    const timer = window.setInterval(measure, 250);
    const stop = window.setTimeout(() => window.clearInterval(timer), 2000);
    window.addEventListener("resize", measure);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(stop);
      window.removeEventListener("resize", measure);
      cancelAnimationFrame(raf);
    };
  }, []);

  useEffect(() => {
    if (reported.current) return;
    reported.current = true;
    let shown = false;
    try { shown = sessionStorage.getItem("shipsite.paywall.limit") === "1"; } catch { /* no storage */ }
    if (!shown) {
      track("paywall_shown", { where: "limit", moment: "limit", offer_id: "maker", variant: sheet ? "bottom-sheet" : "inline" });
      try { sessionStorage.setItem("shipsite.paywall.limit", "1"); } catch { /* no storage */ }
    }
  }, [sheet]);

  return (
    <div
      ref={ref}
      className={sheet ? "limit-card is-sheet" : "limit-card"}
      role="region"
      aria-label="Free plan batch limit"
      data-shipsite-paywall
      data-shipsite-moment="limit"
      style={sheet ? { bottom } : undefined}
    >
      <h3>That is more than the free batch of 2 files</h3>
      <ul>
        {BULLETS.map((bullet) => <li key={bullet}>{bullet}</li>)}
      </ul>
      <a
        className="btn btn-primary limit-cta"
        href="/api/pay/checkout?plan=maker"
        data-shipsite-cta
        data-shipsite-moment="limit"
        data-shipsite-offer="maker"
        onClick={() => track("cta_click", { plan: "maker", funnel: "limit" })}
      >
        Get Maker — $9/month
      </a>
      <p className="limit-aside">Staying free? Trim the batch to 2 files and mix the pair.</p>
    </div>
  );
}
