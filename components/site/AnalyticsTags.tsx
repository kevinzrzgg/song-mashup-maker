"use client";

// The site's measurement. Mounted once from the root layout; renders nothing.
// On a production build only, the effect appends every analytics tag the owner
// saved in lib/site-config.json (analyticsTags) to document.head, so an id
// change in the owner's settings needs no code change here. Preview builds
// never measure.
//
// The only script addresses named in this file are the four vendors' own
// bootstrap URLs; the Plausible src and domain come from the config, never
// from here.
import { useEffect } from "react";
import { isPreviewDeployment, siteConfig } from "@/lib/site-config";

type GtagFn = (...args: unknown[]) => void;
type ClarityFn = ((...args: unknown[]) => void) & { q?: unknown[] };
type AnalyticsWindow = Window & {
  dataLayer?: unknown[];
  gtag?: GtagFn;
  clarity?: ClarityFn;
};

let installed = false;

export default function AnalyticsTags() {
  useEffect(() => {
    if (installed || isPreviewDeployment()) return;
    const tags = siteConfig.analyticsTags;
    if (!tags) return;
    installed = true;

    const appendScript = (src: string, attrs?: Record<string, string>) => {
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      for (const [name, value] of Object.entries(attrs ?? {})) {
        script.setAttribute(name, value);
      }
      document.head.appendChild(script);
    };

    const w = window as AnalyticsWindow;

    // Google Analytics 4: the data layer and gtag queue exist before the
    // bootstrap script loads, then the measurement id is configured.
    if (tags.ga4) {
      const dataLayer = (w.dataLayer = w.dataLayer || []);
      w.gtag = function () {
        dataLayer.push(arguments);
      };
      w.gtag("js", new Date());
      w.gtag("config", tags.ga4);
      appendScript(
        `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(tags.ga4)}`,
      );
    }

    // Microsoft Clarity: the queue function first, then its script.
    if (tags.clarity) {
      if (!w.clarity) {
        const clarityQueue: ClarityFn = function () {
          clarityQueue.q = clarityQueue.q || [];
          clarityQueue.q.push(arguments);
        };
        w.clarity = clarityQueue;
      }
      appendScript(
        `https://www.clarity.ms/tag/${encodeURIComponent(tags.clarity)}`,
      );
    }

    // Cloudflare Web Analytics: the beacon carries its token as a data
    // attribute.
    if (tags.cloudflare) {
      appendScript("https://static.cloudflareinsights.com/beacon.min.js", {
        "data-cf-beacon": JSON.stringify({ token: tags.cloudflare }),
      });
    }

    // Plausible: src and domain are the owner's, read from the config.
    if (tags.plausible?.src) {
      appendScript(tags.plausible.src, {
        "data-domain": tags.plausible.domain ?? "",
      });
    }
  }, []);

  return null;
}
