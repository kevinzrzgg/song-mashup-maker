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
    oneOff: false,
    blurb: "Preview the pair on this page. No account is needed for that listen.",
    points: ["Preview mix in the browser", "No saved mashups", "No WAV export"],
    cta: "Make a preview mix",
    href: "/",
    annualCta: "",
    annualHref: "",
    paid: false,
    popular: false,
  },
  {
    id: "maker",
    name: "Maker",
    monthly: 9,
    yearly: 90,
    oneOff: false,
    // The owner's intro offer, shown on the card no matter which secrets are bound:
    // first month $1 (a first-customer $8-off coupon applied automatically at checkout), then $9/mo.
    intro: 1,
    blurb: "First month $1, then $9 a month. A handful of saved mixes a month, plus a WAV you can take home.",
    points: ["15 saved mashups", "30 WAV exports a month", "6 files in a batch"],
    cta: "Get Maker — first month $1",
    annualCta: "Get Maker — $90/year",
    href: "/api/pay/checkout?plan=maker",
    annualHref: "/api/pay/checkout?plan=maker-annual",
    paid: true,
    popular: true,
  },
  {
    id: "studio",
    name: "Studio",
    monthly: 19,
    yearly: 190,
    oneOff: false,
    blurb: "For someone who keeps several mashups in progress.",
    points: ["60 saved mashups", "120 WAV exports a month", "20 files in a batch"],
    cta: "Get Studio — $19/month",
    annualCta: "Get Studio — $190/year",
    href: "/api/pay/checkout?plan=studio",
    annualHref: "/api/pay/checkout?plan=studio-annual",
    paid: true,
    popular: false,
  },
  {
    id: "credits",
    name: "Credit pack",
    monthly: 9,
    yearly: 0,
    oneOff: true,
    blurb: "Ten WAV exports in one go, with no subscription and nothing that renews.",
    points: ["10 WAV exports, one-off", "No subscription, no renewal", "Never expires"],
    cta: "Buy 10 exports — $9",
    href: "/api/pay/checkout?plan=credits",
    annualCta: "",
    annualHref: "",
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
              const intro = "intro" in tier && tier.intro && !yearly;
              const figure = intro ? 1 : yearly && tier.yearly > 0 ? Math.floor((tier.yearly / 12) * 100) / 100 : tier.monthly;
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
                    <span className="price-unit">{intro ? "first month" : tier.oneOff ? "one-off" : tier.monthly === 0 ? "" : "/mo"}</span>
                    {intro ? <span className="was">{money(tier.monthly)}/mo</span> : null}
                  </p>
                  {intro ? (
                    <p className="price-aside">Then $9/mo. Cancel before renewal.</p>
                  ) : tier.oneOff ? (
                    <p className="price-aside">Pay once. Nothing renews.</p>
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
                      { product: tier.id, href: tier.href, label: tier.cta, on: !(yearly && tier.annualHref) },
                      ...(tier.annualHref ? [{ product: tier.id + "-annual", href: tier.annualHref, label: tier.annualCta, on: yearly }] : []),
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
