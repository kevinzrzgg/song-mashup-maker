import type { NativeRouteProps } from "./registry";
import { uiStringsFor } from "../../lib/ui-strings";
import { Faq, type FaqEntry } from "../Layout";
import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import { PreviewMix } from "./PreviewMix";
import { RichText } from "./rich-text";
import { GuideSection } from "./MixTwoSongsPage";

/** /free-song-mixer/ — the mixer-need landing of the same tool: h1, one
 *  short lede, the browser-local two-track mixer on the first screen, then
 *  the page's own sections and FAQ. Same shell as /mix-two-songs-together/. */
export function FreeSongMixerPage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  return (
    <>
      <SkipLink t={t} />
      <SiteHeader config={config} currentPath={route.path} />
      <main id="content" className="wrap hero">
        <h1>{content.h1}</h1>
        <RichText className="lede" text={content.heroText} />
        {content.updatedAt ? (
          <p className="fresh">
            <time dateTime={content.updatedAt}>
              Updated {new Date(`${content.updatedAt}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}
            </time>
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
              <h2>{content.faqTitle ?? "FAQ"}</h2>
              <Faq items={content.faq.map((item): FaqEntry => ({ question: item.question, answer: item.answer }))} />
            </section>
          ) : null}
        </div>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
