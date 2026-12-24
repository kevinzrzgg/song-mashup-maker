"use client";

import { useEffect, useState } from "react";
import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import { PageFaq, PageSections } from "./page-blocks";
import { RichText } from "./rich-text";
import { uiStringsFor } from "../../lib/ui-strings";
import { track } from "../../lib/track";

type Me = { signedIn?: boolean; tier?: string };

type PlanRow = {
  tier: "creator" | "studio";
  id: string;
  name: string;
  figure: string;
  was?: string;
  per: string;
  terms: string;
};

// The pricing contract: the big figure is what a buyer pays today; the renewal
// price sits beside it in smaller type. Numbers mirror /api/pay/plans.
const PLAN_ROWS: Record<"month" | "year", PlanRow[]> = {
  month: [
    { tier: "creator", id: "creator", name: "Creator", figure: "$1.49", was: "$9", per: "first month", terms: "then $9/month · cancel anytime" },
    { tier: "studio", id: "studio", name: "Studio", figure: "$19", per: "per month", terms: "cancel anytime" },
  ],
  year: [
    { tier: "creator", id: "creator-annual", name: "Creator", figure: "$90", per: "per year", terms: "billed yearly · beside the $9/month plan" },
    { tier: "studio", id: "studio-annual", name: "Studio", figure: "$190", per: "per year", terms: "billed yearly · beside the $19/month plan" },
  ],
};

const PLAN_BULLETS: Record<PlanRow["tier"], string[]> = {
  creator: ["30 cloud mashups a month", "Tempo and key checked before each run", "No-fit pairs cost nothing", "Personal and commercial use license"],
  studio: ["100 cloud mashups a month", "Tempo and key checked before each run", "No-fit pairs cost nothing"],
};

const PLAN_LINKS = [
  { id: "creator", label: "Get Creator — first month $1.49, then $9/month", offer: "creator-first-month" },
  { id: "creator-annual", label: "Get Creator — $90/year", offer: null },
  { id: "studio", label: "Get Studio — $19/month", offer: null },
  { id: "studio-annual", label: "Get Studio yearly — $190/year", offer: null },
];

const PACK_ROWS = [
  { id: "pack-10", figure: "$12", per: "10 cloud mashups", terms: "$1.20 per mashup · billed once · never expire" },
  { id: "pack-40", figure: "$40", per: "40 cloud mashups", terms: "$1.00 per mashup · billed once · never expire" },
];

const PACK_LINKS = [
  { id: "pack-10", label: "Buy 10 cloud mashups — $12" },
  { id: "pack-40", label: "Buy 40 cloud mashups — $40" },
];

const FREE_POINTS = ["Hear the full mix in your browser", "No account required", "Your files stay on your device"];

function checkoutHref(id: string, offer?: string | null): string {
  return `/api/pay/checkout?plan=${id}${offer ? `&offer=${offer}` : ""}`;
}

export default function PricingPage({ content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const [period, setPeriod] = useState<"month" | "year">("month");
  const [tier, setTier] = useState<"creator" | "studio">("creator");
  const [pack, setPack] = useState<"pack-10" | "pack-40">("pack-10");
  const [me, setMe] = useState<Me | null>(null);
  const [signinNote, setSigninNote] = useState("");
  const rows = PLAN_ROWS[period];
  const selectedPlan = period === "month" ? tier : `${tier}-annual`;

  useEffect(() => {
    track("price_view", { page: "/pricing/", moment: "page" });
    let alive = true;
    fetch("/api/auth/me")
      .then((res) => (res.ok ? (res.json() as Promise<Me>) : Promise.resolve({} as Me)))
      .then((data) => { if (alive && data.signedIn) setMe(data); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const why = new URLSearchParams(window.location.search).get("signin") || "";
    if (why !== "cancelled" && why !== "failed") return;
    setSigninNote(
      why === "cancelled"
        ? "Sign-in was cancelled, so checkout did not start. Press the plan's button again and choose a Google account."
        : "Sign-in did not complete, so checkout did not start. Press the plan's button again."
    );
  }, []);

  const faqSection = content.sections.find((section) => section.id === "faq");
  const rest = content.sections.filter((section) => section.id !== "faq");

  return (
    <>
      <SkipLink t={t} />
      <SiteHeader config={config} />
      <main id="content" className="page pricing-page">
        <h1>{content.h1}</h1>
        {content.heroText ? <RichText className="lede" text={content.heroText} /> : null}
        {signinNote ? (
          <p className="signin-note" role="status">{signinNote} <a href="/pricing/">Dismiss</a></p>
        ) : null}

        <div className="ladder">
          <section className="ladder-col" aria-label={t.freeTitle}>
            <h2>{t.freeTitle}</h2>
            <p className="price-figure">$0</p>
            <p className="price-per">{t.freeForever}</p>
            <p className="ladder-points">
              {FREE_POINTS.map((point) => (
                <span key={point} className="ladder-point">{point}</span>
              ))}
            </p>
            <a className="btn btn-secondary ladder-buy" href={content.ctas?.[0]?.href ?? "/"}>
              {content.ctas?.[0]?.label ?? "See the free tool"}
            </a>
          </section>

          <section className="ladder-col is-plans" aria-label={t.plansHeading}>
            <h2>{t.plansTitle}</h2>
            <div className="period-toggle" role="group" aria-label="Billing period">
              <button
                type="button"
                className={period === "month" ? "on" : ""}
                aria-pressed={period === "month"}
                onClick={() => setPeriod("month")}
              >
                {t.billingMonthly}
              </button>
              <button
                type="button"
                className={period === "year" ? "on" : ""}
                aria-pressed={period === "year"}
                onClick={() => setPeriod("year")}
              >
                {t.billingYearly}
              </button>
            </div>
            {rows.map((row) => (
              <label
                key={row.id}
                className={tier === row.tier ? "plan-option on" : "plan-option"}
                data-shipsite-plan-option=""
                data-product={row.id}
              >
                <input
                  type="radio"
                  name="plan-period"
                  value={row.id}
                  checked={tier === row.tier}
                  onChange={() => setTier(row.tier)}
                  aria-label={`${row.name}, ${period === "month" ? "billed monthly" : "billed yearly"}`}
                />
                <span className="plan-option-body">
                  <strong>{row.name}</strong>
                  <span className="price-figure">
                    {row.figure}
                    {row.was ? <s className="was">{row.was}</s> : null}
                  </span>
                  <span className="price-per">{row.per}</span>
                  <span className="price-terms">{row.terms}</span>
                  {PLAN_BULLETS[row.tier].map((point) => (
                    <span key={point} className="ladder-point">{point}</span>
                  ))}
                </span>
              </label>
            ))}
            {PLAN_LINKS.map((link) => (
              <a
                key={link.id}
                href={checkoutHref(link.id, link.offer)}
                hidden={link.id !== selectedPlan}
                className="btn btn-primary ladder-buy"
                rel="nofollow"
                data-shipsite-checkout=""
                data-shipsite-cta=""
                data-shipsite-moment="page"
                data-shipsite-offer={link.offer ?? undefined}
                data-product={link.id}
              >
                {link.label}
              </a>
            ))}
            {me?.signedIn && me.tier ? (
              <p className="ladder-note">
                {t.onPlanLine.replace("{plan}", me.tier === "creator" ? "Creator" : me.tier === "studio" ? "Studio" : me.tier)}{" "}
                <a href="/api/pay/portal" data-shipsite-billing-portal="">{t.manageBilling}</a>
              </p>
            ) : null}
          </section>

          <section className="ladder-col" aria-label={t.packsHeading}>
            <h2>{t.packsTitle}</h2>
            <p className="ladder-note">One-off. Credits never expire.</p>
            {PACK_ROWS.map((row) => (
              <label
                key={row.id}
                className={pack === row.id ? "plan-option on" : "plan-option"}
                data-shipsite-plan-option=""
                data-product={row.id}
              >
                <input
                  type="radio"
                  name="pack-choice"
                  value={row.id}
                  checked={pack === row.id}
                  onChange={() => setPack(row.id as "pack-10" | "pack-40")}
                  aria-label={row.per}
                />
                <span className="plan-option-body">
                  <span className="price-figure">{row.figure}</span>
                  <span className="price-per">{row.per}</span>
                  <span className="price-terms">{row.terms}</span>
                </span>
              </label>
            ))}
            {PACK_LINKS.map((link) => (
              <a
                key={link.id}
                href={checkoutHref(link.id)}
                hidden={link.id !== pack}
                className="btn btn-primary ladder-buy"
                rel="nofollow"
                data-shipsite-checkout=""
                data-shipsite-cta=""
                data-shipsite-moment="page"
                data-product={link.id}
              >
                {link.label}
              </a>
            ))}
          </section>
        </div>

        <PageSections sections={rest} />
        {content.faq && content.faq.length > 0 ? (
          <PageFaq faq={content.faq} title={faqSection?.title ?? content.faqTitle} />
        ) : faqSection ? (
          <section className="page-section" id="faq">
            <h2>{faqSection.title}</h2>
            {faqSection.body
              ? faqSection.body.split(/\n\n+/).filter((para) => para.trim().length > 0).map((para, i) => (
                  <RichText key={i} className="prose" text={para} />
                ))
              : null}
          </section>
        ) : null}
      </main>
      <SiteFooter config={config} />
    </>
  );
}

export { PricingPage };
