"use client";

import { useState } from "react";
import { fitOptionOperator, operatorsFor } from "../core/operators";
import { matchOptions } from "../core/parse";
import type { Filter, OperatorId } from "../core/types";
import { asField, useFilterBarContext, type FilterBarField } from "../context";
import { SelectList } from "../menu";

const offers = (field: FilterBarField, op: OperatorId) => operatorsFor(asField(field)).some((def) => def.id === op);

/**
 * Option filters read best with the operator matching the count (one value
 * "is", several "is any of"). Only switches to operators the field offers:
 * "is" with several values already matches any of them.
 */
export function fitOption(filter: Filter, field: FilterBarField): Filter {
  if (field.type !== "option") return filter;
  const fitted = fitOptionOperator(filter);
  return offers(field, fitted.op) ? fitted : filter;
}

/**
 * Tick options. The chip updates as you go and the menu stays open.
 * "is" / "is any of": each count is what that option alone gives, with the
 * other filters. "is not" / "is none of": each count is what ticking or
 * unticking that option would leave, so it always matches the table.
 */
export function OptionMenu({
  filter,
  field,
  index,
  onChange,
}: {
  filter: Filter;
  field: FilterBarField;
  index: number;
  onChange: (filter: Filter) => void;
}) {
  const { messages, counterFor } = useFilterBarContext();
  const counter = counterFor(index);
  const [query, setQuery] = useState("");
  const chosen = Array.isArray(filter.value) ? (filter.value as string[]) : [];
  const negative = filter.op === "is_not" || filter.op === "none_of";
  // Ask with an operator the field offers, or the counter ignores the filter.
  const positiveOp: OperatorId = offers(field, "is") ? "is" : offers(field, "any_of") ? "any_of" : filter.op;
  // No search: the field's own order, so rows don't move under the pointer.
  const shown = matchOptions(query, field).map((m) => m.option);

  const toggled = (value: string): Filter => {
    const next = chosen.includes(value) ? chosen.filter((v) => v !== value) : [...chosen, value];
    return fitOption({ ...filter, value: next.length ? next : null }, field);
  };

  const countFor = (value: string) => {
    if (!counter) return undefined;
    if (negative) return counter.count(toggled(value));
    return counter.count({ field: field.id, op: positiveOp, value: [value] });
  };

  return (
    <SelectList
      label={field.label}
      multiselectable
      search={{ value: query, onValueChange: setQuery, placeholder: messages.searchOptions }}
      items={shown.map((option) => {
        const n = countFor(option.value);
        const full = field.options?.find((o) => o.value === option.value);
        return {
          key: option.value,
          label: option.label,
          icon: full?.icon,
          checkbox: true,
          selected: chosen.includes(option.value),
          count: n,
          dimmed: n === 0,
        };
      })}
      onSelect={(i) => onChange(toggled(shown[i].value))}
    />
  );
}
