import type { NativeRouteProps } from "./registry";
import { uiStringsFor } from "../../lib/ui-strings";
import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import { PreviewMix } from "./PreviewMix";
import { RichText } from "./rich-text";

export function HomePage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  return (
    <>
      <SkipLink t={t} />
      <SiteHeader config={config} currentPath={route.path} />
      <main id="content" className="wrap hero">
        <h1>{content.h1}</h1>
        <RichText className="lede" text={content.heroText} />
        <div id="mix-tool">
          <PreviewMix t={t} paid={false} />
        </div>
        <p className="fresh"><time dateTime="2026-11-28">Updated 28 November 2026</time></p>
        <div className="below">
          {(content.sections ?? []).filter((section) => section.id !== "hand-back").map((section) => (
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
              <h2>Questions</h2>
              <div className="faq">
                {content.faq.map((entry) => (
                  <details key={entry.question}>
                    <summary>{entry.question}</summary>
                    <RichText text={entry.answer} />
                  </details>
                ))}
              </div>
            </section>
          ) : null}
          {(() => {
            const handBack = (content.sections ?? []).find((section) => section.id === "hand-back");
            if (!handBack) return null;
            return (
              <section className="block" id={handBack.id}>
                <h2>{handBack.title}</h2>
                <RichText className="prose hand-back" text={handBack.body} />
              </section>
            );
          })()}
        </div>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
