// The framed demo window: the site's demo controls above it (Theme 1/2/3,
// a line on what that theme shows, Table or Cards, Customize), then the window itself, which is the theme
// scope (#demo-theme, data-theme) holding a tiny app: Acmio's "Deals" page
// with its presets, the bar and the table or cards.
//
// The controls are the site's (Harry's segmented control and button, on the
// page), so they read as the docs, not as part of the app. Everything inside
// the window is the product: its ground, edge, corners and type all come
// from the theme, in light and dark, and the configurator restyles them live.
//
// Desktop (the "windowed" variant in app/globals.css): the window has a
// fixed height, like an app window. The bar stays put and the rows or cards
// scroll inside it, so filtering, switching view or switching theme never
// changes the window's height or moves the page under the pointer, and the
// page stays short enough to reach the docs below. Phones and tablets: the
// window grows with its rows and the page scrolls (no scroll box to catch a
// finger), full-bleed on phones.
//
// A server component, so the theme scope's boot script is in the server
// HTML. Keep:
// - exactly one <ThemeScope> (it carries id="demo-theme" and the boot script)
//   with everything themed inside it and the site's controls outside it;
// - the controls above the scope: the scope's boot script checks the saved
//   theme and view in switchers rendered before it;
// - no overflow clipping on the scope: the bar's menus reach past it.

import { CustomizeButton } from "./configurator";
import { DealsDemo } from "./deals-demo";
import { ThemeCaption } from "./theme-caption";
import { ThemeScope } from "./theme-scope";
import { ThemeSwitcher } from "./theme-switcher";
import { ViewSwitch } from "./view-switch";

export function DemoWindow() {
  return (
    <section aria-label="Live demo" data-slot="demo-window" className="w-full">
      {/* The caption has a line of its own under the switchers at every width: beside them it would
          drop to its own line whenever the configurator narrows the page, and move the window. */}
      <div data-slot="demo-toolbar" data-undo-scope className="mb-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-3">
          <ThemeSwitcher />
          <ThemeCaption className="order-last -mt-1 basis-full" />
          {/* Phones: this pair fills what the themes leave of the row, or the row under them, view left and
              Customize right, instead of hanging off the right edge. */}
          <div className="ml-auto flex items-center gap-2 max-sm:ml-0 max-sm:grow max-sm:justify-between">
            <ViewSwitch />
            <CustomizeButton />
          </div>
        </div>
      </div>
      <ThemeScope
        className={
          // Corners a step rounder than the theme's cards, so they nest. Phones: edge to edge, square.
          "flex flex-col rounded-[calc(var(--demo-card-radius)+4px)] bg-background shadow-(--demo-window-shadow) [--demo-window-pad:20px] " +
          "windowed:h-[clamp(34rem,calc(100svh-10rem),44rem)] max-sm:mx-[calc(50%-50vw)] max-sm:rounded-none"
        }
      >
        <header
          data-slot="demo-app-header"
          className="flex h-14 shrink-0 items-center gap-3 px-(--demo-window-pad) shadow-[inset_0_calc(-1*var(--demo-line-width))_0_var(--demo-line)]"
        >
          <AcmioMark />
          {/* Not a heading: the fake app's title stays out of the page's outline. */}
          <div className="min-w-0">
            <p className="truncate font-[450] text-foreground">Deals</p>
            <p className="truncate text-[12px] leading-4 text-muted-foreground max-sm:text-[length:inherit] max-sm:leading-5">Acmio sales pipeline</p>
          </div>
        </header>
        <div data-slot="demo-app-body" className="flex min-h-0 flex-1 flex-col p-(--demo-window-pad)">
          <DealsDemo />
        </div>
      </ThemeScope>
    </section>
  );
}

/** Acmio's logo: an “A” cut from the theme's ink, so every theme and mode draws it in its own colours. */
function AcmioMark() {
  return (
    <svg viewBox="0 0 28 28" aria-hidden className="size-7 shrink-0">
      <rect width="28" height="28" rx="7" className="fill-foreground" />
      <path d="M14 6.5 20.5 21h-3.1L14 13.1 10.6 21H7.5Z" className="fill-background" />
      <circle cx="14" cy="18.6" r="1.6" className="fill-background" />
    </svg>
  );
}
