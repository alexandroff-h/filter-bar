// Live counts: how many rows a candidate filter would leave, together with
// the filters already applied.

import {
  applyFilters,
  compileFilter,
  getFieldValue,
  normalizeFilter,
  operatorsFor,
  toOptionValues,
} from "./operators";
import type { FieldDef, Filter, MatchContext } from "./types";

export type Counter = {
  /** Rows left by the applied filters (minus the excluded one, if any). */
  total: number;
  /** Rows left if `candidate` were added. Incomplete candidates return `total`. */
  count(candidate: Filter): number;
  /** Option field: rows per option value among the remaining rows. */
  facet(fieldId: string): Map<string, number>;
};

export type CounterOptions = MatchContext & {
  /**
   * Leave one applied filter out. Used while a chip is being edited, so its
   * menu shows counts for the other filters plus each new choice.
   */
  exclude?: number;
};

/** Counts from rows you have in memory. Results are cached per counter. */
export function createCounter<TRow>(
  rows: readonly TRow[],
  filters: readonly Filter[],
  fields: readonly FieldDef<TRow>[],
  options: CounterOptions = {},
): Counter {
  const applied = options.exclude === undefined ? filters : filters.filter((_, i) => i !== options.exclude);
  const base = applyFilters(rows, applied, fields, options);
  const byId = new Map(fields.map((field) => [field.id, field]));
  const counts = new Map<string, number>();
  const facets = new Map<string, Map<string, number>>();

  return {
    total: base.length,
    count(candidate) {
      const field = byId.get(candidate.field);
      if (!field || !normalizeFilter(candidate, field as FieldDef)) return base.length;
      const key = JSON.stringify([candidate.field, candidate.op, candidate.value]);
      let n = counts.get(key);
      if (n === undefined) {
        const test = compileFilter(candidate, field, options);
        n = 0;
        for (const row of base) if (test(row)) n++;
        counts.set(key, n);
      }
      return n;
    },
    facet(fieldId) {
      let facet = facets.get(fieldId);
      if (facet) return facet;
      facet = new Map();
      const field = byId.get(fieldId);
      if (field) {
        for (const row of base) {
          // Same reading as matching: empty cells and empty list items are no value.
          for (const value of new Set(toOptionValues(getFieldValue(row, field)))) {
            facet.set(value, (facet.get(value) ?? 0) + 1);
          }
        }
      }
      facets.set(fieldId, facet);
      return facet;
    },
  };
}

/**
 * Counts from your own function, for data that lives on a server or in a
 * database. It gets the full filter list and returns how many rows match.
 * Keep it synchronous and fast (a cached facet query, an index lookup).
 */
export function createCounterFromFn(
  countRows: (filters: Filter[]) => number,
  filters: readonly Filter[],
  fields: readonly FieldDef[],
  options: Pick<CounterOptions, "exclude"> = {},
): Counter {
  const applied = options.exclude === undefined ? [...filters] : filters.filter((_, i) => i !== options.exclude);
  const byId = new Map(fields.map((field) => [field.id, field]));
  const cache = new Map<string, number>();
  const total = countRows(applied);
  const count = (candidate: Filter) => {
    const field = byId.get(candidate.field);
    if (!field || !normalizeFilter(candidate, field)) return total;
    const key = JSON.stringify([candidate.field, candidate.op, candidate.value]);
    let n = cache.get(key);
    if (n === undefined) {
      n = countRows([...applied, candidate]);
      cache.set(key, n);
    }
    return n;
  };
  return {
    total,
    count,
    facet(fieldId) {
      const field = byId.get(fieldId);
      const facet = new Map<string, number>();
      if (!field) return facet;
      // Ask with an operator the field offers, or count() treats the candidate
      // as invalid and returns total. "is" and a one-value "is any of" match
      // the same rows; with only negative operators, count what they leave out.
      const offered = new Set(operatorsFor(field).map((op) => op.id));
      const positive = offered.has("is") ? "is" : offered.has("any_of") ? "any_of" : null;
      const negative = offered.has("is_not") ? "is_not" : "none_of";
      for (const option of field.options ?? []) {
        const value = [option.value];
        facet.set(
          option.value,
          positive
            ? count({ field: fieldId, op: positive, value })
            : total - count({ field: fieldId, op: negative, value }),
        );
      }
      return facet;
    },
  };
}
