"use client";

// The presets editor: rename inline, move up or down, delete, and "Save
// current filters as a preset". Every edit goes through the store's
// update(), so the demo's presets (buttons or tabs) change as you type.
// Focus never drops to the page: after a move it stays on the moved row,
// after a delete it goes to the next row (or the one before, or the field),
// and after a save to the new preset's name, ready to rename it (the save
// field and button are disabled then: those filters are saved).

import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState, type FormEvent, type RefObject } from "react";
import { addPreset, checkSave, filterLabel, movePreset, removePreset, renamePreset, savableFilters, suggestLabel } from "../config/preset-editor";
import { MAX_PRESET_LABEL, MAX_PRESETS } from "../config/options";
import { update, useDemoConfig } from "../config/store";
import { useCurrentFilters } from "../config/current-filters";
import type { PresetItem } from "../config/types";
import { cn } from "@/lib/utils";
import { FIELD, IconButton, SecondaryButton } from "./controls";

type PendingFocus = { id: string; part: "name" | "up" | "down" | "delete" } | { id: null; part: "save" };

export function PresetsEditor({ announce }: { announce: (message: string) => void }) {
  const config = useDemoConfig();
  const items = config.presets.items;
  const rows = useRef(new Map<string, HTMLLIElement>());
  const saveField = useRef<HTMLInputElement>(null);
  const empty = useRef<HTMLParagraphElement>(null);
  const pending = useRef<PendingFocus | null>(null);

  const setItems = (next: readonly PresetItem[]) => {
    if (next !== items) update({ presets: { items: [...next] } });
  };

  // Focus lands where the keyboard expects it once the list has re-rendered.
  useLayoutEffect(() => {
    const next = pending.current;
    if (!next) return;
    pending.current = null;
    // The last one went: the field, or the empty note while there's nothing to save.
    if (next.id === null) return saveField.current && !saveField.current.disabled ? saveField.current.focus() : empty.current?.focus();
    const row = rows.current.get(next.id);
    if (next.part === "name") return row?.querySelector<HTMLInputElement>('[data-part="name"]')?.focus();
    const wanted = row?.querySelector<HTMLButtonElement>(`[data-part="${next.part}"]`);
    // Moved to an end: its arrow that way is disabled now, so the other one takes focus.
    const target = wanted && !wanted.disabled ? wanted : row?.querySelector<HTMLButtonElement>('[data-part="up"]:enabled, [data-part="down"]:enabled');
    target?.focus();
  }, [items]);

  const move = (item: PresetItem, by: -1 | 1) => {
    pending.current = { id: item.id, part: by < 0 ? "up" : "down" };
    setItems(movePreset(items, item.id, by));
    announce(`Moved “${item.label}” ${by < 0 ? "up" : "down"}`);
  };

  const remove = (item: PresetItem, index: number) => {
    const next = items[index + 1] ?? items[index - 1];
    pending.current = next ? { id: next.id, part: "delete" } : { id: null, part: "save" };
    setItems(removePreset(items, item.id));
    announce(`Deleted “${item.label}”`);
  };

  return (
    <div className="flex flex-col gap-3 pt-1 pb-1">
      {items.length > 0 ? (
        <ul aria-label="Presets" className="m-0 flex list-none flex-col gap-1 p-0">
          {items.map((item, index) => (
            <li
              key={item.id}
              ref={(el) => {
                if (el) rows.current.set(item.id, el);
                else rows.current.delete(item.id);
              }}
              className="flex items-center gap-0.5"
            >
              <LabelField item={item} position={index + 1} onRename={(label) => setItems(renamePreset(items, item.id, label))} />
              <IconButton label={`Move “${item.label}” up`} data-part="up" disabled={index === 0} onClick={() => move(item, -1)} className="ml-1">
                <ArrowUp aria-hidden />
              </IconButton>
              <IconButton label={`Move “${item.label}” down`} data-part="down" disabled={index === items.length - 1} onClick={() => move(item, 1)}>
                <ArrowDown aria-hidden />
              </IconButton>
              <IconButton label={`Delete “${item.label}”`} data-part="delete" onClick={() => remove(item, index)}>
                <Trash2 aria-hidden />
              </IconButton>
            </li>
          ))}
        </ul>
      ) : (
        <p ref={empty} tabIndex={-1} className="m-0 text-[13px] leading-5 text-site-muted outline-none pointer-coarse:text-[15px]">No presets. Add filters in the demo, then save them here.</p>
      )}
      <SaveForm
        items={items}
        fieldRef={saveField}
        announce={announce}
        onSave={(next) => {
          pending.current = { id: next[next.length - 1].id, part: "name" };
          setItems(next);
        }}
      />
    </div>
  );
}

/**
 * A preset's label, edited in place. Every keystroke that leaves a usable
 * label renames the preset at once; an empty field goes back to the last
 * label when you leave it, and Escape undoes what you typed.
 */
function LabelField({ item, position, onRename }: { item: PresetItem; position: number; onRename: (label: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const before = useRef(item.label);
  return (
    <input
      type="text"
      data-part="name"
      aria-label={`Preset ${position} name`}
      value={draft ?? item.label}
      maxLength={MAX_PRESET_LABEL}
      autoComplete="off"
      spellCheck={false}
      onFocus={() => (before.current = item.label)}
      onChange={(event) => {
        setDraft(event.target.value);
        onRename(event.target.value);
      }}
      onBlur={() => setDraft(null)}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape" && (draft ?? item.label) !== before.current) {
          // Undo the typing; a second Escape closes the panel.
          event.preventDefault();
          event.stopPropagation();
          onRename(before.current);
          setDraft(null);
        }
      }}
      className={cn(FIELD, "flex-1")}
    />
  );
}

const REASONS = {
  "no-filters": "Add a filter in the demo first.",
  full: `That’s the most: ${MAX_PRESETS} presets. Delete one to save another.`,
} as const;

/** "Save current filters as a preset": a name (or the suggested one) and Save. */
function SaveForm({
  items,
  fieldRef,
  announce,
  onSave,
}: {
  items: readonly PresetItem[];
  fieldRef: RefObject<HTMLInputElement | null>;
  announce: (message: string) => void;
  /** Takes the new list, with the saved preset last. */
  onSave: (next: readonly PresetItem[]) => void;
}) {
  const config = useDemoConfig();
  const filters = useCurrentFilters();
  const [name, setName] = useState("");
  const id = useId();
  const check = checkSave(items, filters);
  const suggested = suggestLabel(filters, config.wording);
  const status = check.ok
    ? savableFilters(filters)
        .map((filter) => filterLabel(filter, config.wording))
        .join(" · ")
    : check.reason === "duplicate"
      ? `Already saved as “${check.match.label}”.`
      : REASONS[check.reason];

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const next = addPreset(items, name, filters, config.wording);
    if (next === items) return;
    onSave(next);
    announce(`Saved “${next[next.length - 1].label}”`);
    setName("");
  };

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-1.5">
      <label htmlFor={`${id}-name`} className="text-[13px] leading-5 text-site-ink pointer-coarse:text-[15px]">
        Save current filters as a preset
      </label>
      <div className="flex items-center gap-2">
        <input
          ref={fieldRef}
          id={`${id}-name`}
          type="text"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={check.ok ? suggested : "Name"}
          maxLength={MAX_PRESET_LABEL}
          autoComplete="off"
          spellCheck={false}
          disabled={!check.ok}
          aria-describedby={`${id}-status`}
          className={cn(FIELD, "flex-1")}
        />
        <SecondaryButton type="submit" disabled={!check.ok}>
          Save
        </SecondaryButton>
      </div>
      <p id={`${id}-status`} className="m-0 line-clamp-2 text-[12px] leading-4 text-site-muted pointer-coarse:text-[15px] pointer-coarse:leading-[22px]">
        {status}
      </p>
    </form>
  );
}
