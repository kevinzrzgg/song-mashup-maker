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
    blurb: "Preview the pair on this page. No account is needed for that listen.",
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
    blurb: "A handful of saved mixes a month, plus a WAV you can take home.",
    points: ["15 saved mashups", "30 WAV exports a month", "6 files in a batch"],
    cta: "Coming soon",
    href: "",
    note: "Maker's checkout opens when payments are connected.",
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
    cta: "Coming soon",
    href: "",
    note: "Studio's checkout opens when payments are connected.",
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
              const onYearly = yearly && tier.yearly > 0;
              const figure = tier.id === "maker" && !onYearly ? 1 : onYearly ? tier.yearly / 12 : tier.monthly;
              const intro = tier.id === "maker" && !onYearly;
              return (
                <article key={tier.id} className={tier.popular ? "tier is-popular" : "tier"}>
                  <p className="tier-flags">
                    {tier.popular ? <span className="tier-flag tier-flag-quiet">Most popular</span> : null}
                    {intro ? <span className="tier-flag tier-flag-intro">First month $1</span> : null}
                  </p>
                  <h2>{tier.name}</h2>
                  <p className="price">
                    <span className="price-figure">{money(figure)}</span>
                    <span className="price-unit">
                      {intro ? "first month" : tier.monthly === 0 ? "" : "/mo"}
                    </span>
                    {intro ? <s className="was">{money(tier.monthly)}/mo</s> : null}
                  </p>
                  {onYearly ? (
                    <p className="price-aside">Save {money(tier.monthly * 12 - tier.yearly)} a year. Billed {money(tier.yearly)} yearly.</p>
                  ) : intro ? (
                    <p className="price-aside">Then {money(tier.monthly)}/mo. Cancel before renewal.</p>
                  ) : (
                    <p className="price-aside">{tier.monthly === 0 ? "No charge." : "Billed monthly."}</p>
                  )}
                  <p className="blurb">{tier.blurb}</p>
                  <ul>
                    {tier.points.map((point) => <li key={point}>{point}</li>)}
                  </ul>
                  <div className="tier-cta">
                    {tier.paid ? (
                      <>
                        <button type="button" className="btn" aria-disabled="true">Start {tier.name}</button>
                        <p className="soon-note">{tier.note}</p>
                      </>
                    ) : (
                      <a className="btn" href={tier.href}>{tier.cta}</a>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
          <p className="trust">Hearing the overlay stays free with or without a plan. What a later charge can return is on the refunds page.</p>
          <p className="trust"><a href="/refunds/">Refunds</a></p>
          <PageSections sections={planSections} />
          <PageFaq faq={content.faq} />
        </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
