"use client";

// After a theme switch that threw edits away (Theme 1, 2, 3 start a theme
// afresh; the presets list stays), one line offers them back: "Your Theme 1
// edits were cleared. Undo". It shows under the demo's toolbar and under the
// configurator's "Start from", goes after 10 seconds unless focus is on it,
// and any other change ends it. Undo puts focus on the theme switcher in
// the same [data-undo-scope], since the button itself goes.

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { dismissDiscarded, undoThemeSwitch, useDiscardedEdits } from "./config/store";
import { THEMES } from "./theme";

const SHOWN_FOR = 10_000;

/** Renders nothing unless there's something to undo. Not a live region: the place that holds it decides that. */
export function DiscardedNotice({ className }: { className?: string }) {
  const discarded = useDiscardedEdits();
  const box = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (!discarded) return;
    let timer: ReturnType<typeof setTimeout>;
    const arm = () => {
      timer = setTimeout(() => {
        // Never pull it from under the keyboard.
        if (box.current?.contains(document.activeElement)) arm();
        else dismissDiscarded();
      }, SHOWN_FOR);
    };
    arm();
    return () => clearTimeout(timer);
  }, [discarded]);

  if (!discarded) return null;
  const theme = THEMES.find((entry) => entry.id === discarded.base)!.label;
  return (
    <p ref={box} className={cn("m-0", className)}>
      Your {theme} edits were cleared.{" "}
      <button
        type="button"
        onClick={() => {
          const scope = box.current?.closest("[data-undo-scope]");
          undoThemeSwitch();
          requestAnimationFrame(() => scope?.querySelector<HTMLInputElement>('input[type="radio"]:checked')?.focus());
        }}
        className={cn(
          "relative rounded-[4px] font-medium text-site-link outline-none",
          "transition-colors duration-150 ease-[cubic-bezier(.23,1,.32,1)] [@media(hover:hover)_and_(pointer:fine)]:hover:text-site-heading",
          "focus-visible:shadow-[0_0_0_2px_var(--site-focus)]",
          "pointer-coarse:before:absolute pointer-coarse:before:-inset-x-2 pointer-coarse:before:-inset-y-3 pointer-coarse:before:content-['']",
        )}
      >
        Undo
      </button>
    </p>
  );
}
