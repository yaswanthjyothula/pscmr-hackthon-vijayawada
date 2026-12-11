import { APP_URL } from "../styles/tokens";
import { MagneticButton } from "./MagneticButton";

const LINKS = [["Problem", "#problem"], ["How it works", "#how"], ["Agents", "#agents"], ["Impact", "#impact"], ["Team", "#team"]];

export function Logo({ className = "" }: { className?: string }) {
  return <span className={`display text-[22px] font-semibold tracking-tight ${className}`}>OpenCh<span className="text-orange">AI</span>n</span>;
}

/** Sticky glass navigation. */
export function Nav() {
  return (
    <header className="fixed inset-x-0 top-0 z-50 px-3 pt-3 md:px-6 md:pt-5">
      <nav aria-label="Main" className="glass glass-light mx-auto flex max-w-[1320px] items-center justify-between gap-6 py-2.5 pl-5 pr-2.5">
        <a href="#top" aria-label="OpenChAIn home" className="text-ink"><Logo /></a>
        <ul className="hidden items-center gap-8 text-[14px] font-medium text-ink lg:flex">
          {LINKS.map(([l, h]) => <li key={h}><a href={h} className="transition-colors hover:text-orange-dark">{l}</a></li>)}
        </ul>
        <MagneticButton href={APP_URL} variant="ink" className="!min-h-[44px] !px-5 text-[14px]">Request demo</MagneticButton>
      </nav>
    </header>
  );
}
