// operators.ts: every operator of every field type, how filters are checked
// and cleaned, and how a filter's parts change.
//
// Tests encode the intended behaviour from PLAN.md ("Operators per type") and
// the doc comments in core/, not whatever the code happens to do today.

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  OPERATORS,
  applyFilters,
  changeField,
  changeOperator,
  compileFilter,
  compileFilters,
  defaultOperator,
  fitOptionOperator,
  getFieldValue,
  getOperator,
  isComplete,
  matchFilter,
  normalizeFilter,
  operatorsFor,
  sameFilter,
  type FieldDef,
  type Filter,
  type FilterValue,
  type MatchContext,
  type OperatorId,
} from "@/registry/filter-bar/core";
import { NOW, fields, rows, type Row } from "./fixtures";

// ── Helpers ─────────────────────────────────────────────────────────────────

const ctx: MatchContext = { now: NOW }; // Thu 10 Dec 2026 15:30, local

const F = (id: string) => {
  const field = fields.find((f) => f.id === id);
  if (!field) throw new Error(`no field ${id}`);
  return field;
};

/** Build a filter without fighting the types: adversarial values on purpose. */
const flt = (field: string, op: string, value: unknown): Filter =>
  ({ field, op, value }) as unknown as Filter;

/** First word of the company of every row that passes: short and readable. */
const pick = (filters: Filter[], c: MatchContext = ctx) =>
  applyFilters(rows, filters, fields, c).map((r) => r.company.split(" ")[0]);

const ALL = ["Northwind", "Halcyon", "Bluepeak", "Kestrel", "Café"];

/** ISO day + n days. */
function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** Every ISO day from `from` to `to`, both included. */
function days(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

/** A local wall-clock time (month 1–12), whatever the current zone. */
const local = (y: number, m: number, d: number, h = 12, mi = 0, s = 0, ms = 0) =>
  new Date(y, m - 1, d, h, mi, s, ms);

type DayRow = { d: unknown };
const dayField: FieldDef<DayRow> = { id: "d", label: "Day", type: "date" };

/** Which days in [from, to] pass a date filter. */
function matchingDays(
  op: OperatorId,
  value: FilterValue,
  c: MatchContext,
  from: string,
  to: string,
): string[] {
  const test = compileFilter({ field: "d", op, value }, dayField, c);
  return days(from, to).filter((d) => test({ d }));
}

const matchesDay = (value: unknown, op: OperatorId, filterValue: FilterValue, c: MatchContext = ctx) =>
  matchFilter({ d: value }, { field: "d", op, value: filterValue }, dayField, c);

/** Run `fn` with the process in another time zone, then put it back. */
function inZone<T>(tz: string, fn: () => T): T {
  vi.stubEnv("TZ", tz);
  try {
    return fn();
  } finally {
    vi.unstubAllEnvs();
  }
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

// ── Operator catalogue ──────────────────────────────────────────────────────

describe("OPERATORS", () => {
  it("lists exactly the operators from the spec, per type, in menu order", () => {
    const ids = (type: keyof typeof OPERATORS) => OPERATORS[type].map((op) => op.id);
    expect(ids("text")).toEqual(["contains", "not_contains", "is", "empty"]);
    expect(ids("option")).toEqual(["is", "is_not", "any_of", "none_of"]);
    expect(ids("number")).toEqual(["eq", "gt", "lt", "between", "empty"]);
    expect(ids("date")).toEqual([
      "is",
      "before",
      "after",
      "between",
      "in_last",
      "older_than",
      "today",
      "this_week",
      "this_month",
    ]);
  });

  it("labels read like the spec", () => {
    const label = (type: keyof typeof OPERATORS, id: OperatorId) => getOperator(type, id)?.label;
    expect(label("text", "contains")).toBe("contains");
    expect(label("text", "not_contains")).toBe("does not contain");
    expect(label("text", "empty")).toBe("is empty");
    expect(label("option", "is_not")).toBe("is not");
    expect(label("option", "any_of")).toBe("is any of");
    expect(label("option", "none_of")).toBe("is none of");
    expect(label("number", "eq")).toBe("=");
    expect(label("number", "gt")).toBe(">");
    expect(label("number", "lt")).toBe("<");
    expect(label("number", "between")).toBe("is between");
    expect(label("date", "before")).toBe("is before");
    expect(label("date", "after")).toBe("is after");
    expect(label("date", "in_last")).toBe("is in the last");
  });

  it("gives every operator the value kind the types promise", () => {
    const kinds = Object.fromEntries(
      (Object.keys(OPERATORS) as (keyof typeof OPERATORS)[]).map((type) => [
        type,
        Object.fromEntries(OPERATORS[type].map((op) => [op.id, op.value])),
      ]),
    );
    expect(kinds).toEqual({
      text: { contains: "text", not_contains: "text", is: "text", empty: "none" },
      option: { is: "options", is_not: "options", any_of: "options", none_of: "options" },
      number: { eq: "number", gt: "number", lt: "number", between: "number-range", empty: "none" },
      date: {
        is: "day",
        before: "day",
        after: "day",
        between: "day-range",
        in_last: "days",
        older_than: "days",
        today: "none",
        this_week: "none",
        this_month: "none",
      },
    });
  });

  it("getOperator finds operators only on their own type", () => {
    expect(getOperator("number", "gt")?.id).toBe("gt");
    expect(getOperator("text", "gt")).toBeUndefined();
    expect(getOperator("option", "contains")).toBeUndefined();
    expect(getOperator("date", "empty")).toBeUndefined();
    expect(getOperator("text", "nope" as OperatorId)).toBeUndefined();
  });
});

describe("operatorsFor", () => {
  it("offers every operator of the type when the field sets none", () => {
    expect(operatorsFor(F("name"))).toBe(OPERATORS.text);
    expect(operatorsFor(F("value"))).toBe(OPERATORS.number);
    expect(operatorsFor({ type: "date", operators: [] })).toBe(OPERATORS.date);
  });

  it("limits and reorders to field.operators", () => {
    const ops = operatorsFor({ type: "number", operators: ["lt", "gt"] });
    expect(ops.map((op) => op.id)).toEqual(["lt", "gt"]);
    expect(ops[0]).toBe(getOperator("number", "lt"));
  });

  it("drops ids that are unknown or belong to another type", () => {
    const ops = operatorsFor({ type: "text", operators: ["gt", "contains", "nope" as OperatorId, "today"] });
    expect(ops.map((op) => op.id)).toEqual(["contains"]);
  });

  it("falls back to every operator when none of the listed ids fit", () => {
    expect(operatorsFor({ type: "text", operators: ["gt", "today"] })).toBe(OPERATORS.text);
  });

  it("never lists the same operator twice", () => {
    // A menu with a repeated item (and a repeated React key) is a visible bug.
    const ops = operatorsFor({ type: "option", operators: ["is", "is_not", "is"] });
    expect(ops.map((op) => op.id)).toEqual(["is", "is_not"]);
  });
});

describe("defaultOperator", () => {
  it("picks the natural default per type", () => {
    expect(defaultOperator(F("name"))).toBe("contains");
    expect(defaultOperator(F("stage"))).toBe("is");
    expect(defaultOperator(F("owner"))).toBe("is");
    expect(defaultOperator(F("value"))).toBe("gt");
    expect(defaultOperator(F("closeDate"))).toBe("is");
  });

  it("honours field.operators: the first allowed one when the usual default is not offered", () => {
    expect(defaultOperator({ id: "v", label: "V", type: "number", operators: ["between", "eq"] })).toBe("between");
    expect(defaultOperator({ id: "t", label: "T", type: "text", operators: ["empty"] })).toBe("empty");
    expect(defaultOperator({ id: "d", label: "D", type: "date", operators: ["in_last", "today"] })).toBe("in_last");
    expect(defaultOperator({ id: "o", label: "O", type: "option", operators: ["none_of"] })).toBe("none_of");
  });

  it("is always one of the operators the field offers", () => {
    const variants: FieldDef[] = [
      { id: "a", label: "A", type: "text", operators: ["not_contains", "is"] },
      { id: "b", label: "B", type: "number", operators: ["gt"] },
      { id: "c", label: "C", type: "date", operators: ["this_month"] },
      { id: "d", label: "D", type: "text", operators: ["gt"] }, // nothing fits → all
    ];
    for (const field of variants) {
      expect(operatorsFor(field).map((op) => op.id)).toContain(defaultOperator(field));
    }
  });
});

// ── getFieldValue ───────────────────────────────────────────────────────────

describe("getFieldValue", () => {
  it("reads row[id] by default", () => {
    expect(getFieldValue(rows[1], F("value"))).toBe(185000);
    expect(getFieldValue(rows[4], F("value"))).toBeNull();
  });

  it("uses the accessor when there is one", () => {
    expect(getFieldValue(rows[2], F("owner"))).toEqual(["anna", "carla"]);
  });

  it("returns undefined for rows that are not objects", () => {
    const field: FieldDef = { id: "x", label: "X", type: "text" };
    expect(getFieldValue(null, field)).toBeUndefined();
    expect(getFieldValue(undefined, field)).toBeUndefined();
    expect(getFieldValue(42, field)).toBeUndefined();
    expect(getFieldValue({}, field)).toBeUndefined();
  });
});

// ── normalizeFilter ─────────────────────────────────────────────────────────

describe("normalizeFilter: rejecting", () => {
  it("rejects missing filters, another field's filter and unknown operators", () => {
    expect(normalizeFilter(null as unknown as Filter, F("name"))).toBeNull();
    expect(normalizeFilter(undefined as unknown as Filter, F("name"))).toBeNull();
    expect(normalizeFilter(flt("company", "contains", "x"), F("name"))).toBeNull();
    expect(normalizeFilter(flt("name", "bogus", "x"), F("name"))).toBeNull();
  });

  it("rejects an operator that belongs to another type", () => {
    expect(normalizeFilter(flt("name", "gt", 5), F("name"))).toBeNull();
    expect(normalizeFilter(flt("value", "contains", "5"), F("value"))).toBeNull();
    expect(normalizeFilter(flt("stage", "today", null), F("stage"))).toBeNull();
    expect(normalizeFilter(flt("closeDate", "empty", null), F("closeDate"))).toBeNull();
  });

  it("rejects an operator the field does not offer", () => {
    const field: FieldDef = { id: "t", label: "T", type: "text", operators: ["contains"] };
    expect(normalizeFilter(flt("t", "is", "x"), field)).toBeNull();
    expect(normalizeFilter(flt("t", "contains", "x"), field)).not.toBeNull();
  });

  it.each([
    ["empty string", ""],
    ["only spaces", "   "],
    ["tabs and newlines", "\t\n "],
    ["null", null],
    ["a number", 5],
    ["an array", ["x"]],
  ])("text: rejects %s", (_, value) => {
    for (const op of ["contains", "not_contains", "is"]) {
      expect(normalizeFilter(flt("name", op, value), F("name"))).toBeNull();
    }
  });

  it.each([
    ["an empty list", []],
    ["null", null],
    ["a number", 5],
    ["a list with a number", ["Won", 5]],
    ["a list with null", [null]],
    ["an unknown option", ["Bogus"]],
    ["an unknown single string", "Bogus"],
    ["a label instead of a value", ["Anna Kovalenko"]],
  ])("option: rejects %s", (_, value) => {
    const field = String(value).includes("Anna") ? F("owner") : F("stage");
    for (const op of ["is", "is_not", "any_of", "none_of"]) {
      expect(normalizeFilter(flt(field.id, op, value), field)).toBeNull();
    }
  });

  it.each([
    ["NaN", NaN],
    ["Infinity", Infinity],
    ["-Infinity", -Infinity],
    ["a numeric string", "50000"],
    ["a suffixed string", "50k"],
    ["null", null],
    ["a pair", [1, 2]],
  ])("number: rejects %s for =, >, <", (_, value) => {
    for (const op of ["eq", "gt", "lt"]) {
      expect(normalizeFilter(flt("value", op, value), F("value"))).toBeNull();
    }
  });

  it.each([
    ["a single number", 5],
    ["one bound", [5]],
    ["three bounds", [1, 2, 3]],
    ["a NaN bound", [1, NaN]],
    ["an infinite bound", [1, Infinity]],
    ["a null bound", [null, 5]],
    ["string bounds", ["1", "5"]],
    ["a text range", "1-5"],
    ["null", null],
  ])("number between: rejects %s", (_, value) => {
    expect(normalizeFilter(flt("value", "between", value), F("value"))).toBeNull();
  });

  it.each([
    ["Feb 30", "2026-02-30"],
    ["Feb 29 in a common year", "2026-02-29"],
    ["Apr 31", "2026-04-31"],
    ["month 13", "2026-13-01"],
    ["month 0", "2026-00-10"],
    ["day 0", "2026-12-00"],
    ["day 32", "2026-12-32"],
    ["single-digit day", "2026-12-1"],
    ["two-digit year", "26-12-10"],
    ["slashes", "2026/12/10"],
    ["US order", "12/10/2026"],
    ["a full date-time", "2026-12-10T10:00:00Z"],
    ["words", "today"],
    ["empty", ""],
    ["null", null],
    ["a number", 20261210],
    ["a Date", new Date(2026, 11, 10)],
  ])("date is/before/after: rejects %s", (_, value) => {
    for (const op of ["is", "before", "after"]) {
      expect(normalizeFilter(flt("closeDate", op, value), F("closeDate"))).toBeNull();
    }
  });

  it.each([
    ["one bound", ["2026-12-01"]],
    ["three bounds", ["2026-12-01", "2026-12-02", "2026-12-03"]],
    ["an invalid bound", ["2026-12-01", "2026-02-30"]],
    ["an empty bound", ["", "2026-12-01"]],
    ["a single day", "2026-12-01"],
    ["null", null],
  ])("date between: rejects %s", (_, value) => {
    expect(normalizeFilter(flt("closeDate", "between", value), F("closeDate"))).toBeNull();
  });

  it.each([
    ["a fraction", 1.5],
    ["a negative", -1],
    ["a numeric string", "7"],
    ["a suffixed string", "7d"],
    ["NaN", NaN],
    ["Infinity", Infinity],
    ["null", null],
  ])("date in the last / more than: rejects %s", (_, value) => {
    for (const op of ["in_last", "older_than"]) {
      expect(normalizeFilter(flt("lastActivity", op, value), F("lastActivity"))).toBeNull();
    }
  });
});

describe("normalizeFilter: cleaning", () => {
  it("trims text", () => {
    expect(normalizeFilter(flt("name", "contains", "  pilot \n"), F("name"))).toStrictEqual({
      field: "name",
      op: "contains",
      value: "pilot",
    });
  });

  it("keeps inner spaces, case and accents in text (matching folds them, not cleaning)", () => {
    expect(normalizeFilter(flt("name", "is", " José  Deal "), F("name"))?.value).toBe("José  Deal");
  });

  it("sets the value to null for operators that take none", () => {
    expect(normalizeFilter(flt("name", "empty", "leftover"), F("name"))?.value).toBeNull();
    expect(normalizeFilter(flt("value", "empty", 5), F("value"))?.value).toBeNull();
    for (const op of ["today", "this_week", "this_month"]) {
      expect(normalizeFilter(flt("closeDate", op, "2026-12-10"), F("closeDate"))).toStrictEqual({
        field: "closeDate",
        op,
        value: null,
      });
    }
  });

  it("turns a single option string into a list", () => {
    expect(normalizeFilter(flt("stage", "is", "Won"), F("stage"))?.value).toEqual(["Won"]);
  });

  it("matches option values to the field's own spelling", () => {
    expect(normalizeFilter(flt("stage", "is", ["negotiation"]), F("stage"))?.value).toEqual(["Negotiation"]);
    expect(normalizeFilter(flt("stage", "is", "LOST"), F("stage"))?.value).toEqual(["Lost"]);
    expect(normalizeFilter(flt("owner", "any_of", ["ANNA", "Ben"]), F("owner"))?.value).toEqual(["anna", "ben"]);
  });

  it("deduplicates option values after matching the spelling, keeping first-seen order", () => {
    expect(
      normalizeFilter(flt("stage", "any_of", ["won", "Lost", "Won", "WON", "lost"]), F("stage"))?.value,
    ).toEqual(["Won", "Lost"]);
  });

  it("accepts any option value as is when the field declares no options", () => {
    const tags: FieldDef = { id: "tag", label: "Tag", type: "option" };
    expect(normalizeFilter(flt("tag", "is", ["Anything", "anything", "Anything"]), tags)?.value).toEqual([
      "Anything",
      "anything",
    ]);
    const emptyOptions: FieldDef = { id: "tag", label: "Tag", type: "option", options: [] };
    expect(normalizeFilter(flt("tag", "is", ["x"]), emptyOptions)?.value).toEqual(["x"]);
  });

  it("treats an empty option value as missing, even without declared options", () => {
    // Spec: a half-made filter never empties the table. A blank value is
    // half-made, so it must not become a filter that matches no row.
    const tags: FieldDef = { id: "tag", label: "Tag", type: "option" };
    expect(normalizeFilter(flt("tag", "is", [""]), tags)).toBeNull();
    expect(normalizeFilter(flt("tag", "is", "   "), tags)).toBeNull();
    expect(normalizeFilter(flt("tag", "any_of", ["", " "]), tags)).toBeNull();
    // Blank items next to real ones are dropped, not fatal.
    expect(normalizeFilter(flt("tag", "any_of", ["a", ""]), tags)?.value).toEqual(["a"]);
    expect(normalizeFilter(flt("stage", "any_of", ["Won", " "]), F("stage"))?.value).toEqual(["Won"]);
  });

  it("keeps valid numbers, negatives and zero", () => {
    expect(normalizeFilter(flt("value", "gt", 50000), F("value"))?.value).toBe(50000);
    expect(normalizeFilter(flt("value", "lt", -250.5), F("value"))?.value).toBe(-250.5);
    expect(normalizeFilter(flt("value", "eq", 0), F("value"))?.value).toBe(0);
  });

  it("puts swapped number bounds in order", () => {
    expect(normalizeFilter(flt("value", "between", [64000, 2500]), F("value"))?.value).toEqual([2500, 64000]);
    expect(normalizeFilter(flt("value", "between", [-10, -20]), F("value"))?.value).toEqual([-20, -10]);
    expect(normalizeFilter(flt("value", "between", [5, 5]), F("value"))?.value).toEqual([5, 5]);
    expect(normalizeFilter(flt("value", "between", [1, 2]), F("value"))?.value).toEqual([1, 2]);
  });

  it("keeps real days, leap days included, and trims them", () => {
    expect(normalizeFilter(flt("closeDate", "is", " 2026-12-10 "), F("closeDate"))?.value).toBe("2026-12-10");
    expect(normalizeFilter(flt("closeDate", "before", "2028-02-29"), F("closeDate"))?.value).toBe("2028-02-29");
    expect(normalizeFilter(flt("closeDate", "after", "2000-02-29"), F("closeDate"))?.value).toBe("2000-02-29");
    expect(normalizeFilter(flt("closeDate", "is", "1900-02-29"), F("closeDate"))).toBeNull();
  });

  it("puts swapped day bounds in order and trims them", () => {
    expect(normalizeFilter(flt("closeDate", "between", ["2026-12-31", " 2026-12-01"]), F("closeDate"))?.value).toEqual([
      "2026-12-01",
      "2026-12-31",
    ]);
    expect(normalizeFilter(flt("closeDate", "between", ["2027-01-01", "2026-12-31"]), F("closeDate"))?.value).toEqual([
      "2026-12-31",
      "2027-01-01",
    ]);
    expect(normalizeFilter(flt("closeDate", "between", ["2026-12-05", "2026-12-05"]), F("closeDate"))?.value).toEqual([
      "2026-12-05",
      "2026-12-05",
    ]);
  });

  it("keeps whole day counts", () => {
    expect(normalizeFilter(flt("lastActivity", "in_last", 7), F("lastActivity"))?.value).toBe(7);
    expect(normalizeFilter(flt("lastActivity", "older_than", 14), F("lastActivity"))?.value).toBe(14);
    expect(normalizeFilter(flt("lastActivity", "older_than", 0), F("lastActivity"))?.value).toBe(0);
  });

  it("returns a clean copy with only field, op and value, and leaves the input alone", () => {
    const input = { field: "stage", op: "any_of", value: ["won", "won"], id: 7, extra: true } as unknown as Filter;
    const out = normalizeFilter(input, F("stage"));
    expect(out).toStrictEqual({ field: "stage", op: "any_of", value: ["Won"] });
    expect(input).toStrictEqual({ field: "stage", op: "any_of", value: ["won", "won"], id: 7, extra: true });
  });

  it("is idempotent", () => {
    const samples: [Filter, FieldDef<Row>][] = [
      [flt("name", "contains", "  pilot "), F("name")],
      [flt("stage", "any_of", ["won", "LOST", "Won"]), F("stage")],
      [flt("value", "between", [9, 1]), F("value")],
      [flt("closeDate", "between", ["2026-12-31", "2026-12-01"]), F("closeDate")],
      [flt("closeDate", "this_week", "junk"), F("closeDate")],
    ];
    for (const [filter, field] of samples) {
      const once = normalizeFilter(filter, field as FieldDef)!;
      expect(once).not.toBeNull();
      expect(normalizeFilter(once, field as FieldDef)).toStrictEqual(once);
    }
  });
});

describe("isComplete", () => {
  it("is true only when the filter can match rows", () => {
    expect(isComplete(flt("name", "contains", "pilot"), F("name"))).toBe(true);
    expect(isComplete(flt("name", "contains", " "), F("name"))).toBe(false);
    expect(isComplete(flt("name", "empty", null), F("name"))).toBe(true);
    expect(isComplete(flt("stage", "is", []), F("stage"))).toBe(false);
    expect(isComplete(flt("value", "between", [1, 2]), F("value"))).toBe(true);
    expect(isComplete(flt("value", "gt", null), F("value"))).toBe(false);
    expect(isComplete(flt("closeDate", "this_month", null), F("closeDate"))).toBe(true);
    expect(isComplete(flt("closeDate", "is", "2026-02-30"), F("closeDate"))).toBe(false);
  });
});

// ── Matching: text ──────────────────────────────────────────────────────────

describe("text operators", () => {
  it("contains ignores case", () => {
    expect(pick([flt("name", "contains", "PILOT")])).toEqual(["Northwind", "Kestrel"]);
    expect(pick([flt("name", "contains", "pilot")])).toEqual(["Northwind", "Kestrel"]);
  });

  it("contains ignores accents both ways", () => {
    expect(pick([flt("name", "contains", "jose")])).toEqual(["Café"]);
    expect(pick([flt("company", "contains", "cafe ole")])).toEqual(["Café"]);
    expect(pick([flt("company", "contains", "OLÉ")])).toEqual(["Café"]);
    expect(pick([flt("company", "contains", "Énergy")])).toEqual(["Bluepeak"]);
  });

  it("matches precomposed and decomposed accents alike", () => {
    const t: FieldDef<{ t: unknown }> = { id: "t", label: "T", type: "text" };
    const decomposed = { t: "José García" };
    expect(matchFilter(decomposed, flt("t", "is", "José García"), t)).toBe(true);
    expect(matchFilter({ t: "Zoë" }, flt("t", "contains", "zoë"), t)).toBe(true);
  });

  it("does not contain is the exact complement of contains, including blank rows", () => {
    expect(pick([flt("name", "not_contains", "pilot")])).toEqual(["Halcyon", "Bluepeak", "Café"]);
    const t: FieldDef<{ t: unknown }> = { id: "t", label: "T", type: "text" };
    for (const value of [null, undefined, "", "   "]) {
      expect(matchFilter({ t: value }, flt("t", "contains", "a"), t)).toBe(false);
      expect(matchFilter({ t: value }, flt("t", "not_contains", "a"), t)).toBe(true);
    }
  });

  it("is matches the whole value, ignoring case, accents and outer spaces", () => {
    expect(pick([flt("company", "is", "halcyon health")])).toEqual(["Halcyon"]);
    expect(pick([flt("company", "is", "Halcyon")])).toEqual([]);
    expect(pick([flt("company", "is", "  CAFE OLE  ")])).toEqual(["Café"]);
    const t: FieldDef<{ t: unknown }> = { id: "t", label: "T", type: "text" };
    expect(matchFilter({ t: "  Acme \n" }, flt("t", "is", "acme"), t)).toBe(true);
    expect(matchFilter({ t: "Acme Inc" }, flt("t", "is", "acme"), t)).toBe(false);
  });

  it("is empty matches null, undefined, empty and blank values only", () => {
    const t: FieldDef<{ t: unknown }> = { id: "t", label: "T", type: "text" };
    for (const value of [null, undefined, "", "   ", "\t\n", []]) {
      expect(matchFilter({ t: value }, flt("t", "empty", null), t)).toBe(true);
    }
    for (const value of ["x", " x ", 0, "0", ["a"]]) {
      expect(matchFilter({ t: value }, flt("t", "empty", null), t)).toBe(false);
    }
    expect(pick([flt("name", "empty", null)])).toEqual([]);
  });

  it("reads numbers and lists as text", () => {
    const t: FieldDef<{ t: unknown }> = { id: "t", label: "T", type: "text" };
    expect(matchFilter({ t: 12345 }, flt("t", "contains", "234"), t)).toBe(true);
    expect(matchFilter({ t: ["alpha", "Beta"] }, flt("t", "contains", "beta"), t)).toBe(true);
  });

  it("uses the accessor", () => {
    type Person = { profile: { city: string } };
    const city: FieldDef<Person> = { id: "city", label: "City", type: "text", accessor: (p) => p.profile.city };
    expect(matchFilter({ profile: { city: "Kraków" } }, flt("city", "contains", "krakow"), city)).toBe(true);
  });

  it("a non-letter character in the search only matches rows that contain it", () => {
    // foldText should drop accents, not punctuation. Every deal name except
    // "José's deal" has a " · " in it.
    expect(pick([flt("name", "contains", "·")])).toEqual(["Northwind", "Halcyon", "Bluepeak", "Kestrel"]);
    expect(pick([flt("name", "not_contains", "·")])).toEqual(["Café"]);
    expect(pick([flt("company", "contains", "^")])).toEqual([]);
    expect(pick([flt("company", "contains", "`")])).toEqual([]);
  });

  it("still drops accents, and an accent mark on its own counts as blank", () => {
    expect(pick([flt("company", "contains", "cafe ole")])).toEqual(["Café"]);
    expect(pick([flt("company", "contains", "CAFÉ")])).toEqual(["Café"]);
    expect(normalizeFilter(flt("name", "contains", "\u0301"), F("name"))).toBeNull();
    expect(pick([flt("name", "not_contains", " \u0301 ")])).toEqual(ALL);
  });

  it("keeps vowel signs in scripts where they change the word", () => {
    // Devanagari: "कि" (ki) is not "क" (ka).
    const t: FieldDef<{ t: string }> = { id: "t", label: "T", type: "text" };
    expect(matchFilter({ t: "क" }, flt("t", "contains", "कि"), t)).toBe(false);
    expect(matchFilter({ t: "कि" }, flt("t", "contains", "कि"), t)).toBe(true);
  });
});

// ── Matching: option ────────────────────────────────────────────────────────

describe("option operators", () => {
  it("is / is not / is any of / is none of on a single-value field", () => {
    expect(pick([flt("stage", "is", ["Negotiation"])])).toEqual(["Halcyon", "Café"]);
    expect(pick([flt("stage", "is_not", ["Won"])])).toEqual(["Northwind", "Halcyon", "Kestrel", "Café"]);
    expect(pick([flt("stage", "any_of", ["Won", "Lost"])])).toEqual(["Bluepeak", "Kestrel"]);
    expect(pick([flt("stage", "none_of", ["Won", "Lost"])])).toEqual(["Northwind", "Halcyon", "Café"]);
  });

  it("accepts a single string and any casing of a known option", () => {
    expect(pick([flt("stage", "is", "Negotiation")])).toEqual(["Halcyon", "Café"]);
    expect(pick([flt("stage", "is", ["negotiation"])])).toEqual(["Halcyon", "Café"]);
    expect(pick([flt("stage", "is_not", "WON")])).toEqual(["Northwind", "Halcyon", "Kestrel", "Café"]);
  });

  it('"is" with several values acts like "is any of", "is not" like "is none of"', () => {
    expect(pick([flt("stage", "is", ["Won", "Lost"])])).toEqual(pick([flt("stage", "any_of", ["Won", "Lost"])]));
    expect(pick([flt("stage", "is_not", ["Won", "Lost"])])).toEqual(pick([flt("stage", "none_of", ["Won", "Lost"])]));
  });

  it("matches multi-value rows (owners[]) when any of their values fits", () => {
    expect(pick([flt("owner", "is", ["anna"])])).toEqual(["Northwind", "Bluepeak"]);
    expect(pick([flt("owner", "is", ["carla"])])).toEqual(["Bluepeak"]);
    expect(pick([flt("owner", "any_of", ["ben", "carla"])])).toEqual(["Halcyon", "Bluepeak"]);
    expect(pick([flt("owner", "is", ["ANNA"])])).toEqual(["Northwind", "Bluepeak"]);
  });

  it("is not / is none of exclude a multi-value row if any of its values is excluded", () => {
    // Bluepeak is owned by Anna and Carla: "Owner is not Anna" must drop it.
    expect(pick([flt("owner", "is_not", ["anna"])])).toEqual(["Halcyon", "Kestrel", "Café"]);
    expect(pick([flt("owner", "none_of", ["anna", "ben"])])).toEqual(["Kestrel", "Café"]);
  });

  it("rows with no value never match is / is any of, always match is not / is none of", () => {
    const tag: FieldDef<{ tag: unknown }> = {
      id: "tag",
      label: "Tag",
      type: "option",
      options: [{ value: "a", label: "A" }],
    };
    for (const value of [null, undefined, "", [], [null, ""]]) {
      expect(matchFilter({ tag: value }, flt("tag", "is", ["a"]), tag)).toBe(false);
      expect(matchFilter({ tag: value }, flt("tag", "any_of", ["a"]), tag)).toBe(false);
      expect(matchFilter({ tag: value }, flt("tag", "is_not", ["a"]), tag)).toBe(true);
      expect(matchFilter({ tag: value }, flt("tag", "none_of", ["a"]), tag)).toBe(true);
    }
  });

  it("compares non-string row values by their text", () => {
    const tier: FieldDef<{ tier: unknown }> = {
      id: "tier",
      label: "Tier",
      type: "option",
      options: [
        { value: "1", label: "Gold" },
        { value: "2", label: "Silver" },
      ],
    };
    expect(matchFilter({ tier: 1 }, flt("tier", "is", ["1"]), tier)).toBe(true);
    expect(matchFilter({ tier: [2, 3] }, flt("tier", "is", ["2"]), tier)).toBe(true);
    expect(matchFilter({ tier: 2 }, flt("tier", "is", ["1"]), tier)).toBe(false);
  });
});

// ── Matching: number ────────────────────────────────────────────────────────

describe("number operators", () => {
  it("=, >, <, between, is empty on the deals", () => {
    expect(pick([flt("value", "eq", 10000)])).toEqual(["Northwind"]);
    expect(pick([flt("value", "gt", 50000)])).toEqual(["Halcyon", "Bluepeak"]);
    expect(pick([flt("value", "lt", 10000)])).toEqual(["Kestrel"]);
    expect(pick([flt("value", "between", [2500, 64000])])).toEqual(["Northwind", "Bluepeak", "Kestrel"]);
    expect(pick([flt("value", "empty", null)])).toEqual(["Café"]);
  });

  it("> and < are strict, between includes both ends", () => {
    expect(pick([flt("value", "gt", 64000)])).toEqual(["Halcyon"]);
    expect(pick([flt("value", "lt", 2500)])).toEqual([]);
    expect(pick([flt("value", "between", [10000, 10000])])).toEqual(["Northwind"]);
  });

  it("between with swapped bounds matches the same rows", () => {
    expect(pick([flt("value", "between", [64000, 2500])])).toEqual(["Northwind", "Bluepeak", "Kestrel"]);
  });

  it("a missing value is not zero: it never passes =, >, < or between", () => {
    expect(pick([flt("value", "lt", 1e9)])).toEqual(["Northwind", "Halcyon", "Bluepeak", "Kestrel"]);
    expect(pick([flt("value", "gt", -1e9)])).toEqual(["Northwind", "Halcyon", "Bluepeak", "Kestrel"]);
    expect(pick([flt("value", "eq", 0)])).toEqual([]);
    expect(pick([flt("value", "between", [-1, 1])])).toEqual([]);
  });

  it("handles negative numbers and fractions", () => {
    const n: FieldDef<{ n: unknown }> = { id: "n", label: "N", type: "number" };
    expect(matchFilter({ n: -500 }, flt("n", "lt", 0), n)).toBe(true);
    expect(matchFilter({ n: -500 }, flt("n", "gt", -1000), n)).toBe(true);
    expect(matchFilter({ n: -500 }, flt("n", "between", [-100, -1000]), n)).toBe(true);
    expect(matchFilter({ n: 0 }, flt("n", "eq", -0), n)).toBe(true);
    expect(matchFilter({ n: 1.5 }, flt("n", "between", [1.25, 1.75]), n)).toBe(true);
  });

  it("reads numeric strings and bigints from rows", () => {
    const n: FieldDef<{ n: unknown }> = { id: "n", label: "N", type: "number" };
    expect(matchFilter({ n: "50000" }, flt("n", "eq", 50000), n)).toBe(true);
    expect(matchFilter({ n: " 12 " }, flt("n", "gt", 10), n)).toBe(true);
    expect(matchFilter({ n: "-3" }, flt("n", "lt", 0), n)).toBe(true);
    expect(matchFilter({ n: BigInt(10) }, flt("n", "eq", 10), n)).toBe(true);
  });

  it("is empty matches null, undefined, blank and NaN, not zero", () => {
    const n: FieldDef<{ n: unknown }> = { id: "n", label: "N", type: "number" };
    for (const value of [null, undefined, "", "   ", NaN]) {
      expect(matchFilter({ n: value }, flt("n", "empty", null), n)).toBe(true);
      expect(matchFilter({ n: value }, flt("n", "gt", -1e300), n)).toBe(false);
    }
    for (const value of [0, "0", -1]) {
      expect(matchFilter({ n: value }, flt("n", "empty", null), n)).toBe(false);
    }
  });

  it("unreadable row values never pass a comparison", () => {
    const n: FieldDef<{ n: unknown }> = { id: "n", label: "N", type: "number" };
    // Formatted strings ("1,000", "50k") and Infinity are judgment calls, so
    // only plainly unreadable values are checked here.
    for (const value of ["abc", "twelve", {}, [1, 2]]) {
      expect(matchFilter({ n: value }, flt("n", "gt", -1e300), n)).toBe(false);
      expect(matchFilter({ n: value }, flt("n", "lt", 1e300), n)).toBe(false);
    }
  });
});

// ── Matching: date ──────────────────────────────────────────────────────────

describe("date operators on the deals (today is Thu 10 Dec 2026)", () => {
  it("is / before / after / between", () => {
    expect(pick([flt("closeDate", "is", "2026-12-12")])).toEqual(["Halcyon"]);
    expect(pick([flt("closeDate", "before", "2026-12-01")])).toEqual(["Bluepeak"]);
    expect(pick([flt("closeDate", "after", "2026-12-20")])).toEqual(["Café"]);
    expect(pick([flt("closeDate", "between", ["2026-12-01", "2026-12-20"])])).toEqual([
      "Northwind",
      "Halcyon",
      "Kestrel",
    ]);
    expect(pick([flt("closeDate", "between", ["2026-12-20", "2026-12-01"])])).toEqual([
      "Northwind",
      "Halcyon",
      "Kestrel",
    ]);
  });

  it("relative days", () => {
    expect(pick([flt("lastActivity", "today", null)])).toEqual(["Café"]);
    expect(pick([flt("lastActivity", "in_last", 7)])).toEqual(["Northwind", "Café"]);
    expect(pick([flt("lastActivity", "older_than", 14)])).toEqual(["Halcyon", "Kestrel"]);
    expect(pick([flt("closeDate", "this_week", null)])).toEqual(["Halcyon"]);
    expect(pick([flt("closeDate", "this_month", null)])).toEqual(["Northwind", "Halcyon", "Kestrel"]);
  });

  it("the three spec presets", () => {
    const closingThisMonth = [flt("stage", "none_of", ["Won", "Lost"]), flt("closeDate", "this_month", null)];
    const stalled = [flt("stage", "none_of", ["Won", "Lost"]), flt("lastActivity", "older_than", 14)];
    const bigInNegotiation = [flt("stage", "is", ["Negotiation"]), flt("value", "gt", 50000)];
    expect(pick(closingThisMonth)).toEqual(["Northwind", "Halcyon"]);
    expect(pick(stalled)).toEqual(["Halcyon"]);
    expect(pick(bigInNegotiation)).toEqual(["Halcyon"]);
  });
});

describe("date operators, day by day", () => {
  const today = "2026-12-10";
  const from = "2025-10-01";
  const to = "2027-02-28";

  it("is matches that day only", () => {
    expect(matchingDays("is", today, ctx, from, to)).toEqual([today]);
  });

  it("before and after leave the day itself out", () => {
    expect(matchingDays("before", today, ctx, from, to)).toEqual(days(from, "2026-12-09"));
    expect(matchingDays("after", today, ctx, from, to)).toEqual(days("2026-12-11", to));
  });

  it("between includes both ends, whatever their order", () => {
    expect(matchingDays("between", ["2026-12-01", "2026-12-05"], ctx, from, to)).toEqual(
      days("2026-12-01", "2026-12-05"),
    );
    expect(matchingDays("between", ["2026-12-05", "2026-12-01"], ctx, from, to)).toEqual(
      days("2026-12-01", "2026-12-05"),
    );
    expect(matchingDays("between", ["2026-12-05", "2026-12-05"], ctx, from, to)).toEqual(["2026-12-05"]);
    expect(matchingDays("between", ["2026-12-28", "2027-01-03"], ctx, from, to)).toEqual(
      days("2026-12-28", "2027-01-03"),
    );
  });

  it.each([1, 2, 7, 14, 30, 90, 365])('"in the last %i days" is today and the N-1 days before', (n) => {
    expect(matchingDays("in_last", n, ctx, from, to)).toEqual(days(addDays(today, -(n - 1)), today));
  });

  it.each([0, 1, 7, 14, 30, 90])('"more than %i days ago" is N+1 or more days before today', (n) => {
    expect(matchingDays("older_than", n, ctx, from, to)).toEqual(days(from, addDays(today, -(n + 1))));
  });

  it("today", () => {
    expect(matchingDays("today", null, ctx, from, to)).toEqual([today]);
  });

  it("this week starts on Monday by default", () => {
    expect(matchingDays("this_week", null, ctx, from, to)).toEqual(days("2026-12-07", "2026-12-13"));
    expect(matchingDays("this_week", null, { now: NOW, weekStartsOn: 1 }, from, to)).toEqual(
      days("2026-12-07", "2026-12-13"),
    );
  });

  it("this week can start on Sunday", () => {
    expect(matchingDays("this_week", null, { now: NOW, weekStartsOn: 0 }, from, to)).toEqual(
      days("2026-12-06", "2026-12-12"),
    );
  });

  it("this month", () => {
    expect(matchingDays("this_month", null, ctx, from, to)).toEqual(days("2026-12-01", "2026-12-31"));
  });

  it("the time of day in `now` does not matter", () => {
    const early = { now: local(2026, 12, 10, 0, 0, 0, 0) };
    const late = { now: local(2026, 12, 10, 23, 59, 59, 999) };
    for (const [op, value] of [
      ["today", null],
      ["in_last", 7],
      ["older_than", 14],
      ["this_week", null],
      ["this_month", null],
    ] as [OperatorId, FilterValue][]) {
      const expected = matchingDays(op, value, ctx, from, to);
      expect(matchingDays(op, value, early, from, to)).toEqual(expected);
      expect(matchingDays(op, value, late, from, to)).toEqual(expected);
    }
  });

  it("uses the current time when no `now` is given", () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    expect(matchingDays("today", null, {}, from, to)).toEqual([today]);
    expect(matchesDay("2026-12-10", "today", null, undefined as unknown as MatchContext)).toBe(true);
    expect(matchingDays("this_week", null, {}, from, to)).toEqual(days("2026-12-07", "2026-12-13"));
  });
});

describe("week boundaries", () => {
  const from = "2026-11-01";
  const to = "2027-01-31";
  const week = (now: Date, weekStartsOn: 0 | 1) => matchingDays("this_week", null, { now, weekStartsOn }, from, to);

  it("on a Sunday", () => {
    const sunday = local(2026, 12, 13);
    expect(week(sunday, 1)).toEqual(days("2026-12-07", "2026-12-13"));
    expect(week(sunday, 0)).toEqual(days("2026-12-13", "2026-12-19"));
  });

  it("on a Monday", () => {
    const monday = local(2026, 12, 14, 0, 0);
    expect(week(monday, 1)).toEqual(days("2026-12-14", "2026-12-20"));
    expect(week(monday, 0)).toEqual(days("2026-12-13", "2026-12-19"));
  });

  it("on a Saturday", () => {
    const saturday = local(2026, 12, 12, 23, 59);
    expect(week(saturday, 1)).toEqual(days("2026-12-07", "2026-12-13"));
    expect(week(saturday, 0)).toEqual(days("2026-12-06", "2026-12-12"));
  });

  it("a week that spans two months", () => {
    const tuesday = local(2026, 12, 1);
    expect(week(tuesday, 1)).toEqual(days("2026-11-30", "2026-12-06"));
    expect(week(tuesday, 0)).toEqual(days("2026-11-29", "2026-12-05"));
  });

  it("a week that spans two years", () => {
    const newYear = local(2027, 1, 1, 0, 5); // Friday
    expect(week(newYear, 1)).toEqual(days("2026-12-28", "2027-01-03"));
    expect(week(newYear, 0)).toEqual(days("2026-12-27", "2027-01-02"));
  });
});

describe("month and year boundaries, leap days", () => {
  const span = (now: Date, op: OperatorId, value: FilterValue = null, from = "2025-12-01", to = "2028-04-30") =>
    matchingDays(op, value, { now }, from, to);

  it("this month on the first and the last day of a month", () => {
    expect(span(local(2026, 1, 31, 23, 59), "this_month")).toEqual(days("2026-01-01", "2026-01-31"));
    expect(span(local(2026, 2, 1, 0, 0), "this_month")).toEqual(days("2026-02-01", "2026-02-28"));
    expect(span(local(2026, 2, 28, 23, 59), "this_month")).toEqual(days("2026-02-01", "2026-02-28"));
    expect(span(local(2026, 4, 30), "this_month")).toEqual(days("2026-04-01", "2026-04-30"));
    expect(span(local(2026, 12, 31, 23, 59), "this_month")).toEqual(days("2026-12-01", "2026-12-31"));
    expect(span(local(2027, 1, 1, 0, 0), "this_month")).toEqual(days("2027-01-01", "2027-01-31"));
  });

  it("this month in a leap February", () => {
    expect(span(local(2028, 2, 15), "this_month")).toEqual(days("2028-02-01", "2028-02-29"));
    expect(span(local(2028, 2, 29), "this_month")).toEqual(days("2028-02-01", "2028-02-29"));
  });

  it("today on a leap day", () => {
    expect(span(local(2028, 2, 29), "today")).toEqual(["2028-02-29"]);
  });

  it("relative days across a leap day", () => {
    const march1 = local(2028, 3, 1);
    expect(span(march1, "in_last", 2)).toEqual(["2028-02-29", "2028-03-01"]);
    expect(span(march1, "in_last", 3)).toEqual(["2028-02-28", "2028-02-29", "2028-03-01"]);
    expect(span(march1, "older_than", 1, "2028-02-20")).toEqual(days("2028-02-20", "2028-02-28"));
  });

  it("relative days across the new year", () => {
    const newYear = local(2027, 1, 1, 0, 5);
    expect(span(newYear, "in_last", 7)).toEqual(days("2026-12-26", "2027-01-01"));
    expect(span(newYear, "older_than", 1, "2026-12-20")).toEqual(days("2026-12-20", "2026-12-30"));
    expect(span(newYear, "today")).toEqual(["2027-01-01"]);
  });
});

describe("date row values", () => {
  it("ISO day strings, local Dates, timestamps and local ISO date-times all land on their local day", () => {
    const sameDay: unknown[] = [
      "2026-12-10",
      " 2026-12-10 ",
      local(2026, 12, 10, 0, 0, 0, 0),
      local(2026, 12, 10, 23, 59, 59, 999),
      local(2026, 12, 10, 0, 0).getTime(),
      local(2026, 12, 10, 23, 59).getTime(),
      "2026-12-10T00:00:00", // no offset: local time
      "2026-12-10T23:59:59",
    ];
    for (const value of sameDay) {
      expect(matchesDay(value, "is", "2026-12-10"), String(value)).toBe(true);
      expect(matchesDay(value, "today", null), String(value)).toBe(true);
      expect(matchesDay(value, "before", "2026-12-10"), String(value)).toBe(false);
      expect(matchesDay(value, "after", "2026-12-10"), String(value)).toBe(false);
      expect(matchesDay(value, "in_last", 1), String(value)).toBe(true);
      expect(matchesDay(value, "older_than", 0), String(value)).toBe(false);
    }
  });

  it("one millisecond before local midnight is the day before", () => {
    const value = local(2026, 12, 9, 23, 59, 59, 999);
    expect(matchesDay(value, "is", "2026-12-09")).toBe(true);
    expect(matchesDay(value, "today", null)).toBe(false);
    expect(matchesDay(value.getTime(), "before", "2026-12-10")).toBe(true);
  });

  it.each([
    ["null", null],
    ["undefined", undefined],
    ["empty string", ""],
    ["blank string", "   "],
    ["words", "not a date"],
    ["NaN", NaN],
    ["Infinity", Infinity],
    ["an invalid Date", new Date("nope")],
    ["an object", {}],
    ["a boolean", true],
  ])("a %s row value never matches any date filter", (_, value) => {
    const all: [OperatorId, FilterValue][] = [
      ["is", "2026-12-10"],
      ["before", "2100-01-01"],
      ["after", "1900-01-01"],
      ["between", ["1900-01-01", "2100-01-01"]],
      ["in_last", 100000],
      ["older_than", 0],
      ["today", null],
      ["this_week", null],
      ["this_month", null],
    ];
    for (const [op, filterValue] of all) {
      expect(matchesDay(value, op, filterValue), op).toBe(false);
    }
  });

  it.each([
    ["Feb 30", "2026-02-30"],
    ["Apr 31", "2026-04-31"],
    ["month 13", "2026-13-01"],
    ["month 0", "2026-00-10"],
    ["Feb 29 in a common year", "2026-02-29"],
  ])("a row day that is not a real calendar day (%s) never matches", (_, value) => {
    // dates.ts: '"2026-12-10" is that calendar day'. A day that does not exist
    // must not roll over into the next month and match it.
    const all: [OperatorId, FilterValue][] = [
      ["is", "2026-03-01"],
      ["is", "2026-03-02"],
      ["is", "2026-05-01"],
      ["after", "1900-01-01"],
      ["before", "2100-01-01"],
      ["between", ["1900-01-01", "2100-01-01"]],
      ["older_than", 0],
    ];
    for (const [op, filterValue] of all) {
      expect(matchesDay(value, op, filterValue), `${op} ${JSON.stringify(filterValue)}`).toBe(false);
    }
  });

  it("a filter day in the year 0050 is not the year 1950", () => {
    expect(matchesDay("1950-06-01", "is", "0050-06-01")).toBe(false);
    expect(matchesDay("0050-06-01", "is", "1950-06-01")).toBe(false);
    expect(matchesDay("1980-01-01", "before", "0099-12-31")).toBe(false);
  });

  it("works on the fixture's closeDate strings through the field", () => {
    const close = F("closeDate");
    expect(matchFilter(rows[2], flt("closeDate", "is", "2026-11-30"), close, ctx)).toBe(true);
    expect(matchFilter(rows[2], flt("closeDate", "this_month", null), close, ctx)).toBe(false);
  });
});

describe("time zones", () => {
  const zones = [
    "UTC",
    "Europe/Kyiv",
    "America/New_York",
    "America/Los_Angeles",
    "Asia/Kolkata",
    "Asia/Kathmandu",
    "Pacific/Kiritimati", // UTC+14
    "Pacific/Pago_Pago", // UTC-11
    "Australia/Lord_Howe", // 30-minute DST
  ];

  it.each(zones)("an ISO day is the same calendar day in %s", (tz) => {
    inZone(tz, () => {
      const c = { now: local(2026, 12, 10, 12) };
      expect(matchesDay("2026-12-10", "is", "2026-12-10", c)).toBe(true);
      expect(matchesDay("2026-12-10", "today", null, c)).toBe(true);
      expect(matchesDay("2026-12-10", "before", "2026-12-11", c)).toBe(true);
      expect(matchesDay("2026-12-10", "after", "2026-12-09", c)).toBe(true);
      expect(matchesDay("2026-12-09", "today", null, c)).toBe(false);
      expect(matchesDay("2026-12-11", "today", null, c)).toBe(false);
      expect(matchesDay("2026-12-04", "in_last", 7, c)).toBe(true);
      expect(matchesDay("2026-12-03", "in_last", 7, c)).toBe(false);
      expect(matchesDay("2026-12-01", "this_month", null, c)).toBe(true);
      expect(matchesDay("2026-11-30", "this_month", null, c)).toBe(false);
    });
  });

  it.each(zones)("`now` late at night or early in the morning still means its local day in %s", (tz) => {
    inZone(tz, () => {
      for (const now of [local(2026, 12, 10, 0, 0), local(2026, 12, 10, 23, 59, 59)]) {
        expect(matchingDays("today", null, { now }, "2026-12-01", "2026-12-20")).toEqual(["2026-12-10"]);
        expect(matchingDays("this_week", null, { now }, "2026-12-01", "2026-12-20")).toEqual(
          days("2026-12-07", "2026-12-13"),
        );
      }
    });
  });

  it("a full ISO date-time with Z is an instant: it lands on the local day", () => {
    const instant = "2026-12-10T23:30:00Z";
    const at = (tz: string) =>
      inZone(tz, () => ({
        string: matchesDay(instant, "is", "2026-12-11", { now: local(2026, 12, 11) }),
        date: matchesDay(new Date(instant), "is", "2026-12-11", { now: local(2026, 12, 11) }),
        stamp: matchesDay(Date.parse(instant), "is", "2026-12-11", { now: local(2026, 12, 11) }),
      }));
    const dec11 = { string: true, date: true, stamp: true };
    const dec10 = { string: false, date: false, stamp: false };
    expect(at("UTC")).toEqual(dec10);
    expect(at("America/New_York")).toEqual(dec10);
    expect(at("Europe/Kyiv")).toEqual(dec11);
    expect(at("Asia/Tokyo")).toEqual(dec11);
  });

  it("half-hour zones split at their own midnight", () => {
    inZone("Asia/Kolkata", () => {
      expect(matchesDay("2026-12-10T18:29:59Z", "is", "2026-12-10")).toBe(true);
      expect(matchesDay("2026-12-10T18:30:00Z", "is", "2026-12-11")).toBe(true);
    });
  });

  it("an explicit offset is honoured, then read in the local zone", () => {
    const value = "2026-12-10T00:30:00+14:00"; // 2026-12-09T10:30Z
    expect(inZone("UTC", () => matchesDay(value, "is", "2026-12-09"))).toBe(true);
    expect(inZone("Pacific/Kiritimati", () => matchesDay(value, "is", "2026-12-10"))).toBe(true);
    expect(inZone("Pacific/Pago_Pago", () => matchesDay(value, "is", "2026-12-08"))).toBe(true);
  });

  it("a date-time without offset is local wall time in every zone", () => {
    for (const tz of zones) {
      inZone(tz, () => {
        expect(matchesDay("2026-12-10T23:30:00", "is", "2026-12-10"), tz).toBe(true);
        expect(matchesDay("2026-12-10T00:00:00", "is", "2026-12-10"), tz).toBe(true);
      });
    }
  });
});

describe("daylight saving transitions", () => {
  // [zone, spring-forward day, fall-back day] in 2026.
  const transitions: [string, [number, number, number], [number, number, number]][] = [
    ["Europe/Kyiv", [2026, 3, 29], [2026, 10, 25]],
    ["America/New_York", [2026, 3, 8], [2026, 11, 1]],
    ["Australia/Sydney", [2026, 10, 4], [2026, 4, 5]],
    ["Australia/Lord_Howe", [2026, 10, 4], [2026, 4, 5]],
  ];

  const iso = ([y, m, d]: [number, number, number]) =>
    `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

  it.each(transitions)("%s: the shifted days are whole days", (tz, spring, fall) => {
    inZone(tz, () => {
      for (const day of [spring, fall]) {
        const [y, m, d] = day;
        const target = iso(day);
        // Guard: the clocks really do change on this day in this zone.
        expect(local(y, m, d - 1, 12).getTimezoneOffset()).not.toBe(local(y, m, d + 1, 12).getTimezoneOffset());
        const midday = { now: local(y, m, d, 12) };
        const lateNight = { now: local(y, m, d, 23, 59) };

        // Every hour of the transition day is that day.
        for (let h = 0; h < 24; h++) {
          expect(matchesDay(local(y, m, d, h, 30), "is", target), `${target} ${h}:30`).toBe(true);
          expect(matchesDay(local(y, m, d, h, 30).getTime(), "today", null, midday)).toBe(true);
        }
        expect(matchesDay(local(y, m, d - 1, 23, 59), "is", target)).toBe(false);
        expect(matchesDay(local(y, m, d + 1, 0, 0), "is", target)).toBe(false);

        // Relative ranges keep exact day counts across the shift.
        for (const c of [midday, lateNight]) {
          expect(matchingDays("today", null, c, addDays(target, -10), addDays(target, 10))).toEqual([target]);
          expect(matchingDays("in_last", 7, c, addDays(target, -10), addDays(target, 10))).toEqual(
            days(addDays(target, -6), target),
          );
          expect(matchingDays("older_than", 3, c, addDays(target, -10), addDays(target, 10))).toEqual(
            days(addDays(target, -10), addDays(target, -4)),
          );
        }

        // The day after the shift, just after midnight.
        const after = { now: local(y, m, d + 1, 0, 30) };
        expect(matchingDays("in_last", 2, after, addDays(target, -5), addDays(target, 5))).toEqual([
          target,
          addDays(target, 1),
        ]);
      }
    });
  });

  it("America/Santiago: the day whose midnight does not exist", () => {
    // Chile moves clocks forward at 24:00 on Sat 5 Sep 2026, so Sun 6 Sep has
    // no 00:00. A Date built for that midnight is still 6 Sep.
    inZone("America/Santiago", () => {
      const midnight = local(2026, 9, 6, 0, 0);
      expect(midnight.getHours()).not.toBe(0); // guard: that midnight really is skipped
      expect(matchesDay(midnight, "is", "2026-09-06")).toBe(true);
      expect(matchingDays("today", null, { now: midnight }, "2026-09-01", "2026-09-10")).toEqual(["2026-09-06"]);
      expect(matchingDays("this_week", null, { now: midnight }, "2026-08-25", "2026-09-20")).toEqual(
        days("2026-08-31", "2026-09-06"),
      );
    });
  });
});

// ── Incomplete filters ──────────────────────────────────────────────────────

describe("incomplete or invalid filters match every row", () => {
  const incomplete: [string, Filter][] = [
    ["empty text", flt("name", "contains", "")],
    ["blank text", flt("name", "is", "   ")],
    ["null text", flt("name", "not_contains", null)],
    ["operator from another type", flt("name", "gt", 5)],
    ["unknown operator", flt("name", "bogus", "x")],
    ["no options", flt("stage", "is", [])],
    ["null options", flt("stage", "none_of", null)],
    ["unknown option", flt("stage", "is", ["Bogus"])],
    ["unknown owner", flt("owner", "is_not", ["zed"])],
    ["null number", flt("value", "gt", null)],
    ["NaN number", flt("value", "lt", NaN)],
    ["number as string", flt("value", "eq", "10000")],
    ["one-bound between", flt("value", "between", [1])],
    ["between with a gap", flt("value", "between", [1, null])],
    ["Feb 30", flt("closeDate", "is", "2026-02-30")],
    ["month 13", flt("closeDate", "before", "2026-13-01")],
    ["one-day between", flt("closeDate", "between", ["2026-12-01"])],
    ["negative days", flt("lastActivity", "in_last", -1)],
    ["fractional days", flt("lastActivity", "older_than", 1.5)],
    ["days as string", flt("lastActivity", "in_last", "7")],
    ["date op on number field", flt("value", "today", null)],
  ];

  it.each(incomplete)("%s", (_, filter) => {
    const field = F(filter.field);
    for (const row of rows) {
      expect(matchFilter(row, filter, field, ctx)).toBe(true);
    }
    expect(pick([filter])).toEqual(ALL);
  });

  it("a filter handed to another field's matcher matches every row", () => {
    expect(matchFilter(rows[0], flt("company", "contains", "zzz"), F("name"), ctx)).toBe(true);
  });

  it("an incomplete filter next to a complete one does not change the result", () => {
    expect(pick([flt("stage", "is", []), flt("value", "gt", 50000), flt("name", "contains", " ")])).toEqual([
      "Halcyon",
      "Bluepeak",
    ]);
  });

  it("an operator the field does not offer is ignored", () => {
    const limited: FieldDef<Row> = { ...F("name"), operators: ["contains"] };
    expect(matchFilter(rows[0], flt("name", "is", "nope"), limited)).toBe(true);
  });
});

// ── compileFilter, compileFilters, applyFilters ─────────────────────────────

describe("compileFilters / applyFilters", () => {
  it("no filters keep every row", () => {
    expect(pick([])).toEqual(ALL);
    expect(compileFilters([], fields, ctx)(rows[0])).toBe(true);
  });

  it("every filter must pass", () => {
    expect(pick([flt("stage", "is", ["Negotiation"]), flt("value", "gt", 50000)])).toEqual(["Halcyon"]);
    expect(pick([flt("owner", "is", ["anna"]), flt("stage", "is_not", ["Won"])])).toEqual(["Northwind"]);
  });

  it("contradicting filters leave nothing", () => {
    expect(pick([flt("stage", "is", ["Won"]), flt("stage", "is", ["Lost"])])).toEqual([]);
    expect(pick([flt("value", "gt", 100), flt("value", "lt", 100)])).toEqual([]);
  });

  it("filters on unknown fields are ignored", () => {
    expect(pick([flt("nope", "is", ["x"])])).toEqual(ALL);
    expect(pick([flt("nope", "is", ["x"]), flt("stage", "is", ["Won"])])).toEqual(["Bluepeak"]);
  });

  it("passes the context through to date filters", () => {
    const sundayStart = { now: NOW, weekStartsOn: 0 as const };
    const rowsOnEdge = [{ d: "2026-12-06" }, { d: "2026-12-13" }];
    const thisWeek = [flt("d", "this_week", null)];
    expect(applyFilters(rowsOnEdge, thisWeek, [dayField], sundayStart)).toEqual([{ d: "2026-12-06" }]);
    expect(applyFilters(rowsOnEdge, thisWeek, [dayField], ctx)).toEqual([{ d: "2026-12-13" }]);
  });

  it("keeps row order, returns a new array and changes nothing it was given", () => {
    const filters = [flt("stage", "any_of", ["lost", "won"])];
    const snapshotRows = JSON.stringify(rows);
    const snapshotFilters = JSON.stringify(filters);
    const out = applyFilters(rows, filters, fields, ctx);
    expect(out).toEqual([rows[2], rows[3]]);
    expect(out[0]).toBe(rows[2]);
    expect(applyFilters(rows, [], fields, ctx)).not.toBe(rows);
    expect(JSON.stringify(rows)).toBe(snapshotRows);
    expect(JSON.stringify(filters)).toBe(snapshotFilters);
  });

  it("matchFilter agrees with compileFilter", () => {
    const filter = flt("owner", "is_not", ["anna"]);
    const test = compileFilter(filter, F("owner"), ctx);
    for (const row of rows) {
      expect(matchFilter(row, filter, F("owner"), ctx)).toBe(test(row));
    }
  });

  it("works on an empty table", () => {
    expect(applyFilters([], [flt("stage", "is", ["Won"])], fields, ctx)).toEqual([]);
  });
});

// ── changeOperator ──────────────────────────────────────────────────────────

describe("changeOperator", () => {
  it('"is" → "is not" keeps the options (and the other way round)', () => {
    const f = flt("stage", "is", ["Negotiation", "Won"]);
    expect(changeOperator(f, "is_not", F("stage"))).toEqual({ field: "stage", op: "is_not", value: ["Negotiation", "Won"] });
    expect(changeOperator(f, "any_of", F("stage")).value).toEqual(["Negotiation", "Won"]);
    expect(changeOperator(flt("stage", "none_of", ["Won"]), "is", F("stage")).value).toEqual(["Won"]);
  });

  it('"> 50k" → "between" keeps 50k', () => {
    const out = changeOperator(flt("value", "gt", 50000), "between", F("value"));
    expect(out.op).toBe("between");
    expect(Array.isArray(out.value) && out.value.length === 2).toBe(true);
    expect(out.value as number[]).toContain(50000);
    expect(isComplete(out, F("value"))).toBe(true);
  });

  it("number to number keeps the number", () => {
    expect(changeOperator(flt("value", "gt", 50000), "lt", F("value")).value).toBe(50000);
    expect(changeOperator(flt("value", "gt", 50000), "eq", F("value")).value).toBe(50000);
  });

  it("between → a single number keeps one of the bounds", () => {
    const out = changeOperator(flt("value", "between", [10, 20]), "gt", F("value"));
    expect([10, 20]).toContain(out.value);
  });

  it("text to text keeps the text", () => {
    expect(changeOperator(flt("name", "contains", "pilot"), "is", F("name"))).toEqual({
      field: "name",
      op: "is",
      value: "pilot",
    });
    expect(changeOperator(flt("name", "is", "pilot"), "not_contains", F("name")).value).toBe("pilot");
  });

  it("date: day to day keeps it, day ↔ range keeps it, days to days keeps them", () => {
    expect(changeOperator(flt("closeDate", "is", "2026-12-10"), "before", F("closeDate")).value).toBe("2026-12-10");
    expect(changeOperator(flt("closeDate", "before", "2026-12-10"), "after", F("closeDate")).value).toBe("2026-12-10");
    const range = changeOperator(flt("closeDate", "is", "2026-12-10"), "between", F("closeDate"));
    expect(range.value as string[]).toContain("2026-12-10");
    expect(isComplete(range, F("closeDate"))).toBe(true);
    const single = changeOperator(flt("closeDate", "between", ["2026-12-01", "2026-12-31"]), "after", F("closeDate"));
    expect(["2026-12-01", "2026-12-31"]).toContain(single.value);
    expect(changeOperator(flt("lastActivity", "in_last", 7), "older_than", F("lastActivity")).value).toBe(7);
  });

  it("clears the value when nothing fits", () => {
    const cases: [Filter, OperatorId][] = [
      [flt("name", "contains", "pilot"), "empty"],
      [flt("name", "empty", null), "contains"],
      [flt("value", "gt", 5), "empty"],
      [flt("value", "empty", null), "gt"],
      [flt("value", "empty", null), "between"],
      [flt("closeDate", "is", "2026-12-10"), "in_last"],
      [flt("closeDate", "in_last", 7), "is"],
      [flt("closeDate", "in_last", 7), "between"],
      [flt("closeDate", "between", ["2026-12-01", "2026-12-31"]), "older_than"],
      [flt("closeDate", "is", "2026-12-10"), "today"],
      [flt("closeDate", "today", null), "this_week"],
      [flt("closeDate", "this_month", null), "is"],
    ];
    for (const [filter, op] of cases) {
      const out = changeOperator(filter, op, F(filter.field));
      expect(out, `${filter.op} → ${op}`).toEqual({ field: filter.field, op, value: null });
    }
  });

  it("does not turn a broken value into a range", () => {
    expect(changeOperator(flt("value", "gt", "abc"), "between", F("value")).value).toBeNull();
    expect(changeOperator(flt("closeDate", "is", 42), "between", F("closeDate")).value).toBeNull();
  });

  it("clears the value when the old operator does not belong to the field", () => {
    expect(changeOperator(flt("value", "contains", "50"), "gt", F("value"))).toEqual({
      field: "value",
      op: "gt",
      value: null,
    });
  });

  it("ignores an operator the field's type does not have", () => {
    const f = flt("stage", "is", ["Won"]);
    expect(changeOperator(f, "gt", F("stage"))).toEqual(f);
    expect(changeOperator(flt("name", "contains", "x"), "today", F("name"))).toEqual(flt("name", "contains", "x"));
  });

  it("does not change the filter it was given", () => {
    const f = flt("value", "gt", 50000);
    changeOperator(f, "between", F("value"));
    expect(f).toEqual(flt("value", "gt", 50000));
  });
});

// ── changeField ─────────────────────────────────────────────────────────────

describe("changeField", () => {
  const reviewer: FieldDef = {
    id: "reviewer",
    label: "Reviewer",
    type: "option",
    options: [
      { value: "anna", label: "Anna" },
      { value: "dmitri", label: "Dmitri" },
    ],
  };
  const probability: FieldDef = { id: "probability", label: "Probability", type: "number" };

  it("same type keeps the operator and value", () => {
    expect(changeField(flt("name", "contains", "pilot"), F("company"), F("name"))).toEqual({
      field: "company",
      op: "contains",
      value: "pilot",
    });
    expect(changeField(flt("value", "between", [1, 5]), probability, F("value"))).toEqual({
      field: "probability",
      op: "between",
      value: [1, 5],
    });
    expect(changeField(flt("closeDate", "in_last", 7), F("lastActivity"), F("closeDate"))).toEqual({
      field: "lastActivity",
      op: "in_last",
      value: 7,
    });
    expect(changeField(flt("name", "empty", null), F("company"), F("name"))).toEqual({
      field: "company",
      op: "empty",
      value: null,
    });
  });

  it("options keep only the values the new field also has", () => {
    expect(changeField(flt("owner", "any_of", ["anna", "ben"]), reviewer, F("owner"))).toEqual({
      field: "reviewer",
      op: "any_of",
      value: ["anna"],
    });
  });

  it("options with nothing in common clear the value", () => {
    expect(changeField(flt("stage", "is", ["Negotiation"]), F("source"), F("stage"))).toEqual({
      field: "source",
      op: "is",
      value: null,
    });
  });

  it("options take the new field's spelling", () => {
    const loose: FieldDef = { id: "loose", label: "Loose", type: "option" };
    expect(changeField(flt("loose", "is", ["negotiation", "WON"]), F("stage"), loose).value).toEqual([
      "Negotiation",
      "Won",
    ]);
  });

  it("a single option string the new field lacks leaves an incomplete filter", () => {
    // Option values are string[] (types.ts); a bare string is off contract.
    // What users see is that the moved chip has no usable value and asks for
    // one, the same as for ["Negotiation"].
    const out = changeField(flt("stage", "is", "Negotiation"), F("source"), F("stage"));
    expect(out.field).toBe("source");
    expect(isComplete(out, F("source"))).toBe(false);
    expect(isComplete(changeField(flt("stage", "is", ["Negotiation"]), F("source"), F("stage")), F("source"))).toBe(false);
  });

  it("another type starts over with the new field's default operator", () => {
    expect(changeField(flt("value", "gt", 50000), F("closeDate"), F("value"))).toEqual({
      field: "closeDate",
      op: "is",
      value: null,
    });
    expect(changeField(flt("name", "contains", "x"), F("stage"), F("name"))).toEqual({
      field: "stage",
      op: "is",
      value: null,
    });
    expect(changeField(flt("closeDate", "today", null), F("value"), F("closeDate"))).toEqual({
      field: "value",
      op: "gt",
      value: null,
    });
  });

  it("without the old field it starts over", () => {
    expect(changeField(flt("name", "contains", "pilot"), F("company"))).toEqual({
      field: "company",
      op: "contains",
      value: null,
    });
  });

  it("starts over when the new field does not offer the operator", () => {
    const limited: FieldDef = { id: "notes", label: "Notes", type: "text", operators: ["contains", "not_contains"] };
    expect(changeField(flt("name", "is", "x"), limited, F("name"))).toEqual({
      field: "notes",
      op: "contains",
      value: null,
    });
  });

  it("does not change the filter it was given", () => {
    const f = flt("owner", "any_of", ["anna", "ben"]);
    changeField(f, reviewer, F("owner"));
    expect(f).toEqual(flt("owner", "any_of", ["anna", "ben"]));
  });
});

// ── fitOptionOperator ───────────────────────────────────────────────────────

describe("fitOptionOperator", () => {
  it("one value reads as is / is not, several as is any of / is none of", () => {
    expect(fitOptionOperator(flt("stage", "is", ["Won", "Lost"])).op).toBe("any_of");
    expect(fitOptionOperator(flt("stage", "is_not", ["Won", "Lost"])).op).toBe("none_of");
    expect(fitOptionOperator(flt("stage", "any_of", ["Won"])).op).toBe("is");
    expect(fitOptionOperator(flt("stage", "none_of", ["Won"])).op).toBe("is_not");
  });

  it("leaves filters that already read right alone", () => {
    for (const f of [
      flt("stage", "is", ["Won"]),
      flt("stage", "is_not", ["Won"]),
      flt("stage", "any_of", ["Won", "Lost", "Lead"]),
      flt("stage", "none_of", ["Won", "Lost"]),
    ]) {
      expect(fitOptionOperator(f)).toEqual(f);
    }
  });

  it("an empty list reads as is / is not", () => {
    expect(fitOptionOperator(flt("stage", "any_of", [])).op).toBe("is");
    expect(fitOptionOperator(flt("stage", "none_of", [])).op).toBe("is_not");
  });

  it("does not touch non-list values or other operators", () => {
    expect(fitOptionOperator(flt("stage", "any_of", "Won"))).toEqual(flt("stage", "any_of", "Won"));
    expect(fitOptionOperator(flt("value", "between", [1, 5]))).toEqual(flt("value", "between", [1, 5]));
    expect(fitOptionOperator(flt("closeDate", "between", ["2026-12-01", "2026-12-31"])).op).toBe("between");
  });

  it("keeps the values and does not change the filter it was given", () => {
    const f = flt("stage", "is", ["Won", "Lost"]);
    const out = fitOptionOperator(f);
    expect(out).toEqual({ field: "stage", op: "any_of", value: ["Won", "Lost"] });
    expect(f.op).toBe("is");
  });
});

// ── sameFilter ──────────────────────────────────────────────────────────────

describe("sameFilter", () => {
  it("is true for equal filters", () => {
    expect(sameFilter(flt("value", "gt", 5), flt("value", "gt", 5))).toBe(true);
    expect(sameFilter(flt("stage", "is", ["Won"]), flt("stage", "is", ["Won"]))).toBe(true);
    expect(sameFilter(flt("closeDate", "today", null), flt("closeDate", "today", null))).toBe(true);
  });

  it("is false when the field, operator or value differ", () => {
    expect(sameFilter(flt("value", "gt", 5), flt("value", "lt", 5))).toBe(false);
    expect(sameFilter(flt("value", "gt", 5), flt("value", "gt", 6))).toBe(false);
    expect(sameFilter(flt("closeDate", "today", null), flt("lastActivity", "today", null))).toBe(false);
    expect(sameFilter(flt("stage", "is", ["Won"]), flt("stage", "is", ["Won", "Lost"]))).toBe(false);
  });

  it("option values in another order mean the same thing", () => {
    // "Stage is none of Won, Lost" and "... Lost, Won" match the same rows.
    expect(sameFilter(flt("stage", "none_of", ["Won", "Lost"]), flt("stage", "none_of", ["Lost", "Won"]))).toBe(true);
    expect(sameFilter(flt("owner", "any_of", ["ben", "anna"]), flt("owner", "any_of", ["anna", "ben"]))).toBe(true);
    expect(sameFilter(flt("stage", "none_of", ["Won", "Lost"]), flt("stage", "none_of", ["Lost", "Lead"]))).toBe(false);
  });

  it("other values must match exactly, order included", () => {
    expect(sameFilter(flt("value", "between", [1, 5]), flt("value", "between", [5, 1]))).toBe(false);
    expect(
      sameFilter(
        flt("closeDate", "between", ["2026-12-01", "2026-12-31"]),
        flt("closeDate", "between", ["2026-12-31", "2026-12-01"]),
      ),
    ).toBe(false);
    expect(sameFilter(flt("name", "is", "Pilot"), flt("name", "is", "pilot"))).toBe(false);
  });

  it("does not reorder the filters it was given", () => {
    const a = flt("stage", "any_of", ["Won", "Lost"]);
    sameFilter(a, flt("stage", "any_of", ["Lost", "Won"]));
    expect(a.value).toEqual(["Won", "Lost"]);
  });
});
