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
        {content.hero ? (
          <figure className="hero-strip">
            <img src={content.hero.src} alt={content.hero.alt} />
          </figure>
        ) : null}
        <PreviewMix t={t} paid={false} />
        <p className="fresh"><time dateTime="2026-11-28">Updated 28 November 2026</time></p>
        <div className="below">
          {(content.sections ?? []).map((section) => {
            const figure = section.image ? (
              <figure className={section.imagePlacement === "beside" ? "media-side" : undefined}>
                <img src={section.image.src} alt={section.image.alt} loading="lazy" />
                {section.image.caption || section.image.credit ? (
                  <figcaption>
                    {section.image.caption ? <>{section.image.caption}{" "}</> : null}
                    {section.image.credit ? (
                      section.image.sourceUrl ? (
                        <a href={section.image.sourceUrl} target="_blank" rel="noreferrer">
                          {section.image.credit}
                        </a>
                      ) : (
                        section.image.credit
                      )
                    ) : null}
                  </figcaption>
                ) : null}
              </figure>
            ) : null;
            const copy = (
              <>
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
              </>
            );
            return (
              <section key={section.id} id={section.id} className="block">
                <h2>{section.title}</h2>
                {figure && section.imagePlacement === "beside" ? (
                  <div className="media-split">
                    <div className="media-copy">{copy}</div>
                    {figure}
                  </div>
                ) : (
                  <>
                    {copy}
                    {figure}
                  </>
                )}
              </section>
            );
          })}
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
        </div>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
