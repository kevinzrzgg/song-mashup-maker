import type { NativeRouteProps } from "./registry";
import { uiStringsFor } from "../../lib/ui-strings";
import { Faq, type FaqEntry } from "../Layout";
import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import { PreviewMix } from "./PreviewMix";
import { RichText } from "./rich-text";
import { DataTable } from "./page-blocks";

const TITLE_LINK = /^\[([^\]]+)\]\(([^)]+)\)$/;

export function HomePage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  return (
    <>
      <SkipLink t={t} />
      <SiteHeader config={config} currentPath={route.path} />
      <main id="content" className="wrap hero">
        <h1><a href="#tool">{content.h1}</a></h1>
        <section id="tool">
          <div id="mix-tool">
            <PreviewMix t={t} paid={false} />
          </div>
        </section>
        <RichText className="lede" text={content.heroText} />
        <a
          className="btn btn-primary free-try-cta"
          href="/api/pay/checkout?plan=maker"
          target="_self"
          data-shipsite-checkout
          data-shipsite-cta
          data-shipsite-moment="free_try_note"
          data-shipsite-offer="maker"
          data-product="maker"
        >{t.resultOfferCta}</a>
        <p className="fresh"><time dateTime="2026-11-28">Updated 28 November 2026</time></p>
        <div className="below">
          {(content.sections ?? []).filter((section) => section.id !== "hand-back" && section.id !== "tool").map((section) => {
            const depth = section.id !== "worked-pair" && section.id !== "learn-more";
            const body = (
              <>
                {section.body ? <RichText text={section.body} className="prose" /> : null}
                {section.table ? <DataTable table={section.table} /> : null}
                {section.steps ? (
                  <ol className="steps">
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
              </>
            );
            return (
              <section key={section.id} id={section.id} className="block">
                {depth ? (
                  <details className="home-fold" open={section.table ? true : undefined}>
                    <summary><h2>{(() => { const m = section.title.match(TITLE_LINK); return m ? <a href={m[2]}>{m[1]}</a> : section.title; })()}</h2></summary>
                    {body}
                  </details>
                ) : (
                  <>
                    <h2>{section.title}</h2>
                    {body}
                  </>
                )}
              </section>
            );
          })}
          {content.faq && content.faq.length > 0 ? (
            <section className="block" id="faq">
              <h2>Questions</h2>
              <Faq items={content.faq.map((item): FaqEntry => ({ question: item.question, answer: item.answer }))} />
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
