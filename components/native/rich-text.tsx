import { Fragment, type ReactNode } from "react";

const LINK = /\[([^\]]+)\]\(([^)]+)\)/g;

function nodes(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  const pattern = new RegExp(LINK.source, "g");
  while ((match = pattern.exec(text))) {
    if (match.index > last) parts.push(<Fragment key={key++}>{text.slice(last, match.index)}</Fragment>);
    const href = match[2];
    const external = href.startsWith("http");
    parts.push(
      <a key={key++} href={href} {...(external ? { target: "_blank", rel: "noreferrer" } : {})}>
        {match[1]}
      </a>,
    );
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push(<Fragment key={key++}>{text.slice(last)}</Fragment>);
  return parts;
}

/**
 * Approved copy, rendered as one paragraph with its links inline, so the
 * sentence reads as written (a period after a link stays beside the link).
 */
export function RichText({ text, className }: { text: string; className?: string }) {
  const trimmed = text.trim();
  const only = trimmed.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
  if (only) {
    const external = only[2].startsWith("http");
    return (
      <p className={className}>
        <a href={only[2]} {...(external ? { target: "_blank", rel: "noreferrer" } : {})}>{only[1]}</a>
      </p>
    );
  }
  return <p className={className}>{nodes(text)}</p>;
}
