// What to suggest for typed text. Every suggestion that would add a filter
// carries `count`: the rows it would match together with the filters already
// applied. Ranking: whole expressions first, then fields, then values that
// start with the text, then by count. Zero-count suggestions go last.

import type { Counter } from "./counts";
import { isoFromDay, pinToday, todayFrom } from "./dates";
import { filterToText } from "./format";
import { fitOptionOperator, operatorsFor } from "./operators";
import {
  fold,
  growingOperators,
  matchFields,
  matchOperators,
  matchOptions,
  parse,
  parseDayText,
  parseDaysText,
  parseNumberText,
  type ParseError,
  type ParseResult,
} from "./parse";
import type { FieldDef, Filter, MatchContext, OperatorId } from "./types";

export type Suggestion<TRow = unknown> =
  /** Completes the field name: "sta" → "Stage ". */
  | { kind: "field"; key: string; field: FieldDef<TRow>; text: string }
  /** Completes an operator: "stage " → "Stage is not ". */
  | { kind: "operator"; key: string; field: FieldDef<TRow>; op: OperatorId; text: string }
  /** A whole filter, ready to become a chip. */
  | { kind: "filter"; key: string; field: FieldDef<TRow>; filter: Filter; text: string; count?: number };

/** What the value still needs, so the UI can say so. */
export type ValueExpectation = "text" | "option" | "number" | "number-range" | "day" | "day-range" | "days";

export type SuggestResult<TRow = unknown> = {
  items: Suggestion<TRow>[];
  parse: ParseResult<TRow>;
  /** Why the text can't become a filter, when it can't. */
  error?: ParseError;
  /** Set while the operator is known and the value is still missing. */
  expect?: ValueExpectation;
};

export type SuggestOptions = MatchContext & {
  /** Counts for every filter suggestion. Leave out to show none. */
  counter?: Counter;
  /** Most suggestions to return. Defaults to 8. */
  limit?: number;
};

/** Operator words the parser reads back, used when completing text. */
const OPERATOR_TEXT: Partial<Record<OperatorId, string>> = {
  contains: "contains",
  not_contains: "does not contain",
  is: "is",
  is_not: "is not",
  any_of: "is any of",
  none_of: "is none of",
  eq: "=",
  gt: ">",
  lt: "<",
  between: "between",
  before: "before",
  after: "after",
  in_last: "in the last",
  older_than: "more than",
};

const VALUELESS: OperatorId[] = ["empty", "today", "this_week", "this_month"];
const DATE_KEYWORDS: { words: string; op: OperatorId }[] = [
  { words: "today", op: "today" },
  { words: "this week", op: "this_week" },
  { words: "this month", op: "this_month" },
];
const DAY_PRESETS = [7, 14, 30, 90];

type Tier = 0 | 1 | 2 | 3 | 4 | 5;
type Candidate<TRow> = { item: Suggestion<TRow>; tier: Tier; order: number };

export function suggest<TRow>(
  input: string,
  fields: readonly FieldDef<TRow>[],
  given: SuggestOptions = {},
): SuggestResult<TRow> {
  // One "today" for the whole list, read only if a date needs it: never for
  // an empty input or text with no dates in it.
  const options = pinToday(given);
  const result = parse(input, fields, options);
  const out: Candidate<TRow>[] = [];
  let order = 0;

  const addField = (field: FieldDef<TRow>, tier: Tier) =>
    out.push({ item: { kind: "field", key: `field:${field.id}`, field, text: `${field.label} ` }, tier, order: order++ });

  const addOperator = (field: FieldDef<TRow>, op: OperatorId, tier: Tier) => {
    if (VALUELESS.includes(op)) {
      addFilter(field, { field: field.id, op, value: null }, tier);
      return;
    }
    out.push({
      item: { kind: "operator", key: `op:${field.id}:${op}`, field, op, text: `${field.label} ${OPERATOR_TEXT[op] ?? op} ` },
      tier,
      order: order++,
    });
  };

  const addFilter = (field: FieldDef<TRow>, filter: Filter, tier: Tier) =>
    out.push({
      item: {
        kind: "filter",
        key: `filter:${filter.field}:${filter.op}:${JSON.stringify(filter.value)}`,
        field,
        filter,
        text: filterToText(filter, field as FieldDef),
      },
      tier,
      order: order++,
    });

  /** Values for a known field and operator, matching `query`. */
  const addValues = (field: FieldDef<TRow>, op: OperatorId, query: string, picked: string[], tier: Tier) => {
    switch (field.type) {
      case "option":
        for (const { option, rank } of matchOptions(query, field)) {
          if (picked.includes(option.value)) continue;
          const filter = fitOptionOperator({ field: field.id, op, value: [...picked, option.value] });
          addFilter(field, filter, rank === 2 ? ((tier + 1) as Tier) : tier);
        }
        break;
      case "text":
        if (query.trim() && op !== "empty") addFilter(field, { field: field.id, op, value: query.trim() }, tier);
        break;
      case "number": {
        const n = parseNumberText(query);
        if (n !== null && op !== "between" && op !== "empty") addFilter(field, { field: field.id, op, value: n }, tier);
        break;
      }
      case "date":
        addDateValues(field, op, query, tier);
        break;
    }
  };

  const addDateValues = (field: FieldDef<TRow>, op: OperatorId, query: string, tier: Tier) => {
    const q = fold(query.trim()).replace(/\s+/g, " ");
    const allowed = operatorsFor(field).map((def) => def.id);
    if (op === "is") {
      for (const keyword of DATE_KEYWORDS) {
        if (keyword.words.startsWith(q) && allowed.includes(keyword.op)) {
          addFilter(field, { field: field.id, op: keyword.op, value: null }, tier);
        }
      }
      // Halfway through "yesterday" or "tomorrow": offer the day itself.
      if (q) {
        for (const word of ["yesterday", "tomorrow"]) {
          if (word !== q && word.startsWith(q)) addFilter(field, { field: field.id, op, value: parseDayText(word, options)! }, tier);
        }
      }
    }
    if (op === "in_last" || op === "older_than") {
      const typed = parseDaysText(q);
      if (typed !== null) addFilter(field, { field: field.id, op, value: typed }, tier);
      for (const n of DAY_PRESETS) {
        if (n !== typed && String(n).startsWith(q.replace(/\D.*$/, ""))) {
          addFilter(field, { field: field.id, op, value: n }, (tier + 1) as Tier);
        }
      }
      return;
    }
    if (op === "is" || op === "before" || op === "after") {
      const day = q ? parseDayText(q, options) : null;
      if (day) addFilter(field, { field: field.id, op, value: day }, tier);
      else if (!q && op !== "is") addFilter(field, { field: field.id, op, value: isoFromDay(todayFrom(options)) }, tier);
    }
  };

  /** Value-first: the text could be a value of any field. */
  const addEverywhere = (query: string, withText: boolean) => {
    const q = query.trim();
    if (!q) return;
    for (const field of fields) {
      if (field.type !== "option") continue;
      for (const { option, rank } of matchOptions(q, field)) {
        addFilter(field, { field: field.id, op: "is", value: [option.value] }, rank === 2 ? 3 : 2);
      }
    }

    const n = parseNumberText(q);
    for (const field of fields) {
      if (field.type !== "number") continue;
      const ops = operatorsFor(field).map((def) => def.id);
      if (n !== null) {
        if (ops.includes("gt")) addFilter(field, { field: field.id, op: "gt", value: n }, 4);
        if (ops.includes("lt")) addFilter(field, { field: field.id, op: "lt", value: n }, 4);
      }
    }

    // Ranges and comparisons with no field: "$10000 - $20000", "> 50k",
    // "dec 1 - dec 20". Read them as if each number or date field came first.
    if (/\d/.test(q)) {
      const ranged = splitsAsRange(q);
      const compared = /^(?:[<>=≠!~]|(?:over|under|above|below|more than|less than|at least|at most|before|after|since|until|between)\b)/i.test(q);
      if (ranged || compared) {
        for (const field of fields) {
          if (field.type !== "number" && field.type !== "date") continue;
          const read = parse(`${field.label} ${q}`, [field], options);
          if (read.status === "complete" && read.field.id === field.id) addFilter(field, read.filter, 4);
        }
      }
    }

    const f = fold(q).replace(/\s+/g, " ");
    const days =/\d/.test(f) && /[a-z]/.test(f) ? parseDaysText(f) : null;
    const last = /^(?:in the |past )?last (.+)$/.exec(f);
    const lastDays = last ? parseDaysText(last[1]) : null;
    const day = /\d/.test(f) || f === "yesterday" ? parseDayText(f, options) : null;
    for (const field of fields) {
      if (field.type !== "date") continue;
      const ops = operatorsFor(field).map((def) => def.id);
      if (f.length >= 2) {
        for (const keyword of DATE_KEYWORDS) {
          if (keyword.words.startsWith(f) && ops.includes(keyword.op)) {
            addFilter(field, { field: field.id, op: keyword.op, value: null }, 4);
          }
        }
      }
      if (lastDays !== null && ops.includes("in_last")) addFilter(field, { field: field.id, op: "in_last", value: lastDays }, 4);
      if (days !== null && !/ago$/.test(f) && ops.includes("in_last")) {
        addFilter(field, { field: field.id, op: "in_last", value: days }, 4);
      }
      if (days !== null && ops.includes("older_than")) addFilter(field, { field: field.id, op: "older_than", value: days }, 4);
      if (day && !days && ops.includes("is")) addFilter(field, { field: field.id, op: "is", value: day }, 4);
    }

    if (withText && q.length >= 2) {
      for (const field of fields) {
        const ops = operatorsFor(field).map((def) => def.id);
        if (field.type === "text" && ops.includes("contains")) {
          addFilter(field, { field: field.id, op: "contains", value: q }, 5);
        }
      }
    }
  };

  let error: ParseError | undefined;
  let expect: ValueExpectation | undefined;

  switch (result.status) {
    case "empty":
      for (const field of fields) addField(field, 1);
      break;

    case "text":
      for (const field of matchFields(result.query, fields)) addField(field, 1);
      addEverywhere(result.query, true);
      break;

    case "field":
      if (result.trailing) {
        for (const def of operatorsFor(result.field)) addOperator(result.field, def.id, 1);
      } else {
        for (const field of matchFields(result.query, fields)) addField(field, 1);
        addEverywhere(result.query, false);
      }
      break;

    case "operator": {
      const words = result.query;
      for (const op of matchOperators(words, result.field)) addOperator(result.field, op, 1);
      break;
    }

    case "value":
      addValues(result.field, result.op, result.query, result.picked, 2);
      expect = expectation(result.field, result.op);
      break;

    case "complete": {
      addFilter(result.field, result.filter, 0);
      // "stage is n" reads as Negotiation, but could still become "is not".
      for (const op of growingOperators(input, result.field)) {
        if (op !== result.filter.op) addOperator(result.field, op, 1);
      }
      if (result.field.type === "option") {
        const op = result.explicitOp ? result.filter.op : "is";
        addValues(result.field, baseOptionOp(op), result.query, result.picked, 2);
      }
      break;
    }

    case "invalid":
      error = result.error;
      if (result.error.reason === "bad-operator" && result.field) {
        for (const def of operatorsFor(result.field)) addOperator(result.field, def.id, 1);
      }
      break;
  }

  return { items: rank(out, options), parse: result, error, expect };
}

/** "any_of" while typing a list starts from "is", "none_of" from "is not". */
function baseOptionOp(op: OperatorId): OperatorId {
  if (op === "any_of") return "is";
  if (op === "none_of") return "is_not";
  return op;
}

function expectation(field: FieldDef, op: OperatorId): ValueExpectation | undefined {
  const kind = operatorsFor(field).find((def) => def.id === op)?.value;
  switch (kind) {
    case "text":
      return "text";
    case "options":
      return "option";
    case "number":
    case "number-range":
    case "day":
    case "day-range":
    case "days":
      return kind;
    default:
      return undefined;
  }
}

function rank<TRow>(candidates: Candidate<TRow>[], options: SuggestOptions): Suggestion<TRow>[] {
  const seen = new Set<string>();
  const unique: (Candidate<TRow> & { count?: number })[] = [];
  for (const candidate of candidates) {
    if (seen.has(candidate.item.key)) continue;
    seen.add(candidate.item.key);
    const count =
      candidate.item.kind === "filter" && options.counter ? options.counter.count(candidate.item.filter) : undefined;
    unique.push({ ...candidate, count });
  }
  unique.sort((a, b) => {
    const zeroA = a.count === 0 ? 1 : 0;
    const zeroB = b.count === 0 ? 1 : 0;
    if (zeroA !== zeroB) return zeroA - zeroB;
    if (a.tier !== b.tier) return a.tier - b.tier;
    if (a.count !== undefined && b.count !== undefined && a.count !== b.count) return b.count - a.count;
    return a.order - b.order;
  });
  return unique
    .slice(0, options.limit ?? 8)
    .map(({ item, count }) => (item.kind === "filter" && count !== undefined ? { ...item, count } : item));
}

/** "a - b", "a -b", "a to b", "a and b", "a..b", "a – b", "10k-50k". */
function splitsAsRange(text: string): boolean {
  return /\.\.|\s(?:and|to|-)\s|[–—]|(?<=[\dkmb])\s*-\s*(?=[-+$€£.\d])/i.test(text);
}
