// How filters read: chip parts, suggestion labels, and the canonical text
// that the parser reads back to the same filter.

import { dayFromIso, partsFromDay, todayFrom, utcDate } from "./dates";
import { foldText, getOperator } from "./operators";
import { parseNumberText } from "./parse";
import type { FieldDef, Filter, MatchContext, OperatorId } from "./types";

export type FormatOptions = MatchContext & {
  /** BCP 47 locale for numbers and dates. Defaults to "en-US". */
  locale?: string;
  /** Replace operator labels, per field type: { date: { in_last: "within" } }. */
  operatorLabels?: Partial<Record<FieldDef["type"], Partial<Record<OperatorId, string>>>>;
  /** How many option labels to show before "+N". Defaults to 2. */
  maxLabels?: number;
};

/** The three readable parts of a chip. `value` is null when there is none. */
export type FilterDescription = {
  field: string;
  op: string;
  value: string | null;
  /** Option filters: every chosen option's label, in order. */
  labels?: string[];
};

export function operatorLabel(field: Pick<FieldDef, "type">, op: OperatorId, options?: FormatOptions): string {
  return options?.operatorLabels?.[field.type]?.[op] ?? getOperator(field.type, op)?.label ?? op;
}

export function formatNumber(field: Pick<FieldDef, "format">, value: number, options?: FormatOptions): string {
  if (field.format) return field.format(value);
  return new Intl.NumberFormat(options?.locale ?? "en-US", { maximumFractionDigits: 2 }).format(value);
}

/** "Dec 10", or "Dec 10, 2025" when it isn't this year. */
export function formatDay(iso: string, options?: FormatOptions): string {
  const day = dayFromIso(iso);
  if (day === null) return iso;
  const { year, month, day: date } = partsFromDay(day);
  const thisYear = partsFromDay(todayFrom(options)).year;
  return new Intl.DateTimeFormat(options?.locale ?? "en-US", {
    month: "short",
    day: "numeric",
    year: year === thisYear ? undefined : "numeric",
    timeZone: "UTC",
  }).format(utcDate(year, month - 1, date));
}

export function formatDays(n: number): string {
  return n === 1 ? "1 day" : `${n} days`;
}

export function optionLabel(field: Pick<FieldDef, "options">, value: string): string {
  return field.options?.find((option) => option.value === value)?.label ?? value;
}

/** "Anna, Ben +2". Labels are used whole; first names come from your labels. */
export function summarizeLabels(labels: string[], max = 2): string {
  const shown = labels.slice(0, Math.max(0, max));
  const rest = labels.length - shown.length;
  return [shown.join(", "), rest > 0 ? `+${rest}` : ""].filter(Boolean).join(" ");
}

/** The readable parts of a filter, for chips and screen-reader labels. */
export function describeFilter(filter: Filter, field: FieldDef, options?: FormatOptions): FilterDescription {
  const op = operatorLabel(field, filter.op, options);
  const base = { field: field.label, op };
  const v = filter.value;

  switch (field.type) {
    case "text":
      return { ...base, value: typeof v === "string" && v ? v : null };
    case "option": {
      const labels = Array.isArray(v) ? (v as string[]).map((value) => optionLabel(field, value)) : [];
      return { ...base, value: labels.length ? summarizeLabels(labels, options?.maxLabels) : null, labels };
    }
    case "number":
      if (filter.op === "between" && Array.isArray(v)) {
        return { ...base, value: `${formatNumber(field, v[0] as number, options)} – ${formatNumber(field, v[1] as number, options)}` };
      }
      return { ...base, value: typeof v === "number" ? formatNumber(field, v, options) : null };
    case "date":
      switch (filter.op) {
        case "today":
          return { ...base, value: "today" };
        case "this_week":
          return { ...base, value: "this week" };
        case "this_month":
          return { ...base, value: "this month" };
        case "in_last":
          return { ...base, value: typeof v === "number" ? formatDays(v) : null };
        case "older_than":
          return { ...base, value: typeof v === "number" ? `${formatDays(v)} ago` : null };
        case "between":
          return {
            ...base,
            value: Array.isArray(v) ? `${formatDay(v[0] as string, options)} – ${formatDay(v[1] as string, options)}` : null,
          };
        default:
          return { ...base, value: typeof v === "string" ? formatDay(v, options) : null };
      }
  }
}

/** "Stage is Negotiation". For labels and announcements. */
export function filterToLabel(filter: Filter, field: FieldDef, options?: FormatOptions): string {
  const { field: name, op, value, labels } = describeFilter(filter, field, options);
  const shown = labels && labels.length > 1 ? labels.join(", ") : value;
  return shown === null ? `${name} ${op}` : `${name} ${op} ${shown}`;
}

/**
 * 50000 → "50k", 1500000 → "1.5m", 12345 → "12345". Parses back exactly for
 * up to 6 decimals, or 7 significant digits below 1.
 */
export function compactNumber(n: number): string {
  for (const [suffix, size] of [["m", 1_000_000], ["k", 1_000]] as const) {
    if (Math.abs(n) >= size) {
      // At most 2 decimals before the suffix: "2.5k", never "12.345k".
      const text = `${Math.round((n / size) * 100) / 100}${suffix}`;
      if (parseNumberText(text) === n) return text;
    }
  }
  const plain = String(n);
  // The parser doesn't read exponents: 1e-7 → "0.0000001".
  return /e/i.test(plain) ? n.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 20 }) : plain;
}

/** Quote text the parser would otherwise read as grammar or strip quotes from. */
function quoteIf(text: string, needed: boolean): string {
  return needed || /^["“'‘]|["”'’]$/.test(text) ? `"${text}"` : text;
}

/**
 * Text that the parser turns back into this exact filter. Used when Tab
 * accepts a suggestion, so you can keep typing ("Owner is Anna, " + "Ben").
 */
export function filterToText(filter: Filter, field: FieldDef): string {
  const v = filter.value;
  const name = field.label;
  switch (field.type) {
    case "text": {
      const op = { contains: "contains", not_contains: "does not contain", is: "is", empty: "is empty" }[
        filter.op as "contains"
      ];
      if (filter.op === "empty") return `${name} ${op}`;
      // `is "empty"` is the word, not the empty check.
      const text = String(v ?? "");
      return `${name} ${op} ${quoteIf(text, filter.op === "is" && /^(?:empty|blank)\b/.test(foldText(text)))}`;
    }
    case "option": {
      const op = { is: "is", is_not: "is not", any_of: "is any of", none_of: "is none of" }[filter.op as "is"];
      const labels = Array.isArray(v) ? (v as string[]).map((value) => optionLabel(field, value)) : [];
      // "Acme, Inc." is one label, not two items.
      return `${name} ${op} ${labels.map((label) => quoteIf(label, /,|\sor\s/i.test(label))).join(", ")}`;
    }
    case "number":
      switch (filter.op) {
        case "between":
          return `${name} between ${compactNumber((v as number[])[0])} and ${compactNumber((v as number[])[1])}`;
        case "empty":
          return `${name} is empty`;
        default:
          return `${name} ${{ eq: "=", gt: ">", lt: "<" }[filter.op as "eq"]} ${compactNumber(v as number)}`;
      }
    case "date":
      switch (filter.op) {
        case "today":
          return `${name} is today`;
        case "this_week":
          return `${name} is this week`;
        case "this_month":
          return `${name} is this month`;
        case "in_last":
          return `${name} in the last ${formatDays(v as number)}`;
        case "older_than":
          return `${name} more than ${formatDays(v as number)} ago`;
        case "between":
          return `${name} between ${(v as string[])[0]} and ${(v as string[])[1]}`;
        case "before":
          return `${name} before ${v}`;
        case "after":
          return `${name} after ${v}`;
        default:
          return `${name} is ${v}`;
      }
  }
}

