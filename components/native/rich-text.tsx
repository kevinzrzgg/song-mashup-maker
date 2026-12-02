import { Fragment, type ReactNode } from "react";

const LINK = /\[([^\]]+)\]\(([^)]+)\)/g;

function nodes(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  let last = 0;
  let key = 0;
  const pattern = new RegExp(LINK.source, "g");
  let match: RegExpExecArray | null;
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

/** Approved copy. A sentence that carries a link keeps its shape: the link renders inline inside the one paragraph, never as its own block. */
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
  LINK.lastIndex = 0;
  if (!LINK.test(trimmed)) return <p className={className}>{text}</p>;
  LINK.lastIndex = 0;
  return (
    <div className={className ? `${className} copy` : "copy"}>
      <p>{nodes(trimmed)}</p>
    </div>
  );
}
