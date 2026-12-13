import type { NativeRouteProps } from "./registry";
import { uiStringsFor } from "../../lib/ui-strings";
import { Faq, type FaqEntry } from "../Layout";
import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import { PreviewMix } from "./PreviewMix";
import { RichText } from "./rich-text";

/** The home: the tool is the first screen — only the h1 sits above it, the
 *  intro line sits right under it, then the content's sections in order, the
 *  FAQ, and one quiet action back to the tool. No folds: every section is open. */
export function HomePage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const handBack = content.ctas?.[0];
  return (
    <>
      <SkipLink t={t} />
      <SiteHeader config={config} currentPath={route.path} />
      <main id="content" className="wrap hero">
        <h1>{content.h1}</h1>
        <section id="tool">
          <div id="mix-tool">
            <PreviewMix t={t} paid={false} />
          </div>
        </section>
        <RichText className="lede" text={content.heroText} />
        <div className="below">
          {(content.sections ?? []).filter((section) => section.id !== "tool").map((section) => (
            <section key={section.id} id={section.id} className="block">
              <h2>{section.title}</h2>
              {section.body ? <RichText text={section.body} className="prose" /> : null}
              {section.steps ? (
                <ol className="steps">
                  {section.steps.map((step) => (
                    <li key={step.title}>
                      <h3>{step.title}</h3>
                      <RichText text={step.body} />
                    </li>
                  ))}
                </ol>
              ) : null}
              {section.items ? (
                <div className="item-grid">
                  {section.items.map((item) => (
                    <article key={item.title}>
                      <h3>{item.title}</h3>
                      <RichText text={item.body} />
                    </article>
                  ))}
                </div>
              ) : null}
              {section.image ? (
                <figure>
                  <img src={section.image.src} alt={section.image.alt} />
                  {section.image.caption ? <figcaption>{section.image.caption}</figcaption> : null}
                </figure>
              ) : null}
            </section>
          ))}
          {content.faq && content.faq.length > 0 ? (
            <section className="block" id="faq">
              <h2>{content.faqTitle ?? "Questions"}</h2>
              <Faq items={content.faq.map((item): FaqEntry => ({ question: item.question, answer: item.answer }))} />
            </section>
          ) : null}
          {handBack ? (
            <p className="hand-back">
              <a href="#tool">{handBack.label}</a>
            </p>
          ) : null}
        </div>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
