"use client";

import { useState } from "react";
import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import { uiStringsFor } from "../../lib/ui-strings";
import { PageSections } from "./page-blocks";
import { RichText } from "./rich-text";

const PLANS: Record<string, { name: string; price: string; period: string; cta: string }> = {
  creator: { name: "Creator", price: "$1.49", period: "first month, then $9/month", cta: "Get Creator — first month $1.49" },
  "creator-annual": { name: "Creator", price: "$90", period: "a year, billed yearly", cta: "Get Creator — $90/year" },
  studio: { name: "Studio", price: "$19", period: "a month", cta: "Get Studio — $19/month" },
  "studio-annual": { name: "Studio", price: "$190", period: "a year, billed yearly", cta: "Get Studio — $190/year" },
  "pack-10": { name: "10 Cloud Mashups", price: "$12", period: "once, never expire", cta: "Buy 10 Cloud Mashups — $12" },
  "pack-40": { name: "40 Cloud Mashups", price: "$40", period: "once, never expire", cta: "Buy 40 Cloud Mashups — $40" },
};

export function CheckoutPage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const [plan, setPlan] = useState("creator");
  if (typeof window !== "undefined") {
    const query = new URLSearchParams(window.location.search).get("plan");
    if (query && PLANS[query] && query !== plan) setPlan(query);
  }
  const chosen = PLANS[plan] ?? PLANS.creator;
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
          <section className="checkout-card">
            <h2>{t.planLabel}: {chosen.name}</h2>
            <p className="price">{chosen.price} <span>{chosen.period}</span></p>
            {config.publicSalesAllowed ? (
              <a className="btn btn-primary" data-shipsite-checkout data-shipsite-cta data-shipsite-moment="page" data-product={plan} href={"/api/pay/checkout?plan=" + plan}>{chosen.cta}</a>
            ) : (
              <p className="coming-soon">Buying is not open yet. This plan will be {chosen.name} when it is.</p>
            )}
            <p><a href="/pricing/">{t.seePlans}</a></p>
            <p><a href="/refunds/">{t.refunds}</a></p>
          </section>
          <PageSections sections={content.sections} />
        </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
