import type { ReactNode } from "react";
import type { PageContent, PageSection } from "../../lib/content";
import { RichText } from "./rich-text";

// Re-exported for pages that render content copy directly (AccountPage,
// RefundPage) without pulling in ./rich-text themselves.
export { RichText };

export function PageSections({ sections }: { sections: PageSection[] }) {
  return (
    <>
      {sections.map((section) => (
        <section key={section.id} id={section.id} className="page-section">
          <h2>{section.title}</h2>
          {section.body
            ? (section.body ?? "").split(/\n\n+/).filter((para) => para.trim().length > 0).map((para, i) => (
                <RichText key={i} className="prose" text={para} />
              ))
            : null}
          {section.steps && section.steps.length > 0 ? (
            <ol className="steps">
              {section.steps.map((step) => (
                <li key={step.title}>
                  <strong>{step.title}</strong>
                  {step.body.split(/\n\n+/).map((para, i) => (
                    <RichText key={i} text={para} />
                  ))}
                </li>
              ))}
            </ol>
          ) : null}
          {section.items && section.items.length > 0 ? (
            <ul className="facts">
              {section.items.map((item) => (
                <li key={item.title}>
                  <strong>{item.title}</strong>
                  <RichText text={item.body} />
                </li>
              ))}
            </ul>
          ) : null}
          {section.table ? <DataTable table={section.table} /> : null}
        </section>
      ))}
    </>
  );
}

export function DataTable({ table }: { table: NonNullable<PageSection["table"]> }) {
  return (
    <div className="table-wrap">
      <table>
        {table.caption ? <caption>{table.caption}</caption> : null}
        <thead>
          <tr>
            {table.columns.map((column) => (
              <th key={column} scope="col">{column}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row) => (
            <tr key={row.cells[0]}>
              {row.cells.map((cell, index) => (
                <td key={`${row.cells[0]}-${index}`}><RichText text={cell} /></td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {table.lastCheckedAt ? (
        <p className="checked">
          <time dateTime={table.lastCheckedAt}>{table.lastCheckedAt}</time>
        </p>
      ) : null}
    </div>
  );
}

export function PageFaq({ faq, title }: { faq: PageContent["faq"]; title?: string }) {
  if (!faq || faq.length === 0) return null;
  return (
    <section className="page-section faq" id="faq">
      {title ? <h2>{title}</h2> : null}
      {faq.map((item) => (
        <details key={item.question}>
          <summary>{item.question}</summary>
          <RichText text={item.answer} />
        </details>
      ))}
    </section>
  );
}

/** A long guide's "On this page" index: one link per rendered section (plus the
 *  FAQ when the page has one), so the page's own headings are reachable by
 *  click and not only by scroll. The same rule as components/PageIndex.tsx,
 *  which serves the Layout-based reading pages. */
export function PageToc({ content }: { content: PageContent }) {
  const entries = [
    ...content.sections.map((section) => ({ id: section.id, title: section.title })),
    ...(content.faq && content.faq.length > 0 ? [{ id: "faq", title: content.faqTitle ?? "FAQ" }] : []),
  ];
  if (entries.length < 4) return null;
  return (
    <nav className="page-toc" aria-label="On this page">
      <p className="page-toc-label">On this page</p>
      <ol>
        {entries.map((entry) => (
          <li key={entry.id}><a href={`#${entry.id}`}>{entry.title}</a></li>
        ))}
      </ol>
    </nav>
  );
}

export function PageShell({
  content,
  children,
  layout,
}: {
  content: PageContent;
  children?: ReactNode;
  layout?: "guide";
}) {
  return (
    <article className={layout === "guide" ? "page guide" : "page"}>
      <header className="page-head">
        <h1>{content.h1}</h1>
        {content.heroText ? <RichText className="lede" text={content.heroText} /> : null}
        {content.updatedAt ? (
          <p className="page-updated">Updated <time dateTime={content.updatedAt}>{content.updatedAt}</time>.</p>
        ) : null}
        {content.ctas && content.ctas.length > 0 ? (
          <p className="page-cta">
            {content.ctas.map((cta) => (
              <a key={cta.href} className="btn" href={cta.href}>{cta.label}</a>
            ))}
          </p>
        ) : null}
      </header>
      {layout === "guide" ? <PageToc content={content} /> : null}
      {children}
      <PageSections sections={content.sections} />
      <PageFaq faq={content.faq} title={content.faqTitle} />
    </article>
  );
}
