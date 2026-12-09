"use client";

// The selling funnel's one delegate (lib/shipsite-funnel.js, verbatim) reports
// paywall_shown and cta_click from the data-shipsite-* marks. This module is
// the only install, and completes each paywall_shown with what the card it
// reports carries: the reason (which free allowance stopped the visitor), the
// where, and the free and plan limits.
import { installShipsiteFunnel as delegate } from "./shipsite-funnel";
import { track, type TrackProps } from "./track";

type Report = (name: string, props?: Record<string, unknown>) => void;
type FunnelState = { version: string; ref: string; events: unknown[] };

declare global {
  interface Window {
    __shipsiteFunnel?: FunnelState;
    __shipsiteFunnelReason?: boolean;
  }
}

const reported = new WeakSet<Element>();

function visible(el: Element): boolean {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

/** The paywall the delegate is reporting: the first visible card of that
 *  moment not reported yet, in document order. */
function complete(props: Record<string, unknown>): TrackProps {
  const moment = typeof props.moment === "string" ? props.moment : "";
  const out: TrackProps = {};
  for ( const [key, value] of Object.entries(props ?? {})) {
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean" || value == null) out[key] = value;
  }
  if (!moment) return out;
  const cards = Array.from(document.querySelectorAll("[data-shipsite-paywall]"));
  for (const el of cards) if (reported.has(el) && !visible(el)) reported.delete(el);
  const card = cards.find((el) => !reported.has(el) && visible(el) && el.getAttribute("data-shipsite-moment") === moment);
  if (!card) return out;
  reported.add(card);
  const text = (name: string) => card.getAttribute(`data-shipsite-${name}`) || "";
  const limit = text("limit");
  const planLimit = text("plan-limit");
  return {
    ...out,
    reason: text("reason") || out.reason,
    where: text("where") || out.where,
    ...(limit !== "" ? { limit: Number(limit) } : {}),
    ...(planLimit !== "" ? { plan_limit: Number(planLimit) } : {}),
  };
}

export function installShipsiteFunnel(): void {
  if (typeof window === "undefined") return;
  if (window.__shipsiteFunnelReason || window.__shipsiteFunnel) return;
  window.__shipsiteFunnelReason = true;
  const send: Report = (name, props) => track(name, name === "paywall_shown" ? complete(props ?? {}) : (props ?? {}) as TrackProps);
  delegate(send);
}
