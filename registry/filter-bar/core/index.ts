// The filter bar's core: plain TypeScript, no React, no table library.
// Use it on its own to filter any array, on the server, or in tests.

export * from "./types";
export {
  OPERATORS,
  applyFilters,
  changeField,
  changeOperator,
  compileFilter,
  compileFilters,
  defaultOperator,
  fitOptionOperator,
  getFieldValue,
  getOperator,
  isComplete,
  matchFilter,
  normalizeFilter,
  operatorsFor,
  sameFilter,
  sameFilters,
  type OperatorDef,
  type ValueKind,
} from "./operators";
export { createCounter, createCounterFromFn, type Counter, type CounterOptions } from "./counts";
export {
  matchFields,
  matchOperators,
  matchOptions,
  parse,
  parseDayText,
  parseDaysText,
  parseNumberText,
  type OptionMatch,
  type ParseError,
  type ParseErrorReason,
  type ParseResult,
} from "./parse";
export { suggest, type SuggestOptions, type SuggestResult, type Suggestion, type ValueExpectation } from "./suggest";
export {
  compactNumber,
  describeFilter,
  filterToLabel,
  filterToText,
  formatDay,
  formatDays,
  formatNumber,
  operatorLabel,
  optionLabel,
  summarizeLabels,
  type FilterDescription,
  type FormatOptions,
} from "./format";
export { filtersFromSearch, filtersToParams, filtersToSearch, type UrlOptions } from "./url";
export { isoFromDay, toDay, todayFrom } from "./dates";
