// The bar's first render reads the clock only when a date filter needs it.
// Next.js with Cache Components (on in new Next 16 apps) prerenders client
// components on the server and fails the build when that render reads the
// time, so the Usage sample (an empty bar with rows) must never read it.

import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FilterBar, type FilterBarField, type FilterBarProps, type FilterPreset } from "@/registry/filter-bar";
import type { Filter } from "@/registry/filter-bar/core";
import { fields, NOW, rows, type Row } from "./core/fixtures";
import { watchClock } from "./watch-clock";

const clock = watchClock();
beforeEach(clock.start);
afterEach(clock.stop);

const barFields = fields as FilterBarField<Row>[];
const render = (props: Partial<FilterBarProps<Row>>) => renderToString(createElement(FilterBar<Row>, { fields: barFields, ...props }));

const noDates: Filter[] = [
  { field: "stage", op: "is", value: ["Negotiation"] },
  { field: "value", op: "gt", value: 1000 },
  { field: "name", op: "contains", value: "pilot" },
];
const presets: FilterPreset[] = [
  { id: "all", label: "All", filters: [] },
  { id: "won", label: "Won", filters: [{ field: "stage", op: "is", value: ["Won"] }] },
  { id: "big", label: "Big", filters: [{ field: "value", op: "gt", value: 100000 }] },
];

describe("the bar's first render and the clock", () => {
  it("an empty bar never reads it (the site's Usage sample)", () => {
    const html = render({ rows, value: [], onChange: () => {} });
    expect(html).toContain('data-slot="filter-bar"');
    expect(clock.reads()).toBe(0);
  });

  it("filters, counts and presets without dates never read it", () => {
    const html = render({ rows, defaultValue: noDates, presets });
    expect(html).toContain("Negotiation");
    expect(clock.reads()).toBe(0);
  });

  it("server counts without dates never read it", () => {
    render({ count: (filters) => filters.length, defaultValue: noDates, presets });
    expect(clock.reads()).toBe(0);
  });

  it("a relative date filter reads it once for every label and count", () => {
    const html = render({ rows, defaultValue: [...noDates, { field: "closeDate", op: "this_month", value: null }] });
    expect(html).toContain("this month");
    expect(clock.reads()).toBe(1);
  });

  it("the `now` prop means it's never read", () => {
    render({
      rows,
      now: NOW,
      defaultValue: [{ field: "closeDate", op: "this_month", value: null }, { field: "closeDate", op: "before", value: "2026-12-20" }],
      presets: [{ id: "recent", label: "Recent", filters: [{ field: "lastActivity", op: "in_last", value: 7 }] }],
    });
    expect(clock.reads()).toBe(0);
  });
});
