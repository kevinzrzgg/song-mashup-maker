"use client";

import { useEffect } from "react";
import { installShipsiteFunnel } from "../../lib/funnel";

/** Mounts the selling funnel's one delegate: it reports paywall_shown for each
 *  [data-shipsite-paywall] card that becomes visible and cta_click on its
 *  button (owner-accounts.md, Analytics). */
export default function Funnel() {
  useEffect(() => {
    installShipsiteFunnel();
  }, []);
  return null;
}
