import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import { HomePage } from "./HomePage";
import { AboutPage } from "./AboutPage";
import { AccountPage } from "./AccountPage";
import { CheckoutPage } from "./CheckoutPage";
import { ContactPage } from "./ContactPage";
import { CookiesPage } from "./CookiesPage";
import { FreeSongMixerPage } from "./FreeSongMixerPage";
import { GuidePage } from "./GuidePage";
import { MixTwoSongsPage } from "./MixTwoSongsPage";
import { MusicMashupMakerPage } from "./MusicMashupMakerPage";
import { PricingPage } from "./PricingPage";
import { PrivacyPage } from "./PrivacyPage";
import { RefundPage } from "./RefundPage";
import { RefundsPage } from "./RefundsPage";
import { TermsPage } from "./TermsPage";

// AUTO-COMPOSED by the per-route native authoring pass — entries are
// merged per route from each accepted patch; hand edits are overwritten.
// An unregistered route renders the deterministic composition.

export type NativeRouteProps = {
  route: Route;
  content: PageContent;
  config: SiteConfig;
};

export const nativeRoutes: Record<string, ComponentType<NativeRouteProps>> = {
  "/": HomePage,
  "/about/": AboutPage,
  "/account/": AccountPage,
  "/checkout/": CheckoutPage,
  "/contact/": ContactPage,
  "/cookies/": CookiesPage,
  "/free-song-mixer/": FreeSongMixerPage,
  "/how-to-make-a-song-mashup/": GuidePage,
  "/mix-two-songs-together/": MixTwoSongsPage,
  "/music-mashup-maker/": MusicMashupMakerPage,
  "/pricing/": PricingPage,
  "/privacy/": PrivacyPage,
  "/refund/": RefundPage,
  "/refunds/": RefundsPage,
  "/song-mashup-maker-vs-lacuna/": GuidePage,
  "/terms/": TermsPage,
  "/what-is-a-song-mashup/": GuidePage,
};

