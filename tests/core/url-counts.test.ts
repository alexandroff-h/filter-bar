// URL sync, live counts and the TanStack adapter.
//
// These tests encode the intended behaviour from PLAN.md and the doc comments
// in url.ts, counts.ts and adapters/tanstack.ts. Where both are silent, the
// expectation picked is noted next to the test.

import { describe, expect, it, vi } from "vitest";
import {
  createTable,
  getCoreRowModel,
  getFilteredRowModel,
  type ColumnDef,
  type ColumnFiltersState,
  type FilterFn,
  type Table,
  type TableState,
  type Updater,
} from "@tanstack/react-table";
import {
  applyFilters,
  createCounter,
  createCounterFromFn,
  filtersFromSearch,
  filtersToParams,
  filtersToSearch,
  normalizeFilter,
  type FieldDef,
  type Filter,
  type MatchContext,
} from "@/registry/filter-bar/core";
import { createFilterFn, fromColumnFilters, toColumnFilters } from "@/registry/filter-bar/adapters/tanstack";
import { NOW, fields, rows, type Row } from "./fixtures";

const ctx: MatchContext = { now: NOW };

// ── Extra fixtures ──────────────────────────────────────────────────────────

/** Option values that need escaping or encoding in a URL. */
const NASTY_OPTIONS = [
  "a,b",
  "back\\slash",
  "\\,",
  "trailing\\",
  ",leading",
  "two words",
  "José",
  "Café Olé",
  "日本語",
  "emoji 🚀",
  "100%",
  "a&b=c",
  "plus+sign",
  "x..y",
  "colon:value",
  "#hash?q",
  "dollar$",
  " padded ",
];

type UrlRow = Row & { label: string; tag: string[] };

const urlFields: FieldDef<UrlRow>[] = [
  ...(fields as FieldDef<UrlRow>[]),
  {
    id: "label",
    label: "Label",
    type: "option",
    options: NASTY_OPTIONS.map((value) => ({ value, label: value })),
  },
  // No declared options: any value is accepted as is (operators.ts doc).
  { id: "tag", label: "Tag", type: "option" },
  // Field ids with characters that need encoding in a key.
  { id: "deal size", label: "Deal size", type: "number" },
  { id: "a&b", label: "A and B", type: "text" },
];

/** Every operator of every type, with values that are already clean. */
const ROUND_TRIP_CASES: [string, Filter][] = [
  // text
  ["text contains", { field: "name", op: "contains", value: "pilot" }],
  ["text does not contain", { field: "name", op: "not_contains", value: "renewal" }],
  ["text is", { field: "company", op: "is", value: "Café Olé" }],
  ["text is empty", { field: "company", op: "empty", value: null }],
  ["text with colon and ampersand", { field: "name", op: "contains", value: "a:b&c=d" }],
  ["text with comma, backslash, dots", { field: "name", op: "contains", value: "x, y\\z..w" }],
  ["text with plus, percent, hash, question mark", { field: "name", op: "is", value: "1+1=2 100% #1?" }],
  ["text with non-ASCII", { field: "name", op: "contains", value: "José 日本語 🚀" }],
  ["text with inner newline and tab", { field: "name", op: "contains", value: "a\nb\tc" }],
  ["text starting with op-like word", { field: "name", op: "contains", value: "is:Won" }],
  ["text in a field whose id needs encoding", { field: "a&b", op: "contains", value: "x" }],
  // option
  ["option is", { field: "stage", op: "is", value: ["Won"] }],
  ["option is not", { field: "stage", op: "is_not", value: ["Lost"] }],
  ["option is any of", { field: "stage", op: "any_of", value: ["Won", "Lost"] }],
  ["option is none of", { field: "stage", op: "none_of", value: ["Won", "Lost"] }],
  ["multi-value option", { field: "owner", op: "any_of", value: ["anna", "carla"] }],
  ["every nasty option value at once", { field: "label", op: "any_of", value: [...NASTY_OPTIONS] }],
  ...NASTY_OPTIONS.map((value): [string, Filter] => [`option value ${JSON.stringify(value)}`, { field: "label", op: "is", value: [value] }]),
  // A blank value is no value (operators.ts), so the padded one has a letter.
  ["undeclared option values", { field: "tag", op: "none_of", value: ["x,y", "\\", "  x  ", "ü"] }],
  // number
  ["number =", { field: "value", op: "eq", value: 50000 }],
  ["number = 0", { field: "value", op: "eq", value: 0 }],
  ["number > negative", { field: "value", op: "gt", value: -5 }],
  ["number < decimal", { field: "value", op: "lt", value: 1.5 }],
  ["number float noise", { field: "value", op: "eq", value: 0.1 + 0.2 }],
  ["number huge (exponent form)", { field: "value", op: "gt", value: 1e21 }],
  ["number tiny (negative exponent)", { field: "value", op: "lt", value: -1e-7 }],
  ["number between", { field: "value", op: "between", value: [10000, 50000] }],
  ["number between negatives", { field: "value", op: "between", value: [-10, -1] }],
  ["number between equal bounds", { field: "value", op: "between", value: [5, 5] }],
  ["number between decimals", { field: "value", op: "between", value: [0.5, 2.25] }],
  ["number is empty", { field: "value", op: "empty", value: null }],
  ["number in a field whose id has a space", { field: "deal size", op: "gt", value: 3 }],
  // date
  ["date is", { field: "closeDate", op: "is", value: "2026-12-10" }],
  ["date is leap day", { field: "closeDate", op: "is", value: "2024-02-29" }],
  ["date before", { field: "closeDate", op: "before", value: "2027-01-01" }],
  ["date after", { field: "closeDate", op: "after", value: "2026-12-31" }],
  ["date between", { field: "closeDate", op: "between", value: ["2026-12-01", "2026-12-31"] }],
  ["date between across a year", { field: "closeDate", op: "between", value: ["2026-12-28", "2027-01-03"] }],
  ["date between same day", { field: "closeDate", op: "between", value: ["2026-12-10", "2026-12-10"] }],
  ["date in the last N days", { field: "lastActivity", op: "in_last", value: 7 }],
  ["date in the last 0 days", { field: "lastActivity", op: "in_last", value: 0 }],
  ["date more than N days ago", { field: "lastActivity", op: "older_than", value: 14 }],
  ["date today", { field: "closeDate", op: "today", value: null }],
  ["date this week", { field: "closeDate", op: "this_week", value: null }],
  ["date this month", { field: "closeDate", op: "this_month", value: null }],
];

const fieldById = new Map(urlFields.map((field) => [field.id, field]));

// ── URL ─────────────────────────────────────────────────────────────────────

describe("url: round trip", () => {
  it("every round-trip case is already a clean filter (sanity check of the test data)", () => {
    for (const [, filter] of ROUND_TRIP_CASES) {
      expect(normalizeFilter(filter, fieldById.get(filter.field) as FieldDef)).toEqual(filter);
    }
  });

  it.each(ROUND_TRIP_CASES)("%s", (_, filter) => {
    const search = filtersToSearch([filter], urlFields);
    expect(search.startsWith("?")).toBe(true);
    expect(filtersFromSearch(search, urlFields)).toEqual([filter]);
  });

  it.each(ROUND_TRIP_CASES)("%s, with a prefix", (_, filter) => {
    const search = filtersToSearch([filter], urlFields, "", { prefix: "f." });
    expect(filtersFromSearch(search, urlFields, { prefix: "f." })).toEqual([filter]);
  });

  it("round trips every case at once, in order", () => {
    const all = ROUND_TRIP_CASES.map(([, filter]) => filter);
    const search = filtersToSearch(all, urlFields, "?page=3&sort=-value");
    expect(filtersFromSearch(search, urlFields)).toEqual(all);
    // The search also survives a trip through URLSearchParams and URL.
    expect(filtersFromSearch(new URLSearchParams(search), urlFields)).toEqual(all);
    expect(filtersFromSearch(new URL(`https://example.com/deals${search}#top`).search, urlFields)).toEqual(all);
  });

  it("round trips a value that goes through the cleanup once (swapped bounds, option casing)", () => {
    const messy: Filter[] = [
      { field: "value", op: "between", value: [50000, 10000] },
      { field: "closeDate", op: "between", value: ["2026-12-31", "2026-12-01"] },
      { field: "stage", op: "any_of", value: ["won", "LOST", "Won"] },
      { field: "name", op: "contains", value: "  pilot  " },
    ];
    const clean: Filter[] = [
      { field: "value", op: "between", value: [10000, 50000] },
      { field: "closeDate", op: "between", value: ["2026-12-01", "2026-12-31"] },
      { field: "stage", op: "any_of", value: ["Won", "Lost"] },
      { field: "name", op: "contains", value: "pilot" },
    ];
    expect(filtersFromSearch(filtersToSearch(messy, fields), fields)).toEqual(clean);
  });
});

describe("url: writing", () => {
  it("writes the spec's example in readable form", () => {
    const search = filtersToSearch(
      [
        { field: "stage", op: "none_of", value: ["Won", "Lost"] },
        { field: "closeDate", op: "this_month", value: null },
        { field: "value", op: "between", value: [10000, 50000] },
      ],
      fields,
    );
    expect(search).toBe("?stage=none_of:Won,Lost&closeDate=this_month&value=between:10000..50000");
  });

  it("returns an empty string when there is nothing to write", () => {
    expect(filtersToSearch([], fields)).toBe("");
    expect(filtersToSearch([], fields, "")).toBe("");
    expect(filtersToSearch([], fields, "?")).toBe("");
    // Old filter params are removed; nothing else is left.
    expect(filtersToSearch([], fields, "?stage=is:Won&value=gt:5")).toBe("");
  });

  it("keeps ':' and ',' readable (not percent-encoded)", () => {
    const search = filtersToSearch(
      [
        { field: "stage", op: "any_of", value: ["Won", "Lost"] },
        { field: "name", op: "contains", value: "a:b,c" },
        { field: "closeDate", op: "between", value: ["2026-12-01", "2026-12-31"] },
      ],
      fields,
      "",
      { prefix: "f:" },
    );
    expect(search).not.toMatch(/%3A|%2C/i);
    expect(search).toBe("?f:stage=any_of:Won,Lost&f:name=contains:a:b,c&f:closeDate=between:2026-12-01..2026-12-31");
  });

  it("encodes characters that would break the query: & = + # % space", () => {
    const search = filtersToSearch([{ field: "name", op: "is", value: "a&b=c+d #1 100%" }], fields);
    expect(search).toBe("?name=is:a%26b%3Dc%2Bd%20%231%20100%25");
  });

  it("escapes commas and backslashes inside one option value", () => {
    const search = filtersToSearch([{ field: "label", op: "any_of", value: ["a,b", "back\\slash"] }], urlFields);
    // Raw value: any_of:a\,b,back\\slash. Backslash is percent-encoded, the comma is not.
    expect(new URLSearchParams(search).get("label")).toBe("any_of:a\\,b,back\\\\slash");
    expect(search).toBe("?label=any_of:a%5C,b,back%5C%5Cslash");
  });

  it("writes swapped 'between' bounds in order", () => {
    expect(filtersToSearch([{ field: "value", op: "between", value: [50000, 10000] }], fields)).toBe(
      "?value=between:10000..50000",
    );
    expect(filtersToSearch([{ field: "closeDate", op: "between", value: ["2027-01-03", "2026-12-28"] }], fields)).toBe(
      "?closeDate=between:2026-12-28..2027-01-03",
    );
  });

  it("writes option values in the field's own spelling", () => {
    expect(filtersToSearch([{ field: "stage", op: "is", value: ["negotiation"] }], fields)).toBe(
      "?stage=is:Negotiation",
    );
  });

  it("skips incomplete filters and filters on unknown fields", () => {
    const search = filtersToSearch(
      [
        { field: "stage", op: "is", value: [] },
        { field: "stage", op: "is", value: null },
        { field: "stage", op: "is", value: ["Bogus"] },
        { field: "value", op: "gt", value: null },
        { field: "value", op: "gt", value: Number.NaN },
        { field: "value", op: "between", value: [1, Number.POSITIVE_INFINITY] },
        { field: "name", op: "contains", value: "   " },
        { field: "closeDate", op: "is", value: "2026-02-30" },
        { field: "lastActivity", op: "in_last", value: -1 },
        { field: "lastActivity", op: "in_last", value: 1.5 },
        { field: "nope", op: "is", value: ["x"] },
        { field: "value", op: "contains", value: "5" },
        { field: "stage", op: "gt", value: 5 },
        { field: "value", op: "gt", value: 5 },
      ],
      fields,
    );
    expect(search).toBe("?value=gt:5");
  });

  it("filtersToParams returns the key/value pairs in filter order, prefixed", () => {
    expect(
      filtersToParams(
        [
          { field: "value", op: "gt", value: 10000 },
          { field: "stage", op: "is", value: ["Won"] },
          { field: "value", op: "lt", value: 50000 },
          { field: "closeDate", op: "today", value: null },
        ],
        fields,
        { prefix: "f." },
      ),
    ).toEqual([
      ["f.value", "gt:10000"],
      ["f.stage", "is:Won"],
      ["f.value", "lt:50000"],
      ["f.closeDate", "today"],
    ]);
  });

  it("keeps the same field twice, in order (value > 10k and value < 50k)", () => {
    const filters: Filter[] = [
      { field: "value", op: "gt", value: 10000 },
      { field: "value", op: "lt", value: 50000 },
    ];
    const search = filtersToSearch(filters, fields);
    expect(search).toBe("?value=gt:10000&value=lt:50000");
    expect(filtersFromSearch(search, fields)).toEqual(filters);
    // Reversed order is kept too.
    const reversed = [...filters].reverse();
    expect(filtersFromSearch(filtersToSearch(reversed, fields), fields)).toEqual(reversed);
  });

  it("keeps the order of filters interleaved across fields", () => {
    const filters: Filter[] = [
      { field: "value", op: "gt", value: 10000 },
      { field: "stage", op: "is", value: ["Won"] },
      { field: "value", op: "lt", value: 50000 },
      { field: "stage", op: "is_not", value: ["Lost"] },
    ];
    expect(filtersFromSearch(filtersToSearch(filters, fields), fields)).toEqual(filters);
  });
});

describe("url: other params", () => {
  it("keeps unrelated params in place and replaces old filter params", () => {
    const search = filtersToSearch(
      [{ field: "stage", op: "is", value: ["Won"] }],
      fields,
      "?page=2&stage=is:Lead&sort=value&value=gt:5&q=a%20b",
    );
    expect(search).toBe("?page=2&sort=value&q=a%20b&stage=is:Won");
  });

  it("accepts the base without '?' and as URLSearchParams", () => {
    const filters: Filter[] = [{ field: "value", op: "gt", value: 5 }];
    expect(filtersToSearch(filters, fields, "page=2")).toBe("?page=2&value=gt:5");
    expect(filtersToSearch(filters, fields, new URLSearchParams({ page: "2", value: "lt:1" }))).toBe(
      "?page=2&value=gt:5",
    );
  });

  it("keeps the meaning of unrelated params with special characters", () => {
    const base = new URLSearchParams();
    base.append("q", "a&b=c+d #é");
    base.append("q", "second");
    base.append("empty", "");
    const search = filtersToSearch([{ field: "value", op: "gt", value: 5 }], fields, base);
    const back = new URLSearchParams(search);
    expect(back.getAll("q")).toEqual(["a&b=c+d #é", "second"]);
    expect(back.get("empty")).toBe("");
    expect(back.get("value")).toBe("gt:5");
  });

  it("ignores unrelated params when reading", () => {
    expect(filtersFromSearch("?page=2&sort=value&utm_source=x&stage=is:Won", fields)).toEqual([
      { field: "stage", op: "is", value: ["Won"] },
    ]);
  });

  it("with a prefix, bare field ids are unrelated params (kept, not read)", () => {
    const search = filtersToSearch([{ field: "stage", op: "is", value: ["Won"] }], fields, "?stage=lead&f.stage=is:Lost", {
      prefix: "f.",
    });
    expect(search).toBe("?stage=lead&f.stage=is:Won");
    expect(filtersFromSearch(search, fields, { prefix: "f." })).toEqual([{ field: "stage", op: "is", value: ["Won"] }]);
    // Without the prefix, only the bare param is considered, and "lead" is not "is:…".
    expect(filtersFromSearch("?stage=is:Lead&f.stage=is:Won", fields)).toEqual([
      { field: "stage", op: "is", value: ["Lead"] },
    ]);
  });

  it("with a prefix, prefixed params of unknown fields are ignored", () => {
    expect(filtersFromSearch("?f.nope=is:x&f.stage=is:Won", fields, { prefix: "f." })).toEqual([
      { field: "stage", op: "is", value: ["Won"] },
    ]);
  });
});

describe("url: reading invalid params", () => {
  const read = (search: string, f: readonly FieldDef[] = fields) => filtersFromSearch(search, f);

  it.each([
    ["unknown operator", "?stage=bogus:Won"],
    ["operator of another type", "?value=contains:5"],
    ["date operator on an option field", "?stage=today"],
    ["option operator on a number field", "?value=any_of:5"],
    ["empty operator", "?stage=:Won"],
    ["empty param", "?stage="],
    ["bare key", "?stage"],
    ["prototype key as operator", "?stage=__proto__:Won"],
    ["constructor as operator", "?value=constructor:5"],
    ["operator is case sensitive in ids", "?stage=IS:Won"],
    ["operator restricted away by field.operators", "?name=is:x"],
  ])("drops %s: %s", (_, search) => {
    const restricted: FieldDef[] = fields.map((field) =>
      field.id === "name" ? { ...field, operators: ["contains", "not_contains"] } : (field as FieldDef),
    );
    expect(read(search, restricted)).toEqual([]);
  });

  it.each([
    ["letters", "?value=gt:abc"],
    ["empty value", "?value=gt:"],
    ["missing value", "?value=gt"],
    ["only spaces", "?value=gt:%20%20"],
    ["Infinity", "?value=gt:Infinity"],
    ["-Infinity", "?value=lt:-Infinity"],
    ["NaN", "?value=eq:NaN"],
    ["thousands separator", "?value=eq:1,000"],
    ["two numbers", "?value=gt:1..2"],
    ["colon inside", "?value=eq:5:6"],
    ["between with letters", "?value=between:1..abc"],
    ["between without a min", "?value=between:..5"],
    ["between without a max", "?value=between:5.."],
    ["between with one bound", "?value=between:5"],
    ["between with Infinity", "?value=between:1..Infinity"],
    ["between with nothing", "?value=between:"],
    ["between with only dots", "?value=between:.."],
    ["between with a comma", "?value=between:1,5"],
  ])("drops a bad number (%s): %s", (_, search) => {
    expect(read(search)).toEqual([]);
  });

  // The typed grammar (parseNumberText) only reads decimal numbers. The URL
  // writer only writes String(number). Reading "0x10" as 16 would make a
  // hand-edited link mean something nobody typed, so it should be dropped.
  it.each([
    ["hex", "?value=gt:0x10"],
    ["binary", "?value=gt:0b11"],
    ["octal", "?value=gt:0o17"],
    ["hex in between", "?value=between:0x10..0x20"],
    ["hex day count", "?lastActivity=in_last:0x7"],
    ["no digit before the point", "?value=gt:.5"],
    ["no digit after the point", "?value=gt:5."],
  ])("drops a non-decimal number (%s): %s", (_, search) => {
    expect(read(search)).toEqual([]);
  });

  it("reads every number the writer can write", () => {
    for (const value of [0, 7, -5, 1.5, 0.1 + 0.2, 1e21, 1.5e300, -1e-7, 5e-324, Number.MAX_SAFE_INTEGER]) {
      const filter: Filter = { field: "value", op: "eq", value };
      expect(read(filtersToSearch([filter], fields))).toEqual([filter]);
    }
  });

  it("reads negative, decimal and exponent numbers", () => {
    expect(read("?value=gt:-5&value=lt:1.5&value=eq:1e%2B21&value=between:-10..-1")).toEqual([
      { field: "value", op: "gt", value: -5 },
      { field: "value", op: "lt", value: 1.5 },
      { field: "value", op: "eq", value: 1e21 },
      { field: "value", op: "between", value: [-10, -1] },
    ]);
  });

  it("puts swapped 'between' bounds in order when reading", () => {
    expect(read("?value=between:50000..10000&closeDate=between:2026-12-31..2026-12-01")).toEqual([
      { field: "value", op: "between", value: [10000, 50000] },
      { field: "closeDate", op: "between", value: ["2026-12-01", "2026-12-31"] },
    ]);
    expect(read("?value=between:-1..-10")).toEqual([{ field: "value", op: "between", value: [-10, -1] }]);
  });

  // The writer never writes "50k". Spec is silent on k/m in URLs: either drop
  // it or read the full amount. It must never read as 50.
  it("never reads '50k' as a different number", () => {
    const result = read("?value=gt:50k");
    expect([[], [{ field: "value", op: "gt", value: 50000 }]]).toContainEqual(result);
  });

  it.each([
    ["Feb 30", "?closeDate=is:2026-02-30"],
    ["month 13", "?closeDate=is:2026-13-01"],
    ["month 0", "?closeDate=is:2026-00-10"],
    ["day 0", "?closeDate=is:2026-12-00"],
    ["day 32", "?closeDate=before:2026-12-32"],
    ["Feb 29 in a non-leap year", "?closeDate=is:2026-02-29"],
    ["Feb 29 in 1900 (not a leap year)", "?closeDate=after:1900-02-29"],
    ["April 31", "?closeDate=is:2026-04-31"],
    ["US format", "?closeDate=is:12/10/2026"],
    ["no padding", "?closeDate=is:2026-1-5"],
    ["date-time", "?closeDate=is:2026-12-10T00:00:00Z"],
    ["word", "?closeDate=is:today"],
    ["empty", "?closeDate=is:"],
    ["missing", "?closeDate=is"],
    ["between with a bad end", "?closeDate=between:2026-12-01..2026-02-30"],
    ["between with a bad start", "?closeDate=between:2026-13-01..2026-12-31"],
    ["between with one bound", "?closeDate=between:2026-12-01"],
    ["between with an empty end", "?closeDate=between:2026-12-01.."],
    ["between with nothing", "?closeDate=between:"],
  ])("drops a bad date (%s): %s", (_, search) => {
    expect(read(search)).toEqual([]);
  });

  it("reads real edge days: leap days, year ends", () => {
    expect(read("?closeDate=is:2024-02-29&closeDate=after:2000-02-29&closeDate=between:2026-12-31..2027-01-01")).toEqual([
      { field: "closeDate", op: "is", value: "2024-02-29" },
      { field: "closeDate", op: "after", value: "2000-02-29" },
      { field: "closeDate", op: "between", value: ["2026-12-31", "2027-01-01"] },
    ]);
  });

  it.each([
    ["negative", "?lastActivity=in_last:-1"],
    ["fraction", "?lastActivity=in_last:1.5"],
    ["letters", "?lastActivity=older_than:abc"],
    ["empty", "?lastActivity=older_than:"],
    ["missing", "?lastActivity=in_last"],
    ["a day instead of days", "?lastActivity=in_last:2026-12-01"],
    ["a range", "?lastActivity=in_last:7..8"],
    ["Infinity", "?lastActivity=in_last:Infinity"],
  ])("drops bad whole days (%s): %s", (_, search) => {
    expect(read(search)).toEqual([]);
  });

  it.each([
    ["unknown value", "?stage=is:Bogus"],
    ["one unknown among known", "?stage=any_of:Won,Bogus"],
    ["empty value", "?stage=is:"],
    ["missing value", "?stage=is"],
    ["label as value", "?owner=is:Anna%20Kovalenko"],
    ["unescaped comma splits a nasty value", "?label=is:a,b"],
  ])("drops an unknown option value (%s): %s", (_, search) => {
    expect(read(search, urlFields as FieldDef[])).toEqual([]);
  });

  it("matches option values to the field's spelling, ignoring case", () => {
    expect(read("?stage=is:won&owner=any_of:ANNA,Ben")).toEqual([
      { field: "stage", op: "is", value: ["Won"] },
      { field: "owner", op: "any_of", value: ["anna", "ben"] },
    ]);
  });

  it("dedupes option values when reading", () => {
    expect(read("?stage=any_of:Won,won,WON,Lost")).toEqual([{ field: "stage", op: "any_of", value: ["Won", "Lost"] }]);
  });

  // An empty item is not a value, even for a field without declared options.
  it("drops an empty option value on a field without declared options", () => {
    expect(read("?tag=is:", urlFields as FieldDef[])).toEqual([]);
    expect(read("?tag=any_of:,", urlFields as FieldDef[])).toEqual([]);
    expect(read("?tag=is:%20%20", urlFields as FieldDef[])).toEqual([]);
  });

  it("skips empty items next to real ones", () => {
    expect(read("?tag=any_of:a,,b,", urlFields as FieldDef[])).toEqual([{ field: "tag", op: "any_of", value: ["a", "b"] }]);
    expect(read("?stage=any_of:Won,")).toEqual([{ field: "stage", op: "any_of", value: ["Won"] }]);
  });

  it("drops empty or blank text and trims the rest", () => {
    expect(read("?name=contains:&name=contains:%20%20&name=is")).toEqual([]);
    expect(read("?name=contains:%20pilot%20")).toEqual([{ field: "name", op: "contains", value: "pilot" }]);
  });

  it("reads '+' in a hand-written query as a space, like any form query", () => {
    expect(read("?name=contains:a+b")).toEqual([{ field: "name", op: "contains", value: "a b" }]);
  });

  // "Wrong arity": a range with three bounds is not something the writer
  // produces. "Anything invalid in a URL is dropped." (url.ts header)
  it.each([
    ["number between with three bounds", "?value=between:1..2..3"],
    ["date between with three bounds", "?closeDate=between:2026-12-01..2026-12-05..2026-12-31"],
    ["number between with three dots", "?value=between:1...2"],
  ])("drops wrong arity (%s): %s", (_, search) => {
    expect(read(search)).toEqual([]);
  });

  // normalizeFilter ignores a value on an operator that takes none, and the
  // URL reader does the same (url.ts header). Dropping would also be fine; it
  // must never become a different filter.
  it.each([
    ["today with a value", "?closeDate=today:2026-12-10", { field: "closeDate", op: "today", value: null }],
    ["is empty with a value", "?value=empty:5", { field: "value", op: "empty", value: null }],
  ])("reads a value on an operator that takes none leniently (%s): %s", (_, search, lenient) => {
    expect([[], [lenient]]).toContainEqual(read(search));
  });

  it("keeps the valid params and drops only the invalid ones, in order", () => {
    expect(
      read("?value=gt:abc&stage=is:Won&closeDate=is:2026-02-30&value=lt:5&nope=is:x&lastActivity=in_last:7&stage=is:Nope"),
    ).toEqual([
      { field: "stage", op: "is", value: ["Won"] },
      { field: "value", op: "lt", value: 5 },
      { field: "lastActivity", op: "in_last", value: 7 },
    ]);
  });

  it("reads from a string with or without '?' and from URLSearchParams", () => {
    const expected: Filter[] = [{ field: "stage", op: "is", value: ["Won"] }];
    expect(read("?stage=is:Won")).toEqual(expected);
    expect(read("stage=is:Won")).toEqual(expected);
    expect(filtersFromSearch(new URLSearchParams("stage=is:Won"), fields)).toEqual(expected);
    expect(read("")).toEqual([]);
    expect(read("?")).toEqual([]);
  });

  it("reads percent-encoded ':' and ',' the same as readable ones", () => {
    expect(read("?stage=any_of%3AWon%2CLost")).toEqual([{ field: "stage", op: "any_of", value: ["Won", "Lost"] }]);
  });
});

// ── Counts ──────────────────────────────────────────────────────────────────

/** Rows with week and month edges around NOW (Thu 10 Dec 2026). */
const edgeRows: Row[] = [
  ...rows,
  { ...rows[0], name: "Sun before", lastActivity: "2026-12-06", closeDate: "2026-12-06" },
  { ...rows[0], name: "Sun after", lastActivity: "2026-12-13", closeDate: "2026-12-13" },
  { ...rows[0], name: "Mon", lastActivity: "2026-12-07", closeDate: "2026-12-31" },
  { ...rows[0], name: "Next month", lastActivity: "2026-11-30", closeDate: "2027-01-01" },
];

/** A spread of candidates across every type and operator, some incomplete. */
const CANDIDATES: Filter[] = [
  { field: "name", op: "contains", value: "pilot" },
  { field: "name", op: "not_contains", value: "pilot" },
  { field: "company", op: "is", value: "cafe ole" },
  { field: "company", op: "empty", value: null },
  { field: "stage", op: "is", value: ["Negotiation"] },
  { field: "stage", op: "is_not", value: ["Negotiation"] },
  { field: "stage", op: "any_of", value: ["Won", "Lost"] },
  { field: "stage", op: "none_of", value: ["Won", "Lost"] },
  { field: "owner", op: "is", value: ["anna"] },
  { field: "owner", op: "none_of", value: ["anna", "ben"] },
  { field: "value", op: "eq", value: 10000 },
  { field: "value", op: "gt", value: 50000 },
  { field: "value", op: "lt", value: 50000 },
  { field: "value", op: "between", value: [50000, 2500] },
  { field: "value", op: "empty", value: null },
  { field: "closeDate", op: "is", value: "2026-12-12" },
  { field: "closeDate", op: "before", value: "2026-12-10" },
  { field: "closeDate", op: "after", value: "2026-12-10" },
  { field: "closeDate", op: "between", value: ["2026-12-31", "2026-12-01"] },
  { field: "closeDate", op: "today", value: null },
  { field: "closeDate", op: "this_week", value: null },
  { field: "closeDate", op: "this_month", value: null },
  { field: "lastActivity", op: "in_last", value: 7 },
  { field: "lastActivity", op: "older_than", value: 14 },
  { field: "source", op: "is", value: ["Inbound"] },
];

const APPLIED_SETS: [string, Filter[]][] = [
  ["no filters", []],
  ["stage is none of Won, Lost", [{ field: "stage", op: "none_of", value: ["Won", "Lost"] }]],
  [
    "closing this month preset",
    [
      { field: "stage", op: "none_of", value: ["Won", "Lost"] },
      { field: "closeDate", op: "this_month", value: null },
    ],
  ],
  [
    "stalled preset",
    [
      { field: "stage", op: "none_of", value: ["Won", "Lost"] },
      { field: "lastActivity", op: "older_than", value: 14 },
    ],
  ],
  [
    "with an incomplete chip",
    [
      { field: "owner", op: "is", value: ["anna"] },
      { field: "value", op: "gt", value: null },
    ],
  ],
];

describe("counts: createCounter", () => {
  it("total is every row with no filters", () => {
    expect(createCounter(rows, [], fields, ctx).total).toBe(5);
  });

  it("total counts the rows the applied filters leave", () => {
    expect(createCounter(rows, [{ field: "stage", op: "none_of", value: ["Won", "Lost"] }], fields, ctx).total).toBe(3);
    expect(
      createCounter(
        rows,
        [
          { field: "stage", op: "is", value: ["Negotiation"] },
          { field: "value", op: "gt", value: 50000 },
        ],
        fields,
        ctx,
      ).total,
    ).toBe(1);
  });

  it("an incomplete applied filter doesn't empty the count", () => {
    expect(createCounter(rows, [{ field: "stage", op: "is", value: [] }], fields, ctx).total).toBe(5);
  });

  it("counts a candidate together with the filters already applied", () => {
    const counter = createCounter(rows, [{ field: "stage", op: "none_of", value: ["Won", "Lost"] }], fields, ctx);
    // Remaining: Northwind (anna, 10k), Halcyon (ben, 185k), José (no owner, no value)
    expect(counter.count({ field: "owner", op: "is", value: ["anna"] })).toBe(1);
    expect(counter.count({ field: "value", op: "gt", value: 50000 })).toBe(1);
    expect(counter.count({ field: "value", op: "empty", value: null })).toBe(1);
    expect(counter.count({ field: "stage", op: "is", value: ["Won"] })).toBe(0);
    expect(counter.count({ field: "company", op: "contains", value: "cafe" })).toBe(1);
  });

  it.each(APPLIED_SETS)("count(candidate) matches applyFilters for every candidate (%s)", (_, applied) => {
    const counter = createCounter(edgeRows, applied, fields, ctx);
    expect(counter.total).toBe(applyFilters(edgeRows, applied, fields, ctx).length);
    for (const candidate of CANDIDATES) {
      expect(counter.count(candidate), JSON.stringify(candidate)).toBe(
        applyFilters(edgeRows, [...applied, candidate], fields, ctx).length,
      );
    }
  });

  it.each<[string, Filter]>([
    ["empty option list", { field: "stage", op: "is", value: [] }],
    ["null option list", { field: "stage", op: "is", value: null }],
    ["unknown option value", { field: "stage", op: "is", value: ["Bogus"] }],
    ["missing number", { field: "value", op: "gt", value: null }],
    ["NaN", { field: "value", op: "gt", value: Number.NaN }],
    ["half a range", { field: "value", op: "between", value: [1, null] as unknown as [number, number] }],
    ["blank text", { field: "name", op: "contains", value: "   " }],
    ["bad date", { field: "closeDate", op: "is", value: "2026-02-30" }],
    ["negative days", { field: "lastActivity", op: "in_last", value: -3 }],
    ["unknown field", { field: "nope", op: "is", value: ["x"] }],
    ["operator of another type", { field: "value", op: "contains", value: "5" }],
  ])("an incomplete candidate returns total (%s)", (_, candidate) => {
    const counter = createCounter(rows, [{ field: "stage", op: "none_of", value: ["Won", "Lost"] }], fields, ctx);
    expect(counter.count(candidate)).toBe(3);
  });

  it("exclude leaves one applied filter out of total, count and facet", () => {
    const applied: Filter[] = [
      { field: "stage", op: "is", value: ["Negotiation"] },
      { field: "value", op: "gt", value: 100000 },
    ];
    const all = createCounter(rows, applied, fields, ctx);
    expect(all.total).toBe(1);

    const withoutValue = createCounter(rows, applied, fields, { ...ctx, exclude: 1 });
    expect(withoutValue.total).toBe(2); // Halcyon and José
    expect(withoutValue.count({ field: "value", op: "gt", value: 50000 })).toBe(1);
    expect(withoutValue.count({ field: "value", op: "empty", value: null })).toBe(1);

    // Editing the Stage chip: its menu shows counts for the other filter
    // plus each choice.
    const withoutStage = createCounter(rows, applied, fields, { ...ctx, exclude: 0 });
    expect(withoutStage.total).toBe(1);
    expect(withoutStage.facet("stage")).toEqual(new Map([["Negotiation", 1]]));
    expect(withoutStage.count({ field: "stage", op: "is", value: ["Lead"] })).toBe(0);
  });

  it("exclude while editing an option chip gives per-choice counts for the other filters", () => {
    const applied: Filter[] = [
      { field: "stage", op: "is", value: ["Lead"] },
      { field: "owner", op: "is", value: ["anna"] },
    ];
    const counter = createCounter(rows, applied, fields, { ...ctx, exclude: 0 });
    expect(counter.total).toBe(2); // Northwind and Bluepeak (anna)
    expect(counter.facet("stage")).toEqual(new Map([["Lead", 1], ["Won", 1]]));
    expect(counter.count({ field: "stage", op: "is", value: ["Won"] })).toBe(1);
    expect(counter.count({ field: "stage", op: "any_of", value: ["Won", "Lead"] })).toBe(2);
  });

  it("an exclude index out of range leaves every filter applied", () => {
    const applied: Filter[] = [{ field: "stage", op: "is", value: ["Won"] }];
    expect(createCounter(rows, applied, fields, { ...ctx, exclude: 5 }).total).toBe(1);
    expect(createCounter(rows, applied, fields, { ...ctx, exclude: -1 }).total).toBe(1);
  });

  it("caches count results per counter", () => {
    const read = vi.fn((row: Row) => row.value);
    const spied: FieldDef<Row>[] = fields.map((field) => (field.id === "value" ? { ...field, accessor: read } : field));
    const counter = createCounter(rows, [], spied, ctx);
    expect(read).not.toHaveBeenCalled();

    expect(counter.count({ field: "value", op: "gt", value: 5000 })).toBe(3);
    const reads = read.mock.calls.length;
    expect(reads).toBe(5);

    // Same candidate, new object: served from the cache.
    expect(counter.count({ field: "value", op: "gt", value: 5000 })).toBe(3);
    expect(read).toHaveBeenCalledTimes(reads);

    // Different operator or value: not mixed up with the cached one.
    expect(counter.count({ field: "value", op: "lt", value: 5000 })).toBe(1);
    expect(counter.count({ field: "value", op: "gt", value: 50000 })).toBe(2);
    expect(counter.count({ field: "value", op: "between", value: [5000, 70000] })).toBe(2);
    expect(read).toHaveBeenCalledTimes(reads + 15);
  });

  it("caches facets per counter", () => {
    const read = vi.fn((row: Row) => row.owners);
    const spied: FieldDef<Row>[] = fields.map((field) => (field.id === "owner" ? { ...field, accessor: read } : field));
    const counter = createCounter(rows, [], spied, ctx);
    const first = counter.facet("owner");
    expect(read).toHaveBeenCalledTimes(5);
    expect(counter.facet("owner")).toBe(first);
    expect(read).toHaveBeenCalledTimes(5);
  });

  it("does not mix up cached counts for different fields with the same operator and value", () => {
    const counter = createCounter(rows, [], fields, ctx);
    expect(counter.count({ field: "closeDate", op: "this_month", value: null })).toBe(3);
    expect(counter.count({ field: "lastActivity", op: "this_month", value: null })).toBe(2);
  });

  it("facet counts rows per option value among the remaining rows", () => {
    const counter = createCounter(rows, [], fields, ctx);
    expect(counter.facet("stage")).toEqual(
      new Map([
        ["Lead", 1],
        ["Negotiation", 2],
        ["Won", 1],
        ["Lost", 1],
      ]),
    );
    const filtered = createCounter(rows, [{ field: "value", op: "gt", value: 5000 }], fields, ctx);
    expect(filtered.facet("stage")).toEqual(
      new Map([
        ["Lead", 1],
        ["Negotiation", 1],
        ["Won", 1],
      ]),
    );
  });

  it("multi-value facets count a row once per value", () => {
    const counter = createCounter(rows, [], fields, ctx);
    // Northwind [anna], Halcyon [ben], Bluepeak [anna, carla], Kestrel [farid], José []
    expect(counter.facet("owner")).toEqual(
      new Map([
        ["anna", 2],
        ["ben", 1],
        ["carla", 1],
        ["farid", 1],
      ]),
    );
  });

  it("a value repeated inside one row counts that row once", () => {
    const dupes: Row[] = [
      { ...rows[0], owners: ["anna", "anna", "ben"] },
      { ...rows[0], owners: ["anna"] },
    ];
    const counter = createCounter(dupes, [], fields, ctx);
    expect(counter.facet("owner")).toEqual(
      new Map([
        ["anna", 2],
        ["ben", 1],
      ]),
    );
  });

  // Matching skips null and "" inside a multi-value cell (toOptionValues), so
  // facets should too: there is no option called "null" or "".
  it("facets skip null, undefined and empty items inside a multi-value cell", () => {
    const holes = [
      { ...rows[0], owners: ["anna", null, "", undefined] as unknown as string[] },
      { ...rows[0], owners: [null] as unknown as string[] },
      { ...rows[0], owners: null as unknown as string[] },
      { ...rows[0], owners: "" as unknown as string[] },
    ];
    const counter = createCounter(holes, [], fields, ctx);
    expect(counter.facet("owner")).toEqual(new Map([["anna", 1]]));
  });

  it("facets of a single-value field skip empty cells", () => {
    const sparse: Row[] = [rows[0], { ...rows[1], stage: "" }, { ...rows[2], stage: null as unknown as string }];
    expect(createCounter(sparse, [], fields, ctx).facet("stage")).toEqual(new Map([["Lead", 1]]));
  });

  it("facet of an unknown field is empty", () => {
    expect(createCounter(rows, [], fields, ctx).facet("nope").size).toBe(0);
  });

  it("facet agrees with count(is <value>) for every declared option", () => {
    for (const [, applied] of APPLIED_SETS) {
      const counter = createCounter(edgeRows, applied, fields, ctx);
      for (const field of fields.filter((f) => f.type === "option")) {
        const facet = counter.facet(field.id);
        for (const option of field.options ?? []) {
          expect(facet.get(option.value) ?? 0, `${field.id}=${option.value}`).toBe(
            counter.count({ field: field.id, op: "is", value: [option.value] }),
          );
        }
      }
    }
  });

  it("passes weekStartsOn through to 'this week'", () => {
    // NOW is Thu 10 Dec. Monday weeks: 7–13 Dec. Sunday weeks: 6–12 Dec.
    const monday = createCounter(edgeRows, [], fields, { now: NOW, weekStartsOn: 1 });
    const sunday = createCounter(edgeRows, [], fields, { now: NOW, weekStartsOn: 0 });
    const thisWeek: Filter = { field: "lastActivity", op: "this_week", value: null };
    // lastActivity: 12-08, 11-01, 11-28, 10-10, 12-10, 12-06 (Sun), 12-13 (Sun), 12-07 (Mon), 11-30
    expect(monday.count(thisWeek)).toBe(4); // 08, 10, 13, 07
    expect(sunday.count(thisWeek)).toBe(4); // 08, 10, 06, 07
    expect(monday.count({ field: "closeDate", op: "this_week", value: null })).toBe(2); // 12-12, 12-13
    expect(sunday.count({ field: "closeDate", op: "this_week", value: null })).toBe(2); // 12-12, 12-06
  });

  it("uses `now` for relative dates (month and year boundaries)", () => {
    const newYearsEve = createCounter(edgeRows, [], fields, { now: new Date(2026, 11, 31, 23, 59) });
    const newYear = createCounter(edgeRows, [], fields, { now: new Date(2027, 0, 1, 0, 1) });
    const closeThisMonth: Filter = { field: "closeDate", op: "this_month", value: null };
    // closeDate in Dec 2026: 12-20, 12-12, 12-01, 12-06, 12-13, 12-31 → 6
    expect(newYearsEve.count(closeThisMonth)).toBe(6);
    // Jan 2027: 2027-01-15, 2027-01-01 → 2
    expect(newYear.count(closeThisMonth)).toBe(2);
    expect(newYear.count({ field: "closeDate", op: "today", value: null })).toBe(1);
  });

  it("counts 'in the last 7 days' across a daylight-saving change", () => {
    // EU clocks go forward on Sun 29 Mar 2026; US clocks on Sun 8 Mar 2026.
    const days = (from: number, to: number, month: string) =>
      Array.from({ length: to - from + 1 }, (_, i) => ({
        ...rows[0],
        lastActivity: `2026-${month}-${String(from + i).padStart(2, "0")}`,
      }));
    const march = [...days(1, 31, "03"), ...days(1, 5, "04")];
    const eu = createCounter(march, [], fields, { now: new Date(2026, 2, 30, 0, 30) });
    // Today 30 Mar and the 6 days before it: 24–30 Mar.
    expect(eu.count({ field: "lastActivity", op: "in_last", value: 7 })).toBe(7);
    // More than 7 days ago: before 23 Mar → 1–22 Mar.
    expect(eu.count({ field: "lastActivity", op: "older_than", value: 7 })).toBe(22);
    const us = createCounter(march, [], fields, { now: new Date(2026, 2, 9, 23, 59) });
    // 3–9 Mar.
    expect(us.count({ field: "lastActivity", op: "in_last", value: 7 })).toBe(7);
    expect(us.count({ field: "lastActivity", op: "this_week", value: null })).toBe(7); // Mon 9 – Sun 15
  });
});

describe("counts: createCounterFromFn", () => {
  const countWith = (data: readonly Row[], c: MatchContext = ctx) =>
    vi.fn((filters: Filter[]) => applyFilters(data, filters, fields, c).length);

  it("total calls the function once with the applied filters", () => {
    const applied: Filter[] = [{ field: "stage", op: "none_of", value: ["Won", "Lost"] }];
    const fn = countWith(rows);
    const counter = createCounterFromFn(fn, applied, fields);
    expect(counter.total).toBe(3);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenLastCalledWith(applied);
  });

  it("count adds the candidate to the applied filters", () => {
    const applied: Filter[] = [{ field: "stage", op: "none_of", value: ["Won", "Lost"] }];
    const candidate: Filter = { field: "owner", op: "is", value: ["anna"] };
    const fn = countWith(rows);
    const counter = createCounterFromFn(fn, applied, fields);
    expect(counter.count(candidate)).toBe(1);
    expect(fn).toHaveBeenLastCalledWith([...applied, candidate]);
  });

  it("does not let the function's list change the bar's filters", () => {
    const applied: Filter[] = [{ field: "stage", op: "none_of", value: ["Won", "Lost"] }];
    const counter = createCounterFromFn(
      (filters) => {
        const n = applyFilters(rows, filters, fields, ctx).length;
        filters.push({ field: "value", op: "gt", value: 1 });
        return n;
      },
      applied,
      fields,
    );
    counter.count({ field: "owner", op: "is", value: ["anna"] });
    expect(applied).toEqual([{ field: "stage", op: "none_of", value: ["Won", "Lost"] }]);
  });

  it("caches counts per candidate", () => {
    const fn = countWith(rows);
    const counter = createCounterFromFn(fn, [], fields);
    counter.count({ field: "value", op: "gt", value: 5000 });
    counter.count({ field: "value", op: "gt", value: 5000 });
    expect(fn).toHaveBeenCalledTimes(2); // total + one count
    counter.count({ field: "value", op: "lt", value: 5000 });
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it("an incomplete candidate returns total without calling the function", () => {
    const fn = countWith(rows);
    const counter = createCounterFromFn(fn, [], fields);
    expect(counter.count({ field: "stage", op: "is", value: [] })).toBe(5);
    expect(counter.count({ field: "value", op: "gt", value: null })).toBe(5);
    expect(counter.count({ field: "nope", op: "is", value: ["x"] })).toBe(5);
    expect(counter.count({ field: "closeDate", op: "is", value: "2026-13-01" })).toBe(5);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("exclude leaves one applied filter out", () => {
    const applied: Filter[] = [
      { field: "stage", op: "is", value: ["Negotiation"] },
      { field: "value", op: "gt", value: 100000 },
    ];
    const fn = countWith(rows);
    const counter = createCounterFromFn(fn, applied, fields, { exclude: 1 });
    expect(fn).toHaveBeenLastCalledWith([applied[0]]);
    expect(counter.total).toBe(2);
    expect(counter.count({ field: "value", op: "empty", value: null })).toBe(1);
  });

  it("facet lists every declared option, in order, zero counts included", () => {
    const counter = createCounterFromFn(countWith(rows), [{ field: "value", op: "gt", value: 5000 }], fields);
    const facet = counter.facet("stage");
    expect([...facet.keys()]).toEqual(["Lead", "Qualified", "Proposal", "Negotiation", "Won", "Lost"]);
    expect(facet).toEqual(
      new Map([
        ["Lead", 1],
        ["Qualified", 0],
        ["Proposal", 0],
        ["Negotiation", 1],
        ["Won", 1],
        ["Lost", 0],
      ]),
    );
    expect(counter.facet("owner")).toEqual(
      new Map([
        ["anna", 2],
        ["ben", 1],
        ["carla", 1],
        ["farid", 0],
      ]),
    );
  });

  it("facet of a field without options, or an unknown field, is empty", () => {
    const counter = createCounterFromFn(countWith(rows), [], fields);
    expect(counter.facet("name").size).toBe(0);
    expect(counter.facet("nope").size).toBe(0);
  });

  // A field may limit its operators. The facet still answers "how many rows
  // per option", whatever operators the menu offers.
  it("facet works on an option field whose operators exclude 'is'", () => {
    const limited: FieldDef<Row>[] = fields.map((field) =>
      field.id === "stage" ? { ...field, operators: ["any_of", "none_of"] } : field,
    );
    const fn = vi.fn((filters: Filter[]) => applyFilters(rows, filters, limited, ctx).length);
    const fromFn = createCounterFromFn(fn, [], limited as FieldDef[]);
    const inMemory = createCounter(rows, [], limited, ctx);
    const facet = fromFn.facet("stage");
    expect(facet.get("Negotiation")).toBe(2);
    expect(facet.get("Won")).toBe(1);
    expect(facet.get("Qualified")).toBe(0);
    for (const [value, n] of inMemory.facet("stage")) expect(facet.get(value)).toBe(n);
    // countRows only ever sees operators the field offers.
    for (const [filters] of fn.mock.calls) for (const f of filters) expect(["any_of", "none_of"]).toContain(f.op);
  });

  it("facet works on an option field that only offers negative operators", () => {
    const applied: Filter[] = [{ field: "value", op: "gt", value: 2000 }];
    for (const operators of [["is_not"], ["none_of"], ["none_of", "is_not"]] as const) {
      const limited: FieldDef<Row>[] = fields.map((field) =>
        field.id === "stage" ? { ...field, operators: [...operators] } : field,
      );
      const countRows = (filters: Filter[]) => applyFilters(rows, filters, limited, ctx).length;
      const fromFn = createCounterFromFn(countRows, applied, limited as FieldDef[]);
      const inMemory = createCounter(rows, applied, limited, ctx);
      const facet = fromFn.facet("stage");
      // Rows with value > 2000: Northwind (Lead), Halcyon (Negotiation), Bluepeak (Won), Kestrel (Lost).
      expect(Object.fromEntries(facet)).toEqual({ Lead: 1, Qualified: 0, Proposal: 0, Negotiation: 1, Won: 1, Lost: 1 });
      for (const [value, n] of inMemory.facet("stage")) expect(facet.get(value)).toBe(n);
    }
  });

  it.each(APPLIED_SETS)("agrees with createCounter for every candidate and facet (%s)", (_, applied) => {
    const inMemory = createCounter(edgeRows, applied, fields, ctx);
    const fromFn = createCounterFromFn(countWith(edgeRows), applied, fields);
    expect(fromFn.total).toBe(inMemory.total);
    for (const candidate of CANDIDATES) {
      expect(fromFn.count(candidate), JSON.stringify(candidate)).toBe(inMemory.count(candidate));
    }
    for (const field of fields.filter((f) => f.type === "option")) {
      const a = inMemory.facet(field.id);
      const b = fromFn.facet(field.id);
      for (const option of field.options ?? []) expect(b.get(option.value)).toBe(a.get(option.value) ?? 0);
    }
  });
});

// ── TanStack adapter ────────────────────────────────────────────────────────

const columns: ColumnDef<Row, unknown>[] = [
  { accessorKey: "name" },
  { accessorKey: "company" },
  { accessorKey: "stage" },
  { id: "owner", accessorFn: (row) => row.owners },
  { accessorKey: "value" },
  { accessorKey: "source" },
  { accessorKey: "closeDate" },
  { accessorKey: "lastActivity" },
];

/** A plain (non-React) TanStack table with controlled state. */
function makeTable<T>(
  data: T[],
  cols: ColumnDef<T, unknown>[],
  filterFn: FilterFn<T>,
  columnFilters: ColumnFiltersState,
): Table<T> {
  let state = {} as TableState;
  const table = createTable<T>({
    data,
    columns: cols,
    defaultColumn: { filterFn },
    state: {},
    onStateChange: () => {},
    renderFallbackValue: null,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });
  state = { ...table.initialState, columnFilters };
  const onStateChange = (updater: Updater<TableState>) => {
    state = typeof updater === "function" ? updater(state) : updater;
    table.setOptions((prev) => ({ ...prev, state }));
  };
  table.setOptions((prev) => ({ ...prev, state, onStateChange }));
  return table;
}

const filtered = <T,>(table: Table<T>) => table.getFilteredRowModel().rows.map((row) => row.original);

const TABLE_FILTER_SETS: [string, Filter[]][] = [
  ...APPLIED_SETS,
  ...CANDIDATES.map((candidate): [string, Filter[]] => [`${candidate.field} ${candidate.op}`, [candidate]]),
  [
    "same field twice (value > 10k and value < 100k)",
    [
      { field: "value", op: "gt", value: 10000 },
      { field: "value", op: "lt", value: 100000 },
    ],
  ],
  [
    "interleaved fields",
    [
      { field: "value", op: "gt", value: 1000 },
      { field: "owner", op: "is", value: ["anna"] },
      { field: "value", op: "lt", value: 50000 },
    ],
  ],
  [
    "big in negotiation preset",
    [
      { field: "stage", op: "is", value: ["Negotiation"] },
      { field: "value", op: "gt", value: 50000 },
    ],
  ],
  // Not included: a filter on a field with no table column. TanStack logs
  // "[Table] Column with id '…' does not exist." for it; the adapter's
  // contract is "column ids = field ids".
];

describe("tanstack: toColumnFilters / fromColumnFilters", () => {
  it("returns no column filters for no filters", () => {
    expect(toColumnFilters([])).toEqual([]);
    expect(fromColumnFilters([])).toEqual([]);
  });

  it("groups filters by field, in order of first appearance, keeping order inside a field", () => {
    const a: Filter = { field: "value", op: "gt", value: 10000 };
    const b: Filter = { field: "stage", op: "is", value: ["Won"] };
    const c: Filter = { field: "value", op: "lt", value: 50000 };
    const d: Filter = { field: "closeDate", op: "this_month", value: null };
    expect(toColumnFilters([a, b, c, d])).toEqual([
      { id: "value", value: [a, c] },
      { id: "stage", value: [b] },
      { id: "closeDate", value: [d] },
    ]);
  });

  it("does not mutate its input", () => {
    const filters: Filter[] = [
      { field: "value", op: "gt", value: 10000 },
      { field: "value", op: "lt", value: 50000 },
    ];
    const copy = structuredClone(filters);
    toColumnFilters(filters);
    expect(filters).toEqual(copy);
  });

  it("flattens back to the bar's list; grouped lists round trip exactly", () => {
    const grouped: Filter[] = [
      { field: "value", op: "gt", value: 10000 },
      { field: "value", op: "lt", value: 50000 },
      { field: "stage", op: "is", value: ["Won"] },
    ];
    expect(fromColumnFilters(toColumnFilters(grouped))).toEqual(grouped);
  });

  // Interleaved order can't survive grouping by column; the same filters must.
  it("an interleaved list comes back with the same filters", () => {
    const interleaved: Filter[] = [
      { field: "value", op: "gt", value: 10000 },
      { field: "stage", op: "is", value: ["Won"] },
      { field: "value", op: "lt", value: 50000 },
    ];
    const back = fromColumnFilters(toColumnFilters(interleaved));
    expect(back).toHaveLength(3);
    expect(back).toEqual(expect.arrayContaining(interleaved));
  });

  it("ignores column filters that are not the bar's (non-array values)", () => {
    const f: Filter = { field: "stage", op: "is", value: ["Won"] };
    expect(
      fromColumnFilters([
        { id: "stage", value: [f] },
        { id: "search", value: "hello" },
        { id: "range", value: undefined },
        { id: "other", value: { min: 1 } },
      ]),
    ).toEqual([f]);
  });
});

describe("tanstack: createFilterFn", () => {
  it("autoRemove treats an empty array or a non-array as no filter", () => {
    const filterFn = createFilterFn(fields, ctx);
    const remove = filterFn.autoRemove!;
    expect(remove([], undefined)).toBe(true);
    expect(remove(undefined, undefined)).toBe(true);
    expect(remove(null, undefined)).toBe(true);
    expect(remove("Won", undefined)).toBe(true);
    expect(remove([{ field: "stage", op: "is", value: ["Won"] }], undefined)).toBe(false);
  });

  it.each(TABLE_FILTER_SETS)("filtered rows match applyFilters (%s)", (_, filters) => {
    const table = makeTable(edgeRows, columns, createFilterFn(fields, ctx), toColumnFilters(filters));
    expect(filtered(table)).toEqual(applyFilters(edgeRows, filters, fields, ctx));
  });

  it("passes weekStartsOn through", () => {
    const filters: Filter[] = [{ field: "lastActivity", op: "this_week", value: null }];
    for (const weekStartsOn of [0, 1] as const) {
      const c = { now: NOW, weekStartsOn };
      const table = makeTable(edgeRows, columns, createFilterFn(fields, c), toColumnFilters(filters));
      expect(filtered(table).map((row) => row.name)).toEqual(
        applyFilters(edgeRows, filters, fields, c).map((row) => row.name),
      );
    }
    const sunday = makeTable(edgeRows, columns, createFilterFn(fields, { now: NOW, weekStartsOn: 0 }), toColumnFilters(filters));
    expect(filtered(sunday).map((row) => row.lastActivity).sort()).toEqual(["2026-12-06", "2026-12-07", "2026-12-08", "2026-12-10"]);
  });

  it("reads cells with the column's own accessorFn, not the field's accessor", () => {
    // The table shows value in thousands; the field definition reads raw.
    const inThousands: ColumnDef<Row, unknown>[] = columns.map((column) =>
      "accessorKey" in column && column.accessorKey === "value"
        ? { id: "value", accessorFn: (row: Row) => (row.value === null ? null : row.value / 1000) }
        : column,
    );
    const table = makeTable(
      rows,
      inThousands,
      createFilterFn(fields, ctx),
      toColumnFilters([{ field: "value", op: "gt", value: 50 }]),
    );
    expect(filtered(table).map((row) => row.company)).toEqual(["Halcyon Health", "Bluepeak Energy"]);
  });

  it("works for a multi-value column defined with accessorFn", () => {
    const filters: Filter[] = [{ field: "owner", op: "any_of", value: ["carla", "farid"] }];
    const table = makeTable(rows, columns, createFilterFn(fields, ctx), toColumnFilters(filters));
    expect(filtered(table).map((row) => row.company)).toEqual(["Bluepeak Energy", "Kestrel Works"]);
  });

  it("a column that is not a field lets every row through", () => {
    const extra: ColumnDef<Row, unknown>[] = [...columns, { id: "notes", accessorFn: () => "x" }];
    const table = makeTable(
      rows,
      extra,
      createFilterFn(fields, ctx),
      [{ id: "notes", value: [{ field: "notes", op: "contains", value: "zzz" }] }],
    );
    expect(filtered(table)).toHaveLength(5);
  });

  it("setFilterValue([]) removes the column filter (autoRemove)", () => {
    const table = makeTable(
      rows,
      columns,
      createFilterFn(fields, ctx),
      toColumnFilters([
        { field: "stage", op: "is", value: ["Won"] },
        { field: "value", op: "gt", value: 1 },
      ]),
    );
    expect(filtered(table)).toHaveLength(1);
    table.getColumn("stage")!.setFilterValue([]);
    expect(table.getState().columnFilters.map((f) => f.id)).toEqual(["value"]);
    expect(filtered(table)).toHaveLength(4); // every row with a value
    table.getColumn("value")!.setFilterValue([]);
    expect(table.getState().columnFilters).toEqual([]);
    expect(filtered(table)).toHaveLength(5);
  });

  it("setFilterValue with filters updates the rows", () => {
    const table = makeTable(rows, columns, createFilterFn(fields, ctx), []);
    expect(filtered(table)).toHaveLength(5);
    table.getColumn("stage")!.setFilterValue([{ field: "stage", op: "is", value: ["Negotiation"] }]);
    expect(filtered(table).map((row) => row.company)).toEqual(["Halcyon Health", "Café Olé"]);
    // A new list for the same column is compiled again (no stale cache).
    table.getColumn("stage")!.setFilterValue([{ field: "stage", op: "is", value: ["Lead"] }]);
    expect(filtered(table).map((row) => row.company)).toEqual(["Northwind Labs"]);
  });

  it("the column filters state round trips through fromColumnFilters", () => {
    const filters: Filter[] = [
      { field: "value", op: "gt", value: 1000 },
      { field: "value", op: "lt", value: 100000 },
      { field: "stage", op: "is_not", value: ["Lost"] },
    ];
    const table = makeTable(rows, columns, createFilterFn(fields, ctx), toColumnFilters(filters));
    expect(fromColumnFilters(table.getState().columnFilters)).toEqual(filters);
  });

  it("reads a ctx getter fresh for each new filter list", () => {
    let now = NOW; // Thu 10 Dec
    const getter = vi.fn(() => ({ now }));
    const filterFn = createFilterFn(fields, getter);
    expect(getter).not.toHaveBeenCalled();

    const today: Filter[] = [{ field: "lastActivity", op: "today", value: null }];
    const table = makeTable(rows, columns, filterFn, toColumnFilters(today));
    expect(filtered(table).map((row) => row.lastActivity)).toEqual(["2026-12-10"]);

    now = new Date(2026, 11, 8, 9, 0); // Tue 8 Dec
    table.setOptions((prev) => ({
      ...prev,
      state: { ...prev.state, columnFilters: toColumnFilters([{ field: "lastActivity", op: "today", value: null }]) },
    }));
    expect(filtered(table).map((row) => row.lastActivity)).toEqual(["2026-12-08"]);
  });

  it("compiles once per column per filter list, not once per row", () => {
    // The getter is read on every call so "today" can move on (see the dates
    // suite), so count compiles by how often each filter's value is read.
    let reads = 0;
    const counted = (filter: Filter): Filter =>
      Object.defineProperty({ ...filter }, "value", {
        enumerable: true,
        get: () => {
          reads++;
          return filter.value;
        },
      });
    const getter = vi.fn(() => ctx);
    const filterFn = createFilterFn(fields, getter);
    const table = makeTable(
      edgeRows,
      columns,
      filterFn,
      toColumnFilters([
        counted({ field: "closeDate", op: "this_month", value: null }),
        counted({ field: "lastActivity", op: "in_last", value: 30 }),
      ]),
    );
    expect(filtered(table).length).toBeGreaterThan(0);
    expect(getter).toHaveBeenCalled();
    expect(reads).toBe(2);
  });

  // autoRemove says a non-array value means "no filter". State that arrives
  // that way (initial state, another filter UI) must not crash the table.
  it("a non-array column filter value lets every row through instead of throwing", () => {
    const table = makeTable(rows, columns, createFilterFn(fields, ctx), [{ id: "stage", value: "Won" }]);
    expect(() => filtered(table)).not.toThrow();
    expect(filtered(table)).toHaveLength(5);
  });
});
