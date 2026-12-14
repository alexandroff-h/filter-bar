"use client";

import { operatorLabel } from "../core/format";
import { changeOperator, normalizeFilter, operatorsFor, RELATIVE_DAY_OPERATORS } from "../core/operators";
import type { Filter, OperatorId } from "../core/types";
import { asField, useFilterBarContext, type FilterBarField } from "../context";
import { SelectList } from "../menu";

/**
 * Pick a condition. Each one shows the count it would give with the chip's
 * current value, when that value still fits.
 */
export function OperatorMenu({
  filter,
  field,
  index,
  onSelect,
}: {
  filter: Filter;
  field: FilterBarField;
  index: number;
  onSelect: (op: OperatorId) => void;
}) {
  const { messages, counterFor, format } = useFilterBarContext();
  const counter = counterFor(index);
  const def = asField(field);
  // "today", "this week" and "this month" live inside "is".
  const relative = (RELATIVE_DAY_OPERATORS as readonly string[]).includes(filter.op);
  const ops = operatorsFor(def).filter((op) => !(RELATIVE_DAY_OPERATORS as readonly string[]).includes(op.id));

  return (
    <SelectList
      label={messages.searchOperators}
      items={ops.map((op) => {
        const next = op.id === filter.op || (relative && op.id === "is") ? filter : changeOperator(filter, op.id, def);
        const complete = normalizeFilter(next, def);
        return {
          key: op.id,
          label: operatorLabel(field, op.id, format),
          selected: op.id === filter.op || (relative && op.id === "is"),
          count: complete && counter ? counter.count(complete) : undefined,
        };
      })}
      onSelect={(i) => onSelect(ops[i].id)}
    />
  );
}
