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

function SignInControl() {
  const [state, setState] = useState<"loading" | "idle" | "out" | "in">("loading");
  useEffect(() => {
    let alive = true;
    (async () => {
      let next: "loading" | "idle" | "out" | "in" = "idle";
      try {
        const [cfg, me] = await Promise.all([fetch("/api/auth/config"), fetch("/api/auth/me")]);
        const c = cfg.ok ? await cfg.json() : {};
        const m = me.ok ? await me.json() : {};
        if (m && m.signedIn) next = "in"; else if (c.sign_in_ready) next = "out";
      } catch { next = "idle"; }
      if (alive) setState(next);
    })();
    return () => { alive = false; };
  }, []);
  // The link is in the static markup (search engines and QA read it there); the page hides it
  // until it knows sign-in is ready, and swaps it for Account once the visitor is signed in.
  if (state === "in") return <a className="btn btn-ghost sign-in" href="/account/">Account</a>;
  return <a className="btn btn-ghost sign-in" data-shipsite-google-login hidden={state !== "out"} href="/api/auth/google/start?return=%2Faccount%2F">Sign in with Google</a>;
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
        <SignInControl />
        <button
          type="button"
          className="menu mobile-nav" aria-controls="site-menu"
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
      {config.footerNote ? <p className="wrap foot-note">{config.footerNote}</p> : null}
    </footer>
  );
}

export function SkipLink({ t }: { t: UiStrings }) {
  return <a className="skip" href="#content">{t.skipToContent}</a>;
}
