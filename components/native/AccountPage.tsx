"use client";

import { useEffect, useState } from "react";
import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import { uiStringsFor } from "../../lib/ui-strings";
import { PageSections } from "./page-blocks";
import { RichText } from "./rich-text";

type Mashup = { id: string; title: string; createdAt: string };

export function AccountPage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const [mashups, setMashups] = useState<Mashup[] | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void fetch("/api/mashups")
      .then(async (response) => {
        if (cancelled) return;
        if (response.status === 401) {
          setSignedIn(false);
          setMashups([]);
          return;
        }
        const body = await response.json() as { mashups?: Mashup[] };
        setSignedIn(true);
        setMashups(body.mashups ?? []);
      })
      .catch(() => {
        if (!cancelled) setMashups([]);
      });
    return () => { cancelled = true; };
  }, []);
  return (
    <>
      <SkipLink t={t} />
      <SiteHeader config={config} currentPath={route.path} />
      <main id="content">
        <article className="page">
          <header className="page-head">
            <h1>{content.h1}</h1>
            {content.heroText ? <RichText className="lede" text={content.heroText} /> : null}
          </header>
          <p className="soon">{t.accountSoon}</p>
          {signedIn && mashups && mashups.length > 0 ? (
            <ul className="mashup-list">
              {mashups.map((item) => (
                <li key={item.id}>
                  <strong>{item.title}</strong>
                  <time dateTime={item.createdAt}>{item.createdAt.slice(0, 10)}</time>
                </li>
              ))}
            </ul>
          ) : null}
          <PageSections sections={content.sections} />
        </article>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
