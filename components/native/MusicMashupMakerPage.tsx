import { Fragment } from "react";
import type { NativeRouteProps } from "./registry";
import { uiStringsFor } from "../../lib/ui-strings";
import { Faq, type FaqEntry } from "../Layout";
import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import { PreviewMix } from "./PreviewMix";
import { RichText } from "./rich-text";
import { GuideSection } from "./MixTwoSongsPage";

function formatUpdated(iso: string) {
  const d = new Date(`${iso}T00:00:00Z`);
  return `Updated ${d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}`;
}

/** /music-mashup-maker/ — the fit rules and the three steps first, then the
 *  browser-local overlay tool the copy embeds (right under the "Try it now"
 *  section that introduces it), then the rest of the guide, the FAQ and the
 *  hand-back. Same shell and section family as /mix-two-songs-together/. */
export function MusicMashupMakerPage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  return (
    <>
      <SkipLink t={t} />
      <SiteHeader config={config} currentPath={route.path} />
      <main id="content" className="wrap hero">
        <h1>{content.h1}</h1>
        <RichText className="lede" text={content.heroText} />
        {content.updatedAt ? (
          <p className="fresh"><time dateTime={content.updatedAt}>{formatUpdated(content.updatedAt)}</time></p>
        ) : null}
        {content.ctas && content.ctas.length > 0 ? (
          <p className="page-cta">
            {content.ctas.map((cta) => (
              <a key={cta.href} className="btn" href={cta.href}>{cta.label}</a>
            ))}
          </p>
        ) : null}
        <div className="below">
          {(content.sections ?? []).map((section) => (
            <Fragment key={section.id}>
              <GuideSection section={section} />
              {section.id === "try-it-now" ? (
                <section id="tool">
                  <div id="mix-tool">
                    <PreviewMix t={t} paid={false} />
                  </div>
                </section>
              ) : null}
            </Fragment>
          ))}
          {content.faq && content.faq.length > 0 ? (
            <section className="block" id="faq">
              <h2>FAQ</h2>
              <Faq items={content.faq.map((item): FaqEntry => ({ question: item.question, answer: item.answer }))} />
            </section>
          ) : null}
          <section className="block" id="hand-back">
            <h2>Where to go next</h2>
            <RichText
              className="prose hand-back"
              text="Scroll back to the [overlay tool](#tool) and layer the pair you have in mind — the same browser-local maker lives on the [home page](/). When you want the moves as a full walk-through, read [how to make a song mashup](/how-to-make-a-song-mashup/); for what a mashup is and is not, read [what is a song mashup](/what-is-a-song-mashup/)."
            />
          </section>
        </div>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
