"use client";

// The site's ways into the configurator (the nav's and the hero's "Customize"
// and the "Make it yours" band), styled by the page that places them. They use the
// configurator's own open state, so they agree with its other buttons.

import type { ReactNode } from "react";
import { CONFIGURATOR_PANEL_ID, setConfiguratorOpen, useConfiguratorOpen } from "../configurator";
import { lastInputWasKeyboard } from "../configurator/env";

/** The demo section's id (app/page.tsx): where `reveal` scrolls to. */
export const DEMO_SECTION_ID = "demo";

export function ConfiguratorAction({
  children,
  className,
  toggle = false,
  reveal = false,
}: {
  children: ReactNode;
  className?: string;
  /** Toggle: a second press closes the panel (and the button says it's open). Otherwise it only opens. */
  toggle?: boolean;
  /**
   * Bring the demo into view as the panel opens, for a button far below it:
   * every change shows in the demo, so it should be on screen.
   */
  reveal?: boolean;
}) {
  const open = useConfiguratorOpen();
  return (
    <button
      type="button"
      // Only while the panel is in the page: it isn't rendered while closed.
      aria-controls={open ? CONFIGURATOR_PANEL_ID : undefined}
      aria-expanded={toggle ? open : undefined}
      onClick={(event) => {
        const next = toggle ? !open : true;
        // Enter or Space: detail is 0. Keyboard opens never animate.
        const instant = event.detail === 0 || lastInputWasKeyboard();
        if (next && reveal) {
          const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
          document.getElementById(DEMO_SECTION_ID)?.scrollIntoView({ block: "start", behavior: reduced || instant ? "auto" : "smooth" });
        }
        if (next && open) {
          // Already open: take focus to it, so the press does something you can see.
          document.getElementById(CONFIGURATOR_PANEL_ID)?.focus();
          return;
        }
        // Safari doesn't focus a clicked button, so name it: focus comes back here on close.
        // Revealing scrolls the page itself: nothing to hold in place.
        setConfiguratorOpen(next, { instant, opener: event.currentTarget, hold: !reveal });
      }}
      className={className}
    >
      {children}
    </button>
  );
}
