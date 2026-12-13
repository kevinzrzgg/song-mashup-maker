import { Faq, type FaqEntry } from "../Layout";
import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import { uiStringsFor } from "../../lib/ui-strings";
import { PreviewMix } from "./PreviewMix";
import { RichText } from "./rich-text";
import type { NativeRouteProps } from "./registry";

// The home page carries the tool first (the comp: h1, then the working mixer,
// everything else below it), and the frozen sections in content order.
export function HomePage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const toolSection = content.sections.find((section) => section.id === "tool");
  const ctas = content.ctas ?? [];

  return (
    <>
      <SkipLink t={t} />
      <SiteHeader config={config} currentPath={route.path} />
      <main id="content" className="wrap hero">
        <h1>{content.h1}</h1>
        <section id="tool">
          <div id="mix-tool">
            <PreviewMix t={t} />
          </div>
          {toolSection ? (
            <div className="tool-note">
              <h2 className="sr">{toolSection.title}</h2>
              <p>{toolSection.body}</p>
            </div>
          ) : null}
        </section>
        <RichText className="lede" text={content.heroText} />
        <div className="below">
          {content.sections
            .filter((section) => section.id !== "tool")
            .map((section) => {
              const image = section.image;
              const body = (
                <>
                  {section.body ? <RichText text={section.body} className="prose" /> : null}
                  {section.items && image ? (
                    <ul className="facts">
                      {section.items.map((item) => (
                        <li key={item.title}>
                          <h3>{item.title}</h3>
                          <RichText text={item.body} />
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {section.items && !image ? (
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
                  {image ? (
                    <div className="split">
                      <div className="split-copy">{body}</div>
                      <figure className="media">
                        <img src={image.src} alt={image.alt} loading="lazy" />
                        {image.credit ? (
                          <figcaption>
                            {image.sourceUrl ? <a href={image.sourceUrl}>{image.credit}</a> : image.credit}
                          </figcaption>
                        ) : null}
                      </figure>
                    </div>
                  ) : (
                    body
                  )}
                </section>
              );
            })}
          {content.faq && content.faq.length > 0 ? (
            <section id="faq" className="block">
              <h2>{content.faqTitle ?? "Questions"}</h2>
              <Faq items={content.faq.map((item): FaqEntry => ({ question: item.question, answer: item.answer }))} />
            </section>
          ) : null}
          {ctas.length > 0 ? (
            <div className="page-ctas">
              {ctas.map((cta) => (
                <a
                  key={cta.label}
                  className={cta.primary ? "page-cta primary" : "page-cta"}
                  href={cta.href === "/" ? "#tool" : cta.href}
                >
                  {cta.label}
                </a>
              ))}
            </div>
          ) : null}
        </div>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
