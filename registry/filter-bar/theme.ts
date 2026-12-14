// Theming. Every colour, radius, size and shadow the bar draws comes from a
// CSS variable, so you can restyle it by setting variables on any wrapper:
//
//   <div style={{ "--filter-bar-accent": "#5b5bd6", "--filter-bar-radius": "6px" }}>
//     <FilterBar … />
//   </div>
//
// Unset variables fall back to your shadcn/ui tokens (--popover, --foreground,
// --ring, …), then to the neutral defaults below. Menus render inside the bar,
// so they pick up the same variables.
//
// The bar's root turns each public `--filter-bar-*` variable into a short
// internal `--fb-*` one with its default filled in. Parts only read `--fb-*`.

import type { CSSProperties } from "react";

/** Every public theme variable, with what it styles. */
export const filterBarThemeVariables = {
  "--filter-bar-font": "Font family. Inherits by default.",
  "--filter-bar-font-size": "Text size. 13px by default. Phones never go below 15px, and fields on touch screens below 16px (or iOS zooms in).",
  "--filter-bar-surface": "Background of the bar and presets, and of menus and suggestions unless the popup surface is set.",
  "--filter-bar-popup-surface": "Background of menus, suggestions and the calendar. Defaults to the surface; set it to lift popups a step above the bar.",
  "--filter-bar-ink": "Main text. Hovers, fills and lines are mixed from it.",
  "--filter-bar-muted": "Secondary text: operators, counts, placeholders.",
  "--filter-bar-chip-ink": "Chip text: the field name and the value. Hover and open fills inside chips mix from it. Defaults to the ink.",
  "--filter-bar-chip-muted": "Chip secondary text: the operator, icons, ×, and the “+N more” button. Defaults to the muted colour.",
  "--filter-bar-border": "The 1px edge around the bar, chips, presets and menus.",
  "--filter-bar-divider": "Lines inside: between chip parts, menu separators.",
  "--filter-bar-divider-width": "Width of those inside lines. Chip dividers stop this far from the chip's edge: give the edge the same width.",
  "--filter-bar-fill": "Chip and “+N more” background. Set it solid: avatars in chips take their ring from it.",
  "--filter-bar-highlight": "The highlighted row in menus and suggestions.",
  "--filter-bar-selected": "Chosen row in single-choice menus.",
  "--filter-bar-range": "Band between the two picked days of a date range.",
  "--filter-bar-ring": "Focus ring.",
  "--filter-bar-accent": "Ticked checkboxes and picked calendar days.",
  "--filter-bar-accent-ink": "Tick mark on the accent.",
  "--filter-bar-pressed": "Background of the preset that matches the filters.",
  "--filter-bar-pressed-ink": "Text on a pressed preset.",
  "--filter-bar-pressed-border": "Edge of a pressed preset.",
  "--filter-bar-danger": "Parse errors and invalid values.",
  "--filter-bar-radius": "Corner radius of the bar and menus.",
  "--filter-bar-radius-inner": "Corner radius of chips, buttons and rows.",
  "--filter-bar-preset-radius": "Corner radius of preset buttons.",
  "--filter-bar-control-height": "Height of chips, buttons, presets and the input.",
  "--filter-bar-item-height": "Height of rows in menus and suggestions.",
  "--filter-bar-shadow-color": "Colour the drop shadows are mixed from.",
  "--filter-bar-shadow": "Shadow of the bar and presets at rest.",
  "--filter-bar-shadow-focus": "Shadow of the bar while its input has focus.",
  "--filter-bar-shadow-pressed": "Edge and shadow of the pressed preset.",
  "--filter-bar-shadow-popup": "Shadow of menus and suggestions.",
  "--filter-bar-chip-shadow": "Edge of chips and “+N more”.",
} as const;

export type FilterBarThemeVariable = keyof typeof filterBarThemeVariables;

const mix = (color: string, percent: number) => `color-mix(in srgb, ${color} ${percent}%, transparent)`;

/** Internal tokens with their defaults. Applied as the root's style. */
export const filterBarThemeStyle = {
  "--fb-font-size": "var(--filter-bar-font-size, 13px)",
  "--fb-surface": "var(--filter-bar-surface, var(--popover, #ffffff))",
  // Popups swap --fb-surface for this one (see popupSurfaceClass).
  "--fb-popup-surface": "var(--filter-bar-popup-surface, var(--fb-surface))",
  "--fb-ink": "var(--filter-bar-ink, var(--foreground, #202020))",
  "--fb-muted": "var(--filter-bar-muted, var(--muted-foreground, #6f6f6f))",
  // Chips swap --fb-ink and --fb-muted for these (see Chip).
  "--fb-chip-ink": "var(--filter-bar-chip-ink, var(--fb-ink))",
  "--fb-chip-muted": "var(--filter-bar-chip-muted, var(--fb-muted))",
  "--fb-border": `var(--filter-bar-border, ${mix("var(--fb-ink)", 9)})`,
  "--fb-divider": `var(--filter-bar-divider, ${mix("var(--fb-ink)", 7)})`,
  "--fb-divider-w": "var(--filter-bar-divider-width, 1px)",
  "--fb-fill": `var(--filter-bar-fill, ${mix("var(--fb-ink)", 4)})`,
  // The thin ring between overlapping avatars in a chip must match the chip:
  // a theme's own fill (assumed solid), else the default fill as it shows on the surface.
  "--fb-icon-ring": "var(--filter-bar-fill, color-mix(in srgb, var(--fb-surface) 96%, var(--fb-ink)))",
  "--fb-highlight": "var(--filter-bar-highlight, var(--accent, #f1f1f1))",
  "--fb-range": "var(--filter-bar-range, var(--fb-highlight))",
  "--fb-ring": "var(--filter-bar-ring, var(--ring, #0275f4))",
  "--fb-accent": "var(--filter-bar-accent, var(--primary, #026fe6))",
  "--fb-accent-ink": "var(--filter-bar-accent-ink, var(--primary-foreground, #ffffff))",
  "--fb-pressed": "var(--filter-bar-pressed, var(--fb-ink))",
  "--fb-pressed-ink": "var(--filter-bar-pressed-ink, var(--fb-surface))",
  "--fb-pressed-border": "var(--filter-bar-pressed-border, var(--fb-pressed))",
  "--fb-danger": "var(--filter-bar-danger, var(--destructive, #d93036))",
  "--fb-radius": "var(--filter-bar-radius, var(--radius, 0.5rem))",
  "--fb-radius-inner": "var(--filter-bar-radius-inner, calc(var(--fb-radius) * 0.8))",
  "--fb-preset-radius": "var(--filter-bar-preset-radius, 9999px)",
  "--fb-h": "var(--filter-bar-control-height, 28px)",
  // Touch screens: how far a control's hit area reaches above and below it, so it's 44px tall.
  "--fb-hit": "max(0px, calc((44px - var(--fb-h)) / 2))",
  "--fb-item-h": "var(--filter-bar-item-height, calc(var(--fb-h) + 4px))",
  "--fb-shadow-color": "var(--filter-bar-shadow-color, #000000)",
  "--fb-shadow": `var(--filter-bar-shadow, 0 0 0 1px var(--fb-border), 0 1px 2px 0 ${mix("var(--fb-shadow-color)", 5)})`,
  "--fb-shadow-focus": `var(--filter-bar-shadow-focus, 0 0 0 1px var(--fb-ring), 0 0 0 4px ${mix("var(--fb-ring)", 16)})`,
  "--fb-shadow-pressed": "var(--filter-bar-shadow-pressed, 0 0 0 1px var(--fb-pressed-border))",
  "--fb-shadow-popup": `var(--filter-bar-shadow-popup, 0 0 0 1px var(--fb-border), 0 1px 2px 0 ${mix("var(--fb-shadow-color)", 6)}, 0 4px 8px -4px ${mix("var(--fb-shadow-color)", 12)})`,
  "--fb-chip-shadow": `var(--filter-bar-chip-shadow, inset 0 0 0 1px ${mix("var(--fb-border)", 70)})`,
  // Unset, this is invalid and font-family simply inherits.
  fontFamily: "var(--filter-bar-font)",
} as CSSProperties;

/**
 * Menus and suggestions put the popup surface in place of the surface, so
 * everything inside that reads it follows: the popup's background, checkboxes,
 * the chosen row (mixed on the surface), the calendar (shadcnTokensFromTheme)
 * and avatar rings. A class rather than an inline style, so a stylesheet rule
 * on the popup's data-slot still wins.
 */
export const popupSurfaceClass = "[--fb-surface:var(--fb-popup-surface)] [--fb-icon-ring:var(--fb-surface)]";

/**
 * shadcn/ui pieces inside menus (the calendar) read shadcn tokens. This maps
 * those tokens to the bar's, so they follow the bar's theme too. Inside a
 * popup, --fb-surface is the popup surface.
 */
export const shadcnTokensFromTheme = {
  "--background": "var(--fb-surface)",
  "--popover": "var(--fb-surface)",
  "--foreground": "var(--fb-ink)",
  "--muted-foreground": "var(--fb-muted)",
  "--muted": "var(--fb-highlight)",
  "--primary": "var(--fb-accent)",
  "--primary-foreground": "var(--fb-accent-ink)",
  "--ring": "var(--fb-ring)",
  "--radius-md": "var(--fb-radius-inner)",
} as CSSProperties;
