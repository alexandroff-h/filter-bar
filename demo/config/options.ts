// Every choice the configurator offers, with what each one sets. Plain data,
// shared by resolve (the live demo), codegen (the code a developer copies)
// and the theme blocks (a theme's own font is one of these fonts), so a
// value lives in one place.
//
// How a knob applies: a theme's preset names its own choice for each knob
// (Theme 2 is "navy", "roomy", "geist"…). While a knob is on the preset's
// choice, the theme's CSS alone styles it and nothing is overridden. Pick
// another choice and its values go on the demo window as inline variables,
// and into the generated CSS.

import type { FilterBarProps } from "@/registry/filter-bar";

export type { Mode } from "../theme";

/* ── Accent ──────────────────────────────────────────────────────────── */

/** One accent in one mode. Contrast is checked in tests/config/options.test.ts. */
export type AccentValues = {
  /** Ticked boxes, picked days, the open tab's underline. */
  solid: string;
  /** Text and ticks on the solid: 4.5:1 or more. */
  onSolid: string;
  /** Focus rings: 3:1 or more on every surface of every theme. */
  ring: string;
  /** A wash: chips in themes that tint them, the band of a date range. */
  tint: string;
  /** Main text on the tint: 4.5:1 or more. */
  tintInk: string;
  /** Secondary text on the tint (operators, ×): 4.5:1 or more. */
  tintMuted: string;
};

export const ACCENTS = {
  blue: {
    label: "Blue",
    light: { solid: "#026fe6", onSolid: "#ffffff", ring: "#0275f4", tint: "#e9f1fd", tintInk: "#0c2f5c", tintMuted: "#1a5fbf" },
    dark: { solid: "#1d71eb", onSolid: "#ffffff", ring: "#3483e7", tint: "#182a44", tintInk: "#d7e6fc", tintMuted: "#8fb9f6" },
  },
  navy: {
    label: "Navy",
    // Navy fills with a bright blue ring; in dark the fill turns over to a pale blue with navy ink.
    light: { solid: "#0e2c4d", onSolid: "#ffffff", ring: "#0275f4", tint: "#e8edf3", tintInk: "#0e2c4d", tintMuted: "#46586b" },
    dark: { solid: "#e6eef8", onSolid: "#0e2c4d", ring: "#3786e9", tint: "#203247", tintInk: "#e9eff6", tintMuted: "#a9b9ca" },
  },
  clay: {
    label: "Clay",
    light: { solid: "#c4532b", onSolid: "#ffffff", ring: "#c4532b", tint: "#fbeee7", tintInk: "#4f2414", tintMuted: "#a84522" },
    dark: { solid: "#e07a4f", onSolid: "#1a1310", ring: "#e07a4f", tint: "#3a2820", tintInk: "#f8dccd", tintMuted: "#eba98b" },
  },
  violet: {
    label: "Violet",
    light: { solid: "#6b4fd8", onSolid: "#ffffff", ring: "#6b4fd8", tint: "#f0edfd", tintInk: "#2c1c66", tintMuted: "#5a3fc4" },
    dark: { solid: "#9a85f3", onSolid: "#150e2b", ring: "#9a85f3", tint: "#29233f", tintInk: "#e4defd", tintMuted: "#b8a9f7" },
  },
  green: {
    label: "Green",
    light: { solid: "#1e7a4c", onSolid: "#ffffff", ring: "#1e7a4c", tint: "#e6f3eb", tintInk: "#0e3a24", tintMuted: "#1f6e45" },
    dark: { solid: "#3cb478", onSolid: "#07140d", ring: "#3cb478", tint: "#19302a", tintInk: "#d2efde", tintMuted: "#85d2a8" },
  },
  black: {
    label: "Black",
    light: { solid: "#18181b", onSolid: "#ffffff", ring: "#18181b", tint: "#efeff0", tintInk: "#18181b", tintMuted: "#52525b" },
    dark: { solid: "#f4f4f5", onSolid: "#18181b", ring: "#d4d4d8", tint: "#2f2f33", tintInk: "#f4f4f5", tintMuted: "#b4b4bb" },
  },
} as const satisfies Record<string, { label: string; light: AccentValues; dark: AccentValues }>;

export type AccentId = keyof typeof ACCENTS;
export const ACCENT_IDS = Object.keys(ACCENTS) as AccentId[];

/* ── Corners ─────────────────────────────────────────────────────────── */

export type CornerValues = {
  /** The bar and menus. */
  bar: string;
  /** Chips, buttons, rows. */
  inner: string;
  /** Preset buttons. */
  preset: string;
  /** The table card (and the cards in the Cards view). */
  card: string;
};

// Every theme's own corners count as "medium": while corners stay on medium,
// each theme keeps its own (Theme 1's pill presets, Theme 2's 10px bar…).
// These medium values only apply if a future theme starts elsewhere.
export const CORNERS = {
  sharp: { label: "Sharp", values: { bar: "4px", inner: "2px", preset: "2px", card: "4px" } },
  small: { label: "Small", values: { bar: "6px", inner: "4px", preset: "4px", card: "8px" } },
  medium: { label: "Medium", values: { bar: "8px", inner: "6px", preset: "9999px", card: "10px" } },
  large: { label: "Large", values: { bar: "14px", inner: "10px", preset: "9999px", card: "16px" } },
} as const satisfies Record<string, { label: string; values: CornerValues }>;

export type CornersId = keyof typeof CORNERS;
export const CORNERS_IDS = Object.keys(CORNERS) as CornersId[];

/* ── Density ─────────────────────────────────────────────────────────── */

export type DensityValues = {
  /** Chips, buttons, presets, the input. */
  control: string;
  /** Rows in menus and suggestions. */
  item: string;
  /** Table rows and the table header. */
  row: string;
  head: string;
};

// Regular is Theme 1's sizes; roomy is Theme 2's.
export const DENSITIES = {
  compact: { label: "Compact", values: { control: "24px", item: "28px", row: "32px", head: "32px" } },
  regular: { label: "Regular", values: { control: "28px", item: "32px", row: "38px", head: "36px" } },
  roomy: { label: "Roomy", values: { control: "32px", item: "34px", row: "44px", head: "40px" } },
} as const satisfies Record<string, { label: string; values: DensityValues }>;

export type DensityId = keyof typeof DENSITIES;
export const DENSITY_IDS = Object.keys(DENSITIES) as DensityId[];

/* ── Font ────────────────────────────────────────────────────────────── */

// The variables are next/font's (app/layout.tsx). Each has its family name
// as a fallback, so the CSS a developer copies works with or without them.
export const FONTS = {
  inter: { label: "Inter", family: 'var(--font-inter, "Inter"), system-ui, sans-serif', features: '"cv01", "ss03"', tracking: "normal" },
  geist: { label: "Geist", family: 'var(--font-geist, "Geist"), system-ui, sans-serif', features: '"cv11", "ss01"', tracking: "-0.011em" },
  figtree: { label: "Figtree", family: 'var(--font-figtree, "Figtree"), system-ui, sans-serif', features: "normal", tracking: "normal" },
  system: { label: "System", family: 'system-ui, -apple-system, "Segoe UI", sans-serif', features: "normal", tracking: "normal" },
} as const satisfies Record<string, { label: string; family: string; features: string; tracking: string }>;

export type FontId = keyof typeof FONTS;
export const FONT_IDS = Object.keys(FONTS) as FontId[];

/* ── Chips ───────────────────────────────────────────────────────────── */

export const CHIP_SHAPES = {
  /** The default: one box per filter, with lines between field, condition and value. */
  segmented: { label: "Segmented" },
  /** A soft pill with no lines inside, so a filter reads as one phrase. */
  pill: { label: "Pill" },
} as const;

export type ChipShapeId = keyof typeof CHIP_SHAPES;
export const CHIP_SHAPE_IDS = Object.keys(CHIP_SHAPES) as ChipShapeId[];

type OperatorLabels = NonNullable<FilterBarProps["operatorLabels"]>;

export const WORDINGS = {
  /** The bar's own labels: words, with symbols for numbers (Value > $50,000). */
  default: { label: "Default", operatorLabels: null },
  /** Plain words everywhere: “Value over $50,000”, “Last activity more than 14 days ago”. */
  plain: {
    label: "Plain words",
    operatorLabels: {
      number: { eq: "is", gt: "over", lt: "under", between: "between" },
      date: { before: "before", after: "after", between: "between", in_last: "in the last", older_than: "more than" },
      text: { not_contains: "doesn't contain" },
    },
  },
  /** Symbols wherever one reads clearly: “Stage ≠ Lost”, “Close date < Dec 20”. */
  symbols: {
    label: "Symbols",
    operatorLabels: {
      text: { is: "=" },
      option: { is: "=", is_not: "≠" },
      number: { between: "between" },
      date: { is: "=", before: "<", after: ">", between: "between", today: "=", this_week: "=", this_month: "=" },
    },
  },
} as const satisfies Record<string, { label: string; operatorLabels: OperatorLabels | null }>;

export type WordingId = keyof typeof WORDINGS;
export const WORDING_IDS = Object.keys(WORDINGS) as WordingId[];

/** Chips before the rest collapse into “+N more”. The bar's default is 4. */
export const MAX_VISIBLE_CHIPS = { min: 1, max: 8, default: 4 } as const;

/* ── Presets, layout, behaviour ──────────────────────────────────────── */

export const PRESET_STYLES = {
  /** One-click buttons above the bar; pressing the pressed one clears it. */
  buttons: { label: "Buttons" },
  /** View tabs: an “All deals” tab first, one tab always open, a “Custom” tab for anything else. */
  tabs: { label: "Tabs" },
} as const;

export type PresetStyleId = keyof typeof PRESET_STYLES;
export const PRESET_STYLE_IDS = Object.keys(PRESET_STYLES) as PresetStyleId[];

export const BAR_STYLES = {
  /** The bar in its own box, presets and table under each other. */
  box: { label: "Box" },
  /** The bar flush inside the table's card, as its toolbar, with the count in a footer. */
  toolbar: { label: "Toolbar" },
} as const;

export type BarStyleId = keyof typeof BAR_STYLES;
export const BAR_STYLE_IDS = Object.keys(BAR_STYLES) as BarStyleId[];

export const VIEWS = {
  table: { label: "Table" },
  cards: { label: "Cards" },
} as const;

export type ViewId = keyof typeof VIEWS;
export const VIEW_IDS = Object.keys(VIEWS) as ViewId[];

/** How long Undo stays after a removal, in ms. The bar's default is 5000. */
export const UNDO_TIMEOUTS = [3000, 5000, 8000, 12000] as const;
export const UNDO_TIMEOUT = { min: 1000, max: 30000, default: 5000 } as const;

/** Most presets a configuration can hold (the editor stops offering “Save” past it). */
export const MAX_PRESETS = 8;
/** Longest preset label, in characters. */
export const MAX_PRESET_LABEL = 40;
