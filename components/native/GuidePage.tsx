import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import { uiStringsFor } from "../../lib/ui-strings";
import { PageFaq, PageSections, PageToc } from "./page-blocks";
import { RichText } from "./rich-text";

/** A guide page: the moves as plain numbered steps at text size, one framed
 *  photograph at the align step (the plan's section-media), the FAQ, and the
 *  last word back on the tool with a filled button. Reading measure 66ch. */
export function GuidePage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const sections = content.sections ?? [];
  const alignIndex = sections.findIndex((section) => section.id === "align");
  const before = alignIndex === -1 ? sections : sections.slice(0, alignIndex + 1);
  const after = alignIndex === -1
    ? []
    : sections.slice(alignIndex + 1).filter((section) => section.id !== "try-it");
  const tryIt = sections.find((section) => section.id === "try-it");
  return (
    <>
      <SkipLink t={t} />
      <SiteHeader config={config} currentPath={route.path} />
      <main id="content">
        <article className="page guide">
          <header className="page-head">
            <h1>{content.h1}</h1>
            {content.heroText ? <RichText className="lede" text={content.heroText} /> : null}
            {content.updatedAt ? (
              <p className="page-updated">Updated <time dateTime={content.updatedAt}>{content.updatedAt}</time>.</p>
            ) : null}
          </header>
          <PageToc content={content} />
          <PageSections sections={before} />
          <figure className="page-figure">
            <img src="/images/hands-faders.png" alt={t.guideFigureAlt} width={940} height={650} loading="lazy" />
            <figcaption>{t.guideFigureCaption}</figcaption>
          </figure>
          <PageSections sections={after} />
          <PageFaq faq={content.faq} title={content.faqTitle} />
          {tryIt ? (
            <section id="try-it" className="page-section page-try">
              <h2>{tryIt.title}</h2>
              {tryIt.body ? <RichText className="prose" text={tryIt.body} /> : null}
              <p className="page-cta"><a className="btn" href="/mix-two-songs-together/">{t.guideTryCta}</a></p>
            </section>
          ) : null}
        </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
