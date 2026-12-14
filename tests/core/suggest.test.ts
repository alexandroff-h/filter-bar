// suggest.ts and format.ts against PLAN.md "Signature: type to filter with
// live counts", "Operators per type", "Grammar" and "Chip".
//
// These tests encode the intended behaviour. Where the spec is silent they
// follow the doc comments in the source, and where both are silent the
// expectation is explained in a comment.

import { describe, expect, it } from "vitest";
import {
  applyFilters,
  compactNumber,
  createCounter,
  describeFilter,
  filterToLabel,
  filterToText,
  formatDay,
  formatDays,
  formatNumber,
  normalizeFilter,
  operatorLabel,
  parse,
  parseNumberText,
  suggest,
  summarizeLabels,
  type FieldDef,
  type Filter,
  type SuggestOptions,
  type Suggestion,
} from "@/registry/filter-bar/core";
import { NOW, fields, rows, type Row } from "./fixtures";

const ctx = { now: NOW };

type Item<T = Row> = Suggestion<T>;
type FilterItem<T = Row> = Extract<Item<T>, { kind: "filter" }>;

function field(id: string): FieldDef<Row> {
  const found = fields.find((f) => f.id === id);
  if (!found) throw new Error(`no field ${id}`);
  return found;
}

function counterFor(applied: Filter[] = [], extra: Parameters<typeof createCounter>[3] = {}) {
  return createCounter(rows, applied, fields, { ...ctx, ...extra });
}

/** Suggest against the CRM fixture with a counter over `applied`. */
function run(input: string, opts: Partial<SuggestOptions> = {}, applied: Filter[] = []) {
  return suggest(input, fields, { ...ctx, counter: counterFor(applied), ...opts });
}

function filterItems<T>(items: Item<T>[]): FilterItem<T>[] {
  return items.filter((item): item is FilterItem<T> => item.kind === "filter");
}

function texts<T>(items: Item<T>[]): string[] {
  return items.map((item) => item.text);
}

/** Rows a filter would match together with the applied ones (the oracle). */
function expectedCount(filter: Filter, applied: Filter[] = []): number {
  return applyFilters(rows, [...applied, filter], fields, ctx).length;
}

// ── Fields ──────────────────────────────────────────────────────────────────

describe("suggest: typing a field name suggests fields", () => {
  it("lists every field, in order, for an empty input", () => {
    const result = run("");
    expect(result.items.map((item) => item.kind)).toEqual(fields.map(() => "field"));
    expect(texts(result.items)).toEqual(fields.map((f) => `${f.label} `));
    expect(result.error).toBeUndefined();
    expect(result.expect).toBeUndefined();
  });

  it("treats whitespace-only input like an empty input", () => {
    expect(texts(run("   ").items)).toEqual(texts(run("").items));
    expect(run("\t ").parse.status).toBe("empty");
  });

  it('"sta" → Stage', () => {
    const result = run("sta");
    expect(result.items[0]).toMatchObject({ kind: "field", key: "field:stage", text: "Stage " });
    expect(result.items[0].field.id).toBe("stage");
    expect(result.error).toBeUndefined();
  });

  it("matches field names ignoring case and leading spaces", () => {
    for (const input of ["STA", "Sta", "  sta", "sTaGe"]) {
      expect(run(input).items[0], input).toMatchObject({ kind: "field", text: "Stage " });
    }
  });

  it("matches simple aliases: close → Close date, activity → Last activity", () => {
    expect(run("close").items[0]).toMatchObject({ kind: "field", text: "Close date " });
    expect(run("activity").items[0]).toMatchObject({ kind: "field", text: "Last activity " });
    expect(run("act").items[0]).toMatchObject({ kind: "field", text: "Last activity " });
    expect(run("deal").items[0]).toMatchObject({ kind: "field", text: "Deal name " });
  });

  it("offers every field a short prefix could mean", () => {
    // "s" could be Stage or Source: both are offered, in field order.
    const result = run("s");
    expect(texts(result.items.filter((item) => item.kind === "field"))).toEqual(["Stage ", "Source "]);
  });

  it("finds a field by a later word of its name", () => {
    expect(texts(run("date").items)).toContain("Close date ");
  });

  it("puts field matches above value matches", () => {
    // "l" is a prefix of Last activity and of the options Lead and Lost.
    const result = run("l");
    expect(result.items[0]).toMatchObject({ kind: "field", text: "Last activity " });
    expect(texts(result.items)).toEqual(expect.arrayContaining(["Stage is Lead", "Stage is Lost"]));
  });

  it("gives field and operator suggestions no count", () => {
    for (const input of ["", "sta", "stage ", "close "]) {
      for (const item of run(input, { limit: 50 }).items) {
        if (item.kind !== "filter") expect("count" in item, `${input} → ${item.text}`).toBe(false);
      }
    }
  });
});

// ── Values first ────────────────────────────────────────────────────────────

describe("suggest: typing a value suggests whole filters across all fields", () => {
  it('"ann" → Owner is Anna, with a count', () => {
    const result = run("ann");
    const top = result.items[0] as FilterItem;
    expect(top.kind).toBe("filter");
    expect(top.filter).toEqual({ field: "owner", op: "is", value: ["anna"] });
    expect(top.text).toBe("Owner is Anna Kovalenko");
    expect(top.count).toBe(2);
  });

  it('"neg" → Stage is Negotiation, with a count', () => {
    const top = run("neg").items[0] as FilterItem;
    expect(top.filter).toEqual({ field: "stage", op: "is", value: ["Negotiation"] });
    expect(top.text).toBe("Stage is Negotiation");
    expect(top.count).toBe(2);
  });

  it("ignores case, accents and outer spaces in the typed value", () => {
    for (const input of ["NEG", "Neg", "négo", "  neg  "]) {
      const top = run(input).items[0] as FilterItem;
      expect(top.filter, input).toEqual({ field: "stage", op: "is", value: ["Negotiation"] });
    }
  });

  it("matches a later word of an option label", () => {
    // "kov" → Anna Kovalenko by her surname.
    const owner = filterItems(run("kov").items).find((item) => item.field.id === "owner");
    expect(owner?.filter.value).toEqual(["anna"]);
  });

  it("offers text fields as 'contains', with accent-insensitive counts", () => {
    const jose = filterItems(run("jose").items).find((item) => item.field.id === "name");
    expect(jose).toMatchObject({ filter: { field: "name", op: "contains", value: "jose" }, count: 1 });
    const cafe = filterItems(run("cafe").items).find((item) => item.field.id === "company");
    expect(cafe).toMatchObject({ filter: { field: "company", op: "contains", value: "cafe" }, count: 1 });
  });

  it("offers number filters for a typed number, with k and m suffixes", () => {
    const fifty = filterItems(run("50k").items);
    expect(fifty.map((item) => item.filter)).toEqual(
      expect.arrayContaining([
        { field: "value", op: "gt", value: 50_000 },
        { field: "value", op: "lt", value: 50_000 },
      ]),
    );
    expect(fifty.find((item) => item.filter.op === "gt")?.text).toBe("Value > 50k");

    const big = filterItems(run("$1.5m").items).find((item) => item.filter.op === "gt");
    expect(big?.filter.value).toBe(1_500_000);
    expect(big?.text).toBe("Value > 1.5m");

    const negative = filterItems(run("-5").items).find((item) => item.filter.op === "gt");
    expect(negative?.filter.value).toBe(-5);
    expect(negative?.count).toBe(4); // every row with a value
  });

  it("offers relative date filters for '14d' on both date fields", () => {
    const filters = filterItems(run("14d", { limit: 20 }).items).map((item) => [item.filter, item.count]);
    expect(filters).toEqual(
      expect.arrayContaining([
        [{ field: "lastActivity", op: "in_last", value: 14 }, 3],
        [{ field: "lastActivity", op: "older_than", value: 14 }, 2],
        [{ field: "closeDate", op: "in_last", value: 14 }, 2],
        [{ field: "closeDate", op: "older_than", value: 14 }, 0],
      ]),
    );
  });

  it("reads '14 days ago' as older only", () => {
    const ops = filterItems(run("14 days ago", { limit: 20 }).items)
      .filter((item) => item.field.type === "date")
      .map((item) => item.filter.op);
    expect(ops.length).toBeGreaterThan(0);
    expect(new Set(ops)).toEqual(new Set(["older_than"]));
  });

  it("completes date keywords: 'this m' → is this month, month boundaries included", () => {
    const items = filterItems(run("this m").items);
    // Close dates Dec 1, 12, 20 are this month; Nov 30 and Jan 15 are not.
    expect(items.find((item) => item.field.id === "closeDate")).toMatchObject({
      filter: { field: "closeDate", op: "this_month", value: null },
      count: 3,
      text: "Close date is this month",
    });
    expect(items.find((item) => item.field.id === "lastActivity")?.count).toBe(2);
  });

  it("offers 'in the last 7 days' on both date fields", () => {
    const filters = filterItems(run("in the last 7 days").items).map((item) => item.filter);
    expect(filters).toEqual(
      expect.arrayContaining([
        { field: "lastActivity", op: "in_last", value: 7 },
        { field: "closeDate", op: "in_last", value: 7 },
      ]),
    );
  });

  it("offers a typed ISO day and 'yesterday' on date fields", () => {
    const iso = filterItems(run("2026-12-20").items).find((item) => item.field.id === "closeDate");
    expect(iso).toMatchObject({ filter: { op: "is", value: "2026-12-20" }, count: 1 });
    const yesterday = filterItems(run("yesterday").items).find((item) => item.field.id === "closeDate");
    expect(yesterday?.filter.value).toBe("2026-12-09");
  });

  it("resolves 'yesterday' across a DST change and a year boundary by calendar day", () => {
    const dst = suggest("yesterday", fields, { now: new Date(2026, 2, 29, 12) });
    expect(filterItems(dst.items).find((item) => item.field.id === "closeDate")?.filter.value).toBe("2026-03-28");
    const newYear = suggest("yesterday", fields, { now: new Date(2027, 0, 1, 0, 5) });
    expect(filterItems(newYear.items).find((item) => item.field.id === "closeDate")?.filter.value).toBe("2026-12-31");
  });

  it("keeps text that matches nothing visible as zero-count suggestions, without an error", () => {
    const result = run("zzz");
    expect(result.error).toBeUndefined();
    expect(result.items.length).toBeGreaterThan(0);
    for (const item of filterItems(result.items)) expect(item.count).toBe(0);
  });
});

// ── Ranking ─────────────────────────────────────────────────────────────────

type Tagged = { tag: string; region: string; day: string };
const taggedFields: FieldDef<Tagged>[] = [
  {
    id: "tag",
    label: "Tag",
    type: "option",
    options: ["Benelux", "Big Ben", "Bento"].map((label) => ({ value: label.toLowerCase(), label })),
  },
  { id: "region", label: "Region", type: "option", options: [{ value: "ben", label: "Ben Nevis" }, { value: "lb", label: "Lebanon" }] },
  { id: "day", label: "Day", type: "date" },
];
const taggedRows: Tagged[] = [
  { tag: "big ben", region: "lb", day: "2026-12-06" }, // Sunday
  { tag: "big ben", region: "lb", day: "2026-12-13" }, // Sunday
  { tag: "big ben", region: "lb", day: "2026-12-13" },
  { tag: "benelux", region: "ben", day: "2026-12-14" },
  { tag: "bento", region: "lb", day: "2026-12-20" },
];
function runTagged(input: string, opts: Partial<SuggestOptions> = {}, counterCtx = ctx) {
  return suggest(input, taggedFields, {
    ...ctx,
    counter: createCounter(taggedRows, [], taggedFields, counterCtx),
    limit: 20,
    ...opts,
  });
}

describe("suggest: ranking", () => {
  it("ranks prefix matches above later-word matches, even with a lower count", () => {
    // Big Ben (3 rows) only matches "ben" by its second word.
    const items = filterItems(runTagged("ben").items);
    expect(texts(items)).toEqual(["Tag is Benelux", "Tag is Bento", "Region is Ben Nevis", "Tag is Big Ben"]);
    expect(items.map((item) => item.count)).toEqual([1, 1, 1, 3]);
  });

  it("then ranks by count", () => {
    // Every option starts with "b", so count decides: Big Ben (3) leads.
    expect(texts(runTagged("b").items)[0]).toBe("Tag is Big Ben");
    const stage = filterItems(run("stage is ").items);
    const counts = stage.map((item) => item.count ?? -1);
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
    expect(stage[0].filter.value).toEqual(["Negotiation"]);
  });

  it("keeps zero-match suggestions visible and sorts them last", () => {
    // With Stage is Lost applied, only Farid's deal is left.
    const applied: Filter[] = [{ field: "stage", op: "is", value: ["Lost"] }];
    const result = run("owner is ", {}, applied);
    expect(texts(result.items)).toEqual([
      "Owner is Farid Aziz",
      "Owner is Anna Kovalenko",
      "Owner is Ben Hartley",
      "Owner is Carla Mendes",
    ]);
    expect(filterItems(result.items).map((item) => item.count)).toEqual([1, 0, 0, 0]);

    // A prefix match with zero rows drops below a later-word match with rows.
    const ann = filterItems(run("ann", {}, applied).items);
    expect(ann.find((item) => item.field.id === "owner")?.count).toBe(0);
  });

  it("never puts a zero-count suggestion above one with rows", () => {
    const inputs = ["", "a", "l", "o", "b", "ann", "neg", "k", "14d", "this m", "50k", "stage is ", "stage is not ", "close ", "close in the last ", "owner is anna, "];
    for (const applied of [[], [{ field: "value", op: "gt", value: 50_000 }] as Filter[]]) {
      for (const input of inputs) {
        const counts = run(input, { limit: 50 }, applied).items.map((item) => (item.kind === "filter" ? item.count : undefined));
        const firstZero = counts.indexOf(0);
        if (firstZero === -1) continue;
        expect(counts.slice(firstZero).every((count) => count === 0), `${input}: ${counts.join(",")}`).toBe(true);
      }
    }
  });

  it("puts a complete expression first (spec examples)", () => {
    const cases: [string, Filter][] = [
      ["value > 50k", { field: "value", op: "gt", value: 50_000 }],
      ["stage is not lost", { field: "stage", op: "is_not", value: ["Lost"] }],
      ["close this month", { field: "closeDate", op: "this_month", value: null }],
      ["activity > 14d", { field: "lastActivity", op: "older_than", value: 14 }],
      ["stage neg", { field: "stage", op: "is", value: ["Negotiation"] }],
      ["owner is anna, b", { field: "owner", op: "any_of", value: ["anna", "ben"] }],
      ["owner a", { field: "owner", op: "is", value: ["anna"] }],
    ];
    for (const [input, filter] of cases) {
      const result = run(input);
      expect(result.parse.status, input).toBe("complete");
      expect(result.items[0], input).toMatchObject({ kind: "filter", filter, count: expectedCount(filter) });
    }
  });

  it("keeps a complete expression visible even when it matches no rows", () => {
    // The spec also says zero-match suggestions sort last, so only visibility
    // is asserted here, not the position.
    const applied: Filter[] = [{ field: "stage", op: "is", value: ["Lost"] }];
    const result = run("owner is a", {}, applied);
    const anna = filterItems(result.items).find((item) => JSON.stringify(item.filter.value) === '["anna"]');
    expect(anna?.count).toBe(0);
  });
});

// ── Limit and dedupe ────────────────────────────────────────────────────────

describe("suggest: limit and dedupe", () => {
  it("returns at most 8 suggestions by default", () => {
    const many: FieldDef[] = Array.from({ length: 12 }, (_, i) => ({ id: `f${i}`, label: `Field ${i}`, type: "text" }));
    expect(suggest("", many).items).toHaveLength(8);
    expect(suggest("fi", many).items).toHaveLength(8);
  });

  it("honours the limit option, keeping the best-ranked items", () => {
    expect(run("", { limit: 3 }).items.map((item) => item.field.id)).toEqual(["name", "company", "stage"]);
    expect(run("", { limit: 0 }).items).toEqual([]);
    expect(run("", { limit: 100 }).items).toHaveLength(fields.length);
    const top2 = filterItems(run("stage is ", { limit: 2 }).items);
    expect(top2.map((item) => item.filter.value)).toEqual([["Negotiation"], ["Lead"]]);
  });

  it("never returns the same suggestion twice", () => {
    const inputs = ["", "sta", "stage ", "stage is ", "stage neg", "stage is n", "neg", "ann", "a", "l", "owner is anna, b", "owner is anna, ben", "14d", "today", "this m", "close ", "close is ", "close in the last ", "value ", "50k", "value > 50k", "zzz"];
    for (const input of inputs) {
      const items = run(input, { limit: 100 }).items;
      const keys = items.map((item) => item.key);
      expect(new Set(keys).size, input).toBe(keys.length);
      const filters = filterItems(items).map((item) => JSON.stringify(item.filter));
      expect(new Set(filters).size, input).toBe(filters.length);
    }
  });
});

// ── Counts ──────────────────────────────────────────────────────────────────

describe("suggest: counts are rows matched together with the applied filters", () => {
  it("counts against the applied filters, not the whole table", () => {
    const applied: Filter[] = [{ field: "value", op: "gt", value: 50_000 }];
    const ann = filterItems(run("ann", {}, applied).items).find((item) => item.field.id === "owner");
    expect(ann?.count).toBe(1); // only Bluepeak is Anna's and over 50k
    const neg = filterItems(run("neg", {}, applied).items)[0];
    expect(neg.count).toBe(1); // Halcyon; José's deal has no value
  });

  it("matches applyFilters for every filter suggestion", () => {
    const appliedSets: Filter[][] = [
      [],
      [{ field: "stage", op: "is_not", value: ["Lost"] }],
      [
        { field: "value", op: "gt", value: 5_000 },
        { field: "closeDate", op: "this_month", value: null },
      ],
      [{ field: "owner", op: "any_of", value: ["anna", "farid"] }],
    ];
    const inputs = ["ann", "neg", "b", "k", "o", "14d", "this m", "today", "50k", "stage is ", "stage is not ", "owner is anna, ", "close ", "close in the last ", "close more than ", "close before ", "value ", "pilot", "zzz"];
    for (const applied of appliedSets) {
      for (const input of inputs) {
        for (const item of filterItems(run(input, { limit: 100 }, applied).items)) {
          expect(item.count, `${JSON.stringify(applied)} + ${item.text}`).toBe(expectedCount(item.filter, applied));
        }
      }
    }
  });

  it("leaves counts out without a counter", () => {
    const result = suggest("ann", fields, ctx);
    expect(filterItems(result.items).length).toBeGreaterThan(0);
    for (const item of result.items) expect("count" in item).toBe(false);
  });

  it("leaves the chip being edited out of its own counts (exclude)", () => {
    const applied: Filter[] = [
      { field: "stage", op: "is", value: ["Lost"] },
      { field: "owner", op: "is", value: ["farid"] },
    ];
    const counter = counterFor(applied, { exclude: 1 });
    const result = suggest("owner is ", fields, { ...ctx, counter });
    const byOwner = Object.fromEntries(filterItems(result.items).map((item) => [(item.filter.value as string[])[0], item.count]));
    expect(byOwner).toEqual({ farid: 1, anna: 0, ben: 0, carla: 0 });
  });

  it("uses the counter's week start for 'this week' counts", () => {
    // Thu 10 Dec 2026. Monday weeks: Dec 7–13 (two rows on Sun 13).
    // Sunday weeks: Dec 6–12 (one row on Sun 6).
    const monday = filterItems(runTagged("this w", {}, { ...ctx, weekStartsOn: 1 } as typeof ctx).items)[0];
    const sunday = filterItems(runTagged("this w", {}, { ...ctx, weekStartsOn: 0 } as typeof ctx).items)[0];
    expect(monday.filter).toEqual({ field: "day", op: "this_week", value: null });
    expect(monday.count).toBe(2);
    expect(sunday.count).toBe(1);
  });
});

// ── Operators, then values ──────────────────────────────────────────────────

describe("suggest: after a field, operators then values", () => {
  it("lists the field's operators after a space", () => {
    const result = run("stage ");
    expect(result.items.map((item) => (item.kind === "operator" ? item.op : item.kind))).toEqual(["is", "is_not", "any_of", "none_of"]);
    expect(texts(result.items)).toEqual(["Stage is ", "Stage is not ", "Stage is any of ", "Stage is none of "]);
  });

  it("offers operators that need no value as whole filters, with counts", () => {
    const value = run("value ");
    expect(value.items.filter((item) => item.kind === "operator").map((item) => item.kind === "operator" && item.op)).toEqual(["eq", "gt", "lt", "between"]);
    expect(filterItems(value.items)).toEqual([
      expect.objectContaining({ filter: { field: "value", op: "empty", value: null }, count: 1, text: "Value is empty" }),
    ]);

    const close = run("close ", { limit: 20 });
    expect(filterItems(close.items).map((item) => [item.filter.op, item.count])).toEqual(
      expect.arrayContaining([
        ["this_month", 3],
        ["this_week", 1],
        ["today", 0],
      ]),
    );
  });

  it("respects a field's own operator list", () => {
    const limited: FieldDef[] = [{ id: "amount", label: "Amount", type: "number", operators: ["lt", "gt"] }];
    const result = suggest("amount ", limited);
    expect(result.items.map((item) => item.kind === "operator" && item.op)).toEqual(["lt", "gt"]);
  });

  it("completes a partly typed operator", () => {
    const ops = (input: string) => run(input).items.filter((item) => item.kind === "operator").map((item) => item.kind === "operator" && item.op);
    expect(ops("stage i")).toEqual(["is", "is_not", "any_of", "none_of"]);
    expect(ops("stage is not")).toEqual(["is_not", "none_of"]);
    expect(ops("value bet")).toEqual(["between"]);
    expect(ops("close in the l")).toEqual(["in_last"]);
    expect(ops("close b")).toEqual(["before", "between"]);
  });

  it("lists values with counts once the operator is known", () => {
    const result = run("stage is ");
    const items = filterItems(result.items);
    expect(items).toHaveLength(6);
    for (const item of items) expect(item.count).toBe(expectedCount(item.filter));

    const not = filterItems(run("stage is not ").items);
    expect(not.every((item) => item.filter.op === "is_not")).toBe(true);
    expect(not.find((item) => JSON.stringify(item.filter.value) === '["Negotiation"]')?.count).toBe(3);
  });

  it("narrows values by the typed text", () => {
    expect(filterItems(run("stage is not l").items).map((item) => item.filter.value)).toEqual([["Lead"], ["Lost"]]);
  });

  it("suggests day-count presets for 'in the last' and 'more than'", () => {
    const last = filterItems(run("close in the last ").items);
    expect(last.map((item) => item.filter.value).sort((a, b) => (a as number) - (b as number))).toEqual([7, 14, 30, 90]);
    for (const item of last) expect(item.filter.op).toBe("in_last");
    expect(filterItems(run("close more than ").items).every((item) => item.filter.op === "older_than")).toBe(true);
  });

  it("suggests today for 'before' and 'after', following the given now", () => {
    expect(filterItems(run("close before ").items)[0].filter).toEqual({ field: "closeDate", op: "before", value: "2026-12-10" });
    const newYearsEve = suggest("close after ", fields, { now: new Date(2026, 11, 31, 23, 59) });
    expect(filterItems(newYearsEve.items)[0].filter.value).toBe("2026-12-31");
    const newYear = suggest("close after ", fields, { now: new Date(2027, 0, 1, 0, 1) });
    expect(filterItems(newYear.items)[0].filter.value).toBe("2027-01-01");
  });

  it("suggests the relative-day keywords for 'is' on a date", () => {
    const ops = filterItems(run("close is ").items).map((item) => item.filter.op);
    expect(ops).toEqual(expect.arrayContaining(["today", "this_week", "this_month"]));
  });

  // Typing the spec example "close this month" letter by letter must not
  // flash an error; the keyword is still on its way. suggest.ts matches
  // DATE_KEYWORDS by prefix for exactly this.
  for (const input of ["close t", "close this m", "close is t", "close is this m"]) {
    it(`keeps suggesting date keywords while one is being typed: "${input}"`, () => {
      const result = run(input);
      expect(result.error).toBeUndefined();
      expect(filterItems(result.items).map((item) => item.filter.op)).toContain("this_month");
    });
  }

  // Typing the spec example "stage is not lost" letter by letter passes
  // through "stage is n" and "stage is no". matchOperators documents
  // "is n" → is not, is none of.
  it("keeps suggesting longer operators while one is being typed: 'stage is no'", () => {
    const no = run("stage is no");
    expect(no.error).toBeUndefined();
    expect(no.items.filter((item) => item.kind === "operator").map((item) => item.kind === "operator" && item.op)).toEqual(["is_not", "none_of"]);
  });

  it("keeps suggesting longer operators while one is being typed: 'stage is n'", () => {
    const n = run("stage is n");
    expect(n.items[0]).toMatchObject({ kind: "filter", filter: { op: "is", value: ["Negotiation"] } });
    expect(n.items.some((item) => item.kind === "operator" && item.op === "is_not")).toBe(true);
  });

  it("keeps suggesting longer operators while one is being typed: text fields", () => {
    // "does n" is the start of "does not contain", "is e" of "is empty".
    expect(run("deal does n").items.some((item) => item.kind === "operator" && item.op === "not_contains")).toBe(true);
    expect(filterItems(run("deal is e").items).some((item) => item.filter.op === "empty")).toBe(true);
  });

  it("offers yesterday and tomorrow while one is being typed", () => {
    const result = run("close yest");
    expect(result.error).toBeUndefined();
    expect(filterItems(result.items)[0].filter).toEqual({ field: "closeDate", op: "is", value: "2026-12-09" });
  });

  it("offers the typed day count first", () => {
    // Narrowing the presets by the typed digits ("1" could still become 14)
    // is a possible enhancement, not a requirement: the typed filter is offered.
    const items = filterItems(run("close in the last 1").items);
    expect(items[0].filter).toEqual({ field: "closeDate", op: "in_last", value: 1 });
  });
});

// ── Picked option values ────────────────────────────────────────────────────

describe("suggest: option lists keep already-picked values out", () => {
  it("offers only new owners after 'anna, '", () => {
    const items = filterItems(run("owner is anna, ").items);
    expect(items.map((item) => item.filter.value)).toEqual(
      expect.arrayContaining([["anna", "ben"], ["anna", "carla"], ["anna", "farid"]]),
    );
    expect(items).toHaveLength(3);
    for (const item of items) {
      expect(item.filter.op).toBe("any_of");
      expect(item.text.startsWith("Owner is any of Anna Kovalenko, ")).toBe(true);
    }
  });

  it("offers only the rest after two picks", () => {
    const values = filterItems(run("owner is anna, ben, ").items).map((item) => item.filter.value);
    expect(values).toEqual(expect.arrayContaining([["anna", "ben", "carla"], ["anna", "ben", "farid"]]));
    expect(values).toHaveLength(2);
  });

  it("keeps 'is none of' and excludes the picked value", () => {
    const items = filterItems(run("stage is none of lost, ").items);
    expect(items).toHaveLength(5);
    for (const item of items) {
      expect(item.filter.op).toBe("none_of");
      expect((item.filter.value as string[])[0]).toBe("Lost");
      expect((item.filter.value as string[]).slice(1)).not.toContain("Lost");
    }
  });

  it("does not drop earlier picks when the next one starts like a picked value", () => {
    // "a" after Anna can only mean another owner: Farid Aziz.
    const items = filterItems(run("owner is anna, a").items);
    for (const item of items) expect(item.filter.value, item.text).toContain("anna");
    expect(items.map((item) => item.filter.value)).toContainEqual(["anna", "farid"]);
  });
});

// ── expect and error ────────────────────────────────────────────────────────

describe("suggest: expect while a value is missing", () => {
  const cases: [string, string][] = [
    ["stage is ", "option"],
    ["stage is not ", "option"],
    ["owner is anna, ", "option"],
    ["value > ", "number"],
    ["value >", "number"],
    ["value = ", "number"],
    ["value between ", "number-range"],
    ["value between 10k", "number-range"],
    ["close is ", "day"],
    ["close before ", "day"],
    ["close < ", "day"],
    ["close between ", "day-range"],
    ["close in the last ", "days"],
    ["close more than ", "days"],
    ["deal contains ", "text"],
    ["company is ", "text"],
  ];
  for (const [input, kind] of cases) {
    it(`"${input}" expects ${kind}`, () => {
      const result = run(input);
      expect(result.expect).toBe(kind);
      expect(result.error).toBeUndefined();
    });
  }

  it("expects nothing once there is no value to wait for", () => {
    for (const input of ["", "sta", "stage ", "stage i", "ann", "value > 50k", "close this month", "value is empty", "foo > 5"]) {
      expect(run(input).expect, input).toBeUndefined();
    }
  });

  // parse.ts has `if (!range[1]) return waiting("between")` for exactly this.
  it("keeps waiting for the second number after 'and'", () => {
    const number = run("value between 10k and ");
    expect(number.error).toBeUndefined();
    expect(number.expect).toBe("number-range");
  });

  it("keeps waiting for the second day after 'and'", () => {
    const day = run("close between 2026-12-01 and ");
    expect(day.error).toBeUndefined();
    expect(day.expect).toBe("day-range");
  });
});

describe("suggest: error for invalid text", () => {
  const cases: [string, string][] = [
    ["foo > 5", "unknown-field"],
    ["stage > 5", "bad-operator"],
    ["value > abc", "bad-number"],
    ["value > 5x", "bad-number"],
    ["stage is zzz", "unknown-option"],
    ["close is 2026-02-30", "bad-date"],
    ["close is 2026-13-01", "bad-date"],
    ["close is feb 29", "bad-date"], // 2026 is not a leap year
    ["close before 2026-02-29", "bad-date"],
    ["close in the last abc", "bad-days"],
    ["company is empty now", "unexpected-text"],
  ];
  for (const [input, reason] of cases) {
    it(`"${input}" → ${reason}, and no chip`, () => {
      const result = run(input);
      expect(result.error?.reason).toBe(reason);
      expect(result.parse.status).toBe("invalid");
      expect(filterItems(result.items)).toEqual([]);
    });
  }

  it("names the field and the operators it accepts on a bad operator", () => {
    const result = run("stage > 5");
    expect(result.error).toMatchObject({ reason: "bad-operator", field: "Stage", operators: ["is", "is not", "is any of", "is none of"] });
    expect(texts(result.items)).toEqual(["Stage is ", "Stage is not ", "Stage is any of ", "Stage is none of "]);
  });

  it("names the unknown field", () => {
    expect(run("foo > 5").error).toMatchObject({ reason: "unknown-field", query: "foo" });
  });

  it("accepts a real leap day", () => {
    const result = run("close is 2028-02-29");
    expect(result.error).toBeUndefined();
    expect(result.items[0]).toMatchObject({ kind: "filter", filter: { op: "is", value: "2028-02-29" } });
  });

  it("has no error for valid or unfinished text", () => {
    for (const input of ["", "sta", "stage ", "stage i", "stage is ", "ann", "zzz", "value > 50k", "owner is anna, "]) {
      expect(run(input).error, input).toBeUndefined();
    }
  });
});

// ── Text round trip (Tab completion) ────────────────────────────────────────

function expectRoundTrip<T>(item: Item<T>, fieldList: readonly FieldDef<T>[]) {
  const back = parse(item.text, fieldList, ctx);
  const label = `${JSON.stringify(item.text)} → ${JSON.stringify(back)}`;
  switch (item.kind) {
    case "field":
      expect(back.status, label).toBe("field");
      if (back.status === "field") {
        expect(back.field.id, label).toBe(item.field.id);
        expect(back.trailing, label).toBe(true);
      }
      break;
    case "operator":
      expect(back.status, label).toBe("value");
      if (back.status === "value") {
        expect(back.field.id, label).toBe(item.field.id);
        expect(back.op, label).toBe(item.op);
      }
      break;
    case "filter":
      expect(back.status, label).toBe("complete");
      if (back.status === "complete") expect(back.filter, label).toEqual(item.filter);
      break;
  }
}

describe("suggest: every suggestion's text parses back to the same thing", () => {
  const inputs = [
    "", "sta", "s", "a", "l", "o", "k", "b", "date", "close", "activity",
    "stage ", "stage i", "stage is ", "stage is not ", "stage is any of ", "stage is none of lost, ",
    "ann", "neg", "won", "pa", "owner is anna, ", "owner is anna, b", "owner is anna, ben, ",
    "value ", "value > 50k", "50k", "-5", "$1.5m", "0.5", "1,250", "value between 50k and 10k", "value 10k-50k",
    "close ", "close is ", "close before ", "close after ", "close < ", "close in the last ", "close more than ",
    "14d", "2w", "14 days ago", "this m", "this w", "today", "yesterday", "dec 20", "20 dec 2027", "2026-12-20",
    "in the last 7 days", "deal ", "deal contains pil", "company is ", "pilot", "jose", "José", "Café Olé",
    "close this month", "activity > 14d", "stage is not lost", "last 7 days", "value is empty", "company is empty",
    "close between 2027-01-15 and 2026-12-01",
  ];

  it("holds for every suggestion on the CRM fields", () => {
    for (const input of inputs) {
      for (const item of run(input, { limit: 100 }).items) expectRoundTrip(item, fields);
    }
  });

  it("holds through filterToText for normalised filters of every kind", () => {
    const filters: Filter[] = [
      { field: "name", op: "contains", value: "Pilot" },
      { field: "name", op: "not_contains", value: "renewal" },
      { field: "company", op: "is", value: "Café Olé" },
      { field: "company", op: "empty", value: null },
      { field: "stage", op: "is", value: ["Won"] },
      { field: "stage", op: "is_not", value: ["Lost"] },
      { field: "stage", op: "any_of", value: ["Lead", "Qualified", "Proposal"] },
      { field: "stage", op: "none_of", value: ["Won", "Lost"] },
      { field: "owner", op: "any_of", value: ["anna", "ben", "carla", "farid"] },
      { field: "value", op: "eq", value: 0 },
      { field: "value", op: "gt", value: 50_000 },
      { field: "value", op: "lt", value: -2_500 },
      { field: "value", op: "gt", value: 1_500_000 },
      { field: "value", op: "lt", value: 12_345 },
      { field: "value", op: "gt", value: 0.25 },
      { field: "value", op: "between", value: [10_000, 50_000] },
      { field: "value", op: "between", value: [50_000, 10_000] }, // swapped: reads back ordered
      { field: "value", op: "empty", value: null },
      { field: "closeDate", op: "is", value: "2028-02-29" },
      { field: "closeDate", op: "before", value: "2027-01-01" },
      { field: "closeDate", op: "after", value: "2026-12-31" },
      { field: "closeDate", op: "between", value: ["2026-12-01", "2026-12-31"] },
      { field: "closeDate", op: "in_last", value: 1 },
      { field: "closeDate", op: "in_last", value: 30 },
      { field: "lastActivity", op: "older_than", value: 0 },
      { field: "lastActivity", op: "older_than", value: 14 },
      { field: "lastActivity", op: "today", value: null },
      { field: "lastActivity", op: "this_week", value: null },
      { field: "lastActivity", op: "this_month", value: null },
    ];
    for (const filter of filters) {
      const f = field(filter.field);
      const text = filterToText(filter, f);
      const back = parse(text, fields, ctx);
      expect(back.status, text).toBe("complete");
      if (back.status === "complete") expect(back.filter, text).toEqual(normalizeFilter(filter, f));
    }
  });

  // Option labels people really use: they may start with an operator word or
  // contain the list separators the parser splits on.
  type Ticket = { status: string; client: string; note: string };
  const ticketFields: FieldDef<Ticket>[] = [
    { id: "status", label: "Status", type: "option", options: ["Not started", "In progress", "Done"].map((s) => ({ value: s, label: s })) },
    { id: "client", label: "Client", type: "option", options: ["Acme, Inc.", "Acme Labs", "Rock", "Rock or Roll"].map((s) => ({ value: s, label: s })) },
    { id: "note", label: "Note", type: "text" },
  ];

  it("holds for option labels that start with an operator word", () => {
    // "Status is Not started" must not read as "Status is not 'started'".
    for (const item of suggest("status is ", ticketFields, ctx).items) expectRoundTrip(item, ticketFields);
  });

  for (const label of ["Acme, Inc.", "Rock or Roll"]) {
    it(`holds for an option label with a list separator: ${label}`, () => {
      const filter: Filter = { field: "client", op: "is", value: [label] };
      const text = filterToText(filter, ticketFields[1] as FieldDef);
      const back = parse(text, ticketFields, ctx);
      expect(back.status === "complete" && back.filter, `${text} → ${JSON.stringify(back)}`).toEqual(filter);
    });
  }

  it("holds for text values that look like grammar", () => {
    // `note is "empty"` is the word "empty", not the empty check.
    const quoted = suggest('note is "empty"', ticketFields, ctx);
    expect(quoted.items[0]).toMatchObject({ kind: "filter", filter: { field: "note", op: "is", value: "empty" } });
    expectRoundTrip(quoted.items[0], ticketFields);
  });
});

// ── format.ts ───────────────────────────────────────────────────────────────

describe("format: describeFilter", () => {
  it("describes an option filter with its labels", () => {
    expect(describeFilter({ field: "stage", op: "is", value: ["Negotiation"] }, field("stage"))).toEqual({
      field: "Stage",
      op: "is",
      value: "Negotiation",
      labels: ["Negotiation"],
    });
  });

  it("collapses many options to 'A, B +N' (spec: 'Anna, Ben +2')", () => {
    const filter: Filter = { field: "owner", op: "any_of", value: ["anna", "ben", "carla", "farid"] };
    expect(describeFilter(filter, field("owner"))).toEqual({
      field: "Owner",
      op: "is any of",
      value: "Anna Kovalenko, Ben Hartley +2",
      labels: ["Anna Kovalenko", "Ben Hartley", "Carla Mendes", "Farid Aziz"],
    });
    expect(describeFilter(filter, field("owner"), { maxLabels: 3 }).value).toBe("Anna Kovalenko, Ben Hartley, Carla Mendes +1");
    expect(describeFilter({ ...filter, value: ["anna", "ben"] }, field("owner")).value).toBe("Anna Kovalenko, Ben Hartley");
  });

  it("falls back to the raw value for an unknown option, and null for none", () => {
    expect(describeFilter({ field: "owner", op: "is", value: ["zoe"] }, field("owner")).value).toBe("zoe");
    expect(describeFilter({ field: "owner", op: "is", value: [] }, field("owner"))).toMatchObject({ value: null, labels: [] });
    expect(describeFilter({ field: "owner", op: "is", value: null }, field("owner")).value).toBeNull();
  });

  it("describes text filters, null when there is no text", () => {
    expect(describeFilter({ field: "name", op: "contains", value: "pilot" }, field("name"))).toEqual({ field: "Deal name", op: "contains", value: "pilot" });
    expect(describeFilter({ field: "name", op: "empty", value: null }, field("name"))).toEqual({ field: "Deal name", op: "is empty", value: null });
    expect(describeFilter({ field: "name", op: "contains", value: "" }, field("name")).value).toBeNull();
  });

  it("formats numbers with the field's format, including zero", () => {
    expect(describeFilter({ field: "value", op: "gt", value: 50_000 }, field("value"))).toEqual({ field: "Value", op: ">", value: "$50,000" });
    expect(describeFilter({ field: "value", op: "eq", value: 0 }, field("value")).value).toBe("$0");
    expect(describeFilter({ field: "value", op: "lt", value: -2_500 }, field("value")).value).toBe("$-2,500");
    expect(describeFilter({ field: "value", op: "between", value: [10_000, 50_000] }, field("value"))).toEqual({
      field: "Value",
      op: "is between",
      value: "$10,000 – $50,000",
    });
    expect(describeFilter({ field: "value", op: "empty", value: null }, field("value"))).toEqual({ field: "Value", op: "is empty", value: null });
  });

  it("formats numbers by locale when the field has no format", () => {
    const plain: FieldDef = { id: "n", label: "N", type: "number" };
    expect(describeFilter({ field: "n", op: "gt", value: 1234.567 }, plain).value).toBe("1,234.57");
    expect(describeFilter({ field: "n", op: "gt", value: 1234.567 }, plain, { locale: "de-DE" }).value).toBe("1.234,57");
    expect(formatNumber(plain, 1_000_000)).toBe("1,000,000");
  });

  it("shows between bounds in order once the filter is normalized", () => {
    // describeFilter echoes the bounds as given; normalizeFilter is where
    // swapped bounds get ordered, so a normalized filter reads low to high.
    const swappedValue: Filter = { field: "value", op: "between", value: [50_000, 10_000] };
    expect(describeFilter(normalizeFilter(swappedValue, field("value"))!, field("value")).value).toBe("$10,000 – $50,000");
    const swappedDays: Filter = { field: "closeDate", op: "between", value: ["2027-01-15", "2026-12-01"] };
    expect(describeFilter(normalizeFilter(swappedDays, field("closeDate"))!, field("closeDate"), ctx).value).toBe("Dec 1 – Jan 15, 2027");
  });

  it("describes every date operator", () => {
    const d = (op: Filter["op"], value: Filter["value"]) => describeFilter({ field: "closeDate", op, value }, field("closeDate"), ctx);
    expect(d("is", "2026-12-20")).toEqual({ field: "Close date", op: "is", value: "Dec 20" });
    expect(d("before", "2027-01-15")).toEqual({ field: "Close date", op: "is before", value: "Jan 15, 2027" });
    expect(d("after", "2025-12-31")).toEqual({ field: "Close date", op: "is after", value: "Dec 31, 2025" });
    expect(d("between", ["2026-12-01", "2027-01-15"]).value).toBe("Dec 1 – Jan 15, 2027");
    expect(d("in_last", 1)).toEqual({ field: "Close date", op: "is in the last", value: "1 day" });
    expect(d("in_last", 14).value).toBe("14 days");
    expect(d("older_than", 14)).toEqual({ field: "Close date", op: "is more than", value: "14 days ago" });
    expect(d("today", null)).toEqual({ field: "Close date", op: "is", value: "today" });
    expect(d("this_week", null).value).toBe("this week");
    expect(d("this_month", null).value).toBe("this month");
    expect(d("in_last", null).value).toBeNull();
  });

  it("uses custom operator labels per field type", () => {
    const options = { ...ctx, operatorLabels: { date: { in_last: "within" } } };
    expect(describeFilter({ field: "closeDate", op: "in_last", value: 7 }, field("closeDate"), options).op).toBe("within");
    expect(describeFilter({ field: "value", op: "gt", value: 1 }, field("value"), options).op).toBe(">");
    expect(operatorLabel({ type: "option" }, "none_of")).toBe("is none of");
  });
});

describe("format: filterToLabel", () => {
  it("reads as a sentence", () => {
    expect(filterToLabel({ field: "stage", op: "is", value: ["Negotiation"] }, field("stage"))).toBe("Stage is Negotiation");
    expect(filterToLabel({ field: "value", op: "gt", value: 50_000 }, field("value"))).toBe("Value > $50,000");
    expect(filterToLabel({ field: "lastActivity", op: "in_last", value: 14 }, field("lastActivity"), ctx)).toBe(
      "Last activity is in the last 14 days",
    );
    expect(filterToLabel({ field: "closeDate", op: "older_than", value: 1 }, field("closeDate"), ctx)).toBe(
      "Close date is more than 1 day ago",
    );
  });

  it("names every option in full, for screen readers", () => {
    expect(filterToLabel({ field: "owner", op: "any_of", value: ["anna", "ben", "carla", "farid"] }, field("owner"))).toBe(
      "Owner is any of Anna Kovalenko, Ben Hartley, Carla Mendes, Farid Aziz",
    );
  });

  it("leaves out a missing value instead of printing null", () => {
    expect(filterToLabel({ field: "value", op: "empty", value: null }, field("value"))).toBe("Value is empty");
    expect(filterToLabel({ field: "closeDate", op: "today", value: null }, field("closeDate"), ctx)).toBe("Close date is today");
    expect(filterToLabel({ field: "closeDate", op: "this_week", value: null }, field("closeDate"), ctx)).toBe("Close date is this week");
    expect(filterToLabel({ field: "stage", op: "is", value: [] }, field("stage"))).toBe("Stage is");
  });
});

describe("format: summarizeLabels", () => {
  it('collapses to "Anna, Ben +2"', () => {
    expect(summarizeLabels(["Anna", "Ben", "Carla", "Farid"])).toBe("Anna, Ben +2");
  });

  it("shows up to max labels whole", () => {
    expect(summarizeLabels([])).toBe("");
    expect(summarizeLabels(["Anna"])).toBe("Anna");
    expect(summarizeLabels(["Anna", "Ben"])).toBe("Anna, Ben");
    expect(summarizeLabels(["Anna", "Ben", "Carla"])).toBe("Anna, Ben +1");
    expect(summarizeLabels(["Anna", "Ben", "Carla"], 3)).toBe("Anna, Ben, Carla");
    expect(summarizeLabels(["Anna", "Ben", "Carla", "Farid"], 1)).toBe("Anna +3");
  });

  it("shows just the count when max is 0", () => {
    expect(summarizeLabels(["Anna", "Ben"], 0)).toBe("+2");
  });
});

describe("format: compactNumber", () => {
  it("matches its doc examples", () => {
    expect(compactNumber(50_000)).toBe("50k");
    expect(compactNumber(1_500_000)).toBe("1.5m");
    expect(compactNumber(12_345)).toBe("12345");
  });

  it("compacts round thousands and millions, signs included", () => {
    expect(compactNumber(1_000)).toBe("1k");
    expect(compactNumber(2_500)).toBe("2.5k");
    expect(compactNumber(250_000)).toBe("250k");
    expect(compactNumber(1_000_000)).toBe("1m");
    expect(compactNumber(-50_000)).toBe("-50k");
    expect(compactNumber(999)).toBe("999");
    expect(compactNumber(0)).toBe("0");
  });

  it("always parses back exactly", () => {
    const numbers = [
      0, 1, -1, 7, 999, 1_000, 1_001, 1_005, 1_500, 2_500, 9_999, 10_000, 12_345, 12_500, 50_000, 64_000, 185_000,
      250_000, 999_999, 1_000_000, 1_234_567, 1_250_000, 2_500_000, 1e9, 123_456_789, -1_500, -50_000, 0.5, 0.25,
      1234.5, 0.000001,
    ];
    for (const n of numbers) expect(parseNumberText(compactNumber(n)), `${n} → ${compactNumber(n)}`).toBe(n);
  });

  it("parses back exactly for tiny numbers too", () => {
    // String(1e-7) is "1e-7", which the parser can't read.
    expect(parseNumberText(compactNumber(1e-7))).toBe(1e-7);
  });
});

describe("format: formatDay", () => {
  it('reads "Dec 10" this year and adds the year otherwise', () => {
    expect(formatDay("2026-12-20", ctx)).toBe("Dec 20");
    expect(formatDay("2026-01-01", ctx)).toBe("Jan 1");
    expect(formatDay("2027-01-15", ctx)).toBe("Jan 15, 2027");
    expect(formatDay("2025-12-31", ctx)).toBe("Dec 31, 2025");
  });

  it("decides 'this year' from the local day of now, at the year boundary", () => {
    const lastMinute = { now: new Date(2026, 11, 31, 23, 59, 59) };
    expect(formatDay("2026-12-31", lastMinute)).toBe("Dec 31");
    expect(formatDay("2027-01-01", lastMinute)).toBe("Jan 1, 2027");
    const firstMinute = { now: new Date(2027, 0, 1, 0, 0, 1) };
    expect(formatDay("2027-01-01", firstMinute)).toBe("Jan 1");
    expect(formatDay("2026-12-31", firstMinute)).toBe("Dec 31, 2026");
  });

  it("formats leap days and DST days without shifting", () => {
    expect(formatDay("2028-02-29", { now: new Date(2028, 5, 1) })).toBe("Feb 29");
    expect(formatDay("2026-03-29", ctx)).toBe("Mar 29");
    expect(formatDay("2026-10-25", ctx)).toBe("Oct 25");
  });

  it("defaults now to the current year", () => {
    const year = new Date().getFullYear();
    expect(formatDay(`${year}-06-15`)).toBe("Jun 15");
    expect(formatDay(`${year - 1}-06-15`)).toBe(`Jun 15, ${year - 1}`);
  });

  it("follows the locale", () => {
    expect(formatDay("2026-12-20", { ...ctx, locale: "en-GB" })).toBe("20 Dec");
    expect(formatDay("2027-01-15", { ...ctx, locale: "en-GB" })).toBe("15 Jan 2027");
  });

  it("returns text that isn't a real day unchanged", () => {
    for (const bad of ["2026-02-30", "2026-13-01", "2026-00-10", "not a day", ""]) expect(formatDay(bad, ctx)).toBe(bad);
  });
});

describe("format: formatDays", () => {
  it("uses the singular only for one", () => {
    expect(formatDays(1)).toBe("1 day");
    expect(formatDays(0)).toBe("0 days");
    expect(formatDays(14)).toBe("14 days");
  });
});
