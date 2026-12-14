"use client";

import { X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { describeFilter, filterToLabel } from "./core/format";
import { changeField, changeOperator, getOperator, isComplete } from "./core/operators";
import type { Filter, OperatorId } from "./core/types";
import { asField, useFilterBarContext, type FilterBarField } from "./context";
import { MenuContent, MenuRoot, MenuTrigger } from "./menu";
import { DateMenu } from "./value-menus/date-menu";
import { FieldMenu } from "./value-menus/field-menu";
import { NumberMenu, TextMenu } from "./value-menus/input-menus";
import { OperatorMenu } from "./value-menus/operator-menu";
import { fitOption, OptionMenu } from "./value-menus/option-menu";

export type ChipPart = "field" | "op" | "value";

export type ChipProps = {
  filter: Filter;
  /** Position in the full filter list (for counts and focus). */
  index: number;
  /** Added from "+ Filter" and still waiting for its value. */
  isNew?: boolean;
  /** The one chip whose parts are in the Tab order. */
  tabbable: boolean;
  openPart: ChipPart | null;
  onOpenPart: (part: ChipPart | null) => void;
  /** A menu on this chip finished closing. */
  onMenuClosed?: () => void;
  onChange: (filter: Filter) => void;
  onRemove: () => void;
  onPartKeyDown: (event: KeyboardEvent<HTMLButtonElement>, part: ChipPart | "remove") => void;
  onPartFocus: () => void;
};

// The focused part carries the ring itself, so it's clear which one Enter opens.
const partClass = cn(
  "group/part relative flex items-center gap-1.5 px-2 whitespace-nowrap outline-none select-none",
  "transition-[background-color,color] duration-150 ease-[cubic-bezier(.23,1,.32,1)]",
  "hover:bg-(--fb-ink)/[0.05] data-popup-open:bg-(--fb-ink)/[0.07]",
  "focus-visible:z-10 focus-visible:bg-(--fb-ink)/[0.05] focus-visible:shadow-[inset_0_0_0_2px_var(--fb-ring)]",
  // The part's fill as it shows, for the rings between avatars (IconStack).
  "[--fb-part-fill:var(--fb-icon-ring)] hover:[--fb-part-fill:color-mix(in_srgb,var(--fb-ink)_5%,var(--fb-icon-ring))]",
  "focus-visible:[--fb-part-fill:color-mix(in_srgb,var(--fb-ink)_5%,var(--fb-icon-ring))] data-popup-open:[--fb-part-fill:color-mix(in_srgb,var(--fb-ink)_7%,var(--fb-icon-ring))]",
  // Touch screens: a 44px tall hit area. Vertical only, since parts touch side by side.
  // Upward it reaches `--fb-hit-top` (the bar sets it: the full amount on the first
  // line, half the gap to the line above on the others). Downward the full amount:
  // a chip below comes later, so it wins where the two meet, and each gap between
  // lines splits down the middle.
  "pointer-coarse:before:absolute pointer-coarse:before:inset-x-0 pointer-coarse:before:content-['']",
  "pointer-coarse:before:top-[calc(-1*var(--fb-hit-top,var(--fb-hit)))] pointer-coarse:before:-bottom-(--fb-hit)",
);

// Grey text in a part turns to the main colour while the part is hovered,
// focused or open: grey on the darker fill would be too faint to read.
const mutedText = cn(
  "text-(--fb-muted) transition-colors duration-150 ease-[cubic-bezier(.23,1,.32,1)]",
  "group-hover/part:text-(--fb-ink) group-focus-visible/part:text-(--fb-ink) group-data-popup-open/part:text-(--fb-ink)",
);

// Inside the chip's 1px edge, so fills and rings don't paint over it.
const firstPart = "rounded-l-[calc(var(--fb-radius-inner)-1px)]";
const lastPart = "rounded-r-[calc(var(--fb-radius-inner)-1px)]";

// Inset by the chip's edge, which is as wide as the divider, so the two meet without overlapping.
function Divider({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      data-slot="filter-bar-chip-divider"
      className={cn("my-(--fb-divider-w) w-(--fb-divider-w) shrink-0 self-stretch bg-(--fb-divider)", className)}
    />
  );
}


/** `[ Field | operator | value | × ]`. Each part opens its own menu. */
export function Chip({
  filter,
  index,
  isNew = false,
  tabbable,
  openPart,
  onOpenPart,
  onMenuClosed,
  onChange,
  onRemove,
  onPartKeyDown,
  onPartFocus,
}: ChipProps) {
  const { byId, messages, format, classNames, inputRef } = useFilterBarContext();
  // While one menu hands over to the next, don't send focus back to the chip.
  // Holds the part whose menu is handing over, until that menu has closed.
  const handingOver = useRef<ChipPart | null>(null);
  // Read when a menu closes, so the latest value counts.
  const newRef = useRef(isNew);
  useLayoutEffect(() => {
    newRef.current = isNew;
  });
  // Where focus goes when a menu closes: nowhere while handing over, the
  // input when this chip is about to go (a new chip with no value), else back here.
  const finalFocus = (name: ChipPart) => () => (handingOver.current === name ? false : newRef.current ? inputRef.current : true);
  const field = byId.get(filter.field);
  if (!field) return null;

  const def = asField(field);
  const description = describeFilter(filter, def, format);
  const label = filterToLabel(filter, def, format);
  const valueless = getOperator(field.type, filter.op)?.value === "none" && !["today", "this_week", "this_month"].includes(filter.op);
  const tabIndex = tabbable ? 0 : -1;

  const handOver = (next: Filter, from: ChipPart) => {
    onChange(next);
    if (!isComplete(next, def)) {
      handingOver.current = from;
      onOpenPart("value");
    } else {
      onOpenPart(null);
    }
  };

  const part = (name: ChipPart, aria: string, content: ReactNode, menu: ReactNode, extra?: string) => (
    <MenuRoot
      open={openPart === name}
      onOpenChange={(open) => {
        if (open) handingOver.current = null;
        onOpenPart(open ? name : null);
      }}
      onOpenChangeComplete={(open) => {
        if (open) return;
        if (handingOver.current === name) handingOver.current = null;
        onMenuClosed?.();
      }}
    >
      <MenuTrigger
        data-slot="filter-bar-chip-part"
        data-part={name}
        data-chip-index={index}
        aria-label={aria}
        tabIndex={tabIndex}
        onFocus={onPartFocus}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            onOpenPart(name);
            return;
          }
          onPartKeyDown(event, name);
        }}
        className={cn(partClass, name === "field" && firstPart, extra, classNames.chipPart)}
      >
        {content}
      </MenuTrigger>
      <MenuContent label={aria} finalFocus={finalFocus(name)} className={name === "value" && field.type === "date" ? "w-auto" : undefined}>
        {menu}
      </MenuContent>
    </MenuRoot>
  );

  return (
    <div
      role="group"
      aria-label={label}
      data-slot="filter-bar-chip"
      className={cn(
        "group/chip relative inline-flex h-(--fb-h) shrink-0 items-stretch rounded-(--fb-radius-inner) bg-(--fb-fill) text-(length:--fb-text) leading-5",
        // The chip's own text colours stand in for the bar's inside it, so its text,
        // icons, × and the hover and open fills mixed from the ink all follow them.
        "[--fb-ink:var(--fb-chip-ink)] [--fb-muted:var(--fb-chip-muted)]",
        // Phones: never wider than the bar. The value gives up room first (see below).
        "max-sm:min-w-0 max-sm:shrink",
        "shadow-(--fb-chip-shadow)",
        // The whole chip presses, whichever part you hold.
        "transition-[scale] duration-150 ease-[cubic-bezier(.23,1,.32,1)] has-[[data-slot=filter-bar-chip-part]:active,[data-slot=filter-bar-chip-remove]:active]:scale-(--fb-press)",
        classNames.chip,
      )}
    >
      {part(
        "field",
        messages.editField(label),
        <>
          {field.icon ? <span className="flex size-3.5 items-center justify-center text-(--fb-muted) [&_svg]:size-3.5">{field.icon}</span> : null}
          {/* Phones: a long field name shortens with "…" at 40% of the screen, so the value and × stay on it. */}
          <span className="font-[450] text-[color-mix(in_srgb,var(--fb-ink)_80%,transparent)] max-sm:max-w-[40vw] max-sm:truncate">
            {field.label}
          </span>
        </>,
        <FieldMenu
          current={field.id}
          onSelect={(next) => {
            if (next.id === field.id) return onOpenPart(null);
            handOver(changeField(filter, asField(next), def), "field");
          }}
        />,
      )}
      <Divider className={classNames.chipDivider} />
      {part(
        "op",
        messages.editOperator(label),
        <span className={mutedText}>{description.op}</span>,
        <OperatorMenu
          filter={filter}
          field={field}
          index={index}
          onSelect={(op: OperatorId) => {
            const relative = ["today", "this_week", "this_month"].includes(filter.op);
            if (op === filter.op || (relative && op === "is")) return onOpenPart(null);
            handOver(fitOption(changeOperator(filter, op, def), field), "op");
          }}
        />,
      )}
      {valueless ? null : (
        <>
          <Divider className={classNames.chipDivider} />
          {part(
            "value",
            messages.editValue(label),
            <ValueContent field={field} filter={filter} text={description.value} labels={description.labels} empty={messages.emptyValue} />,
            <ValueMenu filter={filter} field={field} index={index} onChange={onChange} onDone={() => onOpenPart(null)} />,
            // Phones: the value shortens with "…" when the whole chip can't fit the bar.
            "max-w-[18rem] max-sm:min-w-0",
          )}
        </>
      )}
      <Divider className={classNames.chipDivider} />
      <button
        type="button"
        data-slot="filter-bar-chip-remove"
        data-part="remove"
        data-chip-index={index}
        aria-label={messages.remove(label)}
        tabIndex={tabIndex}
        onFocus={onPartFocus}
        onKeyDown={(event) => onPartKeyDown(event, "remove")}
        onClick={onRemove}
        className={cn(partClass, lastPart, "px-1.5 text-(--fb-muted) hover:text-(--fb-ink) pointer-coarse:px-2.5", classNames.chipRemove)}
      >
        <X aria-hidden className="size-3.5" />
      </button>
    </div>
  );
}

function ValueContent({
  field,
  filter,
  text,
  labels,
  empty,
}: {
  field: FilterBarField;
  filter: Filter;
  text: string | null;
  labels?: string[];
  empty: string;
}) {
  const { portalContainer } = useFilterBarContext();
  const textRef = useRef<HTMLSpanElement>(null);
  // Several options that don't fit show as the first one and how many more
  // ("Anna Kovalenko +3"), so the count is never what gets cut off. Holds the
  // text that was too long; the bar growing wider tries it again.
  const [tooLong, setTooLong] = useState<string | null>(null);
  const [barWidth, setBarWidth] = useState(0);
  const many = labels && labels.length > 1 ? labels : null;
  const short = many !== null && text !== null && tooLong === text;
  useLayoutEffect(() => {
    const el = textRef.current;
    if (!many || short || !el) return;
    if (el.scrollWidth > el.clientWidth + 1) setTooLong(text);
    // The filter covers the other parts: a longer condition leaves less room.
  }, [many, short, text, filter, barWidth]);
  useEffect(() => {
    const root = portalContainer.current;
    if (!root) return;
    let width = 0;
    const observer = new ResizeObserver(() => {
      const next = root.clientWidth;
      if (Math.abs(next - width) <= 1) return;
      if (width && next > width) setTooLong(null);
      width = next;
      setBarWidth(next);
    });
    observer.observe(root);
    return () => observer.disconnect();
  }, [portalContainer]);

  if (text === null) return <span className={mutedText}>{empty}</span>;
  const icons =
    field.type === "option" && Array.isArray(filter.value)
      ? (filter.value as string[])
          .map((value) => field.options?.find((option) => option.value === value)?.icon)
          .filter(Boolean)
          .slice(0, 3)
      : [];
  return (
    <>
      {icons.length ? <IconStack icons={icons} /> : null}
      {short ? (
        <span className="flex min-w-0 font-[450] text-(--fb-ink)">
          <span className="truncate">{many[0]}</span>
          <span className="shrink-0 whitespace-pre"> +{many.length - 1}</span>
        </span>
      ) : (
        <span ref={textRef} className="truncate font-[450] text-(--fb-ink)">
          {text}
        </span>
      )}
    </>
  );
}

/**
 * Option icons side by side. Avatars overlap a little with a thin ring; small
 * marks (status dots, 10px or less) sit apart, so none hides another.
 */
export function IconStack({ icons, ringClass = "ring-[var(--fb-part-fill,var(--fb-icon-ring))]" }: { icons: ReactNode[]; ringClass?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const first = ref.current?.firstElementChild as HTMLElement | null | undefined;
    if (ref.current && first) ref.current.toggleAttribute("data-small", first.offsetWidth <= 10);
  });
  return (
    <span ref={ref} className="group/icons flex shrink-0 items-center -space-x-0.5 data-small:space-x-0.5">
      {icons.map((icon, i) => (
        <span
          key={i}
          className={cn(
            "flex items-center rounded-full ring-1 transition-[box-shadow] duration-150 ease-[cubic-bezier(.23,1,.32,1)] group-data-small/icons:ring-0",
            ringClass,
          )}
        >
          {icon}
        </span>
      ))}
    </span>
  );
}

function ValueMenu(props: {
  filter: Filter;
  field: FilterBarField;
  index: number;
  onChange: (filter: Filter) => void;
  onDone: () => void;
}) {
  switch (props.field.type) {
    case "option":
      return <OptionMenu {...props} />;
    case "number":
      return <NumberMenu {...props} />;
    case "text":
      return <TextMenu {...props} />;
    case "date":
      return <DateMenu {...props} />;
  }
}
