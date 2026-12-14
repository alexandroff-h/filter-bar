// Harry's "blueprint" lines: the content column is framed by full-height
// rails, sections are split by rules that run the full width of the window
// (dashed outside the rails, solid inside), and a small dark tick marks
// each place a rule crosses a rail. The hero sits on a faint dotted grid.
//
// On phones the column is the full width, so there are no rails: rules are
// plain solid lines and the ticks go.

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { FlickerGrid } from "./flicker-grid";

/** The column every part of the page sits in, rails included. */
export const COLUMN = "mx-auto w-full md:w-[min(1200px,100%-48px)]";
/** The space between a rail and the content, matched by every section. */
export const GUTTER = "px-5 md:px-8 lg:px-10";

/** The framed column: rails on both sides, full height. */
export function Rails({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn(COLUMN, "relative md:shadow-[-1px_0_0_var(--site-rail),1px_0_0_var(--site-rail)]", className)}>{children}</div>
  );
}

// Dashes start at the rail and run outward on both sides.
const dashes = (direction: "left" | "right") => `repeating-linear-gradient(to ${direction}, var(--site-rail) 0 2px, transparent 2px 4px)`;

/**
 * A section rule. Render it inside <Rails>: the solid part spans the column,
 * dashes run on to the window's edges, and ticks sit on the rails.
 */
export function Rule({ className }: { className?: string }) {
  return (
    <div aria-hidden data-slot="site-rule" className={cn("relative h-px bg-site-rail", className)}>
      <span className="absolute top-0 right-[calc(100%+1px)] h-px w-screen max-md:hidden" style={{ backgroundImage: dashes("left") }} />
      <span className="absolute top-0 left-[calc(100%+1px)] h-px w-screen max-md:hidden" style={{ backgroundImage: dashes("right") }} />
      <span className="absolute top-0 -left-0.5 h-px w-[3px] bg-site-tick max-md:hidden" />
      <span className="absolute top-0 -right-0.5 h-px w-[3px] bg-site-tick max-md:hidden" />
    </div>
  );
}

/* ── The dotted grid ──────────────────────────────────────────────────── */

/**
 * The dotted grid, filling its positioned parent: the hero's (clear in the
 * middle, building up toward the edges) or, with fade off, the blue band's.
 * Drawn like alexandroff.design's; see flicker-grid.tsx.
 */
export function DotGrid({ className, fade = true }: { className?: string; /** The hero's fade. Off for the band. */ fade?: boolean }) {
  return <FlickerGrid variant={fade ? "hero" : "band"} className={className} />;
}
