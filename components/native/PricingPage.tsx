"use client";
import { track } from "@/lib/track";

import { useEffect, useState } from "react";
import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import { uiStringsFor } from "../../lib/ui-strings";
import { PageFaq, PageSections } from "./page-blocks";
import { RichText } from "./rich-text";

const TIERS = [
  {
    id: "free",
    name: "Free",
    monthly: 0,
    yearly: 0,
    blurb: "Mix two songs in your browser and download the result. No account, nothing uploaded.",
    points: ["Browser mixing of two tracks", "WAV download of the mix", "No sign-up, no counter"],
    cta: "Make a preview mix",
    href: "/",
    paid: false,
    popular: false,
  },
  {
    id: "pro",
    name: "Pro",
    monthly: 9,
    yearly: 90,
    // The owner's intro offer, shown on the card no matter which secrets are bound:
    // first month $1 (a first-customer $8-off coupon applied automatically at checkout), then $9/mo.
    intro: 1,
    blurb: "First month $1, then $9 a month. For regular creators: the stronger cloud model takes each song apart when the laptop cannot.",
    points: ["50 cloud separations a month", "Credits reset each billing cycle", "Cancel anytime"],
    cta: "Get Pro — first month $1",
    annualCta: "Get Pro — $90/year",
    href: "/api/pay/checkout?plan=pro",
    annualHref: "/api/pay/checkout?plan=pro-annual",
    paid: true,
    popular: true,
  },
  {
    id: "studio",
    name: "Studio",
    monthly: 19,
    yearly: 190,
    blurb: "For a producer who separates every day.",
    points: ["200 cloud separations a month", "Credits reset each billing cycle", "Cancel anytime"],
    cta: "Get Studio — $19/month",
    annualCta: "Get Studio — $190/year",
    href: "/api/pay/checkout?plan=studio",
    annualHref: "/api/pay/checkout?plan=studio-annual",
    paid: true,
    popular: false,
  },
  {
    id: "pack-s",
    name: "10 separations",
    once: 9,
    monthly: 9,
    yearly: 0,
    blurb: "One-time pack for finishing one mashup without a subscription.",
    points: ["10 cloud separations that never expire", "$0.90 a separation"],
    cta: "Buy 10 separations — $9",
    href: "/api/pay/checkout?plan=pack-s",
    paid: true,
    popular: false,
  },
  {
    id: "pack-l",
    name: "50 separations",
    once: 39,
    monthly: 39,
    yearly: 0,
    blurb: "One-time pack that never expires.",
    points: ["50 cloud separations that never expire", "$0.78 a separation against $0.90 on the small pack"],
    cta: "Buy 50 separations — $39",
    href: "/api/pay/checkout?plan=pack-l",
    paid: true,
    popular: false,
  },
] as const;

function money(value: number) {
  return value % 1 === 0 ? `$${value}` : `$${value.toFixed(2)}`;
}

export function PricingPage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const [yearly, setYearly] = useState(false);
  // Pressed plan buttons show their waiting state immediately, so a checkout click
  // is never a dead one while the browser navigates to Stripe.
  const [pressed, setPressed] = useState<Record<string, boolean>>({});
  // The waiting state ends by itself if the navigation does not take the visitor
  // away, and when they come back with Back or a restored tab: the button is
  // never left looking dead.
  useEffect(() => {
    const clear = () => setPressed({});
    window.addEventListener("pageshow", clear);
    return () => window.removeEventListener("pageshow", clear);
  }, []);
  // A sign-in that was cancelled or failed on the way to checkout lands back
  // here with ?signin=… : say so, as a visible line the visitor can read.
  const [signinNote, setSigninNote] = useState("");
  useEffect(() => {
    const why = new URLSearchParams(window.location.search).get("signin") || "";
    if (why !== "cancelled" && why !== "failed") return;
    setSigninNote(
      why === "cancelled"
        ? "Sign-in was cancelled, so checkout did not start. Press the plan's button again and choose a Google account."
        : "Sign-in did not complete, so checkout did not start. Press the plan's button again."
    );
  }, []);
  useEffect(() => { // The pricing page is the "page" moment of the selling funnel: the price card
// the visitor reads is the paywall, so the view carries that moment.
    track("price_view", { page: "pricing", period: yearly ? "yearly" : "monthly", moment: "page" }); }, [yearly]);
  const planSections = content.sections.filter((section) => section.id !== "faq");
  return (
    <>
      <SkipLink t={t} />
      <SiteHeader config={config} currentPath={route.path} />
      <main id="content">
        <article className="page pricing-page">
          <header className="page-head">
            <h1>{content.h1}</h1>
            {content.heroText ? <RichText className="lede" text={content.heroText} /> : null}
          </header>
          <div className="bill-toggle" role="group" aria-label="Billing period">
            <button type="button" className={yearly ? "" : "is-on"} aria-pressed={!yearly} onClick={() => setYearly(false)}>
              Monthly
            </button>
            <button type="button" className={yearly ? "is-on" : ""} aria-pressed={yearly} onClick={() => setYearly(true)}>
              Yearly
            </button>
          </div>
          {signinNote ? (
            <p className="signin-note" role="status">{signinNote} <a href="/pricing/">Dismiss</a></p>
          ) : null}
          <div className="tier-row" data-shipsite-paywall data-shipsite-moment="page">
            {TIERS.map((tier) => {
              const intro = "intro" in tier && Boolean(tier.intro) && !yearly;
              const once = "once" in tier ? tier.once : 0;
              const figure = intro ? 1 : once || (yearly && tier.yearly > 0 ? Math.floor((tier.yearly / 12) * 100) / 100 : tier.monthly);
              return (
                <article key={tier.id} className={tier.popular ? "tier is-popular" : "tier"}>
                  {tier.popular ? (
                    <>
                      {intro ? <span className="tier-flag">First month $1</span> : null}
                      <span className="tier-badge">Most popular</span>
                    </>
                  ) : null}
                  <h2>{tier.name}</h2>
                  <p className="price">
                    <span className="price-figure">{money(figure)}</span>
                    <span className="price-unit">{intro ? "first month" : once ? "once" : tier.monthly === 0 ? "" : "/mo"}</span>
                    {intro ? <span className="was">{money(tier.monthly)}/mo</span> : null}
                  </p>
                  {intro ? (
                    <p className="price-aside">Then $9/mo. Cancel before renewal.</p>
                  ) : once ? (
                    <p className="price-aside">Never expires.</p>
                  ) : yearly && tier.yearly > 0 ? (
                    <p className="price-aside">Save ${tier.monthly * 12 - tier.yearly} a year. Billed {money(tier.yearly)} yearly.</p>
                  ) : (
                    <p className="price-aside">{tier.monthly === 0 ? "No charge." : "Billed monthly. Cancel before renewal."}</p>
                  )}
                  <p className="tier-blurb">{tier.blurb}</p>
                  <ul>
                    {tier.points.map((point) => <li key={point}>{point}</li>)}
                  </ul>
                  {tier.paid && !config.publicSalesAllowed ? (
                    <span className="btn btn-secondary" data-shipsite-coming-soon>Coming soon</span>
                  ) : tier.paid ? (
                    [
                      { product: tier.id, href: tier.href, label: tier.cta, on: !("annualHref" in tier && yearly) },
                      ...("annualHref" in tier && tier.annualHref ? [{ product: tier.id + "-annual", href: tier.annualHref, label: tier.annualCta, on: yearly }] : []),
                    ].map((link) => (
                      <a
                        key={link.product}
                        className={tier.popular ? "btn btn-primary" : "btn btn-secondary"}
                        data-shipsite-checkout
                        data-shipsite-cta
                        data-shipsite-moment="page"
                        data-product={link.product}
                        data-shipsite-offer={link.product}
                        href={link.href}
                        hidden={!link.on}
                        aria-busy={pressed[link.product] || undefined}
                        onClick={() => {
                          track("cta_click", { plan: link.product, funnel: "pricing", moment: "page" });
                          setPressed((state) => ({ ...state, [link.product]: true }));
                          window.setTimeout(() => setPressed({}), 10000);
                        }}
                        aria-disabled={pressed[link.product] || undefined}
                      >{link.label}</a>
                    ))
                  ) : (
                    <a className="btn btn-secondary" href={tier.href}>{tier.cta}</a>
                  )}
                </article>
              );
            })}
          </div>
          <div className="pricing-sections">
            <p className="trust">What a charge can return is on the <a href="/refunds/">refunds page</a>. Already subscribed? {config.publicSalesAllowed ? <a data-shipsite-billing-portal href="/api/pay/portal">Manage or cancel your plan</a> : null}.</p>
            <PageSections sections={planSections} />
            <PageFaq faq={content.faq} />
          </div>
        </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
