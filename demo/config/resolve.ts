// A configuration, made real: the bar's props, the inline CSS variables
// that restyle the demo window, and how the demo lays out around the bar.
//
// Knobs on the theme preset's own choice add nothing: the theme's CSS
// already styles them. Any other choice adds its variables (./options.ts).

import type { FilterBarClassNames, FilterBarField, FilterBarProps, FilterPreset } from "@/registry/filter-bar";
import type { Deal } from "../data";
import { dealFields } from "../fields";
import {
  ACCENTS,
  CORNERS,
  DENSITIES,
  FONTS,
  WORDINGS,
  type BarStyleId,
  type ChipShapeId,
  type Mode,
  type PresetStyleId,
  type ViewId,
} from "./options";
import { ALL_DEALS, CUSTOM_VIEW, PLACEHOLDER, THEME_PRESETS, VIEW_MESSAGES, VIEW_PLACEHOLDER } from "./presets";
import { TINTED_CHIPS } from "./themes";
import type { DemoConfig } from "./types";

export type DemoBarProps = Partial<FilterBarProps<Deal>> & { fields: readonly FilterBarField<Deal>[] };

export type DemoLayout = {
  /** "toolbar": one card holding the presets, the bar as its toolbar, the rows and a footer with the count. */
  barStyle: BarStyleId;
  /** "off" when presets are turned off. */
  presetsStyle: PresetStyleId | "off";
  view: ViewId;
  /**
   * Tabs only: a tab for filters that match no other tab (a shared link, a
   * view with a chip added). DealsDemo adds it last, with the current
   * filters, only while no tab matches.
   */
  customView: Omit<FilterPreset, "filters"> | null;
};

export type ResolvedDemo = {
  barProps: DemoBarProps;
  /** Inline variables for #demo-theme in this mode. Empty while every look knob is on the theme's choice. */
  cssVars: Record<string, string>;
  layout: DemoLayout;
};

export function resolve(config: DemoConfig, mode: Mode): ResolvedDemo {
  return { barProps: resolveBarProps(config), cssVars: resolveCssVars(config, mode), layout: resolveLayout(config) };
}

/* ── Props ───────────────────────────────────────────────────────────── */

/** The deal fields with their icons left out, for the "Field icons" switch. Built once, so the bar sees one array. */
export const dealFieldsWithoutIcons: readonly FilterBarField<Deal>[] = dealFields.map((field) => {
  const copy = { ...field };
  delete copy.icon;
  return copy;
});

/**
 * Everything the configuration passes to <FilterBar>, besides what the demo
 * passes itself (rows, value, onChange, now, motion). Every prop is set, so
 * nothing carries over from the last configuration: a prop at the bar's
 * default is passed as that default (or undefined).
 */
export function resolveBarProps(config: DemoConfig): DemoBarProps {
  const tabs = config.presets.enabled && config.presets.style === "tabs";
  return {
    fields: config.fieldIcons ? dealFields : dealFieldsWithoutIcons,
    presets: !config.presets.enabled ? [] : tabs ? [ALL_DEALS, ...config.presets.items] : config.presets.items,
    // Tabs: pressing the open one does nothing (it doesn't clear the view).
    togglePresets: tabs ? false : undefined,
    placeholder: tabs ? VIEW_PLACEHOLDER : PLACEHOLDER,
    operatorLabels: WORDINGS[config.wording].operatorLabels ?? undefined,
    messages: tabs ? VIEW_MESSAGES : undefined,
    showCounts: config.showCounts,
    showPresetCounts: config.presets.showCounts,
    maxVisibleChips: config.maxVisibleChips,
    hotkeys: config.hotkey ? undefined : false,
    undoTimeout: config.undoTimeout,
    classNames: classNamesFor(config.chipShape, tabs ? "tabs" : config.presets.enabled ? "buttons" : "off", config.barStyle),
  };
}

// Tailwind classes that reshape the bar's parts. Colours, the tab underline,
// focus rings and the toolbar's edge come from CSS (./rules.ts); these only
// change shape and layout.

/** Chips as one soft pill per filter, no lines inside. Each part keeps its own click target; its hover fill and focus ring are a smaller pill inside. */
export const PILL_CLASSNAMES: FilterBarClassNames = {
  chip: "rounded-full",
  chipDivider: "hidden",
  chipPart: "rounded-full px-[5px] first:pl-2.5",
  chipRemove: "rounded-full px-1.5 pointer-coarse:px-2.5",
  more: "rounded-full px-2.5",
};

/**
 * Presets as tabs: one line that scrolls sideways on phones (no scrollbar),
 * each tab as tall as the row. In a toolbar card the row is the card's
 * header; in a box it sits above the bar.
 */
export const TABS_CLASSNAMES = (toolbar: boolean): FilterBarClassNames => ({
  presets: `${toolbar ? "mb-0 px-1" : "px-0"} h-11 flex-nowrap gap-0 overflow-x-auto overscroll-x-none [scrollbar-width:none]`,
  preset: "h-full shrink-0 rounded-none px-2 gap-1.5",
});

/** Preset buttons at the top of a toolbar card: inset like the bar, with the toolbar's padding under them. */
export const TOOLBAR_BUTTONS_CLASSNAMES: FilterBarClassNames = {
  presets: "mb-0 px-1.5 pt-2 max-sm:px-3",
};

/**
 * The bar as a card's toolbar: flush, no box or fill of its own. Suggestions drop
 * from the toolbar's inner edge, under the filter icon, wherever the input
 * is (the bar sets their left edge inline, under the input, so this needs
 * the !); their width ends in the gap between the Company and Stage
 * headers. Phones: a panel joined to the toolbar, the card's full width,
 * with square corners, and the filter icon lines up with the chips.
 */
export const TOOLBAR_CLASSNAMES: FilterBarClassNames = {
  // No fill of its own: the card's shows, and so do its rounded corners when the bar is the card's top edge (presets off).
  bar: "rounded-none bg-transparent px-1.5 py-2 max-sm:px-3",
  addButton: "max-sm:-ml-1.5",
  suggestions: "sm:left-1.5! sm:w-[25.75rem] max-sm:mt-0 max-sm:rounded-none",
};

const classNamesCache = new Map<string, FilterBarClassNames | undefined>();

/** The classNames for a combination. One object per combination, so the bar sees the same one each render. */
export function classNamesFor(shape: ChipShapeId, presets: PresetStyleId | "off", bar: BarStyleId): FilterBarClassNames | undefined {
  const key = `${shape}/${presets}/${bar}`;
  if (!classNamesCache.has(key)) {
    const toolbar = bar === "toolbar";
    const parts: FilterBarClassNames[] = [
      shape === "pill" ? PILL_CLASSNAMES : {},
      presets === "tabs" ? TABS_CLASSNAMES(toolbar) : presets === "buttons" && toolbar ? TOOLBAR_BUTTONS_CLASSNAMES : {},
      toolbar ? TOOLBAR_CLASSNAMES : {},
    ];
    const merged: FilterBarClassNames = Object.assign({}, ...parts);
    classNamesCache.set(key, Object.keys(merged).length ? merged : undefined);
  }
  return classNamesCache.get(key);
}

/* ── Layout ──────────────────────────────────────────────────────────── */

export function resolveLayout(config: DemoConfig): DemoLayout {
  const presetsStyle = config.presets.enabled ? config.presets.style : "off";
  return {
    barStyle: config.barStyle,
    presetsStyle,
    view: config.view,
    customView: presetsStyle === "tabs" ? CUSTOM_VIEW : null,
  };
}

/* ── CSS variables ───────────────────────────────────────────────────── */

/**
 * The variables each look knob sets when it's off the theme's choice, in
 * this mode. Shadcn tokens restyle the demo's table too; --filter-bar-* the
 * bar; --demo-* the table and window. codegen() turns the same list into
 * --filter-bar-* only.
 */
export function overrideVars(config: DemoConfig, mode: Mode): Record<string, string> {
  const preset = THEME_PRESETS[config.base];
  const vars: Record<string, string> = {};

  if (config.font !== preset.font) {
    const font = FONTS[config.font];
    vars["--demo-font"] = font.family;
    vars["--demo-font-features"] = font.features;
    vars["--demo-tracking"] = font.tracking;
  }

  if (config.accent !== preset.accent) {
    const accent = ACCENTS[config.accent][mode];
    Object.assign(vars, {
      "--primary": accent.solid,
      "--primary-foreground": accent.onSolid,
      "--ring": accent.ring,
      "--filter-bar-accent": accent.solid,
      "--filter-bar-accent-ink": accent.onSolid,
      "--filter-bar-ring": accent.ring,
      "--filter-bar-range": accent.tint,
      // The pressed preset wears it too, so a new accent shows at rest, not only in menus and focus rings.
      "--filter-bar-pressed": accent.solid,
      "--filter-bar-pressed-ink": accent.onSolid,
      "--filter-bar-shadow-pressed": mode === "dark" ? `0 0 0 0.5px ${accent.solid}, 0 1px 2px 0 rgb(0 0 0 / 0.5)` : `0 0 0 1px ${accent.solid}`,
    });
    // Themes whose chips wear the accent's tint (Theme 3's clay pills) take the new one.
    if (TINTED_CHIPS[config.base]) {
      Object.assign(vars, {
        "--filter-bar-fill": accent.tint,
        "--filter-bar-chip-ink": accent.tintInk,
        "--filter-bar-chip-muted": accent.tintMuted,
      });
    }
  }

  if (config.corners !== preset.corners) {
    const corners = CORNERS[config.corners].values;
    Object.assign(vars, {
      "--radius": corners.bar,
      "--filter-bar-radius": corners.bar,
      "--filter-bar-radius-inner": corners.inner,
      "--filter-bar-preset-radius": corners.preset,
      "--demo-card-radius": corners.card,
      "--demo-button-radius": corners.inner,
    });
  }

  if (config.density !== preset.density) {
    const density = DENSITIES[config.density].values;
    Object.assign(vars, {
      "--filter-bar-control-height": density.control,
      "--filter-bar-item-height": density.item,
      "--demo-row-h": density.row,
      "--demo-head-h": density.head,
    });
  }

  return vars;
}

export function resolveCssVars(config: DemoConfig, mode: Mode): Record<string, string> {
  return overrideVars(config, mode);
}

/** Variables as a style attribute's text, the form the store saves for the boot script. */
export function toCssText(vars: Record<string, string>): string {
  return Object.entries(vars)
    .map(([name, value]) => `${name}: ${value};`)
    .join(" ");
}
