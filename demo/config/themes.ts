// The demo window's themes: the one source of truth for their CSS.
//
// Each theme is custom properties on the window (#demo-theme, data-theme),
// with its dark mode under :root[data-mode="dark"]. app/layout.tsx renders
// renderThemeCss() into a <style> in the server HTML, so a reload never
// flashes another theme; codegen() reads the same blocks to print the CSS a
// developer copies. Plain data: the server, the browser and the tests share it.
//
// Page tokens (shadcn's --foreground, --ring, …) restyle the window and its
// table, and the filter bar falls back to them; --filter-bar-* set what's
// specific to the bar; --demo-* style the demo's own chrome (table, window)
// and never reach the generated code. Theme 1 light is BASE: the default
// look (Inter, neutral greys, a blue accent, pill presets, 8px corners).
//
// Dark modes change only colours, shadows and line weights (1px lines
// become 0.5px), never spacing or control sizes. One side effect: a chip's
// dividers take up width, so a chip is 0.5px narrower per divider. Raised
// parts are a step or two lighter than what they sit on, with one solid
// 0.5px outline lighter than their fill and a tight black drop: never a glow
// or a lit top edge. Popups (menus, suggestions, the calendar) sit one step
// above the bar, through --filter-bar-popup-surface.
//
// Focus edges read var(--ring) rather than a literal, so a new accent from
// the configurator (an inline --ring on the window) reaches them too.
//
// Everything goes through the bar's public hooks: --filter-bar-* variables
// and data-slot rules (./rules.ts), never its internal tokens.

import { THEMES, type ThemeId } from "../theme";
import { FONTS, type Mode } from "./options";
import { toolbarRules, tabsRules } from "./rules";

export type Declarations = Readonly<Record<string, string>>;

/** On every theme: Theme 1 light, the default look. Each theme overrides what it changes. */
export const BASE: Declarations = {
  // Type-taste grey ladder (fg-1 to fg-5) and one blue accent, mapped onto
  // shadcn's standard tokens. The filter bar only reads standard tokens, so
  // any shadcn theme restyles it.
  "--background": "#fcfcfc",
  "--foreground": "#202020", // fg-1
  "--fg-2": "#424242",
  "--fg-4": "#a0a0a0",
  "--fg-5": "#c7c7c7",
  "--card": "#ffffff",
  "--card-foreground": "#202020",
  "--popover": "#ffffff",
  "--popover-foreground": "#202020",
  // Fills (ticked boxes, picked days): a shade under the ring's blue, so white on it is 4.75:1.
  "--primary": "#026fe6",
  "--primary-foreground": "#ffffff",
  "--secondary": "#f3f3f3",
  "--secondary-foreground": "#202020",
  "--muted": "#f3f3f3",
  "--muted-foreground": "#6f6f6f", // fg-3
  // Highlighted rows. Light enough that grey text on them passes 4.5:1.
  "--accent": "#f4f4f4",
  "--accent-foreground": "#202020",
  "--destructive": "#d93036",
  "--border": "#e8e8e8",
  "--input": "#e2e2e2",
  "--ring": "#0275f4",
  "--radius": "0.5rem",

  // The window's type (read in app/globals.css).
  "--demo-font": FONTS.inter.family,
  "--demo-font-features": FONTS.inter.features,
  "--demo-tracking": FONTS.inter.tracking,

  // Demo chrome (window, table, empty state). The filter bar doesn't read these.
  "--demo-shadow-color": "#000000",
  "--demo-window-shadow":
    "0 0 0 1px color-mix(in srgb, var(--foreground) 8%, transparent), 0 1px 2px 0 color-mix(in srgb, var(--demo-shadow-color) 5%, transparent), 0 4px 8px -4px color-mix(in srgb, var(--demo-shadow-color) 8%, transparent)",
  "--demo-card-radius": "var(--radius)",
  "--demo-card-shadow":
    "0 0 0 1px color-mix(in srgb, var(--foreground) 9%, transparent), 0 1px 2px 0 color-mix(in srgb, var(--demo-shadow-color) 5%, transparent)",
  "--demo-line": "color-mix(in srgb, var(--foreground) 7%, transparent)",
  "--demo-row-line": "color-mix(in srgb, var(--foreground) 6%, transparent)",
  "--demo-row-h": "38px",
  "--demo-head-h": "36px",
  "--demo-head-bg": "transparent",
  "--demo-head-font": "var(--font-geist-mono)",
  // 11px with light tracking: wider capitals made the table overflow its card at 1280 and 1440.
  "--demo-head-size": "11px",
  "--demo-head-tracking": "0.1px",
  "--demo-head-case": "uppercase",
  "--demo-line-width": "1px",
  // "Remove last filter" and "Clear all" in the empty state: the bar's size.
  "--demo-button-height": "var(--filter-bar-control-height, 28px)",
  "--demo-button-radius": "calc(var(--radius) * 0.8)",
  "--demo-button-fill": "var(--card)",
  "--demo-button-shadow":
    "0 0 0 1px color-mix(in srgb, var(--foreground) 11%, transparent), 0 1px 2px 0 color-mix(in srgb, var(--demo-shadow-color) 8%, transparent)",
};

export const THEME_BLOCKS: Record<ThemeId, { light: Declarations; dark: Declarations }> = {
  "theme-1": {
    // The default look: BASE as it is.
    light: {},
    // Theme 1 at night: the neutral default in the dark. Pure greys with no
    // blue or warm cast, on type-taste's dark ladder (page #121212, text
    // #eeeeee, #dadada, #b6b6b6), and the same blue family tuned for dark.
    // Grey ladder, each step one layer up: page #121212, table #191919, bar
    // and presets #1e1e1e, popups #262626, highlighted row #2d2d2d, chips
    // #2a2a2a, chosen row #353535.
    dark: {
      "--background": "#121212",
      "--foreground": "#eeeeee", // fg-1
      "--fg-2": "#dadada", // table cells
      "--fg-4": "#7c7c7c",
      "--fg-5": "#3a3a3a",
      "--card": "#191919",
      "--card-foreground": "#eeeeee",
      "--popover": "#1e1e1e",
      "--popover-foreground": "#eeeeee",
      // Ticks and picked days: white on it is 4.55:1, and it keeps 3:1 against the highlighted row it sits on.
      "--primary": "#1d71eb",
      "--primary-foreground": "#ffffff",
      "--secondary": "#262626",
      "--secondary-foreground": "#eeeeee",
      "--muted": "#2d2d2d",
      "--muted-foreground": "#b6b6b6", // fg-3: 6:1 on the chosen row, the lightest place it lands
      "--accent": "#2d2d2d", // highlighted row: one step above the popup
      "--accent-foreground": "#eeeeee",
      "--destructive": "#f87171", // 4.9:1 or more wherever an error shows
      "--border": "#3a3a3a",
      "--input": "#3a3a3a",
      // Focus ring: 3:1 or more on every surface it touches, from the chosen row
      // (3.2:1) to the page (5:1), and next to the near-white pressed preset
      // (3.3:1). A brighter blue would fail beside that preset.
      "--ring": "#3483e7",

      "--filter-bar-popup-surface": "#262626",
      "--filter-bar-fill": "#2a2a2a",
      "--filter-bar-selected": "#353535",
      "--filter-bar-range": "color-mix(in srgb, #1d71eb 24%, #262626)",
      // The chip's own outline colour, so dividers meet its edge in one colour.
      "--filter-bar-divider": "#424242",
      "--filter-bar-divider-width": "0.5px",
      "--filter-bar-shadow": "0 0 0 0.5px #3a3a3a, 0 1px 2px 0 rgb(0 0 0 / 0.5)",
      // Typing: a solid ring and the same black drop. No soft halo.
      "--filter-bar-shadow-focus": "0 0 0 1px var(--ring), 0 1px 2px 0 rgb(0 0 0 / 0.5)",
      // The pressed preset turns over to the ink colour, as in light.
      "--filter-bar-shadow-pressed": "0 0 0 0.5px #eeeeee, 0 1px 2px 0 rgb(0 0 0 / 0.5)",
      "--filter-bar-shadow-popup": "0 0 0 0.5px #454545, 0 1px 2px 0 rgb(0 0 0 / 0.5), 0 4px 8px -4px rgb(0 0 0 / 0.5)",
      "--filter-bar-chip-shadow": "inset 0 0 0 0.5px #424242",

      "--demo-window-shadow": "0 0 0 1px #2a2a2a, 0 1px 2px 0 rgb(0 0 0 / 0.5)",
      "--demo-card-shadow": "0 0 0 0.5px #333333, 0 1px 2px 0 rgb(0 0 0 / 0.5), 0 3px 4px -2px rgb(0 0 0 / 0.4)",
      "--demo-line": "#2e2e2e",
      "--demo-row-line": "#232323",
      "--demo-line-width": "0.5px",
      "--demo-button-fill": "#262626",
      "--demo-button-shadow": "0 0 0 0.5px #404040, 0 1px 2px 0 rgb(0 0 0 / 0.5)",
    },
  },

  "theme-2": {
    // Theme 2: a light product on a cool grey ground. Geist, navy ink, navy
    // fills (pressed preset, ticks, picked days) with a bright blue focus
    // ring, white cards with a crisp navy-tinted edge, sentence-case table
    // headers on a tinted band, roomier 32px controls and 44px rows, 10px corners.
    light: {
      "--demo-font": FONTS.geist.family,
      "--demo-font-features": FONTS.geist.features,
      "--demo-tracking": FONTS.geist.tracking,

      "--navy": "#0e2c4d",
      "--background": "#eef1f4", // the ground; cards and the bar sit on it in white
      "--foreground": "var(--navy)",
      "--fg-2": "#46586b",
      "--card": "#ffffff",
      "--popover": "#ffffff",
      "--muted-foreground": "#56687c", // 5:1 on the ground, 4.7:1 on the chosen row
      "--accent": "#eef1f4",
      "--primary": "var(--navy)", // white on it is 13:1
      "--ring": "#0275f4", // 3.8:1 on the ground, 3.2:1 next to a navy fill
      "--border": "#e2e5e8",
      "--radius": "10px",

      "--filter-bar-control-height": "32px",
      "--filter-bar-item-height": "34px",
      "--filter-bar-radius-inner": "7px",
      "--filter-bar-preset-radius": "8px",
      "--filter-bar-border": "color-mix(in srgb, var(--navy) 10%, transparent)",
      "--filter-bar-range": "color-mix(in srgb, var(--navy) 8%, #ffffff)",
      "--filter-bar-shadow-color": "var(--navy)",
      "--filter-bar-shadow": "0 0 0 1px var(--filter-bar-border), 0 1px 2px 0 color-mix(in srgb, var(--navy) 8%, transparent)",
      // Typing: the ring's blue as a solid edge, the same crisp drop. No halo.
      "--filter-bar-shadow-focus": "0 0 0 1px var(--ring), 0 1px 2px 0 color-mix(in srgb, var(--navy) 8%, transparent)",
      "--filter-bar-shadow-popup":
        "0 0 0 1px var(--filter-bar-border), 0 1px 2px 0 color-mix(in srgb, var(--navy) 6%, transparent), 0 4px 8px -4px color-mix(in srgb, var(--navy) 14%, transparent)",

      "--demo-shadow-color": "var(--navy)",
      "--demo-card-radius": "12px",
      "--demo-card-shadow":
        "0 0 0 1px color-mix(in srgb, var(--navy) 8%, transparent), 0 1px 2px 0 color-mix(in srgb, var(--navy) 6%, transparent), 0 3px 4px -2px color-mix(in srgb, var(--navy) 6%, transparent)",
      "--demo-line": "#e2e5e8",
      "--demo-row-line": "#edf0f2",
      "--demo-row-h": "44px",
      "--demo-head-h": "40px",
      "--demo-head-bg": "#f6f7f9",
      "--demo-head-font": "inherit",
      "--demo-head-size": "12px",
      "--demo-head-tracking": "0",
      "--demo-head-case": "none",
      "--demo-button-radius": "8px",
    },
    // Theme 2 at night: the navy brand in the dark. A deep navy ground (not
    // black), the table, bar and popups each a step lighter navy, the same
    // Geist and proportions as light. A navy fill would vanish on navy, so
    // every "on" state turns over: the pressed preset, ticks and picked days
    // are a pale, slightly blue fill with navy ink. The bright blue stays for
    // focus. Navy ladder (OKLCH hue 252), each step one layer up: ground
    // #0e1f32 (a step above the site's page, #081829, so the window reads as
    // an app on it), table #132437, its head band #192a3c, bar and presets
    // #182a3c, popups #1e2e41, chips #213244, highlighted row #223345, chosen
    // row #2a3b4e (the top two stay put: every accent's ring keeps 3:1 there).
    dark: {
      "--background": "#0e1f32",
      "--foreground": "#e9eff6",
      "--fg-2": "#cbd6e1", // table cells
      "--card": "#132437",
      "--card-foreground": "#e9eff6",
      "--popover": "#182a3c",
      "--popover-foreground": "#e9eff6",
      "--muted-foreground": "#a9b9ca", // 5.7:1 on the chosen row, the lightest place it lands
      "--accent": "#223345",
      "--accent-foreground": "#e9eff6",
      "--primary": "#e6eef8", // navy ink on it is 12:1
      "--primary-foreground": "var(--navy)",
      "--secondary": "#1e2e41",
      "--secondary-foreground": "#e9eff6",
      "--muted": "#223345",
      "--destructive": "#ff7b7b", // 5.1:1 or more wherever an error shows
      // Focus ring: 3:1 or more on every surface it touches, from the chosen
      // row and the pale pressed preset (3.1:1) to the page (4.9:1).
      "--ring": "#3786e9",
      "--border": "#304155",
      "--input": "#304155",

      "--filter-bar-popup-surface": "#1e2e41",
      "--filter-bar-fill": "#213244",
      "--filter-bar-selected": "#2a3b4e",
      "--filter-bar-border": "#304155",
      "--filter-bar-range": "color-mix(in srgb, #e6eef8 14%, #1e2e41)",
      "--filter-bar-pressed": "#e6eef8",
      "--filter-bar-pressed-ink": "var(--navy)",
      // The chip's own outline colour, so dividers meet its edge in one colour.
      "--filter-bar-divider": "#3d4f63",
      "--filter-bar-divider-width": "0.5px",
      "--filter-bar-shadow-color": "#000000",
      "--filter-bar-shadow": "0 0 0 0.5px #304155, 0 1px 2px 0 rgb(0 0 0 / 0.5)",
      // Typing: the ring's blue as a solid edge, the same black drop. No halo.
      "--filter-bar-shadow-focus": "0 0 0 1px var(--ring), 0 1px 2px 0 rgb(0 0 0 / 0.5)",
      "--filter-bar-shadow-pressed": "0 0 0 0.5px #e6eef8, 0 1px 2px 0 rgb(0 0 0 / 0.5)",
      "--filter-bar-shadow-popup": "0 0 0 0.5px #3b4c60, 0 1px 2px 0 rgb(0 0 0 / 0.5), 0 4px 8px -4px rgb(0 0 0 / 0.5)",
      "--filter-bar-chip-shadow": "inset 0 0 0 0.5px #3d4f63",

      "--demo-shadow-color": "#000000",
      "--demo-window-shadow": "0 0 0 1px #243547, 0 1px 2px 0 rgb(0 0 0 / 0.5)",
      "--demo-card-shadow": "0 0 0 0.5px #2c3c4f, 0 1px 2px 0 rgb(0 0 0 / 0.5), 0 3px 4px -2px rgb(0 0 0 / 0.4)",
      "--demo-line": "#243547",
      "--demo-row-line": "#1b2b3d",
      "--demo-line-width": "0.5px",
      "--demo-head-bg": "#192a3c", // the band lifts a step off the table, as light's sinks one
      "--demo-button-fill": "#1e2e41",
      "--demo-button-shadow": "0 0 0 0.5px #3b4c60, 0 1px 2px 0 rgb(0 0 0 / 0.5)",
    },
  },

  "theme-3": {
    // Theme 3: a workspace view, in the spirit of Attio, Notion and Airtable.
    // Its preset (./presets.ts) turns the presets into view tabs, the bar into
    // the table card's toolbar and the chips into pills, with plain words;
    // these variables are its colours and type. A warm off-white ground with a
    // white card; one clay accent for the open tab, chips, focus, ticks and
    // picked days. The chips' clay text is --filter-bar-chip-ink and
    // --filter-bar-chip-muted.
    light: {
      "--demo-font": FONTS.figtree.family,
      "--demo-font-features": FONTS.figtree.features,
      "--demo-tracking": FONTS.figtree.tracking,

      // Warm neutral ladder. Text: ink 15:1 on white; muted 5.7:1 on white,
      // 4.7:1 on the chosen menu row (the darkest place it lands).
      "--ws-ground": "#f5f3ee",
      "--ws-ink": "#29261f",
      "--ws-ink-2": "#4a463e",
      "--ws-muted": "#6b665c",
      "--ws-line": "#ebe8e1",
      "--ws-line-w": "1px",
      "--ws-row-line": "#f1efea",
      "--ws-highlight": "#f4f2ed",
      "--ws-selected": "#ebe8e1",
      // Clay. Solid: white on it is 4.6:1, and as a focus ring it keeps 4:1
      // on the chips' tint. Tint text: 5.2:1 (muted) and 11.6:1 (ink).
      "--ws-accent": "#c4532b",
      "--ws-accent-ink": "#ffffff",
      "--ws-tint": "#fbeee7",
      "--ws-tint-ink": "#4f2414",
      "--ws-tint-muted": "#a84522",
      "--ws-shadow": "41 38 31",

      "--background": "var(--ws-ground)",
      "--foreground": "var(--ws-ink)",
      "--fg-2": "var(--ws-ink-2)",
      "--card": "#ffffff",
      "--card-foreground": "var(--ws-ink)",
      "--popover": "#ffffff",
      "--popover-foreground": "var(--ws-ink)",
      "--muted": "var(--ws-highlight)",
      "--muted-foreground": "var(--ws-muted)",
      "--accent": "var(--ws-highlight)",
      "--accent-foreground": "var(--ws-ink)",
      "--primary": "var(--ws-accent)",
      "--primary-foreground": "var(--ws-accent-ink)",
      "--ring": "var(--ws-accent)",
      "--border": "var(--ws-line)",
      "--input": "var(--ws-line)",
      "--destructive": "#c62a2f",
      "--radius": "8px",

      "--filter-bar-surface": "var(--card)",
      "--filter-bar-fill": "var(--ws-tint)",
      "--filter-bar-highlight": "var(--ws-highlight)",
      "--filter-bar-selected": "var(--ws-selected)",
      "--filter-bar-range": "var(--ws-tint)",
      "--filter-bar-border": "rgb(var(--ws-shadow) / 0.08)",
      "--filter-bar-divider": "var(--ws-line)",
      "--filter-bar-ring": "var(--ws-accent)",
      "--filter-bar-accent": "var(--ws-accent)",
      "--filter-bar-accent-ink": "var(--ws-accent-ink)",
      "--filter-bar-danger": "#c62a2f",
      "--filter-bar-radius": "10px",
      "--filter-bar-radius-inner": "6px",
      "--filter-bar-shadow-color": "rgb(var(--ws-shadow))",
      // In its own box (bar style "box"). As the card's toolbar, ./rules.ts draws its edge.
      "--filter-bar-shadow": "0 0 0 1px var(--filter-bar-border), 0 1px 2px 0 rgb(var(--ws-shadow) / 0.1)",
      "--filter-bar-shadow-focus": "0 0 0 1px var(--filter-bar-ring), 0 1px 2px 0 rgb(var(--ws-shadow) / 0.1)",
      "--filter-bar-shadow-popup":
        "0 0 0 1px rgb(var(--ws-shadow) / 0.08), 0 1px 2px 0 rgb(var(--ws-shadow) / 0.12), 0 4px 8px -4px rgb(var(--ws-shadow) / 0.16)",
      // Soft chips: clay text on the clay tint, no edge. "+N more" follows.
      "--filter-bar-chip-ink": "var(--ws-tint-ink)",
      "--filter-bar-chip-muted": "var(--ws-tint-muted)",
      "--filter-bar-chip-shadow": "none",

      "--demo-shadow-color": "rgb(var(--ws-shadow))",
      "--demo-window-shadow":
        "0 0 0 1px rgb(var(--ws-shadow) / 0.08), 0 1px 2px 0 rgb(var(--ws-shadow) / 0.06), 0 4px 8px -4px rgb(var(--ws-shadow) / 0.1)",
      "--demo-card-radius": "12px",
      "--demo-card-shadow":
        "0 0 0 1px rgb(var(--ws-shadow) / 0.07), 0 1px 2px 0 rgb(var(--ws-shadow) / 0.1), 0 3px 4px -2px rgb(var(--ws-shadow) / 0.06)",
      "--demo-line": "var(--ws-line)",
      "--demo-row-line": "var(--ws-row-line)",
      "--demo-line-width": "var(--ws-line-w)",
      "--demo-row-h": "38px",
      "--demo-head-h": "36px",
      "--demo-head-bg": "transparent",
      "--demo-head-font": "inherit",
      "--demo-head-size": "12px",
      "--demo-head-tracking": "0",
      "--demo-head-case": "none",
      "--demo-button-radius": "6px",
      "--demo-button-fill": "#ffffff",
      "--demo-button-shadow": "0 0 0 1px rgb(var(--ws-shadow) / 0.1), 0 1px 2px 0 rgb(var(--ws-shadow) / 0.12)",
    },
    // Warm charcoal. Each layer a step lighter: page #161513, card #1e1d1a,
    // chips #3a2820, popups #282622, highlighted row #312f2a, chosen row
    // #3a3832. Muted text is 4.7:1 on the chosen row; clay as a ring is 5.7:1
    // on the card and 3.9:1 on the chosen row. Ticks and picked days turn
    // over: dark ink on clay (6.2:1). Errors are a pink red, so they never
    // read as the accent.
    dark: {
      "--ws-ground": "#161513",
      "--ws-ink": "#edebe6",
      "--ws-ink-2": "#cfccc4",
      "--ws-muted": "#a8a399",
      "--ws-line": "#2f2d29",
      "--ws-line-w": "0.5px",
      "--ws-row-line": "#282622",
      "--ws-highlight": "#312f2a",
      "--ws-selected": "#3a3832",
      "--ws-accent": "#e07a4f",
      "--ws-accent-ink": "#1a1310",
      "--ws-tint": "#3a2820",
      "--ws-tint-ink": "#f8dccd",
      "--ws-tint-muted": "#eba98b",
      "--ws-shadow": "0 0 0",

      "--card": "#1e1d1a",
      "--popover": "#282622",
      "--destructive": "#ff7d8b",
      "--filter-bar-danger": "#ff7d8b",
      // Popups sit a step above the card they open over.
      "--filter-bar-popup-surface": "#282622",
      "--filter-bar-border": "#45423c",
      "--filter-bar-divider-width": "0.5px",
      "--filter-bar-shadow": "0 0 0 0.5px var(--filter-bar-border), 0 1px 2px 0 rgb(0 0 0 / 0.5)",
      "--filter-bar-shadow-focus": "0 0 0 1px var(--filter-bar-ring), 0 1px 2px 0 rgb(0 0 0 / 0.5)",
      "--filter-bar-shadow-popup": "0 0 0 0.5px #45423c, 0 1px 2px 0 rgb(0 0 0 / 0.5), 0 4px 8px -4px rgb(0 0 0 / 0.5)",

      "--demo-window-shadow": "0 0 0 1px #2f2d29, 0 1px 2px 0 rgb(0 0 0 / 0.5)",
      "--demo-card-shadow": "0 0 0 0.5px #363430, 0 1px 2px 0 rgb(0 0 0 / 0.5), 0 3px 4px -2px rgb(0 0 0 / 0.4)",
      "--demo-button-fill": "#2c2a26",
      "--demo-button-shadow": "0 0 0 0.5px #45423c, 0 1px 2px 0 rgb(0 0 0 / 0.5)",
    },
  },
};

/** Themes whose chips wear their accent's tint (--filter-bar-fill and the chip inks). A new accent re-tints them. */
export const TINTED_CHIPS: Record<ThemeId, boolean> = { "theme-1": false, "theme-2": false, "theme-3": true };

/** Every variable on the window in this theme and mode, before any configurator override. */
export function themeVars(theme: ThemeId, mode: Mode): Record<string, string> {
  const blocks = THEME_BLOCKS[theme];
  return { ...BASE, ...blocks.light, ...(mode === "dark" ? blocks.dark : {}) };
}

/** Where the presets-as-tabs and toolbar rules apply in the demo: set by DealsDemo on its section. */
export const TABS_SCOPE = '[data-slot="deals"][data-presets="tabs"]';
export const TOOLBAR_SCOPE = '[data-slot="deals"][data-bar="toolbar"]';

const block = (selector: string, declarations: Declarations) => {
  const lines = Object.entries(declarations).map(([name, value]) => `  ${name}: ${value};`);
  return lines.length ? `${selector} {\n${lines.join("\n")}\n}` : "";
};

/** Every theme, in both modes, and the layout rules, as one stylesheet. */
export function renderThemeCss(): string {
  const parts = [block("[data-theme]", BASE)];
  for (const { id } of THEMES) {
    parts.push(block(`[data-theme="${id}"]`, THEME_BLOCKS[id].light));
    parts.push(block(`:root[data-mode="dark"] [data-theme="${id}"]`, THEME_BLOCKS[id].dark));
  }
  parts.push(tabsRules(TABS_SCOPE), toolbarRules(TOOLBAR_SCOPE));
  return parts.filter(Boolean).join("\n\n");
}
