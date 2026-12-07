"use client";

import { useEffect } from "react";
import { siteConfig } from "../lib/site-config";

declare global {
  interface Window {
    dataLayer: unknown[];
    gtag: (...args: unknown[]) => void;
    clarity: ((...args: unknown[]) => void) & { q?: unknown[][] };
  }
}

function appendScript(src: string, attrs: Record<string, string>) {
  // React can run this effect twice (strict-mode remount); never add a tag
  // the head already carries.
  if (document.head.querySelector(`script[src="${src}"]`)) return;
  const script = document.createElement("script");
  script.src = src;
  script.async = true;
  for (const [name, value] of Object.entries(attrs)) script.setAttribute(name, value);
  document.head.appendChild(script);
}

/** The owner's analytics tags (lib/site-config.json, analyticsTags), on the
 *  production build only: each vendor's bootstrap runs here as code, and
 *  its script is appended to the head when its id is configured. Ids are
 *  public identifiers read from the owner's config, never secrets. */
export default function Analytics() {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production") return;
    // Strict-mode remount guard: install the vendors once per page load.
    const w = window as typeof window & { __analyticsInstalled?: boolean };
    if (w.__analyticsInstalled) return;
    w.__analyticsInstalled = true;
    const tags = siteConfig.analyticsTags;
    if (!tags) return;
    if (tags.ga4) {
      window.dataLayer = window.dataLayer || [];
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      window.gtag = function () { window.dataLayer.push(arguments); };
      window.gtag("js", new Date());
      window.gtag("config", tags.ga4);
      appendScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(tags.ga4)}`, {});
    }
    if (tags.clarity) {
      window.clarity = window.clarity || function (...args: unknown[]) { (window.clarity.q = window.clarity.q || []).push(args); };
      appendScript(`https://www.clarity.ms/tag/${encodeURIComponent(tags.clarity)}`, {});
    }
    if (tags.gtm) {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      appendScript(`https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(tags.gtm)}`, {});
    }
    if (tags.cloudflare) {
      appendScript("https://static.cloudflareinsights.com/beacon.min.js", { "data-cf-beacon": JSON.stringify({ token: tags.cloudflare }) });
    }
    if (tags.plausible?.src) {
      appendScript(tags.plausible.src, tags.plausible.domain ? { "data-domain": tags.plausible.domain } : {});
    }
  }, []);
  return null;
}
