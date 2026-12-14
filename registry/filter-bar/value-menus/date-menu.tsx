"use client";

import { useEffect, useId, useMemo, useRef, useState, type ComponentProps, type Ref } from "react";
import { Calendar, CalendarDayButton } from "@/components/ui/calendar";
import { cn } from "@/lib/utils";
import { dayFromIso, isoFromDay, partsFromDay, todayFrom } from "../core/dates";
import { parseDaysText } from "../core/parse";
import type { Filter, OperatorId } from "../core/types";
import { useFilterBarContext, type FilterBarField } from "../context";
import { MenuSeparator, SelectList } from "../menu";
import { shadcnTokensFromTheme } from "../theme";
import { fieldClass, ResultLine } from "./input-menus";

type DateMenuProps = {
  filter: Filter;
  field: FilterBarField;
  index: number;
  onChange: (filter: Filter) => void;
  onDone: () => void;
};

/** ISO day → a local Date at midnight, for the calendar. */
function toLocalDate(iso: string | undefined): Date | undefined {
  if (!iso) return undefined;
  const day = dayFromIso(iso);
  if (day === null) return undefined;
  const { year, month, day: date } = partsFromDay(day);
  return new Date(year, month - 1, date);
}

/** A calendar's local Date → ISO day. */
function toIso(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

const DAY_PRESETS = [7, 14, 30, 90];

// The calendar in the bar's type and focus style: the bar's text size, its
// 2px ring (month arrows too), and no transitions (arrow keys move the
// focus; that never animates).
const calendarClass = cn(
  "bg-transparent p-1 text-(length:--fb-text)",
  String.raw`[&_.rdp-caption\_label]:text-(length:--fb-text) [&_.rdp-weekday]:text-[length:calc(var(--fb-text)-1px)]`,
  "[&_button]:transition-none",
  String.raw`[&_.rdp-button\_previous:focus-visible]:border-transparent [&_.rdp-button\_previous:focus-visible]:ring-2 [&_.rdp-button\_previous:focus-visible]:ring-ring`,
  String.raw`[&_.rdp-button\_next:focus-visible]:border-transparent [&_.rdp-button\_next:focus-visible]:ring-2 [&_.rdp-button\_next:focus-visible]:ring-ring`,
  // The range band in its own colour, so it reads apart from today's mark.
  String.raw`[&_button[data-range-middle=true]]:bg-(--fb-range) [&_td.rdp-range\_start]:bg-(--fb-range) [&_td.rdp-range\_end]:bg-(--fb-range)`,
  String.raw`[&_td.rdp-range\_start]:after:bg-(--fb-range) [&_td.rdp-range\_end]:after:bg-(--fb-range)`,
  // Today's square mark would show at the rounded ends of a picked day or of a
  // week's band. The day's own fill already covers it.
  "[&_td[data-today=true][data-selected=true]]:bg-transparent",
);

// The focused day's ring stands 2px clear of its fill (a gap in the menu's
// colour), so it shows on a picked day as well as on a plain one.
const dayClass = cn(
  "text-(length:--fb-text) transition-none active:not-aria-[haspopup]:translate-y-0",
  "focus-visible:border-transparent focus-visible:ring-2 focus-visible:ring-ring focus-visible:inset-ring-2 focus-visible:inset-ring-background",
  "group-data-[focused=true]/day:border-transparent group-data-[focused=true]/day:ring-2 group-data-[focused=true]/day:ring-ring",
  "group-data-[focused=true]/day:inset-ring-2 group-data-[focused=true]/day:inset-ring-background",
);

/**
 * A day that takes real focus when the calendar moves its focus with the
 * arrow keys, so Enter picks the day you see ringed.
 */
function DayButton({ className, ...props }: ComponentProps<typeof CalendarDayButton>) {
  const ref = useRef<HTMLSpanElement>(null);
  const focused = props.modifiers.focused;
  useEffect(() => {
    if (focused) (ref.current?.firstElementChild as HTMLElement | null)?.focus();
  }, [focused]);
  return (
    <span ref={ref} className="contents">
      <CalendarDayButton {...props} className={cn(className, dayClass)} />
    </span>
  );
}

/**
 * The calendar's root, defined once. The shared Calendar makes a new root
 * component on every render, which rebuilds every day button: a click that
 * lands during a re-render would be lost.
 */
function CalendarRoot({ className, rootRef, ...props }: ComponentProps<"div"> & { rootRef?: Ref<HTMLDivElement> }) {
  return <div data-slot="calendar" ref={rootRef} className={className} {...props} />;
}

/** Month and weekday names in the bar's locale. */
function useCalendarText() {
  const { format } = useFilterBarContext();
  const locale = format.locale ?? "en-US";
  return useMemo(() => {
    const caption = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" });
    const weekday = new Intl.DateTimeFormat(locale, { weekday: "short" });
    // Two letters (Mo Tu We): three-letter names nearly fill their columns and look unevenly spaced.
    const twoLetters = (date: Date) => Array.from(weekday.format(date).replace(/\.$/, "")).slice(0, 2).join("");
    return {
      formatters: { formatCaption: (date: Date) => caption.format(date), formatWeekdayName: twoLetters },
      components: { DayButton, Root: CalendarRoot },
    };
  }, [locale]);
}

export function DateMenu(props: DateMenuProps) {
  const { filter } = props;
  if (filter.op === "between") return <RangeMenu {...props} />;
  if (filter.op === "in_last" || filter.op === "older_than") return <DaysMenu {...props} />;
  return <DayMenu {...props} />;
}

/** "is", "is before", "is after": quick picks, then a calendar. */
function DayMenu({ filter, field, index, onChange, onDone }: DateMenuProps) {
  const { messages, counterFor, match } = useFilterBarContext();
  const calendarText = useCalendarText();
  const counter = counterFor(index);
  const today = isoFromDay(todayFrom(match));
  const isOp = !["before", "after"].includes(filter.op);

  const picks: { key: string; label: string; filter: Filter }[] = isOp
    ? [
        { key: "today", label: messages.today, filter: { field: field.id, op: "today", value: null } },
        { key: "this_week", label: messages.thisWeek, filter: { field: field.id, op: "this_week", value: null } },
        { key: "this_month", label: messages.thisMonth, filter: { field: field.id, op: "this_month", value: null } },
      ]
    : [{ key: "today", label: messages.today, filter: { field: field.id, op: filter.op, value: today } }];

  const selectedDate = typeof filter.value === "string" ? toLocalDate(filter.value) : undefined;
  const choose = (next: Filter) => {
    onChange(next);
    onDone();
  };

  return (
    <>
      <SelectList
        label={field.label}
        items={picks.map((pick) => {
          const n = counter?.count(pick.filter);
          const selected = isOp ? filter.op === pick.filter.op : filter.value === pick.filter.value;
          return { key: pick.key, label: pick.label, count: n, dimmed: n === 0, selected };
        })}
        onSelect={(i) => choose(picks[i].filter)}
      />
      <MenuSeparator />
      <div style={shadcnTokensFromTheme}>
        <Calendar
          mode="single"
          selected={selectedDate}
          defaultMonth={selectedDate ?? toLocalDate(today)}
          weekStartsOn={match.weekStartsOn ?? 1}
          onSelect={(date) => {
            if (date) choose({ field: field.id, op: isOp ? "is" : filter.op, value: toIso(date) });
          }}
          {...calendarText}
          className={calendarClass}
          aria-label={messages.pickDate}
        />
      </div>
    </>
  );
}

/** "is between": a range calendar. Applies once both ends are picked. */
function RangeMenu({ filter, field, onChange, onDone }: DateMenuProps) {
  const { messages, match } = useFilterBarContext();
  const calendarText = useCalendarText();
  const value = Array.isArray(filter.value) ? (filter.value as string[]) : null;
  const [range, setRange] = useState<{ from?: Date; to?: Date } | undefined>(
    value ? { from: toLocalDate(value[0]), to: toLocalDate(value[1]) } : undefined,
  );
  return (
    <div style={shadcnTokensFromTheme}>
      <Calendar
        mode="range"
        selected={range as { from: Date | undefined; to?: Date }}
        defaultMonth={range?.from ?? toLocalDate(isoFromDay(todayFrom(match)))}
        weekStartsOn={match.weekStartsOn ?? 1}
        onSelect={(next) => {
          setRange(next);
          if (next?.from && next.to && next.from.getTime() !== next.to.getTime()) {
            onChange({ field: field.id, op: "between", value: [toIso(next.from), toIso(next.to)] });
            onDone();
          }
        }}
        {...calendarText}
        className={calendarClass}
        aria-label={messages.pickRange}
      />
    </div>
  );
}

/** "in the last N days", "more than N days ago": a number, or a quick pick. */
function DaysMenu({ filter, field, index, onChange, onDone }: DateMenuProps) {
  const { messages, counterFor, classNames } = useFilterBarContext();
  const counter = counterFor(index);
  const resultId = useId();
  const op = filter.op as OperatorId;
  const [text, setText] = useState(typeof filter.value === "number" ? String(filter.value) : "");
  const typed = text.trim() ? parseDaysText(text) : null;
  const bad = text.trim() !== "" && typed === null;
  const label = op === "older_than" ? messages.daysAgoOption : messages.daysOption;

  return (
    <>
      <div className="p-1">
        <input
          value={text}
          inputMode="numeric"
          autoComplete="off"
          aria-label={messages.daysPlaceholder}
          aria-describedby={resultId}
          aria-invalid={bad}
          placeholder={messages.daysPlaceholder}
          onChange={(event) => {
            setText(event.target.value);
            const n = parseDaysText(event.target.value);
            if (n !== null) onChange({ field: field.id, op, value: n });
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              if (typed !== null) onDone();
            }
          }}
          data-slot="filter-bar-value-input"
          className={cn(fieldClass, "tabular-nums", classNames.valueInput)}
        />
        <ResultLine
          id={resultId}
          count={typed !== null ? counter?.count({ field: field.id, op, value: typed }) : undefined}
          error={bad ? messages.invalidDays : undefined}
        />
      </div>
      <MenuSeparator />
      <SelectList
        label={field.label}
        items={DAY_PRESETS.map((n) => {
          const count = counter?.count({ field: field.id, op, value: n });
          return { key: String(n), label: label(n), count, dimmed: count === 0, selected: filter.value === n };
        })}
        onSelect={(i) => {
          onChange({ field: field.id, op, value: DAY_PRESETS[i] });
          onDone();
        }}
      />
    </>
  );
}
