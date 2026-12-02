"use client";

// The owner's analytics tags, mounted once in the root layout. The component
// renders nothing: on the production build (NEXT_PUBLIC_BUILD_ENV=production)
// its effect reads siteConfig.analyticsTags and appends each vendor's tag to
// document.head; a preview build never loads analytics at all. Every id comes
// from lib/site-config.json, which Shipsite keeps current from the owner's
// settings, so an id change never needs a code change here.

import { useEffect } from "react";
import { isPreviewDeployment, siteConfig } from "../../lib/site-config";

type ClarityFn = ((...args: unknown[]) => void) & { q?: unknown[] };

type AnalyticsWindow = Window & {
  dataLayer?: unknown[];
  gtag?: ((...args: unknown[]) => void) | undefined;
  clarity?: ClarityFn;
};

/** The tag already injected by an earlier run of this effect, if any. */
function injectedTag(name: string): HTMLScriptElement | null {
  return document.querySelector<HTMLScriptElement>(
    `script[data-shipsite-analytics="${name}"]`,
  );
}

function appendTag(script: HTMLScriptElement, name: string): void {
  script.setAttribute("data-shipsite-analytics", name);
  document.head.appendChild(script);
}

export default function AnalyticsTags() {
  useEffect(() => {
    if (isPreviewDeployment()) return;
    const tags = siteConfig.analyticsTags;
    if (!tags) return;
    const w = window as AnalyticsWindow;

    // Google Analytics 4: the gtag bootstrap queues calls until gtag.js loads.
    if (tags.ga4 && !injectedTag("ga4")) {
      w.dataLayer = w.dataLayer || [];
      w.gtag = function gtag() {
        w.dataLayer!.push(arguments);
      };
      w.gtag("js", new Date());
      w.gtag("config", tags.ga4);
      const script = document.createElement("script");
      script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(tags.ga4)}`;
      script.async = true;
      appendTag(script, "ga4");
    }

    // Microsoft Clarity.
    if (tags.clarity && !injectedTag("clarity")) {
      w.clarity =
        w.clarity ||
        function clarity() {
          const self = clarity as ClarityFn;
          (self.q = self.q || []).push(arguments);
        };
      const script = document.createElement("script");
      script.src = `https://www.clarity.ms/tag/${encodeURIComponent(tags.clarity)}`;
      script.async = true;
      appendTag(script, "clarity");
    }

    // Cloudflare Web Analytics.
    if (tags.cloudflare && !injectedTag("cloudflare")) {
      const script = document.createElement("script");
      script.src = "https://static.cloudflareinsights.com/beacon.min.js";
      script.defer = true;
      script.setAttribute(
        "data-cf-beacon",
        JSON.stringify({ token: tags.cloudflare }),
      );
      appendTag(script, "cloudflare");
    }

    // Plausible: src and domain both read from the config, never written here.
    const plausible = tags.plausible;
    if (plausible?.src && !injectedTag("plausible")) {
      const script = document.createElement("script");
      script.src = plausible.src;
      script.defer = true;
      if (plausible.domain) {
        script.setAttribute("data-domain", plausible.domain);
      }
      appendTag(script, "plausible");
    }
  }, []);

  return null;
}
