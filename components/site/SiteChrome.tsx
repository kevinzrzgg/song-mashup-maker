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

type Me = { signedIn?: boolean; email?: string; name?: string; picture?: string; tier?: string };

const AVATAR_PALETTE = ["#d4572a", "#1f6f8b", "#2f6b4f", "#8a4b2f", "#3d4f8a", "#7a3e6d"];

function displayNameOf(me: Me): string {
  const given = String(me.name || "").trim();
  if (given && !given.includes("@")) return given;
  const local = String(me.email || "").split("@")[0] || "Account";
  const words = local.replace(/[._+-]+/g, " ").replace(/\d+/g, " ").trim();
  if (!words) return "Account";
  return words.replace(/\b[a-z]/g, (c) => c.toUpperCase()).slice(0, 24);
}

function initialsOf(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean);
  const letters = (parts[0]?.[0] || "") + (parts[1]?.[0] || "");
  return (letters || name.slice(0, 2) || "A").toUpperCase();
}

function avatarColor(name: string): string {
  let n = 0;
  for (let i = 0; i < name.length; i++) n = (n + name.charCodeAt(i) * (i + 1)) % AVATAR_PALETTE.length;
  return AVATAR_PALETTE[n];
}

function IdentityChip({ me, menuOnly }: { me: Me; menuOnly?: boolean }) {
  const name = displayNameOf(me);
  const paid = me.tier === "maker" || me.tier === "studio";
  return (
    <span className={menuOnly ? "who who-menu" : paid ? "who" : "who who-stacked"}>
      <a className="who-id" href="/account/" aria-label={name}>
        {me.picture
          ? <img className="who-avatar" src={me.picture} alt="" width={32} height={32} referrerPolicy="no-referrer" />
          : <span className="who-avatar who-initials" style={{ background: avatarColor(name) }} aria-hidden="true">{initialsOf(name)}</span>}
        <span className="who-name">{name}</span>
      </a>
      {paid ? null : (
        <a className="who-upgrade" href="/pricing/">First month $1, then $9/mo</a>
      )}
    </span>
  );
}

function useMe(): Me | null {
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      let next: Me | null = null;
      try {
        const [cfg, res] = await Promise.all([fetch("/api/auth/config"), fetch("/api/auth/me")]);
        const c = cfg.ok ? await cfg.json() : {};
        const m = res.ok ? await res.json() : {};
        if (m && m.signedIn) next = m;
        else if (c.sign_in_ready) next = null;
      } catch { /* stay on the single Sign in control */ }
      if (alive) setMe(next);
    })();
    return () => { alive = false; };
  }, []);
  return me;
}

function SignInControl({ menuOnly, me }: { menuOnly?: boolean; me: Me | null }) {
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    // Back or a restored tab brings the page back as it was left: the Sign in
    // control must not stay in its waiting state.
    const clear = () => setBusy(false);
    window.addEventListener("pageshow", clear);
    return () => window.removeEventListener("pageshow", clear);
  }, []);
  // Exactly one header control, the real signed-in state deciding which: a signed-in
  // visitor gets the identity chip only, a signed-out one (and one whose state is
  // still loading) gets Sign in only — the Google flow that opens the account chooser.
  if (me?.signedIn) return <IdentityChip me={me} menuOnly={menuOnly} />;
  if (menuOnly) return null;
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

/** The header's one secondary menu: the guides, grouped under their own
 * trigger so the bar stays short (the owner, 2026-12: important entries in the
 * header, the rest in a second-level menu, inner pages in the footer). */
function GuidesMenu({ trigger, path, onNavigate }: { trigger: { label: string; href: string }; path: string; onNavigate?: () => void }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const guides = [
    { label: "How to make a mashup", href: "/how-to-make-a-song-mashup/" },
    { label: "What is a mashup?", href: "/what-is-a-song-mashup/" },
    { label: "Vs lacuna.fm", href: "/song-mashup-maker-vs-lacuna/" },
  ];
  return (
    <div
      className={`nav-group${open ? " is-open" : ""}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={close}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) close(); }}
    >
      <button
        type="button"
        className="links-link nav-trigger"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => { if (event.key === "Escape") { close(); (event.currentTarget as HTMLButtonElement).blur(); } }}
      >
        {trigger.label}
      </button>
      <div className="nav-panel" hidden={!open}>
        <a href={trigger.href} aria-current={trigger.href === path ? "page" : undefined} onClick={() => { close(); onNavigate?.(); }}>
          All guides
        </a>
        {guides.map((item) => (
          <a key={item.href} href={item.href} aria-current={item.href === path ? "page" : undefined} onClick={() => { close(); onNavigate?.(); }}>
            {item.label}
          </a>
        ))}
      </div>
    </div>
  );
}

export function SiteHeader({ config, currentPath }: { config: SiteConfig; currentPath?: string }) {
  const t = uiStringsFor(config.language);
  const me = useMe();
  const [open, setOpen] = useState(false);
  const path = usePathname() || currentPath || "/";
  const links = config.nav ?? [];
  useEffect(() => {
    trackPageView();
  }, [path]);
  const isGuides = (item: { label: string; href: string }) => /guide|what-is|vs-/.test(item.href);
  return (
    <>
    <header className="site-header">
      <div className="wrap bar-row">
        <Brand config={config} />
        <nav className="links" aria-label={config.brandName}>
          {links.map((item) =>
            isGuides(item) ? (
              <GuidesMenu key={item.href} trigger={item} path={path} onNavigate={() => setOpen(false)} />
            ) : (
              <a key={item.href} href={item.href} aria-current={item.href === path ? "page" : undefined}>
                {item.label}
              </a>
            )
          )}
        </nav>
        <SignInControl me={me} />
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
          {links.filter((item) => !isGuides(item)).map((item) => (
            <a key={item.href} href={item.href} aria-current={item.href === path ? "page" : undefined} onClick={() => setOpen(false)}>
              {item.label}
            </a>
          ))}
          {links.filter(isGuides).map((item) => (
            <a key={item.href} href={item.href} aria-current={item.href === path ? "page" : undefined} onClick={() => setOpen(false)}>
              {item.label}
            </a>
          ))}
          {links.filter(isGuides).flatMap((item) => [
            { label: "What is a mashup?", href: "/what-is-a-song-mashup/" },
            { label: "Vs lacuna.fm", href: "/song-mashup-maker-vs-lacuna/" },
          ].map((g) => (
            <a key={`${item.href}-${g.href}`} href={g.href} onClick={() => setOpen(false)}>{g.label}</a>
          )))}
          <a href="/pricing/" onClick={() => setOpen(false)}>{t.saveExport}</a>
          <SignInControl menuOnly me={me} />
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
