"use client";

import { ChevronRight, CornerDownLeft } from "lucide-react";
import { useEffect, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { describeFilter, operatorLabel } from "./core/format";
import type { Suggestion } from "./core/suggest";
import { asField, useFilterBarContext, type FilterBarField } from "./context";
import { Count } from "./menu";
import { popupSurfaceClass } from "./theme";

type SuggestionsProps = {
  id: string;
  optionId: (index: number) => string;
  items: Suggestion[];
  active: number;
  onActivate: (index: number) => void;
  onSelect: (index: number) => void;
  /** A hint instead of (or under) the list: a parse error or what to type. */
  hint?: { id: string; text: string; tone: "info" | "error" } | null;
  style?: CSSProperties;
};

/**
 * The list under the input. It opens and moves without animation: it
 * follows every keystroke, and motion there would only feel slow.
 */
export function Suggestions({ id, optionId, items, active, onActivate, onSelect, hint, style }: SuggestionsProps) {
  const { messages, classNames } = useFilterBarContext();

  useEffect(() => {
    if (active >= 0) document.getElementById(optionId(active))?.scrollIntoView({ block: "nearest" });
  }, [active, optionId]);

  return (
    <div
      data-slot="filter-bar-suggestions"
      style={style}
      // Clicks inside keep focus in the input.
      onPointerDown={(event) => event.preventDefault()}
      className={cn(
        "absolute top-full z-40 mt-1.5 flex w-[22rem] max-w-full flex-col rounded-(--fb-radius) bg-(--fb-surface) p-1 text-(length:--fb-text) leading-5 text-(--fb-ink)",
        "shadow-(--fb-shadow-popup)",
        popupSurfaceClass,
        "max-sm:inset-x-0 max-sm:w-auto",
        classNames.suggestions,
      )}
    >
      {items.length > 0 ? (
        <div id={id} role="listbox" aria-label={messages.suggestions} className="flex max-h-80 scroll-py-1 flex-col gap-px overflow-y-auto overscroll-contain">
          {items.map((item, index) => (
            <Row
              key={item.key}
              id={optionId(index)}
              item={item}
              active={index === active}
              onPointerMove={() => {
                if (index !== active) onActivate(index);
              }}
              onClick={() => onSelect(index)}
            />
          ))}
        </div>
      ) : null}
      {hint ? (
        <p
          id={hint.id}
          data-slot="filter-bar-hint"
          className={cn(
            "flex min-h-(--fb-item-h) items-center gap-2 px-2 py-1.5 text-(--fb-muted)",
            hint.tone === "error" && "text-(--fb-danger)",
            items.length > 0 && "mt-1 border-t-(length:--fb-divider-w) border-(--fb-divider) pt-2",
            classNames.hint,
          )}
        >
          {hint.text}
        </p>
      ) : null}
    </div>
  );
}

function Row({
  id,
  item,
  active,
  onPointerMove,
  onClick,
}: {
  id: string;
  item: Suggestion;
  active: boolean;
  onPointerMove: () => void;
  onClick: () => void;
}) {
  const { byId, format, messages, classNames } = useFilterBarContext();
  const field = byId.get(item.field.id) as FilterBarField;
  const dimmed = item.kind === "filter" && item.count === 0;

  let icon: ReactNode = field.icon;
  let content: ReactNode;
  let trailing: ReactNode = null;

  if (item.kind === "field") {
    content = <span className="text-(--fb-ink)">{field.label}</span>;
    trailing = (
      <span className="ml-auto flex items-center gap-1 pl-3 text-(--fb-muted)">
        {messages.fieldHint}
        <ChevronRight aria-hidden className="size-3.5" />
      </span>
    );
  } else if (item.kind === "operator") {
    content = (
      <>
        <span className="text-(--fb-muted)">{field.label}</span> <span className="text-(--fb-ink)">{operatorLabel(field, item.op, format)}</span>
      </>
    );
    trailing = <ChevronRight aria-hidden className="ml-auto size-3.5 text-(--fb-muted)" />;
  } else {
    const description = describeFilter(item.filter, asField(field), format);
    const values = Array.isArray(item.filter.value) ? (item.filter.value as string[]) : [];
    const optionIcon = values.length === 1 ? field.options?.find((o) => o.value === values[0])?.icon : undefined;
    if (optionIcon) icon = optionIcon;
    content = (
      <>
        <span className="text-(--fb-muted)">
          {description.field} {description.op}
        </span>
        {description.value !== null ? <span className="text-(--fb-ink) in-data-dimmed:text-(--fb-muted)"> {description.value}</span> : null}
      </>
    );
    trailing = (
      <>
        {active ? <CornerDownLeft aria-hidden className="ml-auto size-3.5 shrink-0 text-(--fb-muted)" /> : null}
        <Count n={item.count} className={active ? "ml-0 pl-2" : undefined} />
      </>
    );
  }

  return (
    <div
      id={id}
      role="option"
      aria-selected={active}
      data-slot="filter-bar-suggestion"
      data-kind={item.kind}
      data-active={active || undefined}
      data-dimmed={dimmed || undefined}
      onPointerMove={onPointerMove}
      onClick={onClick}
      className={cn(
        "flex h-(--fb-item-h) shrink-0 cursor-default items-center gap-2 rounded-(--fb-radius-inner) px-2 font-[450] select-none pointer-coarse:h-11",
        // Zero-result rows stay readable: muted text, not faded.
        "data-active:bg-(--fb-highlight) data-dimmed:text-(--fb-muted)",
        classNames.suggestion,
      )}
    >
      {icon ? <span className="flex size-4 shrink-0 items-center justify-center text-(--fb-muted) [&_svg]:size-3.5">{icon}</span> : null}
      <span className="min-w-0 truncate">{content}</span>
      {trailing}
    </div>
  );
}
