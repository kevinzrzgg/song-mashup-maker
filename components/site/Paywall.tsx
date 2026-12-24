"use client";

import { track } from "../../lib/track";

export type PaywallMoment = "wait" | "limit" | "result" | "export" | "return" | "page";

/** One free-plan allowance this prompt answers. */
export type OfferPoint = {
  text: string;
  moment: PaywallMoment;
  /** A short code of the site's own saying which free allowance stopped them. */
  reason: string;
  where: string;
  /** What the free plan allows, and what Maker allows. */
  limit: number;
  planLimit: number;
};

export type UpgradeCardProps = {
  title: string;
  points: OfferPoint[];
  cta: string;
  ctaHref: string;
  ctaVariant: string;
  plansLabel: string;
  /** The moment the CTA belongs to: the first point's when not given. */
  moment?: PaywallMoment;
};

/**
 * The site's upgrade prompt for the free plan's allowances, in the tool's own
 * design (the .result-offer card). Each point is one limit the visitor just
 * met, and carries the selling funnel's marks: the delegate reports one
 * paywall_shown per point with its reason and limits, and cta_click from the
 * button.
 */
export function UpgradeCard(p: UpgradeCardProps) {
  const moment = p.moment ?? p.points[0]?.moment ?? "result";
  return (
    <div className="result-offer" role="region" aria-label={p.title}>
      <h3>{p.title}</h3>
      <ul className="result-offer-points">
        {p.points.map((point) => (
          <li
            key={point.reason}
            data-shipsite-paywall
            data-shipsite-moment={point.moment}
            data-shipsite-offer="creator"
            data-shipsite-variant={p.ctaVariant}
            data-shipsite-reason={point.reason}
            data-shipsite-where={point.where}
            data-shipsite-limit={point.limit}
            data-shipsite-plan-limit={point.planLimit}
          >
            {point.text}
          </li>
        ))}
      </ul>
      <a
        className="btn btn-primary result-offer-cta"
        href={p.ctaHref}
        data-shipsite-checkout
        data-shipsite-cta
        data-shipsite-moment={moment}
        data-shipsite-offer="creator"
        data-shipsite-variant={p.ctaVariant}
        data-product="creator"
        onClick={() => {
          // A free visitor pressing for the WAV at the export moment has tried to
          // export; record it so the export count includes gated attempts.
          if (moment === "export" || p.points.some((point) => point.moment === "export")) {
            track("export", { feature: "wav_export", format: "wav", via: "paywall", gated: true });
            track("download", { feature: "wav_export", format: "wav", via: "paywall", gated: true });
          }
        }}
      >
        {p.cta}
      </a>
      <p className="result-offer-plans">
        <a href="/pricing/">{p.plansLabel}</a>
      </p>
    </div>
  );
}
