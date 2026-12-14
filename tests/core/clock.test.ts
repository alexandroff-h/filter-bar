// The clock is read only when a date needs it. Next.js with Cache Components
// refuses to prerender a page whose render reads the time, so an empty bar,
// or one whose filters have no dates, must never read it. And when it is
// read, one pass reads it once, so every count and label sees the same day.

import {
  createTable,
  getCoreRowModel,
  getFilteredRowModel,
  type ColumnDef,
  type Row as TableRow,
} from "@tanstack/react-table";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFilterFn, toColumnFilters } from "@/registry/filter-bar/adapters/tanstack";
import {
  applyFilters,
  compileFilter,
  createCounter,
  parseDayText,
  suggest,
  todayFrom,
  type Filter,
} from "@/registry/filter-bar/core";
import { lazyNow, pinToday } from "@/registry/filter-bar/core/dates";
import { fields, NOW, rows, type Row } from "./fixtures";
import { watchClock } from "../watch-clock";

const clock = watchClock();
beforeEach(clock.start);
afterEach(clock.stop);

const field = (id: string) => fields.find((f) => f.id === id)!;

const NO_DATES: Filter[] = [
  { field: "stage", op: "is", value: ["Won"] },
  { field: "value", op: "gt", value: 1000 },
  { field: "name", op: "contains", value: "pilot" },
];
const ABSOLUTE: Filter[] = [
  { field: "closeDate", op: "is", value: "2026-12-12" },
  { field: "closeDate", op: "before", value: "2026-12-20" },
  { field: "closeDate", op: "after", value: "2026-11-01" },
  { field: "closeDate", op: "between", value: ["2026-12-01", "2026-12-31"] },
];
const RELATIVE: Filter[] = [
  { field: "lastActivity", op: "today", value: null },
  { field: "lastActivity", op: "this_week", value: null },
  { field: "closeDate", op: "this_month", value: null },
  { field: "lastActivity", op: "in_last", value: 7 },
  { field: "lastActivity", op: "older_than", value: 14 },
];

describe("suggest reads the clock only for dates", () => {
  it("an empty input never reads it, with or without counts", () => {
    suggest("", fields);
    suggest("   ", fields);
    suggest("", fields, { counter: createCounter(rows, [], fields), limit: 8 });
    suggest("", fields, { counter: createCounter(rows, NO_DATES, fields) });
    expect(clock.reads()).toBe(0);
  });

  it.each(["sta", "stage ", "stage is won", "value > 220k", "220k", "$10k - $20k", "acme", "close"])(
    "%j doesn't read it",
    (input) => {
      suggest(input, fields, { counter: createCounter(rows, NO_DATES, fields) });
      expect(clock.reads()).toBe(0);
    },
  );

  it.each(["close date before ", "activity is yesterday", "activity is yest", "close dec 20", "14 days ago"])(
    "%j reads it once, however many suggestions need it",
    (input) => {
      const result = suggest(input, fields);
      expect(result.items.length).toBeGreaterThan(0);
      expect(clock.reads()).toBe(1);
    },
  );

  it("counts for date suggestions read it once when they share the bar's clock", () => {
    // What the bar does: one lazy clock for its counter and its suggestions.
    const now = lazyNow();
    const result = suggest("close date ", fields, { now, counter: createCounter(rows, [], fields, { now }) });
    const counts = result.items.flatMap((item) => (item.kind === "filter" ? [item.count] : []));
    expect(counts.length).toBeGreaterThan(1); // is today, this week, …
    for (const n of counts) expect(n).toEqual(expect.any(Number));
    expect(clock.reads()).toBe(1);
  });

  it("never reads it when `now` is given", () => {
    suggest("close date before ", fields, { now: NOW });
    suggest("activity is yest", fields, { now: NOW });
    expect(clock.reads()).toBe(0);
  });

  it("calls a `now` getter only when a date needs it, and once per call", () => {
    const now = vi.fn(() => NOW);
    suggest("", fields, { now });
    suggest("stage is won", fields, { now });
    expect(now).not.toHaveBeenCalled();
    const result = suggest("close date before ", fields, { now });
    expect(now).toHaveBeenCalled();
    expect(result.items[0]).toMatchObject({ kind: "filter", filter: { op: "before", value: "2026-12-10" } });
  });
});

describe("matching reads the clock only for relative dates", () => {
  it("filters without dates, and no filters, never read it", () => {
    applyFilters(rows, [], fields);
    applyFilters(rows, NO_DATES, fields);
    const counter = createCounter(rows, NO_DATES, fields);
    for (const candidate of NO_DATES) counter.count(candidate);
    counter.facet("stage");
    expect(clock.reads()).toBe(0);
  });

  it("dates fixed to a day never read it", () => {
    for (const filter of ABSOLUTE) compileFilter(filter, field(filter.field))(rows[0]);
    applyFilters(rows, ABSOLUTE, fields);
    expect(clock.reads()).toBe(0);
  });

  it.each(RELATIVE)("$op reads it", (filter) => {
    compileFilter(filter, field(filter.field))(rows[0]);
    expect(clock.reads()).toBe(1);
  });

  it("a list of relative dates reads it once, so every filter sees the same day", () => {
    applyFilters(rows, RELATIVE, fields);
    expect(clock.reads()).toBe(1);
  });

  it("gives the same rows with a getter as with the Date", () => {
    for (const filter of RELATIVE) {
      expect(applyFilters(rows, [filter], fields, { now: () => NOW })).toEqual(applyFilters(rows, [filter], fields, { now: NOW }));
    }
    expect(clock.reads()).toBe(0);
  });
});

describe("parseDayText reads the clock only for words that need it", () => {
  it.each(["2026-12-20", "2026/12/20", "dec 20 2026", "20 december 2026", "not a day", "220k"])("%j doesn't", (text) => {
    parseDayText(text);
    expect(clock.reads()).toBe(0);
  });

  it.each(["today", "yesterday", "tomorrow", "14 days ago", "14d", "dec 20", "20 dec"])("%j does", (text) => {
    expect(parseDayText(text)).not.toBeNull();
    expect(clock.reads()).toBe(1);
  });
});

describe("todayFrom, lazyNow and pinToday", () => {
  it("todayFrom calls a `now` getter", () => {
    expect(todayFrom({ now: () => NOW })).toBe(todayFrom({ now: NOW }));
    expect(clock.reads()).toBe(0);
  });

  it("lazyNow reads the clock on its first call only, then gives the same time", () => {
    const now = lazyNow();
    expect(clock.reads()).toBe(0);
    const first = now();
    expect(now()).toBe(first);
    expect(clock.reads()).toBe(1);
  });

  it("pinToday keeps a `now` that's set and adds a lazy one otherwise", () => {
    const set = { now: NOW, weekStartsOn: 0 as const };
    expect(pinToday(set)).toBe(set);
    const pinned = pinToday({ weekStartsOn: 0 });
    expect(pinned.weekStartsOn).toBe(0);
    expect(typeof pinned.now).toBe("function");
    expect(clock.reads()).toBe(0);
  });
});

describe("TanStack adapter", () => {
  type FakeRow = { original: Row; getValue: (id: string) => unknown };
  const asRow = (row: Row): FakeRow => ({ original: row, getValue: (id) => (row as Record<string, unknown>)[id] });
  const run = (filterFn: ReturnType<typeof createFilterFn<Row>>, columnId: string, list: Filter[]) =>
    rows.map((row) => filterFn(asRow(row) as never, columnId, list, () => {}));

  it("columns without a relative date never read the clock or call the ctx getter", () => {
    const ctx = vi.fn(() => ({ now: NOW }));
    const withGetter = createFilterFn(fields, ctx);
    const plain = createFilterFn(fields);
    for (const [columnId, list] of toColumnFilters([...NO_DATES, ...ABSOLUTE]).map(({ id, value }) => [id, value as Filter[]] as const)) {
      run(withGetter, columnId, list);
      run(plain, columnId, list);
    }
    expect(ctx).not.toHaveBeenCalled();
    expect(clock.reads()).toBe(0);
  });

  it("a relative date column reads the clock (or the getter) and still matches the core", () => {
    const ctx = vi.fn(() => ({ now: NOW }));
    const filterFn = createFilterFn(fields, ctx);
    for (const filter of RELATIVE) {
      expect(run(filterFn, filter.field, [filter])).toEqual(rows.map((row) => applyFilters([row], [filter], fields, { now: NOW }).length === 1));
    }
    expect(ctx).toHaveBeenCalled();
    expect(clock.reads()).toBe(0);
    run(createFilterFn(fields), "lastActivity", [RELATIVE[0]]);
    expect(clock.reads()).toBeGreaterThan(0);
  });

  it("toColumnFilters gives back the same array for the same filters array", () => {
    const filters: Filter[] = [...NO_DATES, RELATIVE[0]];
    const first = toColumnFilters(filters);
    expect(toColumnFilters(filters)).toBe(first);
    // A new array (the bar sends one on every change) gets new column filters.
    const next = [...filters];
    expect(toColumnFilters(next)).not.toBe(first);
    expect(toColumnFilters(next)).toEqual(first);
    expect(toColumnFilters([])).not.toBe(toColumnFilters([]));
  });

  it("inline toColumnFilters(filters) doesn't make the table filter again on every render", () => {
    const filters: Filter[] = [{ field: "stage", op: "is", value: ["Negotiation"] }];
    const columns: ColumnDef<Row, unknown>[] = fields.map((f) => ({ id: f.id, accessorFn: (row: Row) => (row as Record<string, unknown>)[f.id] }));
    const filterFn = createFilterFn(fields);
    const table = createTable<Row>({
      data: rows,
      columns,
      defaultColumn: { filterFn },
      state: {},
      onStateChange: () => {},
      renderFallbackValue: null,
      getCoreRowModel: getCoreRowModel(),
      getFilteredRowModel: getFilteredRowModel(),
    });
    // Each "render" builds the state the way the header comment shows: inline.
    const render = () => {
      table.setOptions((prev) => ({ ...prev, state: { ...table.initialState, columnFilters: toColumnFilters(filters) } }));
      return table.getFilteredRowModel();
    };
    const first = render();
    expect(first.rows.map((row: TableRow<Row>) => row.original.company)).toEqual(["Halcyon Health", "Café Olé"]);
    expect(render()).toBe(first);
    expect(render()).toBe(first);
  });
});
