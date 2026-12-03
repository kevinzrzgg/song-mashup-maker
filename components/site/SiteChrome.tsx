"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import type { SiteConfig } from "../../lib/site-config";
import { uiStringsFor, type UiStrings } from "../../lib/ui-strings";
import { track } from "../../lib/measure";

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
    // A visit opens here when the referrer is empty or another host and the
    // page was not reloaded; a same-host referrer is the site's own navigation.
    const ref = document.referrer;
    let refHost = "";
    if (ref) {
      try {
        refHost = new URL(ref).host;
      } catch {
        refHost = "";
      }
    }
    let cameBack = false;
    try {
      const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
      cameBack = nav?.type === "reload" || nav?.type === "back_forward";
    } catch {
      cameBack = false;
    }
    const entrance = (!refHost || refHost !== window.location.host) && !cameBack;
    track("page_view", { path, entrance: entrance || undefined });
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
          aria-controls="site-menu"
          onClick={() => setOpen((value) => !value)}
        >
          {open ? t.menuClose : t.menuOpen}
        </button>
      </div>
      <div id="site-menu" className={open ? "menu-panel is-open" : "menu-panel"} hidden={!open}>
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
  return (
    <footer className="site-footer">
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
      <p className="wrap foot-note"><a href="https://shipsite.ai">Made with ShipSite</a></p>
    </footer>
  );
}

export function SkipLink({ t }: { t: UiStrings }) {
  return <a className="skip" href="#content">{t.skipToContent}</a>;
}
