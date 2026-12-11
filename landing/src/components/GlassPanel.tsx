import type { HTMLAttributes } from "react";

type Props = HTMLAttributes<HTMLDivElement> & { tone?: "clear" | "light" | "dark"; as?: "div" | "section" | "article" | "aside" };

/** Frosted glass surface. tone "dark" adds an ink scrim so white text passes AA over the bright sky. */
export function GlassPanel({ tone = "clear", as: Tag = "div", className = "", ...rest }: Props) {
  const t = tone === "dark" ? "glass-dark text-white" : tone === "light" ? "glass-light" : "";
  return <Tag className={`glass ${t} ${className}`} {...rest} />;
}
