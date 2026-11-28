"use client";

import { useState } from "react";
import type { SiteConfig } from "../../lib/site-config";
import { uiStringsFor, type UiStrings } from "../../lib/ui-strings";

function Brand({ config }: { config: SiteConfig }) {
  return (
    <a className="brand" href="/">
      {config.brandLogo ? <img src={config.brandLogo} alt="" width={32} height={32} /> : null}
      {config.brandName}
    </a>
  );
}

export function SiteHeader({ config, currentPath }: { config: SiteConfig; currentPath: string }) {
  const t = uiStringsFor(config.language);
  const [open, setOpen] = useState(false);
  const links = config.nav ?? [];
  return (
    <header className="site-header">
      <div className="wrap bar-row">
        <Brand config={config} />
        <nav className="links" aria-label={config.brandName}>
          {links.map((item) => (
            <a key={item.href} href={item.href} aria-current={item.href === currentPath ? "page" : undefined}>
              {item.label}
            </a>
          ))}
        </nav>
        <a className="far" href="/pricing/">{t.saveExport}</a>
        <a className="signin" href="/account/" data-shipsite-google-login>{t.signIn}</a>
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
            <a key={item.href} href={item.href} aria-current={item.href === currentPath ? "page" : undefined} onClick={() => setOpen(false)}>
              {item.label}
            </a>
          ))}
          <a href="/pricing/" onClick={() => setOpen(false)}>{t.saveExport}</a>
          <a href="/account/" data-shipsite-google-login onClick={() => setOpen(false)}>{t.signIn}</a>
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
    </footer>
  );
}

export function SkipLink({ t }: { t: UiStrings }) {
  return <a className="skip" href="#content">{t.skipToContent}</a>;
}
