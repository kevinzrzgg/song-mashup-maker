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

/** Approved copy. A paragraph that is only a link becomes a link, not a link inside a p. */
export function RichText({ text, className }: { text: string; className?: string }) {
  const trimmed = text.trim();
  const only = trimmed.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
  if (only) {
    const external = only[2].startsWith("http");
    return (
      <p className={className}>
        <span>{only[1]} </span>
        <a href={only[2]} {...(external ? { target: "_blank", rel: "noreferrer" } : {})}>{only[1]}</a>
      </p>
    );
  }
  // A run of lines starting "- " is a scanned list; the other lines stay paragraphs.
  const lines = trimmed.split(/\n/).map((line) => line.trim()).filter((line) => line.length > 0);
  if (lines.some((line) => line.startsWith("- "))) {
    const out: ReactNode[] = [];
    let list: string[] | null = null;
    let key = 0;
    const flush = () => {
      if (list && list.length > 0) {
        out.push(
          <ul key={key++} className={className}>
            {list.map((item, i) => (
              <li key={i}>{nodes(item)}</li>
            ))}
          </ul>,
        );
      }
      list = null;
    };
    for (const line of lines) {
      if (line.startsWith("- ")) {
        if (!list) list = [];
        list.push(line.slice(2));
      } else {
        flush();
        out.push(<p key={key++} className={className}>{nodes(line)}</p>);
      }
    }
    flush();
    return <>{out}</>;
  }
  const pieces = text.split(/(\[[^\]]+\]\([^)]+\))/g).filter((piece) => piece.length > 0);
  const hasLink = pieces.some((piece) => piece.startsWith("[") && LINK.test(piece));
  LINK.lastIndex = 0;
  if (!hasLink) return <p className={className}>{text}</p>;
  // A link mid-sentence stays inside its paragraph: one <p>, the link inline.
  if (pieces.length > 1 || !/^\[[^\]]+\]\([^)]+\)$/.test(pieces[0])) {
    return <p className={className}>{nodes(text)}</p>;
  }
  return <p className={className ? `${className} copy-link` : "copy-link"}>{nodes(pieces[0])}</p>;
}
