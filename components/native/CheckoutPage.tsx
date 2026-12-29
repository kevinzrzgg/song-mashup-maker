"use client";

import { useState } from "react";
import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import { uiStringsFor } from "../../lib/ui-strings";
import { PageSections } from "./page-blocks";
import { RichText } from "./rich-text";

const PLANS: Record<string, { name: string; price: string; period: string; cta: string }> = {
  maker: { name: "Pro", price: "$2", period: "first month, then $9/month", cta: "Get Pro — first month $2" },
  "maker-annual": { name: "Pro", price: "$90", period: "a year", cta: "Get Pro — $90/year" },
  studio: { name: "Studio", price: "$19", period: "a month", cta: "Get Studio — $19/month" },
  "studio-annual": { name: "Studio", price: "$190", period: "a year", cta: "Get Studio — $190/year" },
  credits: { name: "Credit Pack", price: "$12", period: "ten cloud mashups, bought once, no plan attached", cta: "Buy 10 mashups — $12" },
};

export function CheckoutPage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const [plan, setPlan] = useState("maker");
  if (typeof window !== "undefined") {
    const query = new URLSearchParams(window.location.search).get("plan");
    if (query && PLANS[query] && query !== plan) setPlan(query);
  }
  const chosen = PLANS[plan] ?? PLANS.maker;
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
