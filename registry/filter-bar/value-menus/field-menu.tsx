"use client";

import { useState } from "react";
import { matchFields } from "../core/parse";
import { asField, useFilterBarContext, type FilterBarField } from "../context";
import { SelectList } from "../menu";

/** Pick a field. Used by "Add filter" and by a chip's field part. */
export function FieldMenu({ current, onSelect }: { current?: string; onSelect: (field: FilterBarField) => void }) {
  const { fields, messages } = useFilterBarContext();
  const [query, setQuery] = useState("");
  const shown = matchFields(query, fields.map(asField)).map((field) => fields.find((f) => f.id === field.id)!);

  return (
    <SelectList
      label={messages.searchFields}
      search={{ value: query, onValueChange: setQuery, placeholder: messages.searchFields }}
      items={shown.map((field) => ({
        key: field.id,
        label: field.label,
        icon: field.icon,
        selected: field.id === current,
      }))}
      onSelect={(index) => onSelect(shown[index])}
    />
  );
}
