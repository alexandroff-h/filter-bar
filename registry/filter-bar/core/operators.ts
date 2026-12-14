// Operators per field type, how each one matches a row, and how a filter's
// value is checked and cleaned up.

import {
  dayFromIso,
  isIsoDay,
  monthRange,
  pinToday,
  startOfWeek,
  toDay,
  todayFrom,
} from "./dates";
import type {
  FieldDef,
  FieldType,
  Filter,
  FilterValue,
  MatchContext,
  OperatorId,
} from "./types";

/** What kind of value an operator takes. */
export type ValueKind =
  | "none" // empty, today, this week, this month
  | "text"
  | "options"
  | "number"
  | "number-range"
  | "day"
  | "day-range"
  | "days"; // a whole number of days: in the last N days, more than N days ago

export type OperatorDef = {
  id: OperatorId;
  /** Shown in operator menus and chips: "is not", "is in the last". */
  label: string;
  value: ValueKind;
};

/** Every operator, per field type, in menu order. */
export const OPERATORS: Record<FieldType, readonly OperatorDef[]> = {
  text: [
    { id: "contains", label: "contains", value: "text" },
    { id: "not_contains", label: "does not contain", value: "text" },
    { id: "is", label: "is", value: "text" },
    { id: "empty", label: "is empty", value: "none" },
  ],
  option: [
    { id: "is", label: "is", value: "options" },
    { id: "is_not", label: "is not", value: "options" },
    { id: "any_of", label: "is any of", value: "options" },
    { id: "none_of", label: "is none of", value: "options" },
  ],
  number: [
    { id: "eq", label: "=", value: "number" },
    { id: "gt", label: ">", value: "number" },
    { id: "lt", label: "<", value: "number" },
    { id: "between", label: "is between", value: "number-range" },
    { id: "empty", label: "is empty", value: "none" },
  ],
  date: [
    { id: "is", label: "is", value: "day" },
    { id: "before", label: "is before", value: "day" },
    { id: "after", label: "is after", value: "day" },
    { id: "between", label: "is between", value: "day-range" },
    { id: "in_last", label: "is in the last", value: "days" },
    { id: "older_than", label: "is more than", value: "days" },
    { id: "today", label: "is", value: "none" },
    { id: "this_week", label: "is", value: "none" },
    { id: "this_month", label: "is", value: "none" },
  ],
};

/** Date operators that read as "is <something>" and live in the "is" menu. */
export const RELATIVE_DAY_OPERATORS = ["today", "this_week", "this_month"] as const;

const TODAY_OPERATORS: readonly OperatorId[] = ["in_last", "older_than", ...RELATIVE_DAY_OPERATORS];

/** Does what the filter matches depend on today's date ("today", "in the last 7 days")? */
export function readsToday(filter: Filter): boolean {
  return TODAY_OPERATORS.includes(filter.op);
}

const DEFAULT_OPERATOR: Record<FieldType, OperatorId> = {
  text: "contains",
  option: "is",
  number: "gt",
  date: "is",
};

export function defaultOperator(field: FieldDef): OperatorId {
  const allowed = operatorsFor(field);
  const preferred = DEFAULT_OPERATOR[field.type];
  return allowed.some((op) => op.id === preferred) ? preferred : allowed[0].id;
}

/** The operators a field offers, honouring `field.operators` (repeats count once). */
export function operatorsFor(field: Pick<FieldDef, "type" | "operators">): readonly OperatorDef[] {
  const all = OPERATORS[field.type];
  if (!field.operators?.length) return all;
  const picked = [...new Set(field.operators)]
    .map((id) => all.find((op) => op.id === id))
    .filter((op): op is OperatorDef => Boolean(op));
  return picked.length ? picked : all;
}

export function getOperator(type: FieldType, op: OperatorId): OperatorDef | undefined {
  return OPERATORS[type].find((def) => def.id === op);
}

/** Read a field's value from a row. */
export function getFieldValue<TRow>(row: TRow, field: FieldDef<TRow>): unknown {
  if (field.accessor) return field.accessor(row);
  if (row && typeof row === "object") {
    return (row as Record<string, unknown>)[field.id];
  }
  return undefined;
}

// ── Value checks ────────────────────────────────────────────────────────────

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isWholeDays(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

/**
 * Check a filter against its field and return a clean copy, or null if it
 * can't be used. Cleaning means: bounds of "between" in order, option values
 * deduplicated and matched to the field's spelling, blank option values
 * dropped, text trimmed.
 *
 * Use it on anything that comes from outside: the URL, saved views, an API.
 */
export function normalizeFilter(filter: Filter, field: FieldDef): Filter | null {
  if (!filter || filter.field !== field.id) return null;
  const def = operatorsFor(field).find((op) => op.id === filter.op);
  if (!def) return null;
  const value = normalizeValue(def.value, filter.value, field);
  if (value === undefined) return null;
  return { field: field.id, op: def.id, value };
}

/** Returns the cleaned value, or undefined if it doesn't fit the operator. */
function normalizeValue(
  kind: ValueKind,
  value: FilterValue | undefined,
  field: Pick<FieldDef, "options">,
): FilterValue | undefined {
  switch (kind) {
    case "none":
      return null;
    case "text": {
      if (typeof value !== "string") return undefined;
      const text = value.trim();
      // Accent marks on their own fold away to nothing, so they count as blank.
      return foldText(text) ? text : undefined;
    }
    case "options": {
      const raw = Array.isArray(value) ? value : typeof value === "string" ? [value] : null;
      if (!raw) return undefined;
      const out: string[] = [];
      for (const item of raw) {
        if (typeof item !== "string") return undefined;
        // A blank item is no value ("?tag=is:a," reads as "a").
        if (item.trim() === "") continue;
        const resolved = resolveOptionValue(item, field.options);
        if (resolved === undefined) return undefined;
        if (!out.includes(resolved)) out.push(resolved);
      }
      return out.length ? out : undefined;
    }
    case "number":
      return isFiniteNumber(value) ? value : undefined;
    case "number-range": {
      if (!Array.isArray(value) || value.length !== 2) return undefined;
      const [a, b] = value;
      if (!isFiniteNumber(a) || !isFiniteNumber(b)) return undefined;
      return a <= b ? [a, b] : [b, a];
    }
    case "day":
      return isIsoDay(value) ? value.trim() : undefined;
    case "day-range": {
      if (!Array.isArray(value) || value.length !== 2) return undefined;
      const [a, b] = value;
      if (!isIsoDay(a) || !isIsoDay(b)) return undefined;
      return dayFromIso(a)! <= dayFromIso(b)! ? [a.trim(), b.trim()] : [b.trim(), a.trim()];
    }
    case "days":
      return isWholeDays(value) ? value : undefined;
  }
}

/**
 * Match an option value to the field's own spelling. Without declared
 * options any value that isn't blank is accepted as is.
 */
function resolveOptionValue(value: string, options: FieldDef["options"]): string | undefined {
  if (value.trim() === "") return undefined;
  if (!options?.length) return value;
  const exact = options.find((option) => option.value === value);
  if (exact) return exact.value;
  const lower = value.toLowerCase();
  return options.find((option) => option.value.toLowerCase() === lower)?.value;
}

/** True when the filter has everything it needs to match rows. */
export function isComplete(filter: Filter, field: FieldDef): boolean {
  return normalizeFilter(filter, field) !== null;
}

// ── Matching ────────────────────────────────────────────────────────────────

/**
 * Combining accent marks (the Unicode "Combining Diacritical Marks" blocks).
 * Not \p{Diacritic}: that also holds "^", "`", "·" and "ー", and not \p{M}:
 * that also holds vowel signs in scripts like Devanagari.
 */
const ACCENTS = /[\u0300-\u036f\u1ab0-\u1aff\u1dc0-\u1dff\u20d0-\u20ff\ufe20-\ufe2f]/g;

/** Lowercase and drop accents, so "José" contains "jose". Punctuation stays. */
export function foldText(text: string): string {
  return text.normalize("NFD").replace(ACCENTS, "").toLowerCase();
}

function toText(value: unknown): string {
  if (value == null) return "";
  if (Array.isArray(value)) return value.map(toText).join(" ");
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

/** A cell's option values: one value or a list, without empty items. */
export function toOptionValues(value: unknown): string[] {
  if (value == null || value === "") return [];
  if (Array.isArray(value)) {
    return value.filter((item) => item != null && item !== "").map(String);
  }
  return [String(value)];
}

function toNumber(value: unknown): number | null {
  if (isFiniteNumber(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  if (typeof value === "bigint") return Number(value);
  return null;
}

/**
 * Build a fast matcher for one filter. Incomplete or invalid filters match
 * every row, so a half-made chip never empties the table.
 */
export function compileFilter<TRow>(
  filter: Filter,
  field: FieldDef<TRow>,
  ctx?: MatchContext,
): (row: TRow) => boolean {
  const clean = normalizeFilter(filter, field as FieldDef);
  if (!clean) return () => true;
  const read = (row: TRow) => getFieldValue(row, field);
  const value = clean.value;

  switch (field.type) {
    case "text": {
      if (clean.op === "empty") return (row) => toText(read(row)).trim() === "";
      const needle = foldText(value as string);
      if (clean.op === "contains") return (row) => foldText(toText(read(row))).includes(needle);
      if (clean.op === "not_contains") return (row) => !foldText(toText(read(row))).includes(needle);
      // "is": whole value, ignoring case, accents and outer spaces.
      return (row) => foldText(toText(read(row)).trim()) === needle;
    }

    case "option": {
      const wanted = new Set(value as string[]);
      const hasAny = (row: TRow) => toOptionValues(read(row)).some((v) => wanted.has(v));
      // "is" with several values behaves like "is any of", "is not" like
      // "is none of". The bar switches the operator for you; this keeps
      // hand-written filters honest too.
      if (clean.op === "is" || clean.op === "any_of") return hasAny;
      return (row) => !hasAny(row);
    }

    case "number": {
      if (clean.op === "empty") return (row) => toNumber(read(row)) === null;
      const test = numberTest(clean.op, value);
      return (row) => {
        const n = toNumber(read(row));
        return n !== null && test(n);
      };
    }

    case "date": {
      // Only relative dates ("today", "in the last 7 days") read the clock.
      const test = dayTest(clean.op, value, () => todayFrom(ctx), ctx?.weekStartsOn ?? 1);
      return (row) => {
        const day = toDay(read(row));
        return day !== null && test(day);
      };
    }
  }
}

function numberTest(op: OperatorId, value: FilterValue): (n: number) => boolean {
  switch (op) {
    case "eq":
      return (n) => n === value;
    case "gt":
      return (n) => n > (value as number);
    case "lt":
      return (n) => n < (value as number);
    case "between": {
      const [lo, hi] = value as [number, number];
      return (n) => n >= lo && n <= hi;
    }
    default:
      return () => true;
  }
}

function dayTest(
  op: OperatorId,
  value: FilterValue,
  getToday: () => number,
  weekStartsOn: 0 | 1,
): (day: number) => boolean {
  switch (op) {
    case "is": {
      const target = dayFromIso(value as string)!;
      return (day) => day === target;
    }
    case "before": {
      const target = dayFromIso(value as string)!;
      return (day) => day < target;
    }
    case "after": {
      const target = dayFromIso(value as string)!;
      return (day) => day > target;
    }
    case "between": {
      const [from, to] = (value as [string, string]).map((iso) => dayFromIso(iso)!);
      return (day) => day >= from && day <= to;
    }
    case "in_last": {
      // "In the last 7 days" is today and the 6 days before it.
      const n = value as number;
      const today = getToday();
      return (day) => day <= today && day > today - n;
    }
    case "older_than": {
      // "More than 14 days ago": 15 or more days before today.
      const n = value as number;
      const today = getToday();
      return (day) => day < today - n;
    }
    case "today": {
      const today = getToday();
      return (day) => day === today;
    }
    case "this_week": {
      const start = startOfWeek(getToday(), weekStartsOn);
      return (day) => day >= start && day <= start + 6;
    }
    case "this_month": {
      const [start, end] = monthRange(getToday());
      return (day) => day >= start && day <= end;
    }
    default:
      return () => true;
  }
}

/** Does one row pass one filter? Prefer `compileFilters` for many rows. */
export function matchFilter<TRow>(
  row: TRow,
  filter: Filter,
  field: FieldDef<TRow>,
  ctx?: MatchContext,
): boolean {
  return compileFilter(filter, field, ctx)(row);
}

/**
 * Build one predicate for a list of filters (all must pass). Filters on
 * unknown fields are ignored.
 */
export function compileFilters<TRow>(
  filters: readonly Filter[],
  fields: readonly FieldDef<TRow>[],
  ctx?: MatchContext,
): (row: TRow) => boolean {
  const byId = new Map(fields.map((field) => [field.id, field]));
  const tests: ((row: TRow) => boolean)[] = [];
  // Every filter in the list sees the same "today", read only if one needs it.
  const pinned = pinToday(ctx);
  for (const filter of filters) {
    const field = byId.get(filter.field);
    if (field) tests.push(compileFilter(filter, field, pinned));
  }
  if (tests.length === 0) return () => true;
  return (row) => tests.every((test) => test(row));
}

/** Rows that pass every filter. */
export function applyFilters<TRow>(
  rows: readonly TRow[],
  filters: readonly Filter[],
  fields: readonly FieldDef<TRow>[],
  ctx?: MatchContext,
): TRow[] {
  const test = compileFilters(filters, fields, ctx);
  return rows.filter(test);
}

// ── Changing parts of a filter ──────────────────────────────────────────────

/**
 * Switch a filter's operator and keep as much of its value as still makes
 * sense: "is" → "is not" keeps the options, "> 50k" → "between" keeps 50k.
 * When nothing fits, the value is cleared (and the chip asks for one).
 */
export function changeOperator(filter: Filter, op: OperatorId, field: FieldDef): Filter {
  const to = getOperator(field.type, op);
  const from = getOperator(field.type, filter.op);
  if (!to) return filter;
  const value = from ? convertValue(from.value, to.value, filter.value) : null;
  return { field: filter.field, op, value };
}

function convertValue(from: ValueKind, to: ValueKind, value: FilterValue): FilterValue {
  if (to === "none") return null;
  if (from === to) return value;
  if (from === "number" && to === "number-range" && typeof value === "number") return [value, value];
  if (from === "number-range" && to === "number" && Array.isArray(value)) return value[0] as number;
  if (from === "day" && to === "day-range" && typeof value === "string") return [value, value];
  if (from === "day-range" && to === "day" && Array.isArray(value)) return value[0] as string;
  return null;
}

/**
 * Point a filter at another field and keep what still fits: same type keeps
 * the operator and value; options keep the values the new field also has.
 */
export function changeField(filter: Filter, field: FieldDef, from?: FieldDef): Filter {
  if (from && from.type === field.type && operatorsFor(field).some((op) => op.id === filter.op)) {
    const moved = { ...filter, field: field.id };
    if (field.type === "option" && Array.isArray(filter.value)) {
      const kept = (filter.value as string[])
        .map((v) => resolveOptionValue(v, field.options))
        .filter((v): v is string => v !== undefined);
      return { ...moved, value: kept.length ? kept : null };
    }
    return moved;
  }
  return { field: field.id, op: defaultOperator(field), value: null };
}

/**
 * Option filters read best with the operator matching the count:
 * one value "is", several "is any of".
 */
export function fitOptionOperator(filter: Filter): Filter {
  if (!Array.isArray(filter.value)) return filter;
  const many = filter.value.length > 1;
  if (many && filter.op === "is") return { ...filter, op: "any_of" };
  if (many && filter.op === "is_not") return { ...filter, op: "none_of" };
  if (!many && filter.op === "any_of") return { ...filter, op: "is" };
  if (!many && filter.op === "none_of") return { ...filter, op: "is_not" };
  return filter;
}

const OPTION_OPERATORS: readonly OperatorId[] = ["is", "is_not", "any_of", "none_of"];

/**
 * Two filters are written the same way. Option lists compare in any order
 * ("Won, Lost" is "Lost, Won"); every other value must match exactly.
 */
export function sameFilter(a: Filter, b: Filter): boolean {
  if (a.field !== b.field || a.op !== b.op) return false;
  if (OPTION_OPERATORS.includes(a.op) && Array.isArray(a.value) && Array.isArray(b.value)) {
    return JSON.stringify([...a.value].sort()) === JSON.stringify([...b.value].sort());
  }
  return JSON.stringify(a.value) === JSON.stringify(b.value);
}

/**
 * The same filters, in any order: how the bar decides which preset is
 * pressed. Use it to tell whether the filters match a preset of yours.
 */
export function sameFilters(a: readonly Filter[], b: readonly Filter[]): boolean {
  return a.length === b.length && a.every((filter) => b.some((other) => sameFilter(filter, other)));
}
