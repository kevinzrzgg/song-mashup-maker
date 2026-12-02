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
  const pieces = text.split(/(\[[^\]]+\]\([^)]+\))/g).filter((piece) => piece.length > 0);
  const hasLink = pieces.some((piece) => piece.startsWith("[") && LINK.test(piece));
  LINK.lastIndex = 0;
  if (!hasLink) return <p className={className}>{text}</p>;
  return (
    <div className={className ? `${className} copy` : "copy"}>
      {pieces.map((piece, index) => {
        if (piece.startsWith("[") && /^\[[^\]]+\]\([^)]+\)$/.test(piece)) {
          return <p key={index} className="copy-link">{nodes(piece)}</p>;
        }
        const bit = piece.trim();
        if (!bit) return null;
        return <p key={index}>{piece}</p>;
      })}
    </div>
  );
}
