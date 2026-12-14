// Filters ⇄ URL query. One param per filter, keyed by field id, so links
// read like the bar does:
//
//   ?stage=none_of:Won,Lost&close=this_month&value=between:10000..50000
//
// The same field can appear twice (value > 10k and value < 50k). Params that
// aren't filters are left alone. Anything invalid in a URL is dropped.
//
// Numbers are plain decimals, as String(number) writes them: "-5", "1.5",
// "1e+21". Hex, binary, octal, "50k", ".5" and "1." are dropped. Operators
// without a value ignore one if it is there ("today:x" reads as today).

import { normalizeFilter, operatorsFor } from "./operators";
import type { FieldDef, Filter, FilterValue } from "./types";

export type UrlOptions = {
  /** Put before every field id, to keep filter params apart: "f." → ?f.stage=… */
  prefix?: string;
};

/** Escape commas and backslashes inside one list item. */
function escapeItem(item: string): string {
  return item.replace(/\\/g, "\\\\").replace(/,/g, "\\,");
}

function splitItems(text: string): string[] {
  const items: string[] = [];
  let current = "";
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === "\\" && i + 1 < text.length) {
      current += text[++i];
    } else if (char === ",") {
      items.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  items.push(current);
  return items;
}

/** The text after "op:" for a filter, or null for operators without a value. */
function encodeValue(filter: Filter, field: FieldDef): string | null {
  const kind = operatorsFor(field).find((def) => def.id === filter.op)?.value;
  const v = filter.value;
  switch (kind) {
    case "options":
      return (v as string[]).map(escapeItem).join(",");
    case "number-range":
    case "day-range":
      return `${(v as (number | string)[])[0]}..${(v as (number | string)[])[1]}`;
    case "none":
    case undefined:
      return null;
    default:
      return String(v);
  }
}

/** A plain decimal number, optionally with an exponent. */
const DECIMAL = /^[-+]?\d+(?:\.\d+)?(?:e[-+]?\d+)?$/i;

function readNumber(text: string): number | undefined {
  const trimmed = text.trim();
  if (!DECIMAL.test(trimmed)) return undefined;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : undefined;
}

/** "a..b" → [a, b]. Anything but exactly two bounds is undefined. */
function splitRange(raw: string): [string, string] | undefined {
  const parts = raw.split("..");
  return parts.length === 2 ? [parts[0], parts[1]] : undefined;
}

function decodeValue(raw: string | null, field: FieldDef, op: string): FilterValue | undefined {
  const kind = operatorsFor(field).find((def) => def.id === op)?.value;
  if (kind === undefined) return undefined;
  if (kind === "none") return null;
  if (raw === null) return undefined;
  switch (kind) {
    case "text":
    case "day":
      return raw;
    case "options":
      return splitItems(raw);
    case "number":
    case "days":
      return readNumber(raw);
    case "number-range": {
      const range = splitRange(raw);
      const lo = range && readNumber(range[0]);
      const hi = range && readNumber(range[1]);
      return lo === undefined || hi === undefined ? undefined : [lo, hi];
    }
    case "day-range":
      return splitRange(raw);
  }
}

/** Filters → [key, value] pairs, in order. Incomplete filters are skipped. */
export function filtersToParams(
  filters: readonly Filter[],
  fields: readonly FieldDef[],
  options: UrlOptions = {},
): [string, string][] {
  const byId = new Map(fields.map((field) => [field.id, field]));
  const pairs: [string, string][] = [];
  for (const filter of filters) {
    const field = byId.get(filter.field);
    const clean = field && normalizeFilter(filter, field);
    if (!field || !clean) continue;
    const value = encodeValue(clean, field);
    pairs.push([`${options.prefix ?? ""}${field.id}`, value === null ? clean.op : `${clean.op}:${value}`]);
  }
  return pairs;
}

/** Keep ":", ",", "." and "$" readable; they are safe in a query string. */
function encodePart(text: string): string {
  return encodeURIComponent(text).replace(/%3A/gi, ":").replace(/%2C/gi, ",").replace(/%24/g, "$");
}

/**
 * Write filters into a query string. Other params in `base` stay, in place;
 * old filter params are replaced. Returns "" or a string starting with "?".
 */
export function filtersToSearch(
  filters: readonly Filter[],
  fields: readonly FieldDef[],
  base: string | URLSearchParams = "",
  options: UrlOptions = {},
): string {
  const keys = new Set(fields.map((field) => `${options.prefix ?? ""}${field.id}`));
  const kept = [...new URLSearchParams(base)].filter(([key]) => !keys.has(key));
  const pairs = [...kept, ...filtersToParams(filters, fields, options)];
  if (pairs.length === 0) return "";
  return `?${pairs.map(([key, value]) => `${encodePart(key)}=${encodePart(value)}`).join("&")}`;
}

/** Read filters from a query string or URLSearchParams. Invalid ones are dropped. */
export function filtersFromSearch(
  search: string | URLSearchParams,
  fields: readonly FieldDef[],
  options: UrlOptions = {},
): Filter[] {
  const prefix = options.prefix ?? "";
  const byKey = new Map(fields.map((field) => [`${prefix}${field.id}`, field]));
  const filters: Filter[] = [];
  for (const [key, text] of new URLSearchParams(search)) {
    const field = byKey.get(key);
    if (!field) continue;
    const colon = text.indexOf(":");
    const op = colon === -1 ? text : text.slice(0, colon);
    const raw = colon === -1 ? null : text.slice(colon + 1);
    const value = decodeValue(raw, field, op);
    if (value === undefined) continue;
    const clean = normalizeFilter({ field: field.id, op: op as Filter["op"], value }, field);
    if (clean) filters.push(clean);
  }
  return filters;
}
