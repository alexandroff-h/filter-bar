// A bar that starts with filters, rendered on a server that stays up between
// requests. Each chip carries a `data-chip-key` the bar looks itself up by
// (folding into "+N more", focus after a tap). React doesn't fix attributes
// that differ after hydration, so the server's keys must be the ones the
// browser's first render makes, on every request, not a running count.

import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FilterBar, type FilterBarField } from "@/registry/filter-bar";
import type { Filter } from "@/registry/filter-bar/core";
import { fields as coreFields, NOW, rows, type Row } from "./core/fixtures";

const fields = coreFields as readonly FilterBarField<Row>[];

const start: Filter[] = [
  { field: "stage", op: "is", value: ["Negotiation"] },
  { field: "value", op: "gt", value: 1000 },
];

const chipKeys = (html: string) => [...html.matchAll(/data-chip-key="([^"]+)"/g)].map((match) => match[1]);
const render = (props: { value?: Filter[]; defaultValue?: Filter[] }) =>
  chipKeys(renderToString(createElement(FilterBar<Row>, { fields, rows, now: NOW, onChange: () => {}, ...props })));

describe("chip keys in a server render", () => {
  it("are the same on every request, controlled or not", () => {
    const first = render({ value: start });
    expect(first).toHaveLength(2);
    expect(render({ value: start })).toEqual(first);
    expect(render({ defaultValue: start })).toEqual(first);
  });

  it("stay unique within a bar", () => {
    const keys = render({ value: [...start, { field: "name", op: "contains", value: "pilot" }] });
    expect(new Set(keys).size).toBe(3);
  });
});
