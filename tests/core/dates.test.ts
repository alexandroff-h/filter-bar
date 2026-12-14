// Calendar days and timezones.
//
// The rule (dates.ts header and `toDay` doc comment):
// - A date-only ISO string "2026-12-10" is that calendar day in every timezone.
// - A Date, a timestamp or a full ISO date-time is an instant: it becomes the
//   LOCAL calendar day it falls on.
// - "Today" comes from `ctx.now`, read in local time.
//
// Every test here is TZ-agnostic: expectations are built from local Date parts
// (or are pure calendar facts), so the file passes in any TZ. `pnpm test:tz`
// runs it under several TZ values. On top of that, the `inZone` helper switches
// the process timezone at runtime (Node re-reads process.env.TZ on assignment)
// to pin DST edges and extreme offsets no matter where the suite runs.

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createCounter,
  filtersFromSearch,
  filtersToSearch,
  formatDay,
  isoFromDay,
  matchFilter,
  parse,
  parseDayText,
  toDay,
  todayFrom,
  type FieldDef,
  type Filter,
  type MatchContext,
} from "@/registry/filter-bar/core";
import {
  dayFromDate,
  dayFromIso,
  dayFromParts,
  daysInMonth,
  isIsoDay,
  monthRange,
  partsFromDay,
  startOfWeek,
} from "@/registry/filter-bar/core/dates";
import { createFilterFn } from "@/registry/filter-bar/adapters/tanstack";
import { fields, rows, type Row } from "./fixtures";

// ── Oracles (independent of dates.ts) ────────────────────────────────────────

const MS_PER_DAY = 86_400_000;

/** ISO of the LOCAL calendar day of an instant, from local Date parts. */
function localIso(date: Date): string {
  const y = String(date.getFullYear()).padStart(4, "0");
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Day number → ISO, via UTC math only. */
function oracleIso(day: number | null): string | null {
  if (day === null) return null;
  return new Date(day * MS_PER_DAY).toISOString().slice(0, 10);
}

/** ISO → day number, via the ISO date-time parser (exact for any 4-digit year). */
function oracleDay(iso: string): number {
  return Date.parse(`${iso}T00:00:00Z`) / MS_PER_DAY;
}

/** toDay, read back as ISO through the oracle. */
const dayOf = (value: unknown) => oracleIso(toDay(value));

// ── Timezone switching ───────────────────────────────────────────────────────

const ZONES = [
  "UTC",
  "America/New_York",
  "America/Los_Angeles",
  "America/St_Johns", // -3:30 / -2:30
  "America/Santiago", // DST starts at local midnight
  "Europe/London",
  "Europe/Berlin",
  "Asia/Kolkata", // +5:30
  "Asia/Kathmandu", // +5:45
  "Australia/Lord_Howe", // 30-minute DST
  "Pacific/Chatham", // +12:45 / +13:45
  "Pacific/Kiritimati", // +14
  "Pacific/Pago_Pago", // -11
  "Pacific/Apia", // skipped 2011-12-30 entirely
  "Pacific/Honolulu",
] as const;

function assertZone(tz: string) {
  // The default zone must now behave exactly like `tz`, or every zone test
  // below would pass vacuously in the host zone.
  const probes = [Date.UTC(2026, 0, 15, 12), Date.UTC(2026, 6, 15, 12)];
  for (const t of probes) {
    const opts: Intl.DateTimeFormatOptions = { dateStyle: "short", timeStyle: "long" };
    expect(new Intl.DateTimeFormat("en-US", opts).format(t)).toBe(
      new Intl.DateTimeFormat("en-US", { ...opts, timeZone: tz }).format(t),
    );
    expect(new Date(t).getTimezoneOffset()).toBe(offsetMinutes(tz, t));
  }
}

/** Minutes WEST of UTC (getTimezoneOffset sign) for `tz` at instant `t`, via Intl. */
function offsetMinutes(tz: string, t: number): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(t);
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return -Math.round((asUtc - t) / 60_000) || 0; // no -0 for UTC
}

/** Run `fn` with the process timezone set to `tz`, then restore it. */
function inZone<T>(tz: string, fn: () => T): T {
  const before = process.env.TZ;
  try {
    process.env.TZ = tz;
    assertZone(tz);
    return fn();
  } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
}

const HOST_OFFSETS = [new Date(2026, 0, 15).getTimezoneOffset(), new Date(2026, 6, 15).getTimezoneOffset()];
afterEach(() => {
  // inZone must always put the host zone back.
  expect([new Date(2026, 0, 15).getTimezoneOffset(), new Date(2026, 6, 15).getTimezoneOffset()]).toEqual(HOST_OFFSETS);
});

// ── Fixtures for matching ────────────────────────────────────────────────────

type DayRow = { d: unknown };
const dayField: FieldDef<DayRow> = { id: "d", label: "Day", type: "date" };

/** Today in these tests: Thu 10 Dec 2026, 15:30 LOCAL (built fresh per zone). */
const localNow = () => new Date(2026, 11, 10, 15, 30);

const DAYS = [
  "2026-11-24",
  "2026-11-25",
  "2026-11-26",
  "2026-11-30",
  "2026-12-01",
  "2026-12-04",
  "2026-12-06",
  "2026-12-07",
  "2026-12-09",
  "2026-12-10",
  "2026-12-11",
  "2026-12-13",
  "2026-12-14",
  "2026-12-31",
  "2027-01-01",
];

const f = (op: Filter["op"], value: Filter["value"] = null): Filter => ({ field: "d", op, value });

/** Which date-only DAYS a filter keeps, given a context. */
function kept(filter: Filter, ctx: MatchContext, days: readonly string[] = DAYS): string[] {
  return days.filter((d) => matchFilter({ d }, filter, dayField, ctx));
}

// Hand-computed against Thu 10 Dec 2026 (pure calendar facts).
const OPERATOR_TABLE: { name: string; filter: Filter; weekStartsOn?: 0 | 1; expected: string[] }[] = [
  { name: "is Dec 10", filter: f("is", "2026-12-10"), expected: ["2026-12-10"] },
  {
    name: "before Dec 1 (strict)",
    filter: f("before", "2026-12-01"),
    expected: ["2026-11-24", "2026-11-25", "2026-11-26", "2026-11-30"],
  },
  { name: "after Dec 13 (strict)", filter: f("after", "2026-12-13"), expected: ["2026-12-14", "2026-12-31", "2027-01-01"] },
  {
    name: "between Nov 30 and Dec 7 (inclusive)",
    filter: f("between", ["2026-11-30", "2026-12-07"]),
    expected: ["2026-11-30", "2026-12-01", "2026-12-04", "2026-12-06", "2026-12-07"],
  },
  {
    name: "between with swapped bounds",
    filter: f("between", ["2026-12-07", "2026-11-30"]),
    expected: ["2026-11-30", "2026-12-01", "2026-12-04", "2026-12-06", "2026-12-07"],
  },
  { name: "between one day", filter: f("between", ["2026-12-10", "2026-12-10"]), expected: ["2026-12-10"] },
  {
    name: "between across the year",
    filter: f("between", ["2026-12-31", "2027-01-01"]),
    expected: ["2026-12-31", "2027-01-01"],
  },
  {
    // "In the last 7 days" is today and the 6 days before it (operators.ts).
    name: "in the last 7 days",
    filter: f("in_last", 7),
    expected: ["2026-12-04", "2026-12-06", "2026-12-07", "2026-12-09", "2026-12-10"],
  },
  { name: "in the last 1 day = today", filter: f("in_last", 1), expected: ["2026-12-10"] },
  {
    name: "in the last 16 days reaches Nov 25",
    filter: f("in_last", 16),
    expected: DAYS.filter((d) => d >= "2026-11-25" && d <= "2026-12-10"),
  },
  {
    // "More than 14 days ago": 15 or more days before today (operators.ts).
    name: "more than 14 days ago",
    filter: f("older_than", 14),
    expected: ["2026-11-24", "2026-11-25"],
  },
  { name: "more than 0 days ago = before today", filter: f("older_than", 0), expected: DAYS.filter((d) => d < "2026-12-10") },
  { name: "today", filter: f("today"), expected: ["2026-12-10"] },
  {
    name: "this week, Monday start (default)",
    filter: f("this_week"),
    expected: ["2026-12-07", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-13"],
  },
  {
    name: "this week, Monday start (explicit)",
    filter: f("this_week"),
    weekStartsOn: 1,
    expected: ["2026-12-07", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-13"],
  },
  {
    name: "this week, Sunday start",
    filter: f("this_week"),
    weekStartsOn: 0,
    expected: ["2026-12-06", "2026-12-07", "2026-12-09", "2026-12-10", "2026-12-11"],
  },
  {
    name: "this month",
    filter: f("this_month"),
    expected: DAYS.filter((d) => d.startsWith("2026-12")),
  },
];

const MISSING = [null, undefined, "", "   ", "not a date", NaN, Infinity, new Date(Number.NaN), {}, [], true];

// ════════════════════════════════════════════════════════════════════════════
// Pure calendar math (no timezone involved)
// ════════════════════════════════════════════════════════════════════════════

describe("dayFromParts / isoFromDay / partsFromDay", () => {
  it("counts days from 1970-01-01", () => {
    expect(dayFromParts(1970, 1, 1)).toBe(0);
    expect(dayFromParts(1970, 1, 2)).toBe(1);
    expect(dayFromParts(1969, 12, 31)).toBe(-1);
    expect(dayFromParts(2026, 12, 10)).toBe(oracleDay("2026-12-10"));
    expect(dayFromParts(2026, 12, 10)).toBe(20797);
  });

  it("formats day numbers as zero-padded ISO", () => {
    expect(isoFromDay(0)).toBe("1970-01-01");
    expect(isoFromDay(-1)).toBe("1969-12-31");
    expect(isoFromDay(20797)).toBe("2026-12-10");
    expect(isoFromDay(dayFromParts(1000, 1, 5))).toBe("1000-01-05");
  });

  it("round-trips every day from 2024 to 2030 and steps by exactly one", () => {
    const start = oracleDay("2024-01-01");
    const end = oracleDay("2030-12-31");
    for (let day = start; day <= end; day++) {
      const iso = isoFromDay(day);
      expect(iso).toBe(oracleIso(day));
      expect(dayFromIso(iso)).toBe(day);
      const p = partsFromDay(day);
      expect(dayFromParts(p.year, p.month, p.day)).toBe(day);
    }
  });

  it("knows weekdays (0 = Sunday)", () => {
    expect(partsFromDay(dayFromParts(2026, 12, 10))).toEqual({ year: 2026, month: 12, day: 10, weekday: 4 });
    expect(partsFromDay(0).weekday).toBe(4); // Thu 1 Jan 1970
    expect(partsFromDay(-1).weekday).toBe(3); // Wed 31 Dec 1969
    expect(partsFromDay(dayFromParts(2028, 2, 29)).weekday).toBe(2); // Tue
    expect(partsFromDay(dayFromParts(2026, 12, 13)).weekday).toBe(0); // Sun
  });

  it("handles leap years: 2028 and 2000 are leap, 2026 and 2100 are not", () => {
    expect(dayFromParts(2028, 3, 1) - dayFromParts(2028, 2, 28)).toBe(2);
    expect(dayFromParts(2000, 3, 1) - dayFromParts(2000, 2, 28)).toBe(2);
    expect(dayFromParts(2026, 3, 1) - dayFromParts(2026, 2, 28)).toBe(1);
    expect(dayFromParts(2100, 3, 1) - dayFromParts(2100, 2, 28)).toBe(1);
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(daysInMonth(2000, 2)).toBe(29);
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(daysInMonth(2100, 2)).toBe(28);
  });

  it("knows month lengths", () => {
    const lengths = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    lengths.forEach((n, i) => expect(daysInMonth(2026, i + 1)).toBe(n));
  });

  it("keeps years before 100 as written (no 19xx remapping)", () => {
    // Date.UTC maps years 0–99 to 1900–1999. A 4-digit ISO year "0050" is
    // year 50, and isoFromDay(dayFromIso(x)) must give x back.
    expect(dayFromParts(50, 1, 1)).toBe(oracleDay("0050-01-01"));
    expect(isoFromDay(dayFromIso("0050-01-01")!)).toBe("0050-01-01");
    expect(isoFromDay(dayFromIso("0099-12-31")!)).toBe("0099-12-31");
    // Year 0 is a leap year (divisible by 400); 1900 is not.
    expect(daysInMonth(0, 2)).toBe(29);
    expect(isIsoDay("0000-02-29")).toBe(true);
    expect(daysInMonth(99, 2)).toBe(28);
    // A Date in year 50 is year 50 too.
    const fifty = new Date(2026, 5, 15, 12);
    fifty.setFullYear(50);
    expect(isoFromDay(toDay(fifty)!)).toBe("0050-06-15");
  });
});

describe("dayFromIso / isIsoDay", () => {
  it("reads real calendar days, ignoring outer whitespace", () => {
    expect(oracleIso(dayFromIso("2026-12-10"))).toBe("2026-12-10");
    expect(oracleIso(dayFromIso("  2026-12-10\n"))).toBe("2026-12-10");
    expect(oracleIso(dayFromIso("2028-02-29"))).toBe("2028-02-29");
    expect(oracleIso(dayFromIso("2000-02-29"))).toBe("2000-02-29");
    expect(oracleIso(dayFromIso("2026-12-31"))).toBe("2026-12-31");
    expect(oracleIso(dayFromIso("2027-01-01"))).toBe("2027-01-01");
  });

  it.each([
    "2026-02-29", // not a leap year
    "2100-02-29", // century, not a leap year
    "2026-02-30",
    "2026-04-31",
    "2026-13-01",
    "2026-00-10",
    "2026-12-00",
    "2026-12-32",
    "2026-12-1",
    "26-12-10",
    "2026/12/10",
    "2026-12-10T00:00:00Z",
    "2026-12-10x",
    "-2026-12-10",
    "+002026-12-10",
    "２０２６-１２-１０", // full-width digits
    "",
    "   ",
  ])("rejects %j", (text) => {
    expect(dayFromIso(text)).toBeNull();
    expect(isIsoDay(text)).toBe(false);
  });

  it("isIsoDay is false for non-strings", () => {
    for (const value of [20261210, null, undefined, new Date(2026, 11, 10), ["2026-12-10"], {}]) {
      expect(isIsoDay(value)).toBe(false);
    }
  });
});

describe("startOfWeek", () => {
  const d = (iso: string) => dayFromIso(iso)!;

  it("defaults to Monday", () => {
    for (const iso of ["2026-12-07", "2026-12-08", "2026-12-10", "2026-12-12", "2026-12-13"]) {
      expect(oracleIso(startOfWeek(d(iso)))).toBe("2026-12-07");
      expect(oracleIso(startOfWeek(d(iso), 1))).toBe("2026-12-07");
    }
    expect(oracleIso(startOfWeek(d("2026-12-14")))).toBe("2026-12-14");
  });

  it("with Sunday start, Sunday opens the week and Saturday closes it", () => {
    expect(oracleIso(startOfWeek(d("2026-12-13"), 0))).toBe("2026-12-13");
    expect(oracleIso(startOfWeek(d("2026-12-12"), 0))).toBe("2026-12-06");
    expect(oracleIso(startOfWeek(d("2026-12-10"), 0))).toBe("2026-12-06");
    expect(oracleIso(startOfWeek(d("2026-12-06"), 0))).toBe("2026-12-06");
  });

  it("crosses month and year boundaries", () => {
    // Fri 1 Jan 2027
    expect(oracleIso(startOfWeek(d("2027-01-01"), 1))).toBe("2026-12-28");
    expect(oracleIso(startOfWeek(d("2027-01-01"), 0))).toBe("2026-12-27");
    // Wed 1 Mar 2028, after a leap day
    expect(oracleIso(startOfWeek(d("2028-03-01"), 1))).toBe("2028-02-28");
    expect(oracleIso(startOfWeek(d("2028-03-01"), 0))).toBe("2028-02-27");
  });

  it("works before 1970 (negative day numbers)", () => {
    // Wed 31 Dec 1969
    expect(oracleIso(startOfWeek(-1, 1))).toBe("1969-12-29");
    expect(oracleIso(startOfWeek(-1, 0))).toBe("1969-12-28");
  });
});

describe("monthRange", () => {
  const range = (iso: string) => monthRange(dayFromIso(iso)!).map(oracleIso);

  it("returns the first and last day of the month", () => {
    expect(range("2026-12-10")).toEqual(["2026-12-01", "2026-12-31"]);
    expect(range("2026-12-01")).toEqual(["2026-12-01", "2026-12-31"]);
    expect(range("2026-12-31")).toEqual(["2026-12-01", "2026-12-31"]);
    expect(range("2027-01-01")).toEqual(["2027-01-01", "2027-01-31"]);
    expect(range("2026-04-15")).toEqual(["2026-04-01", "2026-04-30"]);
  });

  it("knows February in leap and common years", () => {
    expect(range("2028-02-29")).toEqual(["2028-02-01", "2028-02-29"]);
    expect(range("2028-02-01")).toEqual(["2028-02-01", "2028-02-29"]);
    expect(range("2026-02-14")).toEqual(["2026-02-01", "2026-02-28"]);
    expect(range("2100-02-14")).toEqual(["2100-02-01", "2100-02-28"]);
    expect(range("2000-02-14")).toEqual(["2000-02-01", "2000-02-29"]);
  });
});

// ════════════════════════════════════════════════════════════════════════════
// toDay and todayFrom in whatever zone the suite runs in
// ════════════════════════════════════════════════════════════════════════════

describe("toDay in the current zone", () => {
  it("a date-only string is that calendar day", () => {
    for (const iso of ["2026-12-10", "2026-01-01", "2026-12-31", "2028-02-29", "2026-03-08", "2026-11-01", "2026-03-29"]) {
      expect(dayOf(iso)).toBe(iso);
    }
    expect(dayOf(" 2026-12-10 ")).toBe("2026-12-10");
  });

  it("a Date is its local calendar day, from 00:00 to 23:59:59.999", () => {
    expect(dayOf(new Date(2026, 11, 10, 0, 0, 0, 0))).toBe("2026-12-10");
    expect(dayOf(new Date(2026, 11, 10, 15, 30))).toBe("2026-12-10");
    expect(dayOf(new Date(2026, 11, 10, 23, 59, 59, 999))).toBe("2026-12-10");
    expect(dayOf(new Date(2026, 11, 11, 0, 0, 0, 0))).toBe("2026-12-11");
    expect(dayOf(new Date(2028, 1, 29, 12))).toBe("2028-02-29");
    expect(toDay(new Date(2026, 11, 10))).toBe(dayFromDate(new Date(2026, 11, 10)));
  });

  it("a timestamp is the local day of that instant", () => {
    const start = new Date(2026, 11, 10).getTime();
    expect(dayOf(start)).toBe("2026-12-10");
    expect(dayOf(start - 1)).toBe("2026-12-09");
    expect(dayOf(0)).toBe(localIso(new Date(0)));
    expect(dayOf(-1)).toBe(localIso(new Date(-1)));
  });

  it("a full ISO date-time is an instant, read as a local day", () => {
    for (const text of [
      "2026-12-10T23:30:00Z",
      "2026-12-10T00:00:00Z",
      "2026-12-10T00:00:00.000Z", // what JSON.stringify gives for a UTC-midnight Date
      "2026-12-10T12:00:00+14:00",
      "2026-12-10T12:00:00-11:00",
    ]) {
      expect(dayOf(text)).toBe(localIso(new Date(text)));
    }
  });

  it("an ISO date-time without an offset is local time, so it keeps its calendar day", () => {
    expect(dayOf("2026-12-10T00:00:00")).toBe("2026-12-10");
    expect(dayOf("2026-12-10T23:59:59")).toBe("2026-12-10");
  });

  it.each(MISSING.map((value) => [value]))("%j is not a day", (value) => {
    expect(toDay(value)).toBeNull();
  });

  it("timestamps outside the Date range are not a day (null, not NaN)", () => {
    // Doc: "Any row value → day number, or null."
    expect(toDay(1e20)).toBeNull();
    expect(toDay(8.64e15 + 1)).toBeNull();
    expect(toDay(-8.64e15 - 1)).toBeNull();
  });

  it("valid Dates at the edges of the Date range give a day number or null, never NaN", () => {
    // new Date(-8.64e15) is valid, but west of UTC its local day starts before
    // the Date range, so Date.UTC (inside dayFromParts) returns NaN.
    for (const value of [8.64e15, -8.64e15, new Date(8.64e15), new Date(-8.64e15)]) {
      const day = toDay(value);
      expect({ value: String(value), ok: day === null || Number.isInteger(day) }).toEqual({ value: String(value), ok: true });
    }
  });
});

describe("todayFrom", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("reads ctx.now in local time", () => {
    expect(oracleIso(todayFrom({ now: localNow() }))).toBe("2026-12-10");
    expect(oracleIso(todayFrom({ now: new Date(2026, 11, 10, 0, 0) }))).toBe("2026-12-10");
    expect(oracleIso(todayFrom({ now: new Date(2026, 11, 10, 23, 59, 59, 999) }))).toBe("2026-12-10");
    const instant = new Date("2026-12-10T23:30:00Z");
    expect(oracleIso(todayFrom({ now: instant }))).toBe(localIso(instant));
  });

  it("defaults to the current time", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 10, 23, 59, 59));
    expect(oracleIso(todayFrom())).toBe("2026-12-10");
    expect(oracleIso(todayFrom({}))).toBe("2026-12-10");
    expect(matchFilter({ d: "2026-12-10" }, f("today"), dayField)).toBe(true);
    vi.setSystemTime(new Date(2026, 11, 11, 0, 0, 0));
    expect(oracleIso(todayFrom())).toBe("2026-12-11");
    expect(matchFilter({ d: "2026-12-10" }, f("today"), dayField)).toBe(false);
  });
});

// ════════════════════════════════════════════════════════════════════════════
// Date operators in the current zone
// ════════════════════════════════════════════════════════════════════════════

describe("date operators (current zone, now = Thu 10 Dec 2026 local)", () => {
  it.each(OPERATOR_TABLE)("$name", ({ filter, weekStartsOn, expected }) => {
    const ctx: MatchContext = { now: localNow(), ...(weekStartsOn === undefined ? {} : { weekStartsOn }) };
    expect(kept(filter, ctx)).toEqual(expected);
  });

  it("gives the same answer at the very start and end of the local day", () => {
    for (const now of [new Date(2026, 11, 10, 0, 0, 0, 0), new Date(2026, 11, 10, 23, 59, 59, 999)]) {
      for (const { filter, weekStartsOn, expected } of OPERATOR_TABLE) {
        expect(kept(filter, { now, weekStartsOn })).toEqual(expected);
      }
    }
  });

  it("rows with no usable date never match a complete date filter", () => {
    for (const { filter } of OPERATOR_TABLE) {
      for (const d of MISSING) {
        expect(matchFilter({ d }, filter, dayField, { now: localNow() })).toBe(false);
      }
    }
  });

  it("incomplete or invalid date filters match every row (doc: a half-made chip never empties the table)", () => {
    const invalid: Filter[] = [
      f("is", null),
      f("is", ""),
      f("is", "2026-02-30"),
      f("is", "2026-13-01"),
      f("before", "Dec 10"),
      f("after", 20797),
      f("between", ["2026-12-01"] as unknown as [string, string]),
      f("between", ["2026-12-01", "2026-02-30"]),
      f("between", ["2026-12-01", ""]),
      f("in_last", -1),
      f("in_last", 1.5),
      f("in_last", "7"),
      f("older_than", NaN),
      f("older_than", null),
    ];
    for (const filter of invalid) {
      expect(kept(filter, { now: localNow() })).toEqual(DAYS);
      expect(matchFilter({ d: null }, filter, dayField, { now: localNow() })).toBe(true);
    }
  });

  it("matches Date and timestamp rows by their local day", () => {
    const ctx = { now: localNow() };
    for (const h of [0, 9, 23]) {
      const date = new Date(2026, 11, 10, h, h === 23 ? 59 : 0);
      expect(matchFilter({ d: date }, f("is", "2026-12-10"), dayField, ctx)).toBe(true);
      expect(matchFilter({ d: date.getTime() }, f("today"), dayField, ctx)).toBe(true);
      expect(matchFilter({ d: date }, f("before", "2026-12-10"), dayField, ctx)).toBe(false);
      expect(matchFilter({ d: date }, f("after", "2026-12-09"), dayField, ctx)).toBe(true);
    }
    const lastMsOfNinth = new Date(2026, 11, 10).getTime() - 1;
    expect(matchFilter({ d: lastMsOfNinth }, f("is", "2026-12-09"), dayField, ctx)).toBe(true);
    expect(matchFilter({ d: lastMsOfNinth }, f("today"), dayField, ctx)).toBe(false);
  });

  it("matches full ISO date-time rows by the local day of the instant", () => {
    const ctx = { now: localNow() };
    const text = "2026-12-10T23:30:00Z";
    const local = localIso(new Date(text));
    expect(matchFilter({ d: text }, f("is", local), dayField, ctx)).toBe(true);
    expect(matchFilter({ d: text }, f("is", "2026-12-10"), dayField, ctx)).toBe(local === "2026-12-10");
    expect(matchFilter({ d: text }, f("today"), dayField, ctx)).toBe(local === "2026-12-10");
  });
});

describe("relative operators at month, week, year and leap boundaries", () => {
  const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h);

  it("this week on a Sunday: last day with Monday start, first day with Sunday start", () => {
    const now = at(2026, 12, 13); // Sun
    const days = ["2026-12-06", "2026-12-07", "2026-12-13", "2026-12-14", "2026-12-19", "2026-12-20"];
    expect(kept(f("this_week"), { now, weekStartsOn: 1 }, days)).toEqual(["2026-12-07", "2026-12-13"]);
    expect(kept(f("this_week"), { now, weekStartsOn: 0 }, days)).toEqual(["2026-12-13", "2026-12-14", "2026-12-19"]);
  });

  it("this week on a Monday", () => {
    const now = at(2026, 12, 14); // Mon
    const days = ["2026-12-13", "2026-12-14", "2026-12-20", "2026-12-21"];
    expect(kept(f("this_week"), { now, weekStartsOn: 1 }, days)).toEqual(["2026-12-14", "2026-12-20"]);
    expect(kept(f("this_week"), { now, weekStartsOn: 0 }, days)).toEqual(["2026-12-13", "2026-12-14"]);
  });

  it("this week across New Year", () => {
    const now = at(2026, 12, 31); // Thu
    const days = ["2026-12-26", "2026-12-27", "2026-12-28", "2027-01-02", "2027-01-03", "2027-01-04"];
    expect(kept(f("this_week"), { now, weekStartsOn: 1 }, days)).toEqual(["2026-12-28", "2027-01-02", "2027-01-03"]);
    expect(kept(f("this_week"), { now, weekStartsOn: 0 }, days)).toEqual(["2026-12-27", "2026-12-28", "2027-01-02"]);
  });

  it("this month on the first and last day, and in February", () => {
    const days = ["2026-11-30", "2026-12-01", "2026-12-31", "2027-01-01"];
    expect(kept(f("this_month"), { now: at(2026, 12, 1, 0) }, days)).toEqual(["2026-12-01", "2026-12-31"]);
    expect(kept(f("this_month"), { now: at(2026, 12, 31, 23) }, days)).toEqual(["2026-12-01", "2026-12-31"]);
    expect(kept(f("this_month"), { now: at(2027, 1, 1, 0) }, days)).toEqual(["2027-01-01"]);
    const feb = ["2028-01-31", "2028-02-01", "2028-02-28", "2028-02-29", "2028-03-01"];
    expect(kept(f("this_month"), { now: at(2028, 2, 10) }, feb)).toEqual(["2028-02-01", "2028-02-28", "2028-02-29"]);
  });

  it("in the last N days and more than N days ago across a leap day", () => {
    const now = at(2028, 3, 1); // Wed 1 Mar 2028
    const days = ["2028-02-27", "2028-02-28", "2028-02-29", "2028-03-01", "2028-03-02"];
    expect(kept(f("in_last", 2), { now }, days)).toEqual(["2028-02-29", "2028-03-01"]);
    expect(kept(f("in_last", 3), { now }, days)).toEqual(["2028-02-28", "2028-02-29", "2028-03-01"]);
    expect(kept(f("older_than", 1), { now }, days)).toEqual(["2028-02-27", "2028-02-28"]);
    expect(kept(f("today"), { now }, days)).toEqual(["2028-03-01"]);
  });

  it("in the last N days across New Year", () => {
    const now = at(2027, 1, 2);
    const days = ["2026-12-26", "2026-12-27", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"];
    expect(kept(f("in_last", 7), { now }, days)).toEqual(["2026-12-27", "2026-12-31", "2027-01-01", "2027-01-02"]);
    expect(kept(f("older_than", 6), { now }, days)).toEqual(["2026-12-26"]);
  });

  it("is / before / after on a leap day", () => {
    const now = at(2028, 2, 29);
    expect(kept(f("is", "2028-02-29"), { now }, ["2028-02-28", "2028-02-29", "2028-03-01"])).toEqual(["2028-02-29"]);
    expect(kept(f("before", "2028-03-01"), { now }, ["2028-02-28", "2028-02-29", "2028-03-01"])).toEqual([
      "2028-02-28",
      "2028-02-29",
    ]);
    expect(kept(f("after", "2028-02-28"), { now }, ["2028-02-28", "2028-02-29", "2028-03-01"])).toEqual([
      "2028-02-29",
      "2028-03-01",
    ]);
  });
});

// ════════════════════════════════════════════════════════════════════════════
// Pinned timezones
// ════════════════════════════════════════════════════════════════════════════

describe("date-only strings are the same calendar day in every zone", () => {
  it.each(ZONES)("%s", (tz) => {
    inZone(tz, () => {
      for (const iso of [
        "2026-12-10",
        "2026-12-31",
        "2027-01-01",
        "2028-02-29",
        "2026-03-08",
        "2026-11-01",
        "2026-03-29",
        "2026-10-25",
        "2026-09-06",
        "2011-12-30",
        "1969-12-31",
      ]) {
        expect(toDay(iso)).toBe(oracleDay(iso));
        expect(dayFromIso(iso)).toBe(oracleDay(iso));
      }
    });
  });
});

describe("impossible date-only row values are not days, in any zone", () => {
  // dayFromIso rejects these, but toDay then hands them to Date.parse, which
  // rolls them over into the next month AS UTC MIDNIGHT: "2026-02-30" becomes
  // 2 Mar in UTC and 1 Mar in Los Angeles. A date-only string must never
  // depend on the zone (dates.ts header), and "not a real calendar day" is null
  // (dayFromIso doc).
  it.each(ZONES)("%s", (tz) => {
    inZone(tz, () => {
      for (const text of ["2026-02-30", "2026-02-29", "2100-02-29", "2026-04-31", "2026-06-31", "2026-13-01", "2026-12-00"]) {
        expect({ text, day: toDay(text) }).toEqual({ text, day: null });
      }
    });
  });

  it.each(ZONES)("%s: a date-time on a day that doesn't exist is not a day either", (tz) => {
    inZone(tz, () => {
      for (const text of ["2026-02-30T10:00:00Z", "2026-04-31T00:00", "2026-02-29 09:00", "2026-13-01T00:00Z"]) {
        expect({ text, day: toDay(text) }).toEqual({ text, day: null });
      }
      // A real day with a time is still an instant.
      expect(dayOf("2026-02-28T12:00")).toBe("2026-02-28");
    });
  });

  it("so a bad row never matches a date filter", () => {
    inZone("America/Los_Angeles", () => {
      const ctx = { now: new Date(2026, 2, 1, 12) };
      expect(matchFilter({ d: "2026-02-30" }, f("is", "2026-03-01"), dayField, ctx)).toBe(false);
      expect(matchFilter({ d: "2026-02-30" }, f("today"), dayField, ctx)).toBe(false);
    });
    inZone("UTC", () => {
      expect(matchFilter({ d: "2026-02-30" }, f("is", "2026-03-02"), dayField)).toBe(false);
      expect(matchFilter({ d: "2026-02-30" }, f("after", "2026-02-28"), dayField)).toBe(false);
    });
  });
});

describe("partial or expanded date-only ISO strings never shift with the zone", () => {
  // The spec is silent on "2026-12" and "2026" as row values. Either reading
  // is fine (null, or the first day of that month or year), but they are
  // date-only, so the answer must not depend on the zone. Date.parse reads
  // them as UTC midnight, which is the previous day west of Greenwich.
  it.each(ZONES)("%s", (tz) => {
    inZone(tz, () => {
      expect([null, oracleDay("2026-12-01")]).toContain(toDay("2026-12"));
      expect([null, oracleDay("2026-01-01")]).toContain(toDay("2026"));
      expect([null, oracleDay("2026-12-10")]).toContain(toDay("+002026-12-10"));
    });
  });
});

describe("instants become the local calendar day (pinned zones)", () => {
  const INSTANTS: Record<string, [string, string][]> = {
    "America/New_York": [
      // Spring forward: Sun 8 Mar 2026, 02:00 EST → 03:00 EDT (a 23-hour day).
      ["2026-03-08T04:59:59Z", "2026-03-07"],
      ["2026-03-08T05:00:00Z", "2026-03-08"],
      ["2026-03-08T06:59:59Z", "2026-03-08"],
      ["2026-03-08T07:00:00Z", "2026-03-08"],
      ["2026-03-09T03:59:59Z", "2026-03-08"],
      ["2026-03-09T04:00:00Z", "2026-03-09"],
      // Fall back: Sun 1 Nov 2026, 02:00 EDT → 01:00 EST (a 25-hour day).
      ["2026-11-01T03:59:59Z", "2026-10-31"],
      ["2026-11-01T04:00:00Z", "2026-11-01"],
      ["2026-11-01T05:30:00Z", "2026-11-01"], // first 01:30
      ["2026-11-01T06:30:00Z", "2026-11-01"], // second 01:30
      ["2026-11-02T04:59:59Z", "2026-11-01"],
      ["2026-11-02T05:00:00Z", "2026-11-02"],
      // Today's fixture instant
      ["2026-12-10T23:30:00Z", "2026-12-10"],
      ["2026-12-11T04:59:59Z", "2026-12-10"],
    ],
    "Europe/London": [
      // Sun 29 Mar 2026, 01:00 GMT → 02:00 BST
      ["2026-03-28T23:59:59Z", "2026-03-28"],
      ["2026-03-29T00:00:00Z", "2026-03-29"],
      ["2026-03-29T01:00:00Z", "2026-03-29"],
      ["2026-03-29T22:59:59Z", "2026-03-29"],
      ["2026-03-29T23:00:00Z", "2026-03-30"],
      // Sun 25 Oct 2026, 02:00 BST → 01:00 GMT
      ["2026-10-24T22:59:59Z", "2026-10-24"],
      ["2026-10-24T23:00:00Z", "2026-10-25"],
      ["2026-10-25T23:59:59Z", "2026-10-25"],
      ["2026-10-26T00:00:00Z", "2026-10-26"],
    ],
    "Pacific/Kiritimati": [
      ["2026-12-10T09:59:59Z", "2026-12-10"],
      ["2026-12-10T10:00:00Z", "2026-12-11"],
      ["2026-12-10T23:30:00Z", "2026-12-11"],
      ["2026-12-31T09:59:59Z", "2026-12-31"],
      ["2026-12-31T10:00:00Z", "2027-01-01"],
      ["2028-02-28T10:00:00Z", "2028-02-29"],
    ],
    "Pacific/Pago_Pago": [
      ["2026-12-10T10:59:59Z", "2026-12-09"],
      ["2026-12-10T11:00:00Z", "2026-12-10"],
      ["2026-12-10T23:30:00Z", "2026-12-10"],
      ["2027-01-01T10:59:59Z", "2026-12-31"],
      ["2028-03-01T10:59:59Z", "2028-02-29"],
    ],
    "Pacific/Chatham": [
      // +13:45 in December
      ["2026-12-10T10:14:59Z", "2026-12-10"],
      ["2026-12-10T10:15:00Z", "2026-12-11"],
    ],
    "Australia/Lord_Howe": [
      // +11 in December
      ["2026-12-10T12:59:59Z", "2026-12-10"],
      ["2026-12-10T13:00:00Z", "2026-12-11"],
    ],
    "Asia/Kathmandu": [
      ["2026-12-10T18:14:59Z", "2026-12-10"],
      ["2026-12-10T18:15:00Z", "2026-12-11"],
    ],
  };

  it.each(Object.entries(INSTANTS))("%s", (tz, cases) => {
    inZone(tz, () => {
      for (const [text, expected] of cases) {
        const date = new Date(text);
        // Sanity: the oracle agrees with the hand-written table.
        expect({ text, local: localIso(date) }).toEqual({ text, local: expected });
        expect({ text, as: "Date", day: dayOf(date) }).toEqual({ text, as: "Date", day: expected });
        expect({ text, as: "number", day: dayOf(date.getTime()) }).toEqual({ text, as: "number", day: expected });
        expect({ text, as: "string", day: dayOf(text) }).toEqual({ text, as: "string", day: expected });
        // And matching agrees: "is <local day>" holds, the UTC day only when it is the same.
        expect(matchFilter({ d: text }, f("is", expected), dayField)).toBe(true);
        const utcDay = text.slice(0, 10);
        expect(matchFilter({ d: text }, f("is", utcDay), dayField)).toBe(utcDay === expected);
      }
    });
  });

  it("New York: a 23-hour and a 25-hour day are still one calendar day each", () => {
    inZone("America/New_York", () => {
      const springMidnight = new Date(2026, 2, 8).getTime();
      expect(dayOf(springMidnight + 23 * 3_600_000)).toBe("2026-03-09"); // next midnight
      expect(dayOf(springMidnight + 23 * 3_600_000 - 1)).toBe("2026-03-08");
      const fallMidnight = new Date(2026, 10, 1).getTime();
      expect(dayOf(fallMidnight + 24 * 3_600_000)).toBe("2026-11-01"); // 23:00, same day
      expect(dayOf(fallMidnight + 25 * 3_600_000)).toBe("2026-11-02");
      // A local time inside the spring gap (02:30) still lands on 8 Mar.
      expect(dayOf(new Date(2026, 2, 8, 2, 30))).toBe("2026-03-08");
      // The repeated 01:30 on fall-back day lands on 1 Nov.
      expect(dayOf(new Date(2026, 10, 1, 1, 30))).toBe("2026-11-01");
    });
  });

  it("Santiago: midnight that doesn't exist (DST starts at 00:00) is still that day", () => {
    inZone("America/Santiago", () => {
      expect(dayOf(new Date(2026, 8, 6))).toBe("2026-09-06");
      expect(dayOf(new Date(2026, 8, 5, 23, 59))).toBe("2026-09-05");
      expect(dayOf(new Date(2026, 3, 4, 23, 30))).toBe("2026-04-04"); // repeated hour
      expect(oracleIso(todayFrom({ now: new Date(2026, 8, 6) }))).toBe("2026-09-06");
      expect(kept(f("today"), { now: new Date(2026, 8, 6) }, ["2026-09-05", "2026-09-06", "2026-09-07"])).toEqual([
        "2026-09-06",
      ]);
    });
  });

  it("Apia: a date-only string names the calendar day even when the zone skipped it", () => {
    inZone("Pacific/Apia", () => {
      // Samoa jumped from 29 to 31 Dec 2011.
      expect(dayOf("2011-12-30")).toBe("2011-12-30");
      expect(dayOf(new Date(2011, 11, 29, 23, 59))).toBe("2011-12-29");
      expect(dayOf(new Date(2011, 11, 30))).toBe(localIso(new Date(2011, 11, 30))); // JS moves it to 31 Dec
      const now = new Date(2011, 11, 31, 12);
      expect(kept(f("in_last", 3), { now }, ["2011-12-28", "2011-12-29", "2011-12-30", "2011-12-31"])).toEqual([
        "2011-12-29",
        "2011-12-30",
        "2011-12-31",
      ]);
    });
  });
});

describe("matching date-only rows gives the same answers in every zone", () => {
  it.each(ZONES)("%s", (tz) => {
    inZone(tz, () => {
      for (const now of [localNow(), new Date(2026, 11, 10, 0, 0, 0, 0), new Date(2026, 11, 10, 23, 59, 59, 999)]) {
        for (const { name, filter, weekStartsOn, expected } of OPERATOR_TABLE) {
          expect({ name, now: now.toString(), got: kept(filter, { now, weekStartsOn }) }).toEqual({
            name,
            now: now.toString(),
            got: expected,
          });
        }
      }
    });
  });

  it.each(ZONES)("%s: Date rows built from local parts match their local day", (tz) => {
    inZone(tz, () => {
      const ctx = { now: localNow() };
      for (const [h, m] of [
        [0, 0],
        [0, 30],
        [12, 0],
        [23, 59],
      ]) {
        const date = new Date(2026, 11, 10, h, m);
        expect(matchFilter({ d: date }, f("is", "2026-12-10"), dayField, ctx)).toBe(true);
        expect(matchFilter({ d: date.getTime() }, f("today"), dayField, ctx)).toBe(true);
        expect(matchFilter({ d: date }, f("in_last", 1), dayField, ctx)).toBe(true);
        expect(matchFilter({ d: date }, f("older_than", 0), dayField, ctx)).toBe(false);
      }
    });
  });
});

describe("'today' follows the zone of the person, not UTC", () => {
  // Same instant, different local days. This is intended: "today" is what the
  // person sees on their clock.
  const instant = "2026-12-10T12:00:00Z";
  const expected: Record<string, string> = {
    UTC: "2026-12-10",
    "Pacific/Kiritimati": "2026-12-11", // 02:00 on the 11th
    "Pacific/Pago_Pago": "2026-12-10", // 01:00 on the 10th
    "America/Los_Angeles": "2026-12-10",
    "Asia/Kolkata": "2026-12-10",
  };

  it.each(Object.entries(expected))("%s", (tz, iso) => {
    inZone(tz, () => {
      const now = new Date(instant);
      expect(oracleIso(todayFrom({ now }))).toBe(iso);
      expect(kept(f("today"), { now }, ["2026-12-09", "2026-12-10", "2026-12-11"])).toEqual([iso]);
      expect(parseDayText("today", { now })).toBe(iso);
    });
  });

  it("Kiritimati vs Pago Pago, one instant 25 hours apart on the clock", () => {
    const now = "2026-12-10T10:30:00Z"; // Fri 11 Dec 00:30 in Kiritimati, Wed 9 Dec 23:30 in Pago Pago
    const days = ["2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"];
    inZone("Pacific/Kiritimati", () => {
      expect(kept(f("today"), { now: new Date(now) }, days)).toEqual(["2026-12-11"]);
      expect(kept(f("in_last", 2), { now: new Date(now) }, days)).toEqual(["2026-12-10", "2026-12-11"]);
    });
    inZone("Pacific/Pago_Pago", () => {
      expect(kept(f("today"), { now: new Date(now) }, days)).toEqual(["2026-12-09"]);
      expect(kept(f("in_last", 2), { now: new Date(now) }, days)).toEqual(["2026-12-08", "2026-12-09"]);
    });
  });
});

describe("relative operators on DST days (pinned zones)", () => {
  it("New York, Sun 8 Mar 2026 (spring forward)", () => {
    inZone("America/New_York", () => {
      const days = ["2026-03-01", "2026-03-02", "2026-03-07", "2026-03-08", "2026-03-09", "2026-03-14", "2026-03-15"];
      for (const now of [new Date(2026, 2, 8, 0, 0), new Date(2026, 2, 8, 3, 0), new Date(2026, 2, 8, 23, 59, 59, 999)]) {
        expect(kept(f("today"), { now }, days)).toEqual(["2026-03-08"]);
        expect(kept(f("in_last", 1), { now }, days)).toEqual(["2026-03-08"]);
        expect(kept(f("in_last", 2), { now }, days)).toEqual(["2026-03-07", "2026-03-08"]);
        expect(kept(f("older_than", 0), { now }, days)).toEqual(["2026-03-01", "2026-03-02", "2026-03-07"]);
        expect(kept(f("this_week"), { now, weekStartsOn: 1 }, days)).toEqual(["2026-03-02", "2026-03-07", "2026-03-08"]);
        expect(kept(f("this_week"), { now, weekStartsOn: 0 }, days)).toEqual(["2026-03-08", "2026-03-09", "2026-03-14"]);
        expect(kept(f("this_month"), { now }, days)).toEqual(days);
      }
    });
  });

  it("New York, the day after spring forward: 'in the last 2 days' uses calendar days, not 48 hours", () => {
    inZone("America/New_York", () => {
      const now = new Date(2026, 2, 9, 0, 30);
      const rowsAsDates = [new Date(2026, 2, 7, 23, 30), new Date(2026, 2, 8, 0, 30), new Date(2026, 2, 9, 0, 10)];
      expect(rowsAsDates.map((d) => matchFilter({ d }, f("in_last", 2), dayField, { now }))).toEqual([false, true, true]);
    });
  });

  it("New York, Sun 1 Nov 2026 (fall back)", () => {
    inZone("America/New_York", () => {
      const days = ["2026-10-25", "2026-10-26", "2026-10-31", "2026-11-01", "2026-11-02"];
      for (const now of [new Date(2026, 10, 1, 0, 0), new Date(2026, 10, 1, 1, 30), new Date(2026, 10, 1, 23, 59, 59, 999)]) {
        expect(kept(f("today"), { now }, days)).toEqual(["2026-11-01"]);
        expect(kept(f("in_last", 2), { now }, days)).toEqual(["2026-10-31", "2026-11-01"]);
        expect(kept(f("this_week"), { now, weekStartsOn: 1 }, days)).toEqual(["2026-10-26", "2026-10-31", "2026-11-01"]);
        expect(kept(f("this_week"), { now, weekStartsOn: 0 }, days)).toEqual(["2026-11-01", "2026-11-02"]);
        expect(kept(f("this_month"), { now }, days)).toEqual(["2026-11-01", "2026-11-02"]);
      }
    });
  });

  it("London, Sun 29 Mar 2026", () => {
    inZone("Europe/London", () => {
      const days = ["2026-03-22", "2026-03-23", "2026-03-28", "2026-03-29", "2026-03-30", "2026-04-01"];
      for (const now of [new Date(2026, 2, 29, 0, 30), new Date(2026, 2, 29, 2, 0), new Date(2026, 2, 29, 23, 59)]) {
        expect(kept(f("today"), { now }, days)).toEqual(["2026-03-29"]);
        expect(kept(f("this_week"), { now }, days)).toEqual(["2026-03-23", "2026-03-28", "2026-03-29"]);
        expect(kept(f("older_than", 6), { now }, days)).toEqual(["2026-03-22"]);
        expect(kept(f("this_month"), { now }, days)).toEqual(["2026-03-22", "2026-03-23", "2026-03-28", "2026-03-29", "2026-03-30"]);
      }
    });
  });
});

// ════════════════════════════════════════════════════════════════════════════
// The rest of the core, across zones
// ════════════════════════════════════════════════════════════════════════════

describe("parseDayText across zones", () => {
  it.each(ZONES)("%s", (tz) => {
    inZone(tz, () => {
      const ctx = { now: localNow() };
      expect(parseDayText("today", ctx)).toBe("2026-12-10");
      expect(parseDayText("yesterday", ctx)).toBe("2026-12-09");
      expect(parseDayText("tomorrow", ctx)).toBe("2026-12-11");
      expect(parseDayText("14d ago", ctx)).toBe("2026-11-26");
      expect(parseDayText("10 days ago", ctx)).toBe("2026-11-30");
      expect(parseDayText("2026-12-10", ctx)).toBe("2026-12-10");
      expect(parseDayText("2026/12/1", ctx)).toBe("2026-12-01");
      expect(parseDayText("Dec 1", ctx)).toBe("2026-12-01");
      expect(parseDayText("29 Feb 2028", ctx)).toBe("2028-02-29");
      expect(parseDayText("Feb 29", ctx)).toBeNull(); // 2026 is not a leap year
      expect(parseDayText("2026-02-30", ctx)).toBeNull();
      expect(parseDayText("2026-13-01", ctx)).toBeNull();
      expect(parseDayText("2026-02-29", ctx)).toBeNull();
    });
  });

  it("relative words cross month, year and leap boundaries", () => {
    expect(parseDayText("yesterday", { now: new Date(2027, 0, 1, 0, 0) })).toBe("2026-12-31");
    expect(parseDayText("tomorrow", { now: new Date(2026, 11, 31, 23, 59) })).toBe("2027-01-01");
    expect(parseDayText("yesterday", { now: new Date(2028, 2, 1, 9) })).toBe("2028-02-29");
    expect(parseDayText("1d ago", { now: new Date(2028, 2, 1, 9) })).toBe("2028-02-29");
    expect(parseDayText("feb 29", { now: new Date(2028, 0, 10) })).toBe("2028-02-29");
  });

  it("relative words on DST days (New York)", () => {
    inZone("America/New_York", () => {
      expect(parseDayText("yesterday", { now: new Date(2026, 2, 8, 12) })).toBe("2026-03-07");
      expect(parseDayText("tomorrow", { now: new Date(2026, 2, 8, 23, 30) })).toBe("2026-03-09");
      expect(parseDayText("tomorrow", { now: new Date(2026, 10, 1, 23, 30) })).toBe("2026-11-02");
      expect(parseDayText("7d ago", { now: new Date(2026, 2, 10, 0, 30) })).toBe("2026-03-03");
    });
  });
});

describe("parse: date expressions give the same filter in every zone", () => {
  const CASES: [string, Filter][] = [
    ["close today", { field: "closeDate", op: "today", value: null }],
    ["close this week", { field: "closeDate", op: "this_week", value: null }],
    ["close this month", { field: "closeDate", op: "this_month", value: null }],
    ["activity > 14d", { field: "lastActivity", op: "older_than", value: 14 }],
    ["activity < 7d", { field: "lastActivity", op: "in_last", value: 7 }],
    ["close before dec 1", { field: "closeDate", op: "before", value: "2026-12-01" }],
    ["close after 2026-12-31", { field: "closeDate", op: "after", value: "2026-12-31" }],
    ["close is yesterday", { field: "closeDate", op: "is", value: "2026-12-09" }],
    ["activity last 30 days", { field: "lastActivity", op: "in_last", value: 30 }],
  ];

  it.each(ZONES)("%s", (tz) => {
    inZone(tz, () => {
      const ctx = { now: localNow() };
      for (const [text, filter] of CASES) {
        const result = parse(text, fields, ctx);
        expect({ text, status: result.status }).toEqual({ text, status: "complete" });
        if (result.status === "complete") expect({ text, filter: result.filter }).toEqual({ text, filter });
      }
    });
  });
});

describe("formatDay across zones", () => {
  it.each(ZONES)("%s", (tz) => {
    inZone(tz, () => {
      const options = { now: localNow() };
      expect(formatDay("2026-12-10", options)).toBe("Dec 10");
      expect(formatDay("2026-01-01", options)).toBe("Jan 1");
      expect(formatDay("2026-12-31", options)).toBe("Dec 31");
      expect(formatDay("2025-12-10", options)).toBe("Dec 10, 2025");
      expect(formatDay("2028-02-29", options)).toBe("Feb 29, 2028");
      expect(formatDay("2026-02-30", options)).toBe("2026-02-30"); // not a day: shown as typed
    });
  });

  it("'this year' comes from the local today", () => {
    const instant = "2026-12-31T12:00:00Z";
    inZone("Pacific/Kiritimati", () => {
      // Already 1 Jan 2027 there.
      expect(formatDay("2026-12-31", { now: new Date(instant) })).toBe("Dec 31, 2026");
      expect(formatDay("2027-01-01", { now: new Date(instant) })).toBe("Jan 1");
    });
    inZone("Pacific/Pago_Pago", () => {
      expect(formatDay("2026-12-31", { now: new Date(instant) })).toBe("Dec 31");
      expect(formatDay("2027-01-01", { now: new Date(instant) })).toBe("Jan 1, 2027");
    });
  });
});

describe("URL date values across zones", () => {
  it.each(ZONES)("%s", (tz) => {
    inZone(tz, () => {
      const read = (search: string) => filtersFromSearch(search, fields);
      expect(read("?closeDate=is:2026-12-10")).toEqual([{ field: "closeDate", op: "is", value: "2026-12-10" }]);
      expect(read("?closeDate=between:2026-12-10..2026-12-01")).toEqual([
        { field: "closeDate", op: "between", value: ["2026-12-01", "2026-12-10"] },
      ]);
      expect(read("?lastActivity=older_than:14")).toEqual([{ field: "lastActivity", op: "older_than", value: 14 }]);
      expect(read("?closeDate=this_month")).toEqual([{ field: "closeDate", op: "this_month", value: null }]);
      // Not real days, negative or fractional day counts: dropped.
      expect(read("?closeDate=is:2026-02-30")).toEqual([]);
      expect(read("?closeDate=is:2026-13-01")).toEqual([]);
      expect(read("?closeDate=between:2026-12-01..2026-02-29")).toEqual([]);
      expect(read("?lastActivity=in_last:-1")).toEqual([]);
      expect(read("?lastActivity=in_last:1.5")).toEqual([]);

      const filters: Filter[] = [
        { field: "closeDate", op: "between", value: ["2026-11-30", "2028-02-29"] },
        { field: "lastActivity", op: "in_last", value: 7 },
        { field: "closeDate", op: "today", value: null },
      ];
      expect(read(filtersToSearch(filters, fields))).toEqual(filters);
    });
  });

  it("a year below 100 from the URL keeps its year", () => {
    // normalizeFilter accepts "0050-01-01" (it is a real ISO day), so the
    // matcher must treat it as year 50, not 1950.
    const [filter] = filtersFromSearch("?closeDate=before:0050-01-01", fields);
    expect(filter).toEqual({ field: "closeDate", op: "before", value: "0050-01-01" });
    const closeDate = fields.find((field) => field.id === "closeDate")!;
    expect(matchFilter({ closeDate: "1949-06-01" } as Row, filter, closeDate)).toBe(false);
    expect(matchFilter({ closeDate: "0049-06-01" } as Row, filter, closeDate)).toBe(true);
  });
});

describe("live counts and presets on the fixture rows, in every zone", () => {
  it.each(ZONES)("%s", (tz) => {
    inZone(tz, () => {
      const now = localNow();
      const counter = createCounter(rows, [], fields, { now });
      // closeDate: Dec 20, Dec 12, Nov 30, Dec 1, Jan 15
      expect(counter.count({ field: "closeDate", op: "this_month", value: null })).toBe(3);
      expect(counter.count({ field: "closeDate", op: "this_week", value: null })).toBe(1); // Dec 12
      expect(counter.count({ field: "closeDate", op: "before", value: "2026-12-01" })).toBe(1);
      expect(counter.count({ field: "closeDate", op: "between", value: ["2026-12-01", "2026-11-30"] })).toBe(2);
      // lastActivity: Dec 8, Nov 1, Nov 28, Oct 10, Dec 10
      expect(counter.count({ field: "lastActivity", op: "today", value: null })).toBe(1);
      expect(counter.count({ field: "lastActivity", op: "in_last", value: 3 })).toBe(2); // Dec 8, Dec 10
      expect(counter.count({ field: "lastActivity", op: "older_than", value: 14 })).toBe(2); // Nov 1, Oct 10

      const open: Filter = { field: "stage", op: "none_of", value: ["Won", "Lost"] };
      const closingThisMonth = createCounter(rows, [open], fields, { now });
      expect(closingThisMonth.count({ field: "closeDate", op: "this_month", value: null })).toBe(2);
      const stalled = createCounter(rows, [open], fields, { now });
      expect(stalled.count({ field: "lastActivity", op: "older_than", value: 14 })).toBe(1);
    });
  });
});

describe("TanStack adapter: date filters", () => {
  type FakeRow = { getValue: (id: string) => unknown };
  const asRow = (row: Row): FakeRow => ({ getValue: (id) => (row as Record<string, unknown>)[id] });

  it.each(ZONES)("%s: agrees with matchFilter for date-only cells", (tz) => {
    inZone(tz, () => {
      const ctx = { now: localNow() };
      const filterFn = createFilterFn(fields, ctx);
      const closeDate = fields.find((field) => field.id === "closeDate")!;
      const filterLists: Filter[][] = [
        [{ field: "closeDate", op: "this_month", value: null }],
        [{ field: "closeDate", op: "between", value: ["2026-12-12", "2026-12-01"] }],
        [{ field: "closeDate", op: "after", value: "2026-12-12" }],
      ];
      for (const list of filterLists) {
        const viaAdapter = rows.map((row) => filterFn(asRow(row) as never, "closeDate", list, () => {}));
        const viaCore = rows.map((row) => matchFilter(row, list[0], closeDate, ctx));
        expect(viaAdapter).toEqual(viaCore);
      }
    });
  });

  it("a ctx getter is read fresh: after midnight 'today' moves on with the same filter list", () => {
    // Adapter doc: "`ctx` sets 'today' for relative dates; pass a getter to
    // read it fresh." The compiled test is cached per filter array, so the
    // getter must not be frozen at the first call.
    let now = new Date(2026, 11, 10, 23, 59);
    const filterFn = createFilterFn(fields, () => ({ now }));
    const list: Filter[] = [{ field: "lastActivity", op: "today", value: null }];
    const row = asRow({ ...rows[0], lastActivity: "2026-12-11" });
    expect(filterFn(row as never, "lastActivity", list, () => {})).toBe(false);
    now = new Date(2026, 11, 11, 0, 1);
    expect(filterFn(row as never, "lastActivity", list, () => {})).toBe(true);
  });
});
