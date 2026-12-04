"use client";

import { useState } from "react";
import { uiStringsFor } from "../../lib/ui-strings";

/** The site's public mailbox, shown in full, as a mailto link that can also be copied. */
export const SITE_EMAIL = "hello@song-mashup-maker.com";

export function ContactEmail({ language, className = "" }: { language?: string; className?: string }) {
  const t = uiStringsFor(language ?? "en");
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(SITE_EMAIL);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      /* the address stays readable and selectable */
    }
  }
  return (
    <p className={`contact-email ${className}`.trim()}>
      <a className="contact-email-link" href={`mailto:${SITE_EMAIL}`}>{SITE_EMAIL}</a>
      <button type="button" className="contact-email-copy" onClick={copy}>
        {copied ? t.emailCopied : t.emailCopy}
      </button>
      <span className="visually-hidden" role="status" aria-live="polite">{copied ? t.emailCopied : ""}</span>
    </p>
  );
}
