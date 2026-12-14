// Typed text → a filter, or how far the text got.
//
// Grammar: <field> <operator> <value>. The operator can be left out when the
// value makes it obvious ("stage lost", "close this month"). Fields match by
// prefix and alias, operators accept words and symbols, numbers accept k and
// m, dates accept today, this week, this month, last N days, Nd, ISO days and
// "Dec 20".

import {
  dayFromParts,
  daysInMonth,
  isoFromDay,
  partsFromDay,
  todayFrom,
} from "./dates";
import { fitOptionOperator, foldText, normalizeFilter, operatorsFor } from "./operators";
import type { FieldDef, FieldType, Filter, MatchContext, OperatorId, OptionDef } from "./types";

// ── Results ─────────────────────────────────────────────────────────────────

export type ParseErrorReason =
  | "unknown-field"
  | "bad-operator"
  | "unknown-option"
  | "bad-number"
  | "bad-range"
  | "bad-date"
  | "bad-days"
  | "unexpected-text";

export type ParseError = {
  reason: ParseErrorReason;
  /** The field's label, when one was recognised. */
  field?: string;
  /** The part of the text that didn't fit. */
  query?: string;
  /** Operator labels the field does accept (for "bad-operator"). */
  operators?: string[];
};

export type ParseResult<TRow = unknown> =
  /** Nothing typed. */
  | { status: "empty" }
  /** No field at the start: free text, so suggest values from every field. */
  | { status: "text"; query: string }
  /** A field and nothing else yet. `trailing` is true after a space. */
  | { status: "field"; field: FieldDef<TRow>; query: string; trailing: boolean }
  /** A field and the start of an operator ("stage i"). */
  | { status: "operator"; field: FieldDef<TRow>; query: string }
  /** A field and operator, the value still missing or unfinished. */
  | {
      status: "value";
      field: FieldDef<TRow>;
      op: OperatorId;
      /** Option values already settled in a list ("anna, b" → ["anna"]). */
      picked: string[];
      /** The unfinished part of the value. */
      query: string;
      explicitOp: boolean;
    }
  /** A whole filter. `query` is the last value typed, for ranking. */
  | {
      status: "complete";
      field: FieldDef<TRow>;
      filter: Filter;
      picked: string[];
      query: string;
      explicitOp: boolean;
    }
  | { status: "invalid"; field?: FieldDef<TRow>; op?: OperatorId; error: ParseError };

// ── Tokens ──────────────────────────────────────────────────────────────────

type Token = { text: string; fold: string; start: number; end: number };

const TOKEN = /!=|<>|==|!~|[<>=~≠]|[^\s<>=!~≠]+|!/g;
const SYMBOL = /^(?:!=|<>|==|!~|[<>=~≠])$/;

/** Fold for comparing: lowercase, no accents, straight apostrophes. */
export function fold(text: string): string {
  // "≠" first: accent folding would split it into "=" and drop the slash.
  return foldText(text.replace(/≠/g, "!=")).replace(/[‘’]/g, "'");
}

function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  for (const match of text.matchAll(TOKEN)) {
    const start = match.index ?? 0;
    tokens.push({ text: match[0], fold: fold(match[0]), start, end: start + match[0].length });
  }
  return tokens;
}

function words(text: string): string[] {
  return tokenize(text).map((token) => token.fold);
}

// ── Fields ──────────────────────────────────────────────────────────────────

function fieldNames(field: FieldDef): string[][] {
  return [field.label, ...(field.aliases ?? [])].map(words).filter((name) => name.length > 0);
}

type FieldMatch<TRow> = { field: FieldDef<TRow>; count: number; exact: boolean };

/**
 * The field the tokens start with: exact name or alias first, then a prefix
 * that only one field has. Longer matches win ("last act" beats "last").
 */
function matchField<TRow>(tokens: Token[], fields: readonly FieldDef<TRow>[]): FieldMatch<TRow> | null {
  const longest = Math.max(0, ...fields.flatMap((field) => fieldNames(field).map((name) => name.length)));
  for (let k = Math.min(tokens.length, longest); k >= 1; k--) {
    const candidate = tokens.slice(0, k).map((token) => token.fold);
    if (candidate.some((word) => SYMBOL.test(word))) continue;

    const exact = fields.filter((field) =>
      fieldNames(field).some((name) => name.length === k && name.every((word, i) => word === candidate[i])),
    );
    if (exact.length > 0) return { field: exact[0], count: k, exact: true };

    const prefixed = fields.filter((field) =>
      fieldNames(field).some(
        (name) =>
          name.length >= k &&
          name.slice(0, k - 1).every((word, i) => word === candidate[i]) &&
          name[k - 1].startsWith(candidate[k - 1]),
      ),
    );
    if (prefixed.length === 1) return { field: prefixed[0], count: k, exact: false };
  }
  return null;
}

/** Fields whose name or alias starts with the text, best first. */
export function matchFields<TRow>(query: string, fields: readonly FieldDef<TRow>[]): FieldDef<TRow>[] {
  const q = fold(query.trim());
  if (!q) return [...fields];
  const scored: { field: FieldDef<TRow>; rank: number; index: number }[] = [];
  fields.forEach((field, index) => {
    let rank = Infinity;
    for (const name of [field.label, ...(field.aliases ?? [])]) {
      const f = fold(name);
      if (f === q) rank = Math.min(rank, 0);
      else if (f.startsWith(q)) rank = Math.min(rank, 1);
      else if (f.split(/\s+/).some((word) => word.startsWith(q))) rank = Math.min(rank, 2);
    }
    if (rank !== Infinity) scored.push({ field, rank, index });
  });
  return scored.sort((a, b) => a.rank - b.rank || a.index - b.index).map((s) => s.field);
}

// ── Operators ───────────────────────────────────────────────────────────────

/** Symbols on dates depend on the value: "< 7d" is recent, "< Dec 1" is before. */
type ParsedOp = OperatorId | "date-lt" | "date-gt";

const OPERATOR_WORDS: Record<FieldType, [ParsedOp, string][]> = {
  text: [
    ["contains", "contains"],
    ["contains", "has"],
    ["contains", "includes"],
    ["contains", "~"],
    ["not_contains", "does not contain"],
    ["not_contains", "doesn't contain"],
    ["not_contains", "doesnt contain"],
    ["not_contains", "not contains"],
    ["not_contains", "excludes"],
    ["not_contains", "!~"],
    ["is", "is"],
    ["is", "="],
    ["is", "=="],
    ["is", "equals"],
    ["empty", "is empty"],
    ["empty", "empty"],
    ["empty", "is blank"],
  ],
  option: [
    ["is", "is"],
    ["is", "="],
    ["is", "=="],
    ["is", "equals"],
    ["is_not", "is not"],
    ["is_not", "isn't"],
    ["is_not", "isnt"],
    ["is_not", "not"],
    ["is_not", "!="],
    ["is_not", "≠"],
    ["is_not", "<>"],
    ["any_of", "is any of"],
    ["any_of", "any of"],
    ["any_of", "is one of"],
    ["any_of", "one of"],
    ["any_of", "in"],
    ["none_of", "is none of"],
    ["none_of", "none of"],
    ["none_of", "is not any of"],
    ["none_of", "not in"],
  ],
  number: [
    ["eq", "="],
    ["eq", "=="],
    ["eq", "is"],
    ["eq", "equals"],
    ["gt", ">"],
    ["gt", "is more than"],
    ["gt", "more than"],
    ["gt", "is greater than"],
    ["gt", "greater than"],
    ["gt", "over"],
    ["gt", "above"],
    ["lt", "<"],
    ["lt", "is less than"],
    ["lt", "less than"],
    ["lt", "under"],
    ["lt", "below"],
    ["between", "is between"],
    ["between", "between"],
    ["empty", "is empty"],
    ["empty", "empty"],
  ],
  date: [
    ["is", "is"],
    ["is", "="],
    ["is", "on"],
    ["before", "is before"],
    ["before", "before"],
    ["before", "until"],
    ["after", "is after"],
    ["after", "after"],
    ["after", "since"],
    ["date-lt", "<"],
    ["date-gt", ">"],
    ["between", "is between"],
    ["between", "between"],
    ["in_last", "is in the last"],
    ["in_last", "in the last"],
    ["in_last", "in last"],
    ["in_last", "within the last"],
    ["in_last", "within"],
    ["in_last", "past"],
    ["in_last", "last"],
    ["older_than", "is more than"],
    ["older_than", "more than"],
    ["older_than", "older than"],
    ["older_than", "over"],
  ],
};

const OPERATOR_TOKENS = Object.fromEntries(
  Object.entries(OPERATOR_WORDS).map(([type, list]) => [
    type,
    list.map(([op, text]) => ({ op, tokens: words(text) })).sort((a, b) => b.tokens.length - a.tokens.length),
  ]),
) as Record<FieldType, { op: ParsedOp; tokens: string[] }[]>;

function allowed(field: FieldDef, op: ParsedOp): boolean {
  const ids = operatorsFor(field).map((def) => def.id);
  if (op === "date-lt") return ids.includes("before") || ids.includes("in_last");
  if (op === "date-gt") return ids.includes("after") || ids.includes("older_than");
  return ids.includes(op);
}

type OpMatch = { op: ParsedOp; count: number };

/** Every operator the tokens start with, longest first. */
function matchOperatorsAt(tokens: Token[], field: FieldDef): OpMatch[] {
  const found: OpMatch[] = [];
  for (const entry of OPERATOR_TOKENS[field.type]) {
    if (entry.tokens.length > tokens.length) continue;
    if (entry.tokens.every((word, i) => tokens[i].fold === word) && allowed(field, entry.op)) {
      found.push({ op: entry.op, count: entry.tokens.length });
    }
  }
  return found;
}

/**
 * The operator the tokens start with. The longest wins, except on option
 * fields where a shorter one leaves an exact label: "Status is Not started"
 * is `is` "Not started", not `is not` "started".
 */
function matchOperator(tokens: Token[], field: FieldDef, text: string): OpMatch | null {
  const [longest, ...shorter] = matchOperatorsAt(tokens, field);
  if (!longest || field.type !== "option" || shorter.length === 0) return longest ?? null;
  const exactAfter = (match: OpMatch) =>
    match.count < tokens.length && startsWithExactOption(text.slice(tokens[match.count].start), field);
  if (exactAfter(longest)) return longest;
  return shorter.find(exactAfter) ?? longest;
}

/** The typed words could still grow into an operator ("is n" → "is not"). */
function couldBeOperator(tokens: Token[], field: FieldDef): boolean {
  if (tokens.length === 0) return false;
  return OPERATOR_TOKENS[field.type].some(
    (entry) =>
      allowed(field, entry.op) &&
      entry.tokens.length >= tokens.length &&
      tokens.slice(0, -1).every((token, i) => token.fold === entry.tokens[i]) &&
      entry.tokens[tokens.length - 1].startsWith(tokens[tokens.length - 1].fold),
  );
}

/** Operators of a field whose words start with the text ("is n" → is not, is none of). */
export function matchOperators(query: string, field: FieldDef): OperatorId[] {
  const q = words(query);
  const found: OperatorId[] = [];
  for (const def of operatorsFor(field)) {
    const names = OPERATOR_WORDS[field.type].filter(([op]) => op === def.id).map(([, text]) => words(text));
    names.push(words(def.label));
    const hit =
      q.length === 0 ||
      names.some(
        (name) =>
          name.length >= q.length &&
          q.slice(0, -1).every((word, i) => word === name[i]) &&
          name[q.length - 1].startsWith(q[q.length - 1]),
      );
    if (hit && !found.includes(def.id)) found.push(def.id);
  }
  return found;
}

/**
 * Operators the words after the field could still grow into, even when the
 * text already reads as a filter: "stage is n" (is Negotiation) could become
 * "stage is not". Empty after a trailing space.
 */
export function growingOperators(input: string, field: FieldDef): OperatorId[] {
  if (/\s$/.test(input)) return [];
  const tokens = tokenize(input);
  const fieldMatch = matchField(tokens, [field]);
  const rest = fieldMatch ? tokens.slice(fieldMatch.count) : [];
  if (!couldBeOperator(rest, field)) return [];
  return matchOperators(input.slice(rest[0].start), field);
}

// ── Values ──────────────────────────────────────────────────────────────────

const MULTIPLIER: Record<string, number> = { k: 1_000, m: 1_000_000, b: 1_000_000_000 };

/** "50k" → 50000, "$1.5m" → 1500000, "12,500" → 12500. Null if not a number. */
export function parseNumberText(text: string): number | null {
  const s = text
    .trim()
    .toLowerCase()
    .replace(/[\s,_]/g, "")
    .replace(/^([-+])[$€£¥]/, "$1") // "-$5"
    .replace(/^[$€£¥]|[$€£¥]$|usd$/g, "");
  const match = /^([-+]?(?:\d+\.?\d*|\.\d+))([kmb])?$/.exec(s);
  if (!match) return null;
  const n = Number(match[1]) * (match[2] ? MULTIPLIER[match[2]] : 1);
  if (!Number.isFinite(n)) return null;
  // Round away float noise ("1.1k" is 1100.0000000000002): 6 decimals, or 7
  // significant digits below 1, so 0.0000001 and 0.1234567 survive.
  return Math.abs(n) >= 1 ? Math.round(n * 1e6) / 1e6 : Number(n.toPrecision(7));
}

const MONTHS = "january february march april may june july august september october november december".split(" ");

/** "dec", "Dec.", "december", "sept" → 12, 12, 12, 9. At least 3 letters. */
function monthIndex(word: string): number | null {
  const w = word.toLowerCase().replace(/\.$/, "");
  if (w.length < 3) return null;
  const i = MONTHS.findIndex((month) => month.startsWith(w));
  return i === -1 ? null : i + 1;
}

/**
 * A single day as ISO: today, yesterday, tomorrow, 2026-12-20, 2026/12/20,
 * Dec 20, 20 Dec, December 20 2026, 14d ago, 14 days ago.
 */
export function parseDayText(text: string, ctx?: MatchContext): string | null {
  const s = fold(text.trim()).replace(/,/g, " ").replace(/\s+/g, " ");
  // Read only for words that need it: "2026-12-20" never reads the clock.
  const today = () => todayFrom(ctx);
  if (s === "today") return isoFromDay(today());
  if (s === "yesterday") return isoFromDay(today() - 1);
  if (s === "tomorrow") return isoFromDay(today() + 1);

  const ago = /^(\d+)\s*(d|days?)\s+ago$|^(\d+)d$/.exec(s);
  if (ago) {
    // Same floor as a typed date: no years before 1000 (and no "NaN" days from huge counts).
    const day = today() - Number(ago[1] ?? ago[3]);
    return partsFromDay(day).year >= 1000 ? isoFromDay(day) : null;
  }

  const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(s);
  if (iso) return validDay(Number(iso[1]), Number(iso[2]), Number(iso[3]));

  const thisYear = () => partsFromDay(today()).year;
  const monthFirst = /^([a-z]+\.?) (\d{1,2})(?:st|nd|rd|th)?(?: (\d{4}))?$/.exec(s);
  if (monthFirst) {
    const month = monthIndex(monthFirst[1]);
    if (month) return validDay(monthFirst[3] ? Number(monthFirst[3]) : thisYear(), month, Number(monthFirst[2]));
  }
  const dayFirst = /^(\d{1,2})(?:st|nd|rd|th)? ([a-z]+\.?)(?: (\d{4}))?$/.exec(s);
  if (dayFirst) {
    const month = monthIndex(dayFirst[2]);
    if (month) return validDay(dayFirst[3] ? Number(dayFirst[3]) : thisYear(), month, Number(dayFirst[1]));
  }
  return null;
}

function validDay(year: number, month: number, day: number): string | null {
  if (year < 1000 || month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  return isoFromDay(dayFromParts(year, month, day));
}

/** A count of days: 14, 14d, 14 days, 2w, 2 weeks, 1 month (30), "14 days ago". */
export function parseDaysText(text: string): number | null {
  const s = fold(text.trim()).replace(/\s+/g, " ").replace(/ ago$/, "");
  const match = /^(\d+)\s*(d|days?|w|wks?|weeks?|mo|mos|months?)?$/.exec(s);
  if (!match) return null;
  const unit = match[2] ?? "d";
  const n = Number(match[1]) * (unit.startsWith("w") ? 7 : unit.startsWith("mo") ? 30 : 1);
  // A count too big to write out whole ("1e+23 days") isn't a count of days.
  return Number.isSafeInteger(n) ? n : null;
}

/** "this month" style keywords that are whole filters on a date field. */
const DAY_KEYWORDS: Record<string, OperatorId> = {
  today: "today",
  "this week": "this_week",
  "this month": "this_month",
};

/**
 * Split "a and b", "a to b", "a..b", "a – b", "10k-50k" into two parts. A
 * separator at the end ("10k and", "dec 1 to") gives an empty second part.
 */
function splitRange(text: string, allowBareDash: boolean): [string, string] | [string] {
  const separators = [/\.\./, /\s+and(?:\s+|$)/i, /\s+to(?:\s+|$)/i, /\s*[–—]\s*/, /\s+-(?:\s+|$)/];
  if (allowBareDash) {
    // "10k-50k" and "10k-": a dash that follows a digit or k/m/b.
    separators.push(/(?<=[\dkmb])\s*-\s*(?=[-+$.\d]|$)/i);
  } else {
    // "dec 1-20": a dash between two day numbers after a month.
    separators.push(/(?<=^[a-z]+\.?\s*\d{1,2}(?:st|nd|rd|th)?)\s*-\s*(?=\d{1,2}(?:st|nd|rd|th)?$)/i);
  }
  for (const sep of separators) {
    const match = sep.exec(text);
    if (match && match.index > 0) {
      return [text.slice(0, match.index).trim(), text.slice(match.index + match[0].length).trim()];
    }
  }
  return [text.trim()];
}

function stripQuotes(text: string): string {
  const t = text.trim();
  const pairs: [string, string][] = [['"', '"'], ["'", "'"], ["“", "”"], ["‘", "’"]];
  for (const [open, close] of pairs) {
    if (t.length >= 2 && t.startsWith(open) && t.endsWith(close)) return t.slice(1, -1).trim();
  }
  if (t.startsWith('"') || t.startsWith("“")) return t.slice(1).trim();
  return t;
}

// ── Options ─────────────────────────────────────────────────────────────────

export type OptionMatch = {
  option: OptionDef;
  /** 0 exact, 1 the label or an alias starts with the text, 2 a later word does. */
  rank: 0 | 1 | 2;
};

/** Options that match typed text, best first. Empty text matches all (rank 1). */
export function matchOptions(query: string, field: Pick<FieldDef, "options">): OptionMatch[] {
  const q = fold(query.trim());
  const out: (OptionMatch & { index: number })[] = [];
  (field.options ?? []).forEach((option, index) => {
    if (!q) {
      out.push({ option, rank: 1, index });
      return;
    }
    let rank = 3;
    for (const name of [option.label, option.value, ...(option.aliases ?? [])]) {
      const f = fold(name);
      if (f === q) rank = 0;
      else if (f.startsWith(q)) rank = Math.min(rank, 1);
      else if (f.split(/\s+/).some((word) => word.startsWith(q))) rank = Math.min(rank, 2);
    }
    if (rank < 3) out.push({ option, rank: rank as 0 | 1 | 2, index });
  });
  return out.sort((a, b) => a.rank - b.rank || a.index - b.index).map(({ option, rank }) => ({ option, rank }));
}

const LIST_SEPARATOR = /\s*,\s*|\s+or(?:\s+|$)/i;

/**
 * "anna, ben or carla" → items. Commas and "or" inside double quotes stay
 * ('"Acme, Inc.", Rock'), and quotes come off each item.
 */
function splitList(value: string): string[] {
  const quoted: string[] = [];
  // An unclosed quote runs to the end: it is still being typed.
  const masked = value.replace(/"[^"]*(?:"|$)|“[^”]*(?:”|$)/g, (q) => `\u0000${quoted.push(q) - 1}\u0000`);
  return masked
    .split(LIST_SEPARATOR)
    .map((part) => stripQuotes(part.replace(/\u0000(\d+)\u0000/g, (_, i) => quoted[Number(i)])));
}

/** The whole value, or its first list item, is exactly an option's name. */
function startsWithExactOption(value: string, field: Pick<FieldDef, "options">): boolean {
  return [stripQuotes(value), splitList(value)[0]].some((text) => matchOptions(text, field)[0]?.rank === 0);
}

/** One option for the text, if the text points at exactly one. */
function resolveOption(query: string, field: Pick<FieldDef, "options">): OptionDef | "ambiguous" | null {
  const matches = matchOptions(query, field);
  if (matches.length === 0) return null;
  if (matches[0].rank === 0) return matches[0].option;
  const best = matches.filter((m) => m.rank === matches[0].rank);
  return best.length === 1 ? best[0].option : "ambiguous";
}

// ── Parse ───────────────────────────────────────────────────────────────────

/**
 * Parse typed text. Never throws. Pass `now` in the context so relative dates
 * ("today", "14d ago") resolve against the same day as matching.
 */
export function parse<TRow>(
  input: string,
  fields: readonly FieldDef<TRow>[],
  ctx?: MatchContext,
): ParseResult<TRow> {
  const text = input.replace(/^\s+/, "");
  if (!text.trim()) return { status: "empty" };

  const tokens = tokenize(text);
  const trailing = /\s$/.test(text);
  const fieldMatch = matchField(tokens, fields);

  if (!fieldMatch) {
    // "foo > 5" reads as an attempt at an expression, not a search.
    if (tokens.length >= 2 && tokens.slice(1).some((token) => SYMBOL.test(token.text))) {
      const name = text.slice(0, tokens.find((token) => SYMBOL.test(token.text))!.start).trim();
      return { status: "invalid", error: { reason: "unknown-field", query: name } };
    }
    return { status: "text", query: text.trim() };
  }

  const { field } = fieldMatch;
  const rest = tokens.slice(fieldMatch.count);

  if (rest.length === 0) {
    // A lone prefix ("sta") is still being typed: show fields, not operators.
    return { status: "field", field, query: text.trim(), trailing };
  }

  const opMatch = matchOperator(rest, field, text);
  const valueTokens = opMatch ? rest.slice(opMatch.count) : rest;
  const valueText = valueTokens.length ? text.slice(valueTokens[0].start) : "";
  const stillOperator: ParseResult<TRow> = { status: "operator", field, query: text.slice(rest[0].start).trim() };

  if (!opMatch) {
    // A symbol the field doesn't have ("company != acme"). Every symbol it
    // does have has already matched as an operator.
    if (SYMBOL.test(rest[0].text)) return badOperator(field, rest[0].text);
    // No operator word. A field followed by a value implies one; otherwise
    // the words may be an operator still being typed ("activity in the ").
    const implied = parseValue(field, null, valueText, trailing, ctx);
    if (implied.status !== "invalid") return implied;
    if (couldBeOperator(rest, field) && (!trailing || couldBeLongerOperator(rest, field))) return stillOperator;
    if (couldBeOperator(rest.slice(0, 1), field)) return badOperator(field, rest[0].text);
    return implied;
  }

  // "stage is" without a space could still become "stage is not".
  if (valueTokens.length === 0 && !trailing && couldBeLongerOperator(rest, field)) return stillOperator;

  // "stage is no" is not a bad value yet: it is on its way to "is not".
  const result = parseValue(field, opMatch.op, valueText, trailing, ctx);
  if (result.status === "invalid" && !trailing && couldBeOperator(rest, field)) return stillOperator;
  return result;
}

function badOperator<TRow>(field: FieldDef<TRow>, query: string): ParseResult<TRow> {
  return {
    status: "invalid",
    field,
    error: {
      reason: "bad-operator",
      field: field.label,
      query,
      operators: operatorsFor(field)
        .filter((def) => !["today", "this_week", "this_month"].includes(def.id))
        .map((def) => def.label),
    },
  };
}

function couldBeLongerOperator(tokens: Token[], field: FieldDef): boolean {
  return OPERATOR_TOKENS[field.type].some(
    (entry) =>
      allowed(field, entry.op) &&
      entry.tokens.length > tokens.length &&
      tokens.every((token, i) => token.fold === entry.tokens[i]),
  );
}

function parseValue<TRow>(
  field: FieldDef<TRow>,
  parsedOp: ParsedOp | null,
  valueText: string,
  trailing: boolean,
  ctx?: MatchContext,
): ParseResult<TRow> {
  const explicitOp = parsedOp !== null;
  const value = valueText.trim();
  const fail = (reason: ParseErrorReason, op?: OperatorId): ParseResult<TRow> => ({
    status: "invalid",
    field,
    op,
    error: { reason, field: field.label, query: value },
  });
  const done = (filter: Filter, query = value, picked: string[] = []): ParseResult<TRow> => {
    const clean = normalizeFilter(filter, field as FieldDef);
    if (!clean) return fail("unexpected-text", filter.op);
    return { status: "complete", field, filter: clean, picked, query, explicitOp };
  };
  const waiting = (op: OperatorId, query = value, picked: string[] = []): ParseResult<TRow> => ({
    status: "value",
    field,
    op,
    picked,
    query,
    explicitOp,
  });

  switch (field.type) {
    case "text": {
      const op = (parsedOp ?? "contains") as OperatorId;
      if (op === "empty") return value ? fail("unexpected-text", op) : done({ field: field.id, op, value: null });
      if (!value) return waiting(op);
      return done({ field: field.id, op, value: stripQuotes(value) });
    }

    case "option": {
      const op = (parsedOp ?? "is") as OperatorId;
      if (!value) return waiting(op);
      const unknown = (query: string): ParseResult<TRow> => ({
        status: "invalid",
        field,
        op,
        error: { reason: "unknown-option", field: field.label, query },
      });
      const fit = (values: string[]) => fitOptionOperator({ field: field.id, op, value: values });

      // A whole label that contains a separator: "Acme, Inc.", "Rock or Roll".
      const whole = matchOptions(stripQuotes(value), field)[0];
      if (whole?.rank === 0) return done(fit([whole.option.value]), stripQuotes(value));

      const parts = splitList(value);
      const lastPart = parts.pop()!;
      // Every item before the last must point at one option.
      const settled: string[] = [];
      for (const part of parts) {
        if (!part) continue;
        const resolved = resolveOption(part, field);
        if (resolved === null || resolved === "ambiguous") return unknown(part);
        if (!settled.includes(resolved.value)) settled.push(resolved.value);
      }
      // The operator the list will have once the unfinished item is added.
      const growing = () => fit([...settled, ""]).op;
      if (!lastPart) return waiting(growing(), "", settled);

      let resolved = resolveOption(lastPart, field);
      if (resolved === null) return unknown(lastPart);
      if (resolved !== "ambiguous" && settled.includes(resolved.value) && matchOptions(lastPart, field)[0].rank > 0) {
        // The start of a picked option can only mean another one: "anna, a"
        // is Farid Aziz. A picked option's whole name adds nothing.
        const fresh = (field.options ?? []).filter((option) => !settled.includes(option.value));
        resolved = resolveOption(lastPart, { options: fresh }) ?? resolved;
      }
      if (resolved === "ambiguous") return waiting(growing(), lastPart, settled);
      const values = settled.includes(resolved.value) ? settled : [...settled, resolved.value];
      return done(fit(values), lastPart, settled);
    }

    case "number": {
      const op = (parsedOp ?? null) as OperatorId | null;
      if (op === "empty") return value ? fail("unexpected-text", op) : done({ field: field.id, op, value: null });
      if (op === "between" || op === null) {
        const range = splitRange(value, true);
        if (range.length === 2) {
          const [a, b] = range.map(parseNumberText);
          if (a === null) return fail("bad-number", "between");
          if (!range[1]) return waiting("between");
          if (b === null) return fail("bad-number", "between");
          return done({ field: field.id, op: "between", value: [a, b] });
        }
        if (op === "between") {
          if (!value) return waiting("between");
          return parseNumberText(value) === null ? fail("bad-number", "between") : waiting("between");
        }
      }
      const resolved = op ?? "eq";
      if (!value) return waiting(resolved);
      const n = parseNumberText(value);
      return n === null ? fail("bad-number", resolved) : done({ field: field.id, op: resolved, value: n });
    }

    case "date":
      return parseDateValue(field, parsedOp, value, ctx, done, waiting, fail);
  }
}

function parseDateValue<TRow>(
  field: FieldDef<TRow>,
  parsedOp: ParsedOp | null,
  value: string,
  ctx: MatchContext | undefined,
  done: (filter: Filter) => ParseResult<TRow>,
  waiting: (op: OperatorId) => ParseResult<TRow>,
  fail: (reason: ParseErrorReason, op?: OperatorId) => ParseResult<TRow>,
): ParseResult<TRow> {
  const id = field.id;
  const keyword = DAY_KEYWORDS[fold(value).replace(/\s+/g, " ")];

  switch (parsedOp) {
    case null:
    case "is": {
      if (!value) return waiting("is");
      if (keyword) return done({ field: id, op: keyword, value: null });
      // "last 7 days" after a bare field or "is".
      const last = /^(?:in the |within the |within |past )?last\s+(.+)$/i.exec(value);
      if (last) {
        const n = parseDaysText(last[1]);
        return n === null ? fail("bad-days", "in_last") : done({ field: id, op: "in_last", value: n });
      }
      if (parsedOp === null) {
        // Bare durations: "activity 14d" is recent, "activity 14d ago" is older.
        if (/\bago$/i.test(value)) {
          const n = parseDaysText(value);
          if (n !== null) return done({ field: id, op: "older_than", value: n });
        } else if (/^\d+\s*[a-z]+$/i.test(value)) {
          const n = parseDaysText(value);
          if (n !== null) return done({ field: id, op: "in_last", value: n });
        }
        const range = splitRange(value, false);
        if (range.length === 2) return dayRange(range);
      }
      const day = parseDayText(value, ctx);
      if (day !== null) return done({ field: id, op: "is", value: day });
      // "this m" is on its way to "this month".
      const typed = fold(value).replace(/\s+/g, " ");
      return DAY_WORDS.some((word) => word.startsWith(typed)) ? waiting("is") : fail("bad-date", "is");
    }
    case "before":
    case "after": {
      if (!value) return waiting(parsedOp);
      const day = parseDayText(value, ctx);
      return day === null ? fail("bad-date", parsedOp) : done({ field: id, op: parsedOp, value: day });
    }
    case "date-lt":
    case "date-gt": {
      const asDays = parsedOp === "date-lt" ? "in_last" : "older_than";
      const asDay = parsedOp === "date-lt" ? "before" : "after";
      if (!value) return waiting(asDay);
      // "< 7d" means newer than 7 days ago; "> 14d" means older.
      const n = parseDaysText(value);
      if (n !== null) return done({ field: id, op: asDays, value: n });
      const day = parseDayText(value, ctx);
      return day === null ? fail("bad-date", asDay) : done({ field: id, op: asDay, value: day });
    }
    case "between": {
      if (!value) return waiting("between");
      const range = splitRange(value, false);
      return range.length === 1 ? dayRange([range[0], ""]) : dayRange(range);
    }
    case "in_last":
    case "older_than": {
      if (!value) return waiting(parsedOp);
      const n = parseDaysText(value);
      return n === null ? fail("bad-days", parsedOp) : done({ field: id, op: parsedOp, value: n });
    }
    default: {
      // today, this_week, this_month can't be typed as operators.
      return fail("unexpected-text");
    }
  }

  /** Two days, or a first day still waiting for the second ("dec 1 to "). */
  function dayRange([first, second]: [string, string]): ParseResult<TRow> {
    let a = parseDayText(first, ctx);
    let b = second ? parseDayText(second, ctx) : null;
    // "dec 1 - 20" and "1 - 20 dec": a bare day number takes the other's month.
    if (a !== null && b === null) b = sameMonthDay(a, second);
    else if (a === null && b !== null) a = sameMonthDay(b, first);
    if (a === null) return fail("bad-date", "between");
    if (!second) return waiting("between");
    if (b === null) return fail("bad-date", "between");
    return done({ field: id, op: "between", value: [a, b] });
  }
}

/** Days a person may be partway through typing as a date value. */
const DAY_WORDS = ["today", "yesterday", "tomorrow", "this week", "this month"];

/** "20" next to "2026-12-01" → "2026-12-20". Null unless the text is a day number. */
function sameMonthDay(iso: string, text: string): string | null {
  const match = /^(\d{1,2})(?:st|nd|rd|th)?$/i.exec(text.trim());
  if (!match) return null;
  return validDay(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)), Number(match[1]));
}

/** Every operator name the parser knows, for docs and hints. */
export function operatorWords(type: FieldType): { op: OperatorId; words: string[] }[] {
  const out = new Map<OperatorId, string[]>();
  for (const [op, text] of OPERATOR_WORDS[type]) {
    const id = op === "date-lt" ? "before" : op === "date-gt" ? "after" : op;
    out.set(id, [...(out.get(id) ?? []), text]);
  }
  return [...out].map(([op, list]) => ({ op, words: list }));
}

