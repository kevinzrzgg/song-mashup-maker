"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import type { SiteConfig } from "../../lib/site-config";
import { uiStringsFor, type UiStrings } from "../../lib/ui-strings";
import { track } from "../../lib/events";

type AnalyticsTags = {
  ga4?: string;
  clarity?: string;
  cloudflare?: string;
  plausible?: { src?: string; domain?: string };
};

/** Renders nothing; on the production build only, appends the owner's
 * analytics tags (lib/site-config.json analyticsTags) to the document head. */
function AnalyticsTags({ tags }: { tags: AnalyticsTags | undefined }) {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_BUILD_ENV !== "production" || !tags) return;
    const w = window as typeof window & {
      dataLayer?: unknown[];
      gtag?: (...args: unknown[]) => void;
      clarity?: ((...args: unknown[]) => void) & { q?: unknown[] };
    };
    const missing = (id: string) => !document.getElementById(id);
    if (tags.ga4 && missing("shipsite-ga4")) {
      w.dataLayer = w.dataLayer || [];
      if (!w.gtag) w.gtag = (...args: unknown[]) => { w.dataLayer?.push(args); };
      w.gtag("js", new Date());
      w.gtag("config", tags.ga4);
      const script = document.createElement("script");
      script.id = "shipsite-ga4";
      script.async = true;
      script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(tags.ga4)}`;
      document.head.appendChild(script);
    }
    if (tags.clarity && missing("shipsite-clarity")) {
      if (!w.clarity) {
        const queue: unknown[] = [];
        w.clarity = (...args: unknown[]) => { queue.push(args); };
      }
      const script = document.createElement("script");
      script.id = "shipsite-clarity";
      script.async = true;
      script.src = `https://www.clarity.ms/tag/${encodeURIComponent(tags.clarity)}`;
      document.head.appendChild(script);
    }
    if (tags.plausible?.src && missing("shipsite-plausible")) {
      const script = document.createElement("script");
      script.id = "shipsite-plausible";
      script.defer = true;
      script.dataset.domain = tags.plausible.domain ?? "";
      script.src = tags.plausible.src;
      document.head.appendChild(script);
    }
    if (tags.cloudflare && missing("shipsite-cf-beacon")) {
      const script = document.createElement("script");
      script.id = "shipsite-cf-beacon";
      script.defer = true;
      script.dataset.cfBeacon = JSON.stringify({ token: tags.cloudflare });
      script.src = "https://static.cloudflareinsights.com/beacon.min.js";
      document.head.appendChild(script);
    }
  }, [tags]);
  return null;
}

function Brand({ config }: { config: SiteConfig }) {
  return (
    <a className="brand" href="/">
      {config.brandLogo ? <img src={config.brandLogo} alt="" width={32} height={32} /> : null}
      {config.brandName}
    </a>
  );
}

export function SiteHeader({ config, currentPath }: { config: SiteConfig; currentPath?: string }) {
  const t = uiStringsFor(config.language);
  const [open, setOpen] = useState(false);
  const path = usePathname() || currentPath || "/";
  const links = config.nav ?? [];
  useEffect(() => {
    let entrance = false;
    try {
      const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
      const ref = document.referrer;
      const sameHost = ref ? new URL(ref).host === window.location.host : false;
      entrance = (!ref || !sameHost) && nav?.type !== "reload";
    } catch {
      entrance = false;
    }
    track("page_view", entrance ? { entrance: true } : {});
  }, [path]);
  return (
    <header className="site-header">
      <div className="wrap bar-row">
        <Brand config={config} />
        <nav className="links" aria-label={config.brandName}>
          {links.map((item) => (
            <a key={item.href} href={item.href} aria-current={item.href === path ? "page" : undefined}>
              {item.label}
            </a>
          ))}
        </nav>
        <button
          type="button"
          className="menu"
          aria-expanded={open}
          aria-label={open ? t.menuClose : t.menuOpen}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? t.menuClose : t.menuOpen}
        </button>
      </div>
      <div className={open ? "menu-panel is-open" : "menu-panel"} hidden={!open}>
          {links.map((item) => (
            <a key={item.href} href={item.href} aria-current={item.href === path ? "page" : undefined} onClick={() => setOpen(false)}>
              {item.label}
            </a>
          ))}
          <a href="/pricing/" onClick={() => setOpen(false)}>{t.saveExport}</a>
        </div>
    </header>
  );
}

export function SiteFooter({ config }: { config: SiteConfig }) {
  const groups = config.footerGroups ?? [];
  const tags = (config as { analyticsTags?: AnalyticsTags }).analyticsTags;
  return (
    <footer className="site-footer">
      <AnalyticsTags tags={tags} />
      <div className="wrap foot">
        {groups.map((group) => (
          <div key={group.title} className="foot-group">
            <p className="foot-title">{group.title}</p>
            <ul>
              {group.links.map((link) => (
                <li key={link.href}><a href={link.href}>{link.label}</a></li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {config.footerNote ? <p className="wrap foot-note">{config.footerNote}</p> : null}
      <p className="wrap foot-note">
        Made with <a href="https://shipsite.ai" target="_blank" rel="noreferrer">ShipSite.ai</a>
      </p>
    </footer>
  );
}

export function SkipLink({ t }: { t: UiStrings }) {
  return <a className="skip" href="#content">{t.skipToContent}</a>;
}
