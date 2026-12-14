// The configurator's presets editor as plain functions: rename, delete,
// move, and "Save current filters as a preset". Each takes the current list
// and returns a new one (or the same list when nothing changes), so the
// store's checks (./validate.ts) see every edit, and the tests can run them
// without a browser.

import { filterToLabel, normalizeFilter, sameFilter, type Filter, type FieldDef } from "@/registry/filter-bar";
import { dealFields } from "../fields";
import { MAX_PRESET_LABEL, MAX_PRESETS, WORDINGS, type WordingId } from "./options";
import { ALL_DEALS, CUSTOM_VIEW } from "./presets";
import type { PresetItem } from "./types";
import { cleanLabel } from "./validate";

const fieldById = new Map(dealFields.map((field) => [field.id, field as unknown as FieldDef]));

/** Ids the demo's tabs use for themselves: a saved preset never takes one. */
const RESERVED_IDS: ReadonlySet<string> = new Set([ALL_DEALS.id, CUSTOM_VIEW.id]);

/** The preset with this label, or the same list when the label is empty, too long or unchanged. */
export function renamePreset(items: readonly PresetItem[], id: string, raw: string): readonly PresetItem[] {
  const label = cleanLabel(raw);
  const index = items.findIndex((item) => item.id === id);
  if (!label || index < 0 || items[index].label === label) return items;
  return items.map((item, i) => (i === index ? { ...item, label } : item));
}

/** The list without this preset. */
export function removePreset(items: readonly PresetItem[], id: string): readonly PresetItem[] {
  return items.some((item) => item.id === id) ? items.filter((item) => item.id !== id) : items;
}

/** The preset one place up (-1) or down (1). At either end, the same list. */
export function movePreset(items: readonly PresetItem[], id: string, by: -1 | 1): readonly PresetItem[] {
  const from = items.findIndex((item) => item.id === id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= items.length) return items;
  const next = [...items];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

/** The filters that can be saved: complete ones only, cleaned up against the deal fields. */
export function savableFilters(filters: readonly Filter[]): Filter[] {
  const out: Filter[] = [];
  for (const filter of filters) {
    const field = fieldById.get(filter.field);
    const clean = field ? normalizeFilter(filter, field) : null;
    if (clean && !out.some((other) => sameFilter(other, clean))) out.push(clean);
  }
  return out;
}

/** Same filters in any order: how the bar decides which preset is pressed. */
export function sameFilterSet(a: readonly Filter[], b: readonly Filter[]): boolean {
  return a.length === b.length && a.every((filter) => b.some((other) => sameFilter(filter, other)));
}

export type SaveCheck =
  | { ok: true; filters: Filter[] }
  /** No complete filter in the demo. */
  | { ok: false; reason: "no-filters" }
  /** The list holds MAX_PRESETS already. */
  | { ok: false; reason: "full" }
  /** A preset with exactly these filters exists. */
  | { ok: false; reason: "duplicate"; match: PresetItem };

/** Whether the demo's filters can be saved as a new preset, and if not, why. */
export function checkSave(items: readonly PresetItem[], current: readonly Filter[]): SaveCheck {
  const filters = savableFilters(current);
  if (filters.length === 0) return { ok: false, reason: "no-filters" };
  const match = items.find((item) => sameFilterSet(item.filters, filters));
  if (match) return { ok: false, reason: "duplicate", match };
  if (items.length >= MAX_PRESETS) return { ok: false, reason: "full" };
  return { ok: true, filters };
}

/** A fresh id: "saved-1", "saved-2"… never one in the list or one the tabs use. */
export function newPresetId(items: readonly PresetItem[]): string {
  const taken = new Set(items.map((item) => item.id));
  for (let n = 1; ; n++) {
    const id = `saved-${n}`;
    if (!taken.has(id) && !RESERVED_IDS.has(id)) return id;
  }
}

/** Shortens to the longest label a preset can have, with an ellipsis. */
function fit(label: string): string {
  return label.length <= MAX_PRESET_LABEL ? label : `${label.slice(0, MAX_PRESET_LABEL - 1).trimEnd()}…`;
}

/** One filter as the chip reads it, in this wording: "Value over $50,000". */
export function filterLabel(filter: Filter, wording: WordingId): string {
  const field = fieldById.get(filter.field);
  if (!field) return filter.field;
  return filterToLabel(filter, field, { operatorLabels: WORDINGS[wording].operatorLabels ?? undefined });
}

/** A name for filters nobody named yet: "Stage is Won", "Stage is Won and 1 more". */
export function suggestLabel(filters: readonly Filter[], wording: WordingId): string {
  const clean = savableFilters(filters);
  if (clean.length === 0) return "";
  const first = filterLabel(clean[0], wording);
  return fit(clean.length === 1 ? first : `${first} and ${clean.length - 1} more`);
}

/**
 * The list with the demo's filters added as a new preset at the end. An
 * empty label takes the suggested one. The same list when they can't be
 * saved (see checkSave).
 */
export function addPreset(items: readonly PresetItem[], raw: string, current: readonly Filter[], wording: WordingId): readonly PresetItem[] {
  const check = checkSave(items, current);
  if (!check.ok) return items;
  const label = cleanLabel(raw) ?? cleanLabel(fit(raw.replace(/\s+/g, " ").trim())) ?? suggestLabel(check.filters, wording);
  if (!label) return items;
  return [...items, { id: newPresetId(items), label, filters: check.filters }];
}
