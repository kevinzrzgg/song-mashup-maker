"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import type { NativeRouteProps } from "./registry";
import { SiteFooter, SiteHeader, SkipLink } from "../site/SiteChrome";
import { uiStringsFor } from "../../lib/ui-strings";
import { PageSections } from "./page-blocks";
import { RichText } from "./rich-text";
import { ContactEmail } from "../site/ContactEmail";

export function ContactPage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor(config.language);
  const [status, setStatus] = useState("");
  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setStatus(t.contactSending);
    try {
      const response = await fetch("/api/_site/contact", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: String(data.get("email") || ""), message: String(data.get("message") || "") }),
      });
      setStatus(response.ok ? t.contactSent : t.contactFailed);
      if (response.ok) form.reset();
    } catch {
      setStatus(t.contactFailed);
    }
  }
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
          <div className="contact-direct"><span className="contact-direct-label">{t.contactEmailHint}</span><ContactEmail language={config.language} /></div>
          <form className="contact-form" data-shipsite-contact onSubmit={onSubmit}>
            <label>
              {t.contactEmail}
              <input type="email" name="email" required autoComplete="email" />
            </label>
            <label>
              {t.contactMessage}
              <textarea name="message" required rows={6} />
            </label>
            <button type="submit" className="btn">{t.contactSend}</button>
            <p data-shipsite-status role="status" aria-live="polite">{status}</p>
          </form>
          <PageSections sections={content.sections} />
        </article>
        <section className="page page-closing">
          <p>{t.contactClosing}</p>
          <p className="hand-back"><a href="/mix-two-songs-together/">{t.contactClosingLink}</a></p>
        </section>
      </main>
      <SiteFooter config={config} />
    </>
  );
}
