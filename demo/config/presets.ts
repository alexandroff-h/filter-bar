// Theme 1, 2 and 3 as configurations. Picking a theme in the switcher (or
// "Start from" in the configurator) resets everything to its preset; any
// edit after that marks the configuration as edited.
//
// A preset names its own choice for every knob (Theme 2 is navy, roomy,
// Geist…). While a knob stays there, the theme's CSS (./themes.ts) alone
// styles it; see ./options.ts.

import type { Filter, FilterBarMessages, FilterPreset } from "@/registry/filter-bar";
import { PRESETS } from "../fields";
import type { ThemeId } from "../theme";
import type { DemoConfig, PresetItem } from "./types";

/** The demo's presets as editable items (labels are plain text). */
export const DEFAULT_PRESET_ITEMS: readonly PresetItem[] = PRESETS.map((preset) => ({
  id: preset.id,
  label: String(preset.label),
  filters: preset.filters.map((filter) => ({ ...filter }) as Filter),
}));

const items = () => DEFAULT_PRESET_ITEMS.map((item) => ({ ...item, filters: item.filters.map((filter) => ({ ...filter })) }));

export const THEME_PRESETS: Record<ThemeId, DemoConfig> = {
  // The bar as it ships: no props, no CSS.
  "theme-1": {
    base: "theme-1",
    accent: "blue",
    corners: "medium",
    density: "regular",
    font: "inter",
    chipShape: "segmented",
    fieldIcons: true,
    wording: "default",
    showCounts: true,
    maxVisibleChips: 4,
    presets: { enabled: true, style: "buttons", showCounts: true, items: items() },
    barStyle: "box",
    view: "table",
    hotkey: true,
    undoTimeout: 5000,
  },
  // Restyled with CSS variables only.
  "theme-2": {
    base: "theme-2",
    accent: "navy",
    corners: "medium",
    density: "roomy",
    font: "geist",
    chipShape: "segmented",
    fieldIcons: true,
    wording: "default",
    showCounts: true,
    maxVisibleChips: 4,
    presets: { enabled: true, style: "buttons", showCounts: true, items: items() },
    barStyle: "box",
    view: "table",
    hotkey: true,
    undoTimeout: 5000,
  },
  // A workspace view: presets as tabs, the bar as the table's toolbar, chips
  // as pills that read as one phrase, conditions in plain words.
  "theme-3": {
    base: "theme-3",
    accent: "clay",
    corners: "medium",
    density: "regular",
    font: "figtree",
    chipShape: "pill",
    fieldIcons: true,
    wording: "plain",
    showCounts: true,
    maxVisibleChips: 4,
    presets: { enabled: true, style: "tabs", showCounts: true, items: items() },
    barStyle: "toolbar",
    view: "table",
    hotkey: true,
    undoTimeout: 5000,
  },
};

/** What the server renders and the first client render sees, before the saved configuration is read. */
export const DEFAULT_CONFIG: DemoConfig = THEME_PRESETS["theme-1"];

/* ── Presets as tabs ─────────────────────────────────────────────────── */

// Tabs always have one open: "All deals" (no filters) comes first, and a
// "Custom" tab holds any filters that match no other tab (DealsDemo adds it).

export const ALL_DEALS: FilterPreset = { id: "all", label: "All deals", filters: [] };
export const CUSTOM_VIEW: Omit<FilterPreset, "filters"> = { id: "custom", label: "Custom" };

/** Tabs are views, so the bar talks about views. */
export const VIEW_MESSAGES = {
  presets: "Views",
  presetApplied: (view: string) => `Switched to ${view}`,
  presetAnnouncement: (view: string, shortcut: string) => `View: ${view}. Press ${shortcut} to go back.`,
  presetUndone: "Previous view restored",
} satisfies Partial<FilterBarMessages>;

/** VIEW_MESSAGES as source, for the generated code. tests/config/codegen.test.ts checks they say the same. */
export const VIEW_MESSAGES_SOURCE: Record<keyof typeof VIEW_MESSAGES, string> = {
  presets: '"Views"',
  presetApplied: "(view) => `Switched to ${view}`",
  presetAnnouncement: "(view, shortcut) => `View: ${view}. Press ${shortcut} to go back.`",
  presetUndone: '"Previous view restored"',
};

/** The demo's own placeholder, and the one for tabs (each tab is a view). */
export const PLACEHOLDER = "Filter deals… try “stage” or a name";
export const VIEW_PLACEHOLDER = "Filter this view… try “stage” or a name";
