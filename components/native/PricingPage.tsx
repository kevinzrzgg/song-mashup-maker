"use client";

import { useState } from "react";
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
    blurb: "Hear the overlay in your browser. No account. Nothing is saved, and nothing leaves as a file.",
    points: ["Preview mix in the browser", "No saved mashups", "No WAV export"],
    cta: "Make a preview mix",
    href: "/",
    paid: false,
    popular: false,
  },
  {
    id: "maker",
    name: "Maker",
    monthly: 9,
    yearly: 90,
    blurb: "Most popular. For someone making a few mashups a month who wants them saved.",
    points: ["15 saved mashups", "30 WAV exports a month", "6 files in a batch"],
    cta: "Start Maker",
    href: "/checkout/?plan=maker",
    paid: true,
    popular: true,
  },
  {
    id: "studio",
    name: "Studio",
    monthly: 19,
    yearly: 190,
    blurb: "For someone who keeps several mashups in progress.",
    points: ["60 saved mashups", "120 WAV exports a month", "20 files in a batch"],
    cta: "Start Studio",
    href: "/checkout/?plan=studio",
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
  const planSections = content.sections.filter((section) => section.id !== "faq");
  return (
    <>
      <SkipLink t={t} />
      <SiteHeader config={config} currentPath={route.path} />
      <main id="content">
        <article className="page">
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
          <div className="tier-row">
            {TIERS.map((tier) => {
              const figure = yearly && tier.yearly > 0 ? tier.yearly / 12 : tier.monthly;
              const planId = tier.paid ? (yearly ? `${tier.id}-yearly` : tier.id) : "";
              return (
                <article key={tier.id} className={tier.popular ? "tier is-popular" : "tier"}>
                  <h2>{tier.name}</h2>
                  <p className="price">
                    <span className="price-figure">{money(figure)}</span>
                    <span className="price-unit">{tier.monthly === 0 ? "" : "/mo"}</span>
                  </p>
                  {yearly && tier.yearly > 0 ? (
                    <p className="price-aside">Save 17%. Billed {money(tier.yearly)} yearly.</p>
                  ) : (
                    <p className="price-aside">{tier.monthly === 0 ? "No charge." : "Billed monthly."}</p>
                  )}
                  <p>{tier.blurb}</p>
                  <ul>
                    {tier.points.map((point) => <li key={point}>{point}</li>)}
                  </ul>
                  {tier.paid ? (
                    <a className="btn" href={`/api/pay/checkout?plan=${planId}`} data-shipsite-checkout data-product={planId}>
                      {tier.cta}
                    </a>
                  ) : (
                    <a className="btn btn-secondary" href={tier.href}>{tier.cta}</a>
                  )}
                  {tier.paid ? (
                    <a className="sr-link" href={`/api/pay/checkout?plan=${yearly ? tier.id : `${tier.id}-yearly`}`} data-shipsite-checkout data-product={yearly ? tier.id : `${tier.id}-yearly`}>
                      {yearly ? `${tier.cta} monthly` : `${tier.cta} yearly`}
                    </a>
                  ) : null}
                </article>
              );
            })}
          </div>
          <p className="trust">Secure checkout. Cancel anytime. The <a href="/refunds/">refunds page</a> states what can be returned.</p>
          <PageSections sections={planSections} />
          <PageFaq faq={content.faq} />
        </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
