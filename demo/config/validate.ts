// Checks for anything that comes from outside the code: a saved
// configuration (localStorage can hold anything, from any older version) and
// the configurator's edits. Every function returns a fresh object with keys
// in one order, so two equal configurations always serialise the same.

import { normalizeFilter, type Filter } from "@/registry/filter-bar";
import { dealFields } from "../fields";
import { isTheme } from "../theme";
import {
  ACCENT_IDS,
  BAR_STYLE_IDS,
  CHIP_SHAPE_IDS,
  CORNERS_IDS,
  DENSITY_IDS,
  FONT_IDS,
  MAX_PRESET_LABEL,
  MAX_PRESETS,
  MAX_VISIBLE_CHIPS,
  PRESET_STYLE_IDS,
  UNDO_TIMEOUT,
  VIEW_IDS,
  WORDING_IDS,
} from "./options";
import { THEME_PRESETS } from "./presets";
import type { DemoConfig, DemoConfigPatch, PresetItem, PresetsConfig } from "./types";

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const oneOf = <T extends string>(list: readonly T[], value: unknown): value is T => typeof value === "string" && (list as readonly string[]).includes(value);
const isWhole = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;

const fieldById = new Map(dealFields.map((field) => [field.id, field]));

/** A saved filter, cleaned up against the deal fields, or null if it doesn't fit them. */
function validFilter(raw: unknown): Filter | null {
  if (!isRecord(raw) || typeof raw.field !== "string") return null;
  const field = fieldById.get(raw.field);
  return field ? normalizeFilter(raw as Filter, field as Parameters<typeof normalizeFilter>[1]) : null;
}

/** A label as the editor keeps it: one line, trimmed, not empty, not too long. */
export function cleanLabel(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const label = raw.replace(/\s+/g, " ").trim();
  return label && label.length <= MAX_PRESET_LABEL ? label : null;
}

export function validPresetItem(raw: unknown): PresetItem | null {
  if (!isRecord(raw) || typeof raw.id !== "string" || !raw.id || !Array.isArray(raw.filters)) return null;
  const label = cleanLabel(raw.label);
  if (!label) return null;
  const filters: Filter[] = [];
  for (const item of raw.filters) {
    const filter = validFilter(item);
    if (!filter) return null;
    filters.push(filter);
  }
  return { id: raw.id, label, filters };
}

function validItems(raw: unknown): PresetItem[] | null {
  if (!Array.isArray(raw) || raw.length > MAX_PRESETS) return null;
  const out: PresetItem[] = [];
  for (const entry of raw) {
    const item = validPresetItem(entry);
    // Ids are React keys: two the same is a broken list.
    if (!item || out.some((other) => other.id === item.id)) return null;
    out.push(item);
  }
  return out;
}

function validPresets(raw: unknown): PresetsConfig | null {
  if (!isRecord(raw)) return null;
  const items = validItems(raw.items);
  if (typeof raw.enabled !== "boolean" || !oneOf(PRESET_STYLE_IDS, raw.style) || typeof raw.showCounts !== "boolean" || !items) return null;
  return { enabled: raw.enabled, style: raw.style, showCounts: raw.showCounts, items };
}

/**
 * A whole configuration, or null if any part of it is missing or wrong:
 * then the store falls back to the theme's preset rather than guessing.
 */
export function validateConfig(raw: unknown): DemoConfig | null {
  if (!isRecord(raw)) return null;
  const presets = validPresets(raw.presets);
  if (
    !isTheme(raw.base) ||
    !oneOf(ACCENT_IDS, raw.accent) ||
    !oneOf(CORNERS_IDS, raw.corners) ||
    !oneOf(DENSITY_IDS, raw.density) ||
    !oneOf(FONT_IDS, raw.font) ||
    !oneOf(CHIP_SHAPE_IDS, raw.chipShape) ||
    typeof raw.fieldIcons !== "boolean" ||
    !oneOf(WORDING_IDS, raw.wording) ||
    typeof raw.showCounts !== "boolean" ||
    !isWhole(raw.maxVisibleChips, MAX_VISIBLE_CHIPS.min, MAX_VISIBLE_CHIPS.max) ||
    !presets ||
    !oneOf(BAR_STYLE_IDS, raw.barStyle) ||
    !oneOf(VIEW_IDS, raw.view) ||
    typeof raw.hotkey !== "boolean" ||
    !isWhole(raw.undoTimeout, UNDO_TIMEOUT.min, UNDO_TIMEOUT.max)
  ) {
    return null;
  }
  return {
    base: raw.base,
    accent: raw.accent,
    corners: raw.corners,
    density: raw.density,
    font: raw.font,
    chipShape: raw.chipShape,
    fieldIcons: raw.fieldIcons,
    wording: raw.wording,
    showCounts: raw.showCounts,
    maxVisibleChips: raw.maxVisibleChips,
    presets,
    barStyle: raw.barStyle,
    view: raw.view,
    hotkey: raw.hotkey,
    undoTimeout: raw.undoTimeout,
  };
}

/**
 * The configuration with a patch applied. A value that doesn't fit is left
 * out and the current one kept, so a slip in the configurator can't break
 * the demo. Numbers are rounded and clamped into range.
 */
export function applyPatch(config: DemoConfig, patch: DemoConfigPatch): DemoConfig {
  const clamp = (value: unknown, range: { min: number; max: number }, fallback: number) =>
    typeof value === "number" && Number.isFinite(value) ? Math.min(range.max, Math.max(range.min, Math.round(value))) : fallback;
  const pick = <K extends keyof DemoConfig>(key: K, ok: (value: unknown) => boolean): DemoConfig[K] =>
    key in patch && ok((patch as Record<string, unknown>)[key]) ? ((patch as Record<string, unknown>)[key] as DemoConfig[K]) : config[key];
  const bool = (value: unknown) => typeof value === "boolean";

  let presets = config.presets;
  if (patch.presets) {
    const next = { ...presets, ...patch.presets };
    presets = {
      enabled: bool(next.enabled) ? next.enabled : presets.enabled,
      style: oneOf(PRESET_STYLE_IDS, next.style) ? next.style : presets.style,
      showCounts: bool(next.showCounts) ? next.showCounts : presets.showCounts,
      items: (patch.presets.items !== undefined && validItems(patch.presets.items)) || presets.items,
    };
  }

  return {
    base: config.base,
    accent: pick("accent", (value) => oneOf(ACCENT_IDS, value)),
    corners: pick("corners", (value) => oneOf(CORNERS_IDS, value)),
    density: pick("density", (value) => oneOf(DENSITY_IDS, value)),
    font: pick("font", (value) => oneOf(FONT_IDS, value)),
    chipShape: pick("chipShape", (value) => oneOf(CHIP_SHAPE_IDS, value)),
    fieldIcons: pick("fieldIcons", bool),
    wording: pick("wording", (value) => oneOf(WORDING_IDS, value)),
    showCounts: pick("showCounts", bool),
    maxVisibleChips: "maxVisibleChips" in patch ? clamp(patch.maxVisibleChips, MAX_VISIBLE_CHIPS, config.maxVisibleChips) : config.maxVisibleChips,
    presets,
    barStyle: pick("barStyle", (value) => oneOf(BAR_STYLE_IDS, value)),
    view: pick("view", (value) => oneOf(VIEW_IDS, value)),
    hotkey: pick("hotkey", bool),
    undoTimeout: "undoTimeout" in patch ? clamp(patch.undoTimeout, UNDO_TIMEOUT, config.undoTimeout) : config.undoTimeout,
  };
}

/** The same look and behaviour. The view (table or cards) doesn't count. */
export function sameConfig(a: DemoConfig, b: DemoConfig): boolean {
  return JSON.stringify({ ...a, view: null }) === JSON.stringify({ ...b, view: null });
}

/** Differs from the preset of the theme it started from. */
export function isEdited(config: DemoConfig): boolean {
  return !sameConfig(config, THEME_PRESETS[config.base]);
}
