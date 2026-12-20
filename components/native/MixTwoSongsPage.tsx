import type { NativeRouteProps } from "./registry";
import { uiStringsFor } from "../../lib/ui-strings";
import { Faq, type FaqEntry } from "../Layout";
import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import { PreviewMix } from "./PreviewMix";
import { RichText } from "./rich-text";
import type { PageSection } from "../../lib/content";

/** /mix-two-songs-together/ — the mixer leads, the explanation follows:
 *  h1, one short hint, the browser-local two-track tool, then the ordered
 *  sections and the FAQ. Same shell as the home page. */
export function MixTwoSongsPage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  return (
    <>
      <SkipLink t={t} />
      <SiteHeader config={config} currentPath={route.path} />
      <main id="content" className="wrap hero">
        <h1>{content.h1}</h1>
        <RichText className="lede" text={content.heroText} />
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
          <section className="block" id="hand-back">
            <h2>Back to the mixer</h2>
            <RichText
              className="prose hand-back"
              text="Scroll back to the [mixer](#tool) and try the pair you have in mind — the same browser-local mixer lives on the [home page](/). The moves above are the same each time: pick two songs that fit, load them, and nudge tempo, pitch and level until it sounds right."
            />
          </section>
        </div>
      </main>
      <SiteFooter config={config} />
    </>
  );
}

export function GuideSection({ section }: { section: PageSection }) {
  const paragraphs = (section.body ?? "").split(/\n\n+/).filter((p) => p.trim().length > 0);
  const anchors = section.anchors ?? [];
  return (
    <section key={section.id} id={section.id} className="block">
      {anchors.filter((a) => a !== "steps").map((a) => (
        <span key={a} id={a} className="anchor" aria-hidden="true" />
      ))}
      <h2>{section.title}</h2>
      {paragraphs.map((p, i) => (
        <RichText key={i} className="prose" text={p} />
      ))}
      {section.steps && section.steps.length > 0 ? (
        <ol className="steps" id={anchors.includes("steps") ? "steps" : undefined}>
          {section.steps.map((step) => (
            <li key={step.title}>
              <h3>{step.title}</h3>
              {step.body.split(/\n\n+/).map((para, i) => (
                <RichText key={i} text={para} />
              ))}
            </li>
          ))}
        </ol>
      ) : null}
      {section.items && section.items.length > 0 ? (
        <div className="item-grid">
          {section.items.map((item) => (
            <article key={item.title}>
              <h3>{item.title}</h3>
              <RichText text={item.body} />
            </article>
          ))}
        </div>
      ) : null}
    </section>
  );
}
