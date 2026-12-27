import type { NativeRouteProps } from "./registry";
import { uiStringsFor } from "../../lib/ui-strings";
import { Faq, type FaqEntry } from "../Layout";
import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import { PreviewMix } from "./PreviewMix";
import { RichText } from "./rich-text";
import { GuideSection } from "./MixTwoSongsPage";

/** /2-song-mashup-maker/ — the same family as /mix-two-songs-together/:
 *  h1, one short hint, the site's own two-file overlay engine, then the
 *  ordered sections and the FAQ. Same header, footer and section components
 *  as every other page; no new tool runs behind it. */
export function TwoSongMashupMakerPage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const cta = content.ctas?.[0];
  return (
    <>
      <SkipLink t={t} />
      <SiteHeader config={config} currentPath={route.path} />
      <main id="content" className="wrap hero">
        <h1>{content.h1}</h1>
        <RichText className="lede" text={content.heroText} />
        {content.updatedAt ? (
          <p className="fresh">
            Updated{" "}
            <time dateTime={content.updatedAt}>
              {new Date(`${content.updatedAt}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}
            </time>.
          </p>
        ) : null}
        {cta ? (
          <p className="hero-cta">
            <a className="btn btn-primary" href={cta.href}>{cta.label}</a>
          </p>
        ) : null}
        <section id="tool">
          <div id="mix-tool">
            <PreviewMix t={t} paid={false} />
          </div>
        </section>
        <div className="below">
          {(content.sections ?? []).map((section) => (
            <GuideSection key={section.id} section={section} />
          ))}
          {content.faq && content.faq.length > 0 ? (
            <section className="block" id="faq">
              <h2>FAQ</h2>
              <Faq items={content.faq.map((item): FaqEntry => ({ question: item.question, answer: item.answer }))} />
            </section>
          ) : null}
        </div>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
