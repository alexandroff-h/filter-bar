"use client";

// One muted line by the demo's toolbar that says which angle the theme on
// screen shows, so Theme 1, 2 and 3 read as three ways in, not three
// colours: the default look, CSS variables only, or props and class names
// too. With the Cards view on, it adds that the cards use no table library.
// Once anything is edited it points to the code instead, and after a theme
// switch that threw edits away it offers them back.
//
// The theme and view sentences follow the window's data-theme and data-view
// through :has(), which the boot script sets before the first paint, so a
// reload in Theme 3 never shows Theme 1's sentence while React loads.

import { cn } from "@/lib/utils";
import { useDemoConfigEdited, useDiscardedEdits } from "./config/store";
import { DiscardedNotice } from "./discarded-notice";
import { THEMES, type ThemeId } from "./theme";

const CAPTIONS: Record<ThemeId, string> = {
  "theme-1": "The default look: no props, no class names.",
  "theme-2": "Restyled with CSS variables only.",
  "theme-3": "Props, class names and CSS change how it works.",
};

// Tailwind can't build these from a template string: each is written out.
const SHOWN_FOR: Record<ThemeId, string> = {
  "theme-1": "[[data-slot=demo-window]:has(#demo-theme[data-theme=theme-1])_&]:inline",
  "theme-2": "[[data-slot=demo-window]:has(#demo-theme[data-theme=theme-2])_&]:inline",
  "theme-3": "[[data-slot=demo-window]:has(#demo-theme[data-theme=theme-3])_&]:inline",
};
const CARDS_SHOWN = "[[data-slot=demo-window]:has(#demo-theme[data-view=cards])_&]:inline";

export function ThemeCaption({ className }: { className?: string }) {
  const edited = useDemoConfigEdited();
  const discarded = useDiscardedEdits();
  return (
    <div aria-live="polite" className={cn("min-w-0 text-[13px] leading-5 text-site-muted max-sm:text-[15px] max-sm:leading-[22px]", className)}>
      {discarded ? (
        <DiscardedNotice />
      ) : (
        <p className="m-0">
          {edited ? (
            "Edited: the code for it is in Customize."
          ) : (
            THEMES.map((theme) => (
              <span key={theme.id} className={cn("hidden", SHOWN_FOR[theme.id])}>
                {CAPTIONS[theme.id]}
              </span>
            ))
          )}
          <span className={cn("hidden", CARDS_SHOWN)}> The cards use no table library.</span>
        </p>
      )}
    </div>
  );
}
