"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import type { SiteConfig } from "../../lib/site-config";
import { ContactEmail } from "./ContactEmail";
import { uiStringsFor, type UiStrings } from "../../lib/ui-strings";
import { trackPageView } from "@/lib/track";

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
    const payload = JSON.stringify({ event: "page_view", props: { path } });
    if (navigator.sendBeacon) navigator.sendBeacon("/api/_site/events", new Blob([payload], { type: "application/json" }));
    else void fetch("/api/_site/events", { method: "POST", headers: { "content-type": "application/json" }, body: payload });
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
          className="menu" aria-controls="site-menu"
          aria-expanded={open}
          aria-label={open ? t.menuClose : t.menuOpen}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? t.menuClose : t.menuOpen}
        </button>
      </div>
      <nav id="site-menu" aria-label={config.brandName} className={open ? "menu-panel is-open" : "menu-panel"} hidden={!open}>
          {links.map((item) => (
            <a key={item.href} href={item.href} aria-current={item.href === path ? "page" : undefined} onClick={() => setOpen(false)}>
              {item.label}
            </a>
          ))}
          <a href="/pricing/" onClick={() => setOpen(false)}>{t.saveExport}</a>
      </nav>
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
      <ContactEmail language={config.language} className="wrap" />
      {config.footerNote ? <p className="wrap foot-note">{config.footerNote} <a href="https://shipsite.ai" rel="noopener">Made with ShipSite.ai</a></p> : <p className="wrap foot-note"><a href="https://shipsite.ai" rel="noopener">Made with ShipSite.ai</a></p>}
    </footer>
  );
}

export function SkipLink({ t }: { t: UiStrings }) {
  return <a className="skip" href="#content">{t.skipToContent}</a>;
}
