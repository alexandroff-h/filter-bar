// Every word the bar shows or announces. Pass `messages` to replace any of
// them (translations, your product's voice). Unset keys keep these defaults.

import type { ParseError } from "./core/parse";
import type { ValueExpectation } from "./core/suggest";

export type FilterBarMessages = {
  placeholder: string;
  /** Placeholder once there are chips. Only phones show it, where the input has a line of its own. */
  placeholderMore: string;
  /** Accessible name of the bar's group and input. */
  label: string;
  addFilter: string;
  clearAll: string;
  /** "+2 more" button that shows hidden chips. */
  more: (hidden: number) => string;
  undo: string;
  /** The shortcut shown on the Undo button: "⌘Z" on Apple devices, "Ctrl Z" elsewhere. */
  undoKeys: (apple: boolean) => string;
  /** The same shortcut in words, for announcements. */
  undoKeysSpoken: (apple: boolean) => string;
  /** Short line shown for a few seconds after a removal. */
  removed: (label: string) => string;
  removedMany: (count: number) => string;
  /** Accessible name of the preset row. */
  presets: string;
  /** Short line shown with Undo after a preset replaced the filters. */
  presetApplied: (preset: string) => string;

  /** Screen-reader announcements. */
  added: (label: string) => string;
  /** Announced when a new filter's menu closes before it got a value. */
  notAdded: string;
  /** `shortcut` is `undoKeysSpoken` for this device. */
  removedAnnouncement: (label: string, shortcut: string) => string;
  restored: string;
  duplicate: (label: string) => string;
  presetAnnouncement: (preset: string, shortcut: string) => string;
  /** Announced when Undo brings back the filters from before a preset. */
  presetUndone: string;

  /** Count for screen readers, e.g. "18 deals". Shown visually as the number. */
  count: (n: number) => string;

  editField: (label: string) => string;
  editOperator: (label: string) => string;
  editValue: (label: string) => string;
  remove: (label: string) => string;
  /** Chip value while it has none yet. */
  emptyValue: string;

  suggestions: string;
  fieldHint: string;
  searchFields: string;
  searchOptions: string;
  searchOperators: string;
  noMatches: string;

  /** Value menus. */
  numberPlaceholder: string;
  minPlaceholder: string;
  maxPlaceholder: string;
  textPlaceholder: string;
  daysPlaceholder: string;
  today: string;
  thisWeek: string;
  thisMonth: string;
  daysOption: (n: number) => string;
  daysAgoOption: (n: number) => string;
  pickDate: string;
  pickRange: string;
  invalidNumber: string;
  invalidDays: string;

  /** Inline hints under the input. */
  error: (error: ParseError) => string;
  expect: (kind: ValueExpectation, field: string) => string;
  /** `example` is the first field's label, for a hint about what to type. */
  nothingToAdd: (text: string, example: string) => string;
};

const lower = (text?: string) => (text ?? "").toLowerCase();

export const defaultMessages: FilterBarMessages = {
  placeholder: "Filter…",
  placeholderMore: "Add filter…",
  label: "Filters",
  addFilter: "Add filter",
  clearAll: "Clear",
  more: (hidden) => `+${hidden} more`,
  undo: "Undo",
  undoKeys: (apple) => (apple ? "⌘Z" : "Ctrl Z"),
  undoKeysSpoken: (apple) => (apple ? "Command Z" : "Control Z"),
  removed: (label) => `Removed ${label}`,
  removedMany: (count) => `Removed ${count} filters`,
  presets: "Presets",
  presetApplied: (preset) => `Applied ${preset}`,

  added: (label) => `Filter added: ${label}`,
  notAdded: "Filter not added",
  removedAnnouncement: (label, shortcut) => `Filter removed: ${label}. Press ${shortcut} to undo.`,
  restored: "Filter restored",
  duplicate: (label) => `Already filtering by ${label}`,
  presetAnnouncement: (preset, shortcut) => `Preset applied: ${preset}. Press ${shortcut} to undo.`,
  presetUndone: "Previous filters restored",

  count: (n) => (n === 1 ? "1 match" : `${n} matches`),

  editField: (label) => `${label}, change field`,
  editOperator: (label) => `${label}, change condition`,
  editValue: (label) => `${label}, edit`,
  remove: (label) => `Remove filter ${label}`,
  emptyValue: "…",

  suggestions: "Suggestions",
  fieldHint: "Field",
  searchFields: "Filter by…",
  searchOptions: "Search…",
  searchOperators: "Condition…",
  noMatches: "No matches",

  numberPlaceholder: "Number, like 50k",
  minPlaceholder: "Min",
  maxPlaceholder: "Max",
  textPlaceholder: "Type text…",
  daysPlaceholder: "Days",
  today: "Today",
  thisWeek: "This week",
  thisMonth: "This month",
  daysOption: (n) => (n === 1 ? "1 day" : `${n} days`),
  daysAgoOption: (n) => (n === 1 ? "1 day ago" : `${n} days ago`),
  pickDate: "Pick a date",
  pickRange: "Pick a range",
  invalidNumber: "Type a number, like 50k or 1.5m",
  invalidDays: "Type a number of days, like 14",

  error: (error) => {
    switch (error.reason) {
      case "unknown-field":
        return `No field called “${error.query}”`;
      case "bad-operator":
        return `${error.field} can be: ${error.operators?.join(", ")}`;
      case "unknown-option":
        return `No ${lower(error.field)} called “${error.query}”`;
      case "bad-number":
        return `${error.field} needs a number, like 50k`;
      case "bad-range":
        return `Type a range, like 10k to 50k`;
      case "bad-date":
        return `Try a date like today, Dec 20 or 2026-12-20`;
      case "bad-days":
        return `Try a number of days, like 14d`;
      case "unexpected-text":
        return `Remove the extra text after the condition`;
    }
  },
  expect: (kind, field) => {
    switch (kind) {
      case "text":
        return `Type the text to look for in ${lower(field)}`;
      case "option":
        return `Type a ${lower(field)}`;
      case "number":
        return "Type a number, like 50k";
      case "number-range":
        return "Type a range, like 10k to 50k";
      case "day":
        return "Type a date, like today or Dec 20";
      case "day-range":
        return "Type two dates, like Dec 1 to Dec 31";
      case "days":
        return "Type a number of days, like 14";
    }
  },
  nothingToAdd: (text, example) => `Nothing matches “${text}”. Try a field name, like ${lower(example)}`,
};
