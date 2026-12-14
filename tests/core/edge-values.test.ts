// Edge values from the Phase 7 pass: absurd day counts, far-past offsets and
// junk typed or pasted into the bar. Each case is either a clear "no" (an
// error, no filter) or a filter that writes back out exactly as it came in.
//
// NOW in the fixtures is Thu 10 Dec 2026 15:30 local time.

import { describe, expect, it } from "vitest";
import {
  filtersFromSearch,
  filtersToSearch,
  filterToLabel,
  normalizeFilter,
  parse,
  parseDaysText,
  parseDayText,
  type FieldDef,
  type MatchContext,
} from "@/registry/filter-bar/core";
import { fields, NOW } from "./fixtures";

const ctx: MatchContext = { now: NOW };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const list = fields as readonly FieldDef<any>[];
const byId = (id: string) => fields.find((field) => field.id === id)! as FieldDef;

describe("day counts", () => {
  it("reads counts up to the largest whole number a computer writes out in full", () => {
    expect(parseDaysText("9007199254740991")).toBe(Number.MAX_SAFE_INTEGER);
    expect(parseDaysText("14")).toBe(14);
    expect(parseDaysText("2w")).toBe(14);
  });

  it("refuses counts too big to write out whole, instead of a chip saying “1e+23 days”", () => {
    expect(parseDaysText("99999999999999999999999")).toBeNull();
    expect(parseDaysText("9007199254740992")).toBeNull();
    // Weeks and months multiply past the limit too.
    expect(parseDaysText("9007199254740991w")).toBeNull();
    expect(parseDaysText("9007199254740991 months")).toBeNull();
  });

  it("typed in the bar, a huge count is a days error, not a filter", () => {
    expect(parse("close in the last 99999999999999999999999 days", list, ctx)).toMatchObject({
      status: "invalid",
      error: { reason: "bad-days" },
    });
    expect(parse("activity > 99999999999999999999d", list, ctx)).toMatchObject({ status: "invalid" });
  });

  it("negative, fractional and empty counts stay errors", () => {
    for (const text of ["close in the last -3 days", "close last 3.5 days"]) {
      expect(parse(text, list, ctx), text).toMatchObject({ status: "invalid", error: { reason: "bad-days" } });
    }
    expect(parse("close in the last ", list, ctx)).toMatchObject({ status: "value" });
  });

  it("a link with a count too big to write out whole is dropped, like any other bad value", () => {
    expect(filtersFromSearch("?closeDate=in_last:1e%2B23", list)).toEqual([]);
    expect(normalizeFilter({ field: "closeDate", op: "in_last", value: 1e23 }, byId("closeDate"))).toBeNull();
    const ok = filtersFromSearch("?closeDate=in_last:9007199254740991", list);
    expect(ok).toEqual([{ field: "closeDate", op: "in_last", value: Number.MAX_SAFE_INTEGER }]);
    expect(filtersToSearch(ok, list)).toBe("?closeDate=in_last:9007199254740991");
  });
});

describe("days ago", () => {
  it("never returns a broken date for a huge offset", () => {
    expect(parseDayText("99999999999999999999d", ctx)).toBeNull();
    expect(parseDayText("9999999999999999 days ago", ctx)).toBeNull();
  });

  it("stops at year 1000, like a typed date", () => {
    expect(parseDayText("3000000d", ctx)).toBeNull();
    expect(parseDayText("800000 days ago", ctx)).toBeNull();
    expect(parseDayText("14d", ctx)).toBe("2026-11-26");
  });

  it("typed after an operator, a far-past offset is a date error", () => {
    expect(parse("close before 3000000d", list, ctx)).toMatchObject({ status: "invalid", error: { reason: "bad-date" } });
  });
});

describe("junk typed or pasted into the bar", () => {
  it("numbers the parser can't read are errors that name the field", () => {
    for (const text of ["value > abc", "value > 1e999", "value > 😀", "value > NaN", "value > Infinity", "value = 0x10"]) {
      expect(parse(text, list, ctx), text).toMatchObject({ status: "invalid", error: { reason: "bad-number", field: "Value" } });
    }
  });

  it("a range typed high to low comes out low to high", () => {
    expect(parse("value between 50 and 10", list, ctx)).toMatchObject({
      status: "complete",
      filter: { field: "value", op: "between", value: [10, 50] },
    });
  });

  it("days that don't exist are date errors", () => {
    for (const text of ["close date before 31 feb", "close before feb 31", "close before 2026-02-31", "close before 2026-13-01"]) {
      expect(parse(text, list, ctx), text).toMatchObject({ status: "invalid", error: { reason: "bad-date" } });
    }
  });

  it("emoji and right-to-left text are plain text: searchable, and written back the same", () => {
    const text = "😀🎉 مرحبا بالعالم";
    expect(parse(text, list, ctx)).toEqual({ status: "text", query: text });
    const typed = parse(`deal contains ${text}`, list, ctx);
    expect(typed).toMatchObject({ status: "complete", filter: { field: "name", op: "contains", value: text } });
    const filter = { field: "name", op: "contains", value: text } as const;
    expect(filtersFromSearch(filtersToSearch([filter], list), list)).toEqual([filter]);
    expect(filterToLabel(filter, byId("name"))).toBe(`Deal name contains ${text}`);
  });

  it("an option that isn't there names what was typed", () => {
    expect(parse("stage is 😀", list, ctx)).toMatchObject({ status: "invalid", error: { reason: "unknown-option", query: "😀" } });
  });

  it("spaces alone are nothing typed", () => {
    expect(parse("   ", list, ctx)).toEqual({ status: "empty" });
  });
});
