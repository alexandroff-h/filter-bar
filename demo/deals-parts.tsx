// Parts the table (./deals-table.tsx) and the cards (./deals-cards.tsx) share,
// so switching view never changes how the count, the empty state or the
// workspace footer look or behave. Everything reads the theme's variables.

import { Check, Link2 } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The desktop window: a fixed height, the rows or cards scrolling inside
 * it. The same query as the `windowed` variant in app/globals.css.
 */
const WINDOWED_QUERY = "(min-width: 1024px) and (pointer: fine)";

const subscribeWindowed = (listener: () => void) => {
  const list = window.matchMedia(WINDOWED_QUERY);
  list.addEventListener("change", listener);
  return () => list.removeEventListener("change", listener);
};

/**
 * Whether the demo is in its desktop window. Outside it (phones, tablets)
 * the window grows with its rows and the page scrolls, so the table stops
 * at the first rows with "Show all", as the cards always do: the docs stay
 * a short scroll away.
 */
export function useWindowed(): boolean {
  return useSyncExternalStore(subscribeWindowed, () => window.matchMedia(WINDOWED_QUERY).matches, () => false);
}

/**
 * The theme's secondary button ("Remove last filter", "Show all"): the bar's
 * control height and the theme's radius, fill and edge, with a 44px hit
 * area on touch screens. Pressing it squeezes it a little.
 */
export const demoButton = cn(
  "relative h-(--demo-button-height) shrink-0 rounded-(--demo-button-radius) bg-(--demo-button-fill) px-3 font-[450] whitespace-nowrap text-foreground shadow-(--demo-button-shadow) outline-none",
  "transition-transform duration-150 ease-[cubic-bezier(.23,1,.32,1)] active:scale-[.97] focus-visible:shadow-[0_0_0_2px_var(--ring)]",
  "pointer-coarse:before:absolute pointer-coarse:before:inset-x-0 pointer-coarse:before:-inset-y-[max(0px,calc((44px-var(--demo-button-height))/2))] pointer-coarse:before:content-['']",
);

/** A quiet text button beside a secondary one ("Clear all"). Same size and hit area. */
export const demoGhostButton = cn(
  "relative h-(--demo-button-height) shrink-0 rounded-(--demo-button-radius) px-3 whitespace-nowrap text-muted-foreground outline-none",
  "transition-colors duration-150 ease-[cubic-bezier(.23,1,.32,1)] hover:bg-foreground/[0.05] hover:text-foreground focus-visible:shadow-[0_0_0_2px_var(--ring)]",
  "pointer-coarse:before:absolute pointer-coarse:before:inset-x-0 pointer-coarse:before:-inset-y-[max(0px,calc((44px-var(--demo-button-height))/2))] pointer-coarse:before:content-['']",
);

/** "Show all N deals" under the first rows or cards. Full width on phones. */
export function ShowAll({ total, onClick, className }: { total: number; onClick: () => void; className?: string }) {
  return (
    <div className={cn("mt-4 flex justify-center", className)}>
      <button type="button" onClick={onClick} className={cn(demoButton, "max-sm:h-11 max-sm:w-full")}>
        Show all {total} deals
      </button>
    </div>
  );
}

/**
 * The link to the view on screen: the filters as they are in the address
 * bar, and "Copy link", which copies the whole address. One line that
 * shortens rather than wraps, so filtering never moves the rows; the whole
 * query is on hover. Nothing while there are no filters.
 */
export function ViewLink({ query }: { query: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const settle = (next: "copied" | "failed") => {
    clearTimeout(timer.current);
    setState(next);
    timer.current = setTimeout(() => setState("idle"), 2000);
  };
  const copy = () => {
    // The tick shows on the click, before the clipboard answers.
    settle("copied");
    try {
      navigator.clipboard.writeText(window.location.href).catch(() => settle("failed"));
    } catch {
      settle("failed");
    }
  };
  return (
    <div data-slot="deals-link" className="flex min-w-0 items-center gap-1">
      {query ? (
        <>
          <p title={query} className="min-w-0 truncate font-mono text-[12px] leading-4 text-muted-foreground">
            <span className="sr-only">Link to this view: </span>
            {query}
          </p>
          <button
            type="button"
            onClick={copy}
            className={cn(
              "relative inline-flex h-6 shrink-0 items-center gap-1 rounded-[calc(var(--demo-button-radius)*0.75)] px-1.5 text-muted-foreground outline-none",
              "transition-colors duration-150 ease-[cubic-bezier(.23,1,.32,1)] hover:bg-foreground/[0.05] hover:text-foreground focus-visible:shadow-[0_0_0_2px_var(--ring)]",
              "[&_svg]:size-3.5 [&_svg]:shrink-0",
              "pointer-coarse:before:absolute pointer-coarse:before:inset-x-0 pointer-coarse:before:-inset-y-2.5 pointer-coarse:before:content-['']",
            )}
          >
            {state === "copied" ? <Check aria-hidden /> : <Link2 aria-hidden />}
            {state === "failed" ? "Copy failed" : "Copy link"}
          </button>
          <span className="sr-only" aria-live="polite">
            {state === "copied" ? "Copied" : state === "failed" ? "Copy failed" : ""}
          </span>
        </>
      ) : null}
    </div>
  );
}

/** How many deals match. Tests and screen readers read it; it's announced as it changes. */
export function ResultCount({ count, className }: { count: number; className?: string }) {
  return (
    <p className={cn("text-muted-foreground tabular-nums", className)} aria-live="polite" data-testid="result-count">
      {count} {count === 1 ? "deal" : "deals"}
    </p>
  );
}

/** Above a framed view: the count, and the view's link at the other end of the line. */
export function CountLine({ count, children }: { count: number; children: ReactNode }) {
  return (
    <div data-slot="deals-count" className="mb-2 flex min-w-0 items-baseline justify-between gap-6">
      <ResultCount count={count} className="shrink-0" />
      {children}
    </div>
  );
}

/** Nothing matches: say so, and offer the two ways back. Both go through the bar, so they're undoable. */
export function EmptyState({ onRemoveLast, onClearAll }: { onRemoveLast: () => void; onClearAll: () => void }) {
  return (
    <div className="flex flex-col items-center gap-1 px-6 py-14 text-center" data-testid="empty-state">
      <p className="font-[450] text-foreground">No deals match these filters</p>
      <p className="text-muted-foreground">Remove the last one or start over.</p>
      {/* On the narrowest phones the two don't fit side by side: Clear all goes under, far enough apart that
          their 44px touch areas don't meet. */}
      <div className="mt-3 flex flex-wrap justify-center gap-x-2 gap-y-4">
        <button type="button" onClick={onRemoveLast} className={demoButton}>
          Remove last filter
        </button>
        <button type="button" onClick={onClearAll} className={demoGhostButton}>
          Clear all
        </button>
      </div>
    </div>
  );
}

/**
 * The workspace card's status bar (bar style "toolbar"): the count, and the
 * view's link at the other end. In the desktop window it closes the card under the
 * rows; on a phone it stays at the bottom of the screen while the page
 * scrolls, until the card ends.
 */
export function DealsFooter({ count, children }: { count: number; children: ReactNode }) {
  return (
    <div
      data-slot="deals-footer"
      className="sticky bottom-0 z-10 flex min-h-10 shrink-0 items-center justify-between gap-6 rounded-b-(--demo-card-radius) bg-card px-3 py-2 shadow-[inset_0_var(--demo-line-width)_0_var(--demo-line)]"
    >
      <ResultCount count={count} className="shrink-0" />
      {children}
    </div>
  );
}
