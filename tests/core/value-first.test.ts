import { describe, expect, it } from "vitest";
import { suggest } from "@/registry/filter-bar/core";
import { dealFields } from "@/demo/fields";

const now = new Date(2026, 11, 11);
const top = (q: string) => {
  const item = suggest(q, dealFields, { now }).items[0];
  return item?.kind === "filter" ? item.filter : null;
};

describe("a range or comparison typed with no field", () => {
  it.each([
    ["$10000 - $20000", [10000, 20000]],
    ["$10000 -$20000", [10000, 20000]],
    ["$10k - $20,000", [10000, 20000]],
    ["10k-50k", [10000, 50000]],
    ["10k to 50k", [10000, 50000]],
    ["between 5k and 9k", [5000, 9000]],
  ])("%s → Value between", (q, value) => {
    expect(top(q)).toEqual({ field: "value", op: "between", value });
  });

  it.each([
    ["> 50k", "gt", 50000],
    ["under 20k", "lt", 20000],
  ])("%s → Value %s", (q, op, value) => {
    expect(top(q)).toEqual({ field: "value", op, value });
  });

  it("a date range offers each date field", () => {
    const items = suggest("dec 1 - dec 20", dealFields, { now }).items.filter((i) => i.kind === "filter");
    expect(items.slice(0, 2).map((i) => i.kind === "filter" && i.filter)).toEqual([
      { field: "close", op: "between", value: ["2026-12-01", "2026-12-20"] },
      { field: "activity", op: "between", value: ["2026-12-01", "2026-12-20"] },
    ]);
  });

  it.each(["dec 1 - 20", "dec 1-20", "dec 1 to 20"])("a range inside one month (%s) offers each date field", (q) => {
    const items = suggest(q, dealFields, { now }).items.filter((i) => i.kind === "filter");
    expect(items.slice(0, 2).map((i) => i.kind === "filter" && i.filter)).toEqual([
      { field: "close", op: "between", value: ["2026-12-01", "2026-12-20"] },
      { field: "activity", op: "between", value: ["2026-12-01", "2026-12-20"] },
    ]);
  });

  it("plain words and names still go to options first", () => {
    expect(top("neg")).toEqual({ field: "stage", op: "is", value: ["Negotiation"] });
    expect(top("anna")?.field).toBe("owner");
  });
});
