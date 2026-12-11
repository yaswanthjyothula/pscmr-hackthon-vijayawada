import type { ElementType } from "react";

type Props = { lines: string[]; as?: ElementType; className?: string; lineClassName?: string };

/** Text split into masked lines; animate the inner spans (yPercent 110 -> 0) to reveal from below. */
export function SplitText({ lines, as: Tag = "p", className = "", lineClassName = "" }: Props) {
  return (
    <Tag className={className} aria-label={lines.join(" ")}>
      {lines.map((l, i) => (
        <span key={i} className="line-mask" aria-hidden="true">
          <span className={`reveal-line ${lineClassName}`}>{l}</span>
        </span>
      ))}
    </Tag>
  );
}
