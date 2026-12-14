"use client";

// The demo window's theme scope: the element whose data-theme picks the
// theme (CSS in ./config/themes.ts) and whose inline style carries the
// configurator's overrides. Everything inside is "the product"; everything
// outside is the site.
//
// Render it once, in the server HTML (the demo window does). Its first child
// is the boot script that sets the saved theme and overrides before the
// first paint; after that, a layout effect keeps them in step with the
// stores. React never owns these attributes, so a reload in Theme 3 hydrates
// without a mismatch and without a frame of Theme 1.

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { getConfig, subscribeConfig, useDemoConfig } from "./config/store";
import { resolveCssVars, toCssText } from "./config/resolve";
import { withoutTransitions } from "./storage";
import { DEFAULT_THEME, THEME_SCOPE_ID, themeBootScript } from "./theme";
import { readMode, subscribeMode, useDemoMode } from "./theme-store";

export function ThemeScope({ className, children }: { className?: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  // Only to re-run the effect: it reads the stores themselves, so the frame
  // after hydration (when React still renders the server's defaults) already
  // shows the saved theme.
  const config = useDemoConfig();
  const mode = useDemoMode();

  useLayoutEffect(() => {
    const scope = ref.current;
    if (!scope) return;
    const sync = () => {
      const now = getConfig();
      const css = toCssText(resolveCssVars(now, readMode()));
      const changed =
        scope.getAttribute("data-theme") !== now.base || scope.getAttribute("data-view") !== now.view || scope.dataset.css !== css;
      if (!changed) return;
      withoutTransitions(() => {
        scope.setAttribute("data-theme", now.base);
        scope.setAttribute("data-view", now.view);
        scope.style.cssText = css;
        // What's on the style attribute, as written: browsers reformat cssText.
        scope.dataset.css = css;
      });
    };
    sync();
    // Changes from outside React (another tab) land here too.
    const offConfig = subscribeConfig(sync);
    const offMode = subscribeMode(sync);
    return () => {
      offConfig();
      offMode();
    };
  }, [config, mode]);

  return (
    <div ref={ref} id={THEME_SCOPE_ID} data-theme={DEFAULT_THEME} suppressHydrationWarning className={className}>
      <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
      {children}
    </div>
  );
}
