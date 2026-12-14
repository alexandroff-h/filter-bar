// Core types. No React and no table library in core/, so the same filters
// work with any table, any framework, on the server or in a test.

export type FieldType = "text" | "option" | "number" | "date";

export type TextOperator = "contains" | "not_contains" | "is" | "empty";
export type OptionOperator = "is" | "is_not" | "any_of" | "none_of";
export type NumberOperator = "eq" | "gt" | "lt" | "between" | "empty";
export type DateOperator =
  | "is"
  | "before"
  | "after"
  | "between"
  | "in_last"
  | "older_than"
  | "today"
  | "this_week"
  | "this_month";

export type OperatorId =
  | TextOperator
  | OptionOperator
  | NumberOperator
  | DateOperator;

export type OperatorsByType = {
  text: TextOperator;
  option: OptionOperator;
  number: NumberOperator;
  date: DateOperator;
};

/**
 * A filter value. Which shape is valid depends on the field type and
 * operator:
 *
 * - text `contains`, `not_contains`, `is`: string
 * - option, every operator: string[] of option values
 * - number `eq`, `gt`, `lt`: number. `between`: [min, max]
 * - date `is`, `before`, `after`: ISO day "YYYY-MM-DD". `between`: [from, to]
 * - date `in_last`, `older_than`: whole days, a number
 * - `empty`, `today`, `this_week`, `this_month`: null
 */
export type FilterValue =
  | string
  | number
  | string[]
  | [number, number]
  | [string, string]
  | null;

/** One filter. The bar's whole state is an array of these. */
export type Filter = {
  /** The field's id, e.g. "value". */
  field: string;
  op: OperatorId;
  value: FilterValue;
};

export type OptionDef = {
  /** Stored in filters and in the URL. Keep it stable. */
  value: string;
  /** Shown to people and matched when they type. */
  label: string;
  /** Extra words that should find this option when typed. */
  aliases?: string[];
  /** Anything your UI renders next to the label, e.g. an avatar. */
  icon?: unknown;
};

export type FieldDef<TRow = unknown> = {
  /** Stable id: used in filters, the URL and as the TanStack column id. */
  id: string;
  /** "Close date". Matched by prefix when typed. */
  label: string;
  type: FieldType;
  /** Extra names that find this field when typed: "close", "activity". */
  aliases?: string[];
  /** For option fields. */
  options?: OptionDef[];
  /** Reads the value from a row. Defaults to `row[id]`. */
  accessor?(row: TRow): unknown;
  /** Limit or reorder the operators offered for this field. */
  operators?: OperatorId[];
  /** Number fields: how a number reads in chips and suggestions. */
  format?(value: number): string;
  /** Anything your UI renders next to the field name. */
  icon?: unknown;
};

/** Settings every match needs. Pass the same `now` to get the same answer. */
export type MatchContext = {
  /**
   * "Today" for relative dates. A Date, or a function that returns one, called
   * only when a date filter needs today. Defaults to the current time, read
   * only then: filters without dates never read the clock.
   */
  now?: Date | (() => Date);
  /** 0 = Sunday, 1 = Monday (default). Used by "this week". */
  weekStartsOn?: 0 | 1;
};
