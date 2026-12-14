"use client";

// Number and text values: typed into a field, applied live while valid.
// Enter closes the menu. Invalid text never reaches the chip.

import { useId, useState, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";
import { compactNumber } from "../core/format";
import { parseNumberText } from "../core/parse";
import type { Filter } from "../core/types";
import { useFilterBarContext, type FilterBarField } from "../context";

type InputMenuProps = {
  filter: Filter;
  field: FilterBarField;
  index: number;
  onChange: (filter: Filter) => void;
  onDone: () => void;
};

export const fieldClass = cn(
  "h-(--fb-item-h) w-full min-w-0 rounded-(--fb-radius-inner) bg-(--fb-ink)/[0.05] px-2 text-(length:--fb-text) font-[450] text-(--fb-ink) outline-none pointer-coarse:text-[length:max(16px,var(--fb-text))]",
  "placeholder:text-(--fb-muted) focus-visible:bg-(--fb-highlight) focus-visible:shadow-[0_0_0_2px_var(--fb-ring)]",
  "aria-invalid:shadow-[0_0_0_1px_var(--fb-danger)]",
);

/** The live result line under a value field: "18 matches" or what's wrong. */
export function ResultLine({ id, count, error }: { id: string; count?: number; error?: string }) {
  const { messages, showCounts, classNames } = useFilterBarContext();
  const text = error ?? (showCounts && count !== undefined ? messages.count(count) : null);
  return (
    <p
      id={id}
      aria-live="polite"
      data-slot="filter-bar-result"
      className={cn("min-h-5 px-1 pt-1.5 text-(--fb-muted) tabular-nums", error && "text-(--fb-danger)", classNames.result)}
    >
      {text}
    </p>
  );
}

export function NumberMenu({ filter, field, index, onChange, onDone }: InputMenuProps) {
  const { messages, counterFor, classNames } = useFilterBarContext();
  const resultId = useId();
  const between = filter.op === "between";
  const [texts, setTexts] = useState<string[]>(() => {
    const v = filter.value;
    if (between) return Array.isArray(v) ? (v as number[]).map(compactNumber) : ["", ""];
    return [typeof v === "number" ? compactNumber(v) : ""];
  });

  const numbers = texts.map(parseNumberText);
  const valid = numbers.every((n) => n !== null);
  const typedBad = texts.some((text, i) => text.trim() !== "" && numbers[i] === null);
  const candidate: Filter | null = valid
    ? { ...filter, value: between ? ([numbers[0], numbers[1]] as [number, number]) : (numbers[0] as number) }
    : null;
  const count = candidate ? counterFor(index)?.count(candidate) : undefined;

  const update = (i: number, text: string) => {
    const next = texts.map((t, j) => (j === i ? text : t));
    setTexts(next);
    const parsed = next.map(parseNumberText);
    if (parsed.every((n) => n !== null)) {
      onChange({ ...filter, value: between ? ([parsed[0], parsed[1]] as [number, number]) : (parsed[0] as number) });
    }
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Enter") {
      event.preventDefault();
      if (valid) onDone();
    }
  };

  const labels = between ? [messages.minPlaceholder, messages.maxPlaceholder] : [field.label];
  return (
    <div className="p-1">
      <div className="flex items-center gap-1.5">
        {texts.map((text, i) => (
          <input
            key={i}
            value={text}
            inputMode="decimal"
            autoComplete="off"
            aria-label={labels[i]}
            aria-describedby={resultId}
            aria-invalid={text.trim() !== "" && numbers[i] === null}
            placeholder={between ? labels[i] : messages.numberPlaceholder}
            onChange={(event) => update(i, event.target.value)}
            onKeyDown={onKeyDown}
            data-slot="filter-bar-value-input"
            className={cn(fieldClass, "tabular-nums", classNames.valueInput)}
          />
        ))}
      </div>
      <ResultLine id={resultId} count={count} error={typedBad ? messages.invalidNumber : undefined} />
    </div>
  );
}

export function TextMenu({ filter, field, index, onChange, onDone }: InputMenuProps) {
  const { messages, counterFor, classNames } = useFilterBarContext();
  const resultId = useId();
  const [text, setText] = useState(typeof filter.value === "string" ? filter.value : "");
  const candidate = text.trim() ? { ...filter, value: text.trim() } : null;
  const count = candidate ? counterFor(index)?.count(candidate) : undefined;

  return (
    <div className="p-1">
      <input
        value={text}
        autoComplete="off"
        spellCheck={false}
        aria-label={field.label}
        aria-describedby={resultId}
        placeholder={messages.textPlaceholder}
        onChange={(event) => {
          setText(event.target.value);
          if (event.target.value.trim()) onChange({ ...filter, value: event.target.value.trim() });
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            if (text.trim()) onDone();
          }
        }}
        data-slot="filter-bar-value-input"
        className={cn(fieldClass, classNames.valueInput)}
      />
      <ResultLine id={resultId} count={count} />
    </div>
  );
}
