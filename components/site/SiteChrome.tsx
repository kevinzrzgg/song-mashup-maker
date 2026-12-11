"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import type { SiteConfig } from "../../lib/site-config";
import { ContactEmail } from "./ContactEmail";
import { uiStringsFor, type UiStrings } from "../../lib/ui-strings";
import { track, trackPageView } from "@/lib/track";

function Brand({ config }: { config: SiteConfig }) {
  return (
    <a className="brand" href="/">
      {config.brandLogo ? <img src={config.brandLogo} alt="" width={32} height={32} /> : null}
      {config.brandName}
    </a>
  );
}

function SignInControl() {
  const [state, setState] = useState<"idle" | "out" | "in">("idle");
  useEffect(() => {
    let alive = true;
    (async () => {
      let next: "idle" | "out" | "in" = "idle";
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
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    // Back or a restored tab brings the page back as it was left: the Sign in
    // control must not stay in its waiting state.
    const clear = () => setBusy(false);
    window.addEventListener("pageshow", clear);
    return () => window.removeEventListener("pageshow", clear);
  }, []);
  // Exactly one header control, the real signed-in state deciding which: a signed-in
  // visitor gets Account only, a signed-out one (and one whose state is still loading)
  // gets Sign in only — the Google flow that opens the account chooser. Pressing it
  // shows the busy state at once, so the click is never a dead one.
  if (state === "in") return <a className="btn-secondary signin" href="/account/">Account</a>;
  return (
    <a
      className="btn-secondary signin"
      data-shipsite-google-login
      href="/api/auth/google/start?return=%2Faccount%2F"
      aria-busy={busy || undefined}
      onClick={() => {
        setBusy(true);
        // If the navigation does not happen, the control recovers instead of
        // staying in its waiting state.
        window.setTimeout(() => setBusy(false), 10000);
      }}
    >Sign in</a>
  );
}

export function SiteHeader({ config, currentPath }: { config: SiteConfig; currentPath?: string }) {
  const t = uiStringsFor(config.language);
  const [open, setOpen] = useState(false);
  const path = usePathname() || currentPath || "/";
  const links = config.nav ?? [];
  useEffect(() => {
    trackPageView();
  }, [path]);
  return (
    <>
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
    <CheckoutRecovery />
    </>
  );
}
/**
 * One recovery of a checkout the visitor opened and left. Consent is asked
 * once; accepting restores the plan they left, declining is recorded and
 * never asked again.
 */
function CheckoutRecovery() {
  const [offer, setOffer] = useState<{ plan: string; label: string; href: string } | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch("/api/pay/recovery");
        const data = res.ok ? await res.json() : {};
        if (alive && data && data.pending && data.href) {
          setOffer({ plan: String(data.plan || "maker"), label: String(data.label || "Maker"), href: String(data.href) });
        }
      } catch { /* a missing recovery is not an error the visitor needs */ }
    })();
    return () => { alive = false; };
  }, []);
  if (!offer) return null;
  const dismiss = (consent: "yes" | "no") => {
    track("checkout_recovery", { plan: offer.plan, consent, moment: "return" });
    setOffer(null);
    fetch("/api/pay/recovery", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ consent: consent === "yes", plan: offer.plan }),
    }).catch(() => undefined);
  };
  return (
    <div className="recovery-banner" role="region" aria-label="Continue the plan you left">
      <p>
        You left checkout for {offer.plan === "maker" ? "Maker" : offer.label}. {offer.plan === "maker" ? "First month $1, then $9/month. Cancel anytime." : "The price you left is still the one on the button."}
        Continue that plan?
      </p>
      <a
        className="btn btn-primary"
        href={offer.href}
        data-shipsite-checkout
        data-shipsite-cta
        data-shipsite-moment="return"
        data-shipsite-offer={offer.plan}
        data-product={offer.plan}
        onClick={() => dismiss("yes")}
      >
        {offer.label}
      </a>
      <button type="button" className="btn btn-secondary" onClick={() => dismiss("no")}>Not now</button>
    </div>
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
