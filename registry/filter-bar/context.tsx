"use client";

import { createContext, useContext, type ReactNode, type RefObject } from "react";
import type { Counter } from "./core/counts";
import type { FormatOptions } from "./core/format";
import type { FieldDef, MatchContext, OptionDef } from "./core/types";
import type { FilterBarMessages } from "./messages";
import type { FilterBarMotion } from "./motion";

/** An option as the React bar sees it: the core option plus an icon. */
export type FilterBarOption = Omit<OptionDef, "icon"> & { icon?: ReactNode };

/** A field as the React bar sees it: the core field plus icons. */
export type FilterBarField<TRow = unknown> = Omit<FieldDef<TRow>, "icon" | "options"> & {
  icon?: ReactNode;
  options?: FilterBarOption[];
};

/**
 * Class names for every part, merged after the defaults. Each part also has
 * a `data-slot` attribute ("filter-bar-chip", …) for CSS that needs it.
 * Below Tailwind's `sm`, the `chips` box draws nothing (`display: contents`):
 * the chips and the input lay out in `bar`, so style spacing there.
 */
export type FilterBarClassNames = Partial<
  Record<
    | "root"
    | "presets"
    | "preset"
    | "bar"
    | "addButton"
    | "chips"
    | "chip"
    | "chipPart"
    | "chipRemove"
    | "chipDivider"
    | "more"
    | "input"
    | "trailing"
    | "clearButton"
    | "undo"
    | "undoButton"
    | "suggestions"
    | "suggestion"
    | "hint"
    | "menu"
    | "menuSearch"
    | "menuList"
    | "menuItem"
    | "menuSeparator"
    | "menuEmpty"
    | "checkbox"
    | "valueInput"
    | "result"
    | "count",
    string
  >
>;

export type FilterBarContextValue = {
  fields: readonly FilterBarField[];
  byId: Map<string, FilterBarField>;
  messages: FilterBarMessages;
  motion: FilterBarMotion;
  classNames: FilterBarClassNames;
  format: FormatOptions;
  match: MatchContext;
  showCounts: boolean;
  /** Counts with every applied filter, or with one left out (while editing it). */
  counterFor: (exclude?: number) => Counter | undefined;
  /** Menus render here (inside the bar), so they inherit its theme variables. */
  portalContainer: RefObject<HTMLElement | null>;
  /** The bar's text input, where focus goes when a chip goes away. */
  inputRef: RefObject<HTMLInputElement | null>;
  /** The last thing the user did was on the keyboard: menus open and close at once. */
  instant: boolean;
  /** The last thing the user did was on the keyboard, whatever the motion settings. Menus opened this way ring their highlighted row. */
  keyboard: boolean;
};

const FilterBarContext = createContext<FilterBarContextValue | null>(null);

export const FilterBarProvider = FilterBarContext.Provider;

export function useFilterBarContext(): FilterBarContextValue {
  const value = useContext(FilterBarContext);
  if (!value) throw new Error("Filter bar parts must render inside <FilterBar>.");
  return value;
}

/** Core functions take plain FieldDefs; React fields only add icons. */
export function asField(field: FilterBarField): FieldDef {
  return field as FieldDef;
}
