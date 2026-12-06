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
    cta: "Get Maker",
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
    blurb: "For someone who keeps several mashups in progress.",
    points: ["60 saved mashups", "120 WAV exports a month", "20 files in a batch"],
    cta: "Get Studio",
    href: "/api/pay/checkout?plan=studio",
    annualHref: "/api/pay/checkout?plan=studio-annual",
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
  const [intros, setIntros] = useState<Record<string, string>>({});
  useEffect(() => { track("price_view", { page: "pricing", period: yearly ? "yearly" : "monthly" }); }, [yearly]);
  useEffect(() => {
    fetch("/api/pay/plans")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const list = (data && Array.isArray(data.plans) ? data.plans : []) as { id?: string; intro?: { label?: string } | string | null }[];
        const next: Record<string, string> = {};
        for (const item of list) {
          const label = typeof item.intro === "string" ? item.intro : item.intro && item.intro.label;
          if (item.id && label) next[item.id] = label;
        }
        setIntros(next);
      })
      .catch(() => {});
  }, []);
  const planSections = content.sections.filter((section) => section.id !== "faq");
  return (
    <>
      <SkipLink t={t} />
      <SiteHeader config={config} currentPath={route.path} />
      <main id="content">
        <article className="page">
          <header className="page-head">
            <h1 className="text-display">{content.h1}</h1>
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
              const figure = yearly && tier.yearly > 0 ? Math.floor((tier.yearly / 12) * 100) / 100 : tier.monthly;
              return (
                <article key={tier.id} className={tier.popular ? "tier is-popular" : "tier"}>
                  {tier.popular ? (
                    <>
                      <span className="tier-badge">Most popular</span>
                    </>
                  ) : null}
                  <h2>{tier.name}</h2>
                  <p className="price">
                    <span className="price-figure">{money(figure)}</span>
                    <span className="price-unit">{tier.monthly === 0 ? "" : "/mo"}</span>
                  </p>
                  {yearly && tier.yearly > 0 ? (
                    <p className="price-aside">Save ${tier.monthly * 12 - tier.yearly} a year. Billed {money(tier.yearly)} yearly.</p>
                  ) : (
                    <p className="price-aside">
                      {tier.monthly === 0 ? "No charge." : intros[tier.id] ? intros[tier.id] : "Billed monthly. Cancel before renewal."}
                    </p>
                  )}
                  <p className="tier-blurb">{tier.blurb}</p>
                  <ul>
                    {tier.points.map((point) => <li key={point}>{point}</li>)}
                  </ul>
                  {tier.paid && !config.publicSalesAllowed ? (
                    <span className="btn btn-secondary" data-shipsite-coming-soon>Coming soon</span>
                  ) : tier.paid ? (
                    [
                      { product: tier.id, href: tier.href, on: !(yearly && tier.annualHref) },
                      ...(tier.annualHref ? [{ product: tier.id + "-annual", href: tier.annualHref, on: yearly }] : []),
                    ].map((link) => (
                      <a
                        key={link.product}
                        className={tier.popular ? "btn btn-primary" : "btn btn-secondary"}
                        data-shipsite-checkout
                        data-product={link.product}
                        href={link.href}
                        hidden={!link.on}
                        onClick={() => track("cta_click", { plan: link.product, funnel: "pricing" })}
                      >{tier.cta}</a>
                    ))
                  ) : (
                    <a className="btn btn-secondary" href={tier.href}>{tier.cta}</a>
                  )}
                </article>
              );
            })}
          </div>
          <p className="trust">What a charge can return is on the <a href="/refunds/">refunds page</a>. Already subscribed? {config.publicSalesAllowed ? <a data-shipsite-billing-portal href="/api/pay/portal">Manage or cancel your plan</a> : null}.</p>
          <div className="pricing-sections">
            <PageSections sections={planSections} />
            <PageFaq faq={content.faq} />
          </div>
        </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
