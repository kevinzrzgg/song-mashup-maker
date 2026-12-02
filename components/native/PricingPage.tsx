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
    intro: 1,
    blurb: "A handful of saved mixes a month, plus a WAV you can take home.",
    points: ["15 saved mashups", "30 WAV exports a month", "6 files in a batch"],
    cta: "Coming soon",
    href: "",
    paid: true,
    popular: true,
  },
  {
    id: "studio",
    name: "Studio",
    monthly: 19,
    yearly: 190,
    blurb: "Room for a whole project: bulk saves and bigger batches.",
    points: ["60 saved mashups", "120 WAV exports a month", "20 files in a batch"],
    cta: "Coming soon",
    href: "",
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
              return (
                <article key={tier.id} className={tier.popular ? "tier is-popular" : "tier"}>
                  <h2>{tier.name}</h2>
                  {"intro" in tier ? (
                    <p className="tier-flag-intro">First month {money(tier.intro)}</p>
                  ) : null}
                  <p className="price">
                    <span className="price-figure">{money("intro" in tier ? tier.intro : figure)}</span>
                    {"intro" in tier ? <s className="price-was">{money(figure)}</s> : null}
                    <span className="price-unit">{tier.monthly === 0 || "intro" in tier ? "" : "/mo"}</span>
                  </p>
                  {yearly && tier.yearly > 0 ? (
                    <p className="price-aside">
                      {"intro" in tier
                        ? <>Then {money(tier.yearly / 12)}/mo, billed {money(tier.yearly)} yearly.</>
                        : <>Save 17%. Billed {money(tier.yearly)} yearly.</>}
                    </p>
                  ) : (
                    <p className="price-aside">
                      {tier.monthly === 0 ? "No charge." : "intro" in tier ? <>Then {money(tier.monthly)}/mo.</> : "Billed monthly."}
                    </p>
                  )}
                  <p>{tier.blurb}</p>
                  <ul>
                    {tier.points.map((point) => <li key={point}>{point}</li>)}
                  </ul>
                  {tier.paid ? (
                    <p className="price-aside">{tier.cta}</p>
                  ) : (
                    <a className="btn btn-secondary" href={tier.href}>{tier.cta}</a>
                  )}
                </article>
              );
            })}
          </div>
          <p className="trust">Start Maker and Start Studio open when checkout is connected. Hearing the overlay stays free. What a later charge can return is on the refunds page.</p>
          <p className="trust"><a href="/refunds/">Refunds</a></p>
          <PageSections sections={planSections} />
          <PageFaq faq={content.faq} />
        </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
