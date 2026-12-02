"use client";

import { useState } from "react";
import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import { uiStringsFor } from "../../lib/ui-strings";
import { PageSections } from "./page-blocks";
import { RichText } from "./rich-text";

const PLANS: Record<string, { name: string; price: string; period: string }> = {
  maker: { name: "Maker", price: "$1", period: "first month" },
  "maker-yearly": { name: "Maker", price: "$90", period: "a year" },
  studio: { name: "Studio", price: "$19", period: "a month" },
  "studio-yearly": { name: "Studio", price: "$190", period: "a year" },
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
            <h2>{chosen.name}</h2>
            <p className="price"><span className="price-figure">{chosen.price}</span> <span className="price-unit">{chosen.period}</span></p>
            {plan === "maker" ? <p>Then $9/month, automatically renewing until canceled. First-time customers only. Pending billing approval and configuration; checkout is closed.</p> : null}
            <p className="soon">{t.comingSoon}</p>
            <a className="btn btn-secondary" href="/pricing/">{t.seePlans}</a>
            <p><a href="/refunds/">{t.refunds}</a></p>
          </section>
          <PageSections sections={content.sections} />
        </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
