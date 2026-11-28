import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader } from "../site/SiteChrome";
import { RichText } from "./rich-text";

/** Shared reader for legal and other pages that have no drawn composition.
 *  Pricing, about, contact, account and checkout get their own files later. */
export function InnerPage({ route, content, config }: NativeRouteProps) {
  return (
    <>
      <SiteHeader config={config} currentPath={route.path} />
      <main id="content" className="wrap prose">
        <h1>{content.h1}</h1>
        <p className="lede">{content.heroText}</p>
        {content.sections.map((section) => (
          <section key={section.id} id={section.id}>
            <h2>{section.title}</h2>
            <RichText text={section.body} />
            {section.items?.map((item) => (
              <div key={item.title}>
                <h3>{item.title}</h3>
                <RichText text={item.body} />
              </div>
            ))}
            {section.steps?.map((step) => (
              <div key={step.title}>
                <h3>{step.title}</h3>
                <RichText text={step.body} />
              </div>
            ))}
          </section>
        ))}
        {content.faq?.length ? (
          <section>
            <h2>Questions</h2>
            {content.faq.map((item) => (
              <div key={item.question}>
                <h3>{item.question}</h3>
                <RichText text={item.answer} />
              </div>
            ))}
          </section>
        ) : null}
      </main>
      <SiteFooter config={config} />
    </>
  );
}
