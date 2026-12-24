import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import { uiStringsFor } from "../../lib/ui-strings";
import { PageFaq, RichText } from "./page-blocks";

export function RefundPage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  return (
    <>
      <SkipLink t={t} />
      <SiteHeader config={config} currentPath={route.path} />
      <main id="content">
        <article className="page">
          <header className="page-head">
            <h1>{content.h1}</h1>
            {content.heroText ? <RichText className="lede" text={content.heroText} /> : null}
            {content.ctas && content.ctas.length > 0 ? (
              <p className="page-cta">
                {content.ctas.map((cta) => (
                  <a key={cta.href} className="btn" href={cta.href}>{cta.label}</a>
                ))}
              </p>
            ) : null}
          </header>
          {content.sections.map((section) => (
            <section key={section.id} id={section.id} className="page-section">
              <h2>{section.title}</h2>
              {section.body
                ? (section.body ?? "").split(/\n\n+/).filter((para) => para.trim().length > 0).map((para, i) => (
                    <RichText key={i} className="prose" text={para} />
                  ))
                : null}
              {section.image ? (
                <figure className="page-figure">
                  <img src={section.image.src} alt={section.image.alt} width={960} height={640} loading="lazy" />
                  <figcaption>
                    {section.image.credit}
                    {section.image.sourceUrl ? (
                      <>
                        {" · "}
                        <a href={section.image.sourceUrl} rel="noopener">source</a>
                      </>
                    ) : null}
                  </figcaption>
                </figure>
              ) : null}
            </section>
          ))}
          <PageFaq faq={content.faq} title={content.faqTitle} />
        </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
