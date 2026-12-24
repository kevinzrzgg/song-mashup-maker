"use client";

import { useCallback, useEffect, useState } from "react";
import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import { uiStringsFor } from "../../lib/ui-strings";
import { PageFaq, PageSections, RichText } from "./page-blocks";

type Me = { signedIn: boolean; email?: string; name?: string; picture?: string; tier?: string };
type PlanEntry = { id: string; name: string; price_label?: string; intro?: { label?: string } | null };
type Entitlements = {
  paid?: boolean;
  plan?: string | null;
  plans?: PlanEntry[];
  saves_limit?: number;
  saves_used?: number;
  exports_limit?: number;
  exports_used?: number;
};
type Mashup = { id: string; file1_name: string; file2_name: string; duration_ms: number; created_at: string };

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 0 ? parts.slice(0, 2).map((p) => p[0]) : ["S"];
  return letters.map((c) => c.toUpperCase()).join("");
}

function avatarColor(name: string): string {
  let n = 0;
  for (let i = 0; i < name.length; i++) n = (n + name.charCodeAt(i) * (i + 1)) % 6;
  return ["#7c4dbe", "#1d6fb8", "#b3551d", "#20714d", "#a83a4b", "#8a6d1d"][n];
}

function dateOf(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function lengthOf(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "—";
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

function Meter({ label, used, limit }: { label: string; used: number; limit: number }) {
  const share = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  return (
    <div className="meter">
      <div className="meter-head">
        <span>{label}</span>
        <span>{`${used} of ${limit} used`}</span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-valuenow={used}
      >
        <div className="meter-fill" style={{ width: `${share}%` }} />
      </div>
    </div>
  );
}

export function AccountPage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const [phase, setPhase] = useState<"loading" | "out" | "ready" | "error">("loading");
  const [me, setMe] = useState<Me | null>(null);
  const [ent, setEnt] = useState<Entitlements | null>(null);
  const [mashups, setMashups] = useState<Mashup[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [checkoutNote, setCheckoutNote] = useState("");

  useEffect(() => {
    const kind = new URLSearchParams(window.location.search).get("checkout") || "";
    const notes: Record<string, string> = {
      success: "Payment received. Your paid plan is active on this account.",
      pending: "Your payment is still confirming. This page shows the plan once it lands; check back in a minute.",
      cancelled: "Checkout was cancelled and nothing was charged. You can start again whenever you like.",
      already: "This account already has an active paid plan, so a new checkout was not opened.",
    };
    const note = notes[kind];
    if (note) setCheckoutNote(note);
    window.history.replaceState(null, "", "/account/");
  }, []);

  const load = useCallback(async () => {
    setPhase("loading");
    try {
      const res = await fetch("/api/auth/me");
      const next = res.ok ? await res.json() : { signedIn: false };
      if (!next || !next.signedIn) {
        setMe(null);
        setPhase("out");
        return;
      }
      setMe(next as Me);
      const [entRes, mashRes] = await Promise.all([
        fetch("/api/entitlements"),
        fetch("/api/mashups"),
      ]);
      if (entRes.ok) setEnt(await entRes.json());
      if (mashRes.ok) {
        const data = await mashRes.json();
        setMashups(Array.isArray(data.mashups) ? data.mashups : []);
        setCursor(typeof data.next_cursor === "string" ? data.next_cursor : null);
      }
      setPhase("ready");
    } catch {
      setPhase("error");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const loadMore = useCallback(async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await fetch(`/api/mashups?cursor=${encodeURIComponent(cursor)}`);
      if (res.ok) {
        const data = await res.json();
        const more = Array.isArray(data.mashups) ? data.mashups : [];
        setMashups((prev) => [...(prev ?? []), ...more]);
        setCursor(typeof data.next_cursor === "string" ? data.next_cursor : null);
      }
    } catch {
      /* keep the page as it is */
    }
    setLoadingMore(false);
  }, [cursor, loadingMore]);

  const planName = ent?.plan
    ? ent.plans?.find((p) => p.id === ent.plan)?.name ?? ent.plan
    : "Free";
  const paid = Boolean(ent?.plan);

  return (
    <>
      <SkipLink t={t} />
      <SiteHeader config={config} currentPath={route.path} />
      <main id="content">
        <article className="page">
          <header className="page-head">
            <h1>{content.h1}</h1>
            {content.heroText ? <RichText className="lede" text={content.heroText} /> : null}
            {content.ctas && content.ctas.length > 0 ? (
              <p className="page-cta">
                {content.ctas.map((cta) => (
                  <a key={cta.href} className="btn-secondary" href={cta.href}>{cta.label}</a>
                ))}
              </p>
            ) : null}
          </header>

          <section className="account-panel" aria-label="Your account" data-shipsite-panel="account">
            {checkoutNote ? <p className="signin-note" role="status">{checkoutNote} <a href="/account/">Dismiss</a></p> : null}
            {phase === "loading" ? <p className="account-note">{t.accountLoading}</p> : null}

            {phase === "error" ? (
              <div>
                <p className="account-note">{t.accountError}</p>
                <button type="button" className="btn-secondary" onClick={() => void load()}>Try again</button>
              </div>
            ) : null}

            {phase === "out" ? (
              <div className="account-signed-out">
                <p className="account-note">{t.accountSignedOut}</p>
                <a
                  className="btn"
                  data-shipsite-google-login
                  href="/api/auth/google/start?return=%2Faccount%2F"
                >Sign in</a>
                <p className="account-small">
                  No account to create. The <a href="/">browser mixer</a> works without one.
                </p>
              </div>
            ) : null}

            {phase === "ready" && me ? (
              <div className="account-signed-in">
                <div className="account-id">
                  {me.picture ? (
                    <img className="who-avatar" src={me.picture} alt="" width={40} height={40} referrerPolicy="no-referrer" />
                  ) : (
                    <span className="who-avatar who-initials" style={{ background: avatarColor(me.name || me.email || "S") }} aria-hidden="true">
                      {initialsOf(me.name || me.email || "S")}
                    </span>
                  )}
                  <div>
                    <p className="account-name">{me.name || me.email}</p>
                    <p className="account-email">{me.email}</p>
                  </div>
                  <span className="account-plan">{planName}</span>
                </div>

                {paid && ent ? (
                  <div className="account-allowance">
                    <Meter label="Cloud mashups this month" used={ent.exports_used ?? 0} limit={ent.exports_limit ?? 0} />
                    <Meter label="Saved mixes this month" used={ent.saves_used ?? 0} limit={ent.saves_limit ?? 0} />
                    <a className="btn-secondary" href="/api/pay/portal">Manage billing</a>
                  </div>
                ) : (
                  <div className="account-upgrade" data-shipsite-paywall data-shipsite-moment="page">
                    <p className="account-upgrade-title">First month $1.49, then $9 a month</p>
                    <ul>
                      <li>30 cloud mashups a month</li>
                      <li>Save up to 15 mixes to this page</li>
                      <li>WAV export of your mixes</li>
                    </ul>
                    <a
                      className="btn"
                      href="/api/pay/checkout?plan=creator&offer=creator-first-month"
                      data-shipsite-checkout
                      data-product="creator"
                      data-shipsite-cta
                      data-shipsite-moment="page"
                      data-shipsite-offer="creator-first-month"
                    >Get Creator — first month $1.49</a>
                    <p className="account-small">Then $9 a month. Cancel anytime.</p>
                  </div>
                )}

                <div className="account-mixes">
                  <h2>Your saved mixes</h2>
                  {mashups && mashups.length > 0 ? (
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th scope="col">Mixed</th>
                            <th scope="col">File 1</th>
                            <th scope="col">File 2</th>
                            <th scope="col">Length</th>
                          </tr>
                        </thead>
                        <tbody>
                          {mashups.map((m) => (
                            <tr key={m.id}>
                              <td>{dateOf(m.created_at)}</td>
                              <td>{m.file1_name}</td>
                              <td>{m.file2_name}</td>
                              <td>{lengthOf(m.duration_ms)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="account-note">
                      {mashups ? t.accountEmpty : "Loading your mixes…"}
                    </p>
                  )}
                  {cursor ? (
                    <button type="button" className="btn-secondary" onClick={() => void loadMore()} disabled={loadingMore}>
                      {loadingMore ? "Loading…" : "Load more"}
                    </button>
                  ) : null}
                </div>

                <p className="account-signout">
                  <a className="btn-secondary" href="/api/auth/logout">Sign out</a>
                </p>
              </div>
            ) : null}
          </section>

          <PageSections sections={content.sections} />
          <PageFaq faq={content.faq} title={content.faqTitle} />
        </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
