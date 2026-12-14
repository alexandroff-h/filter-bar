// Calendar-day math. Dates in filters are whole local days ("2026-12-10"),
// never instants, so a filter means the same thing in every timezone and
// across daylight-saving changes.
//
// A "day number" is the count of days since 1970-01-01 for a calendar date.
// It is built from the date's own year, month and day, so it never shifts.

import type { MatchContext } from "./types";

const MS_PER_DAY = 86_400_000;
const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
/** Any date-only ISO form: "2026-12-10", "2026-12", "2026", "+002026-12-10". */
const DATE_ONLY = /^[+-]?\d{4,6}(?:-\d{2}){0,2}$/;
/** The day at the start of an ISO date-time: "2026-12-10T09:00". */
const DAY_THEN_TIME = /^(\d{4}-\d{2}-\d{2})[T ]/;

/** A UTC midnight. Use it, not Date.UTC, which reads years 0–99 as 1900–1999. */
export function utcDate(year: number, monthIndex: number, day: number): Date {
  const date = new Date(0);
  date.setUTCFullYear(year, monthIndex, day);
  return date;
}

/** Day number of a calendar date (year, month 1–12, day). */
export function dayFromParts(year: number, month: number, day: number): number {
  return Math.round(utcDate(year, month - 1, day).getTime() / MS_PER_DAY);
}

/** Day number of a Date, read in local time (what the person sees). */
export function dayFromDate(date: Date): number {
  return dayFromParts(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

/** "2026-12-10" → day number, or null if it is not a real calendar day. */
export function dayFromIso(iso: string): number | null {
  const match = ISO_DAY.exec(iso.trim());
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (month < 1 || month > 12 || day < 1) return null;
  if (day > daysInMonth(year, month)) return null;
  return dayFromParts(year, month, day);
}

export function isIsoDay(value: unknown): value is string {
  return typeof value === "string" && dayFromIso(value) !== null;
}

/** Day number → "2026-12-10". */
export function isoFromDay(day: number): string {
  const date = new Date(day * MS_PER_DAY);
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${String(y).padStart(4, "0")}-${m}-${d}`;
}

/** Day number → year, month (1–12), day, weekday (0 = Sunday). */
export function partsFromDay(day: number) {
  const date = new Date(day * MS_PER_DAY);
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
    weekday: date.getUTCDay(),
  };
}

export function daysInMonth(year: number, month: number): number {
  return utcDate(year, month, 0).getUTCDate();
}

/**
 * Any row value → day number, or null.
 *
 * - "2026-12-10" is that calendar day, wherever you are. A date-only string
 *   that isn't a real day ("2026-02-30", "2026-12") is null.
 * - A Date, a timestamp or a full ISO date-time is an instant: it becomes the
 *   local calendar day it falls on. Outside the Date range it is null.
 */
export function toDay(value: unknown): number | null {
  const day = readDay(value);
  // Dates at the edge of the range can have a local day outside it (NaN).
  return day !== null && Number.isFinite(day) ? day : null;
}

function readDay(value: unknown): number | null {
  if (value instanceof Date) return dayFromDate(value);
  if (typeof value === "number") return dayFromDate(new Date(value));
  if (typeof value !== "string") return null;
  const text = value.trim();
  const asDay = dayFromIso(text);
  if (asDay !== null) return asDay;
  // Date.parse rolls an impossible day over ("2026-02-30" → 2 March) and
  // reads date-only forms as UTC midnight, a day earlier west of UTC. So only
  // date-times reach it, and only when they start with a real day.
  if (DATE_ONLY.test(text)) return null;
  const head = DAY_THEN_TIME.exec(text);
  if (head && dayFromIso(head[1]) === null) return null;
  const time = Date.parse(text);
  return Number.isNaN(time) ? null : dayFromDate(new Date(time));
}

/** First day of the week that contains `day`. */
export function startOfWeek(day: number, weekStartsOn: 0 | 1 = 1): number {
  const { weekday } = partsFromDay(day);
  return day - ((weekday - weekStartsOn + 7) % 7);
}

/** First and last day of the month that contains `day`. */
export function monthRange(day: number): [number, number] {
  const { year, month } = partsFromDay(day);
  return [dayFromParts(year, month, 1), dayFromParts(year, month, daysInMonth(year, month))];
}

/** "Today" as a day number, from the context. Reads the clock only when `now` isn't given. */
export function todayFrom(ctx?: MatchContext): number {
  const now = ctx?.now;
  return dayFromDate(typeof now === "function" ? now() : (now ?? new Date()));
}

/**
 * A `now` that reads the clock the first time it's called and gives the same
 * time after that, so one pass (a match, a suggestion list, a bar) sees one
 * "today" and nothing reads the clock until a date needs it. Next.js with
 * Cache Components won't prerender a page that reads the time during render.
 */
export function lazyNow(): () => Date {
  let at: Date | undefined;
  return () => (at ??= new Date());
}

type Pinned<T> = T & Required<Pick<MatchContext, "now">>;

/** The context with "today" read at most once, on first use. Keeps a `now` that's already set. */
export function pinToday<T extends MatchContext>(ctx: T | undefined): Pinned<T> {
  return (ctx?.now !== undefined ? ctx : { ...ctx, now: lazyNow() }) as Pinned<T>;
}
