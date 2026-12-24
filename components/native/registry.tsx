import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import { HomePage } from "./HomePage";
import { AboutPage } from "./AboutPage";
import { CheckoutPage } from "./CheckoutPage";
import { ContactPage } from "./ContactPage";
import { PricingPage } from "./PricingPage";
import { PrivacyPage } from "./PrivacyPage";
import { RefundsPage } from "./RefundsPage";
import { TermsPage } from "./TermsPage";
import { GuidePage } from "./GuidePage";
import { MixTwoSongsPage } from "./MixTwoSongsPage";
import { MusicMashupMakerPage } from "./MusicMashupMakerPage";
import { FreeSongMixerPage } from "./FreeSongMixerPage";
import { TwoSongMashupMakerPage } from "./TwoSongMashupMakerPage";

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
  "/checkout/": CheckoutPage,
  "/contact/": ContactPage,
  "/pricing/": PricingPage,
  "/privacy/": PrivacyPage,
  "/refunds/": RefundsPage,
  "/cookies/": PrivacyPage,
  "/terms/": TermsPage,
  "/how-to-make-a-song-mashup/": GuidePage,
  "/what-is-a-song-mashup/": GuidePage,
  "/song-mashup-maker-vs-lacuna/": GuidePage,
  "/mix-two-songs-together/": MixTwoSongsPage,
  "/music-mashup-maker/": MusicMashupMakerPage,
  "/free-song-mixer/": FreeSongMixerPage,
  "/2-song-mashup-maker/": TwoSongMashupMakerPage,
};

