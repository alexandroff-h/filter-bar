// Parser tests: typed text → a filter, or how far the text got.
//
// These encode the INTENDED behaviour from PLAN.md ("Operators per type",
// "Signature: type to filter with live counts", "Grammar") and the doc
// comments in registry/filter-bar/core/parse.ts. Where both are silent the
// expectation is a judgment call and says so in a comment.
//
// NOW in the fixtures is Thu 10 Dec 2026 15:30 local time.

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  filterToText,
  matchFields,
  matchOperators,
  matchOptions,
  normalizeFilter,
  parse,
  parseDayText,
  parseDaysText,
  parseNumberText,
  suggest,
  type FieldDef,
  type Filter,
  type FilterValue,
  type MatchContext,
  type OperatorId,
} from "@/registry/filter-bar/core";
import { fields, NOW } from "./fixtures";

const ctx: MatchContext = { now: NOW };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyFields = readonly FieldDef<any>[];

function run(text: string, list: AnyFields = fields, context: MatchContext = ctx) {
  return parse(text, list, context);
}

function expectFilter(text: string, field: string, op: OperatorId, value: FilterValue, list: AnyFields = fields) {
  expect(run(text, list), text).toMatchObject({ status: "complete", filter: { field, op, value } });
}

function expectError(text: string, reason: string, extra: Record<string, unknown> = {}, list: AnyFields = fields) {
  expect(run(text, list), text).toMatchObject({ status: "invalid", error: { reason, ...extra } });
}

const byId = (id: string) => fields.find((field) => field.id === id)!;

// Extra fields for cases the CRM fixture can't express.
const status: FieldDef = {
  id: "status",
  label: "Status",
  type: "option",
  options: [
    { value: "ns", label: "Not started" },
    { value: "ip", label: "In progress" },
    { value: "none", label: "None" },
    { value: "done", label: "Done" },
  ],
};
const client: FieldDef = {
  id: "client",
  label: "Client",
  type: "option",
  options: [
    { value: "acme", label: "Acme, Inc." },
    { value: "rd", label: "Research or Development" },
  ],
};
const region: FieldDef = {
  id: "region",
  label: "Region",
  type: "option",
  options: [
    { value: "emea", label: "EMEA", aliases: ["europe"] },
    { value: "us", label: "United States", aliases: ["usa", "america"] },
  ],
};
const notes: FieldDef = { id: "notes", label: "Notes", type: "text" };

// ── The spec's own examples ────────────────────────────────────────────────

describe("grammar examples from the spec", () => {
  it("value > 50k", () => {
    expect(run("value > 50k")).toMatchObject({
      status: "complete",
      field: { id: "value" },
      filter: { field: "value", op: "gt", value: 50000 },
      query: "50k",
      explicitOp: true,
      picked: [],
    });
  });

  it("stage is not lost", () => {
    expect(run("stage is not lost")).toMatchObject({
      status: "complete",
      filter: { field: "stage", op: "is_not", value: ["Lost"] },
      explicitOp: true,
    });
  });

  it("close this month", () => {
    expect(run("close this month")).toMatchObject({
      status: "complete",
      filter: { field: "closeDate", op: "this_month", value: null },
      explicitOp: false,
    });
  });

  it("activity > 14d (older than 14 days)", () => {
    expectFilter("activity > 14d", "lastActivity", "older_than", 14);
  });

  it("presets from the spec parse too", () => {
    expectFilter("stage is none of won, lost", "stage", "none_of", ["Won", "Lost"]);
    expectFilter("last activity more than 14 days ago", "lastActivity", "older_than", 14);
    expectFilter("stage is negotiation", "stage", "is", ["Negotiation"]);
    expectFilter("value > 50,000", "value", "gt", 50000);
  });
});

// ── Empty and free text ─────────────────────────────────────────────────────

describe("empty input and free text", () => {
  it.each(["", "   ", "\t", "\n", " \t \n "])("%j is empty", (text) => {
    expect(run(text)).toEqual({ status: "empty" });
  });

  it.each(["ann", "neg", "foo", "foo bar", "14d", "50k", "zzz", "lastactivity"])(
    "%j without a field at the start is free text",
    (text) => {
      expect(run(text)).toEqual({ status: "text", query: text });
    },
  );

  it("free text is trimmed", () => {
    expect(run("  ann  ")).toEqual({ status: "text", query: "ann" });
  });

  it("word operators after an unknown word stay free text (a search, not an expression)", () => {
    // Spec silent; parse.ts treats only symbols as an attempt at an expression.
    expect(run("foo is bar")).toMatchObject({ status: "text" });
    expect(run("foo contains bar")).toMatchObject({ status: "text" });
  });

  it("no fields at all: everything is free text", () => {
    expect(run("stage is lost", [])).toEqual({ status: "text", query: "stage is lost" });
  });
});

// ── Fields ──────────────────────────────────────────────────────────────────

describe("field matching", () => {
  it.each([
    ["sta", "stage"],
    ["st", "stage"],
    ["stage", "stage"],
    ["STAGE", "stage"],
    ["co", "company"],
    ["cl", "closeDate"],
    ["close", "closeDate"],
    ["close d", "closeDate"],
    ["close date", "closeDate"],
    ["activity", "lastActivity"],
    ["act", "lastActivity"],
    ["l", "lastActivity"],
    ["last", "lastActivity"],
    ["last a", "lastActivity"],
    ["last act", "lastActivity"],
    ["last activity", "lastActivity"],
    ["Last Activity", "lastActivity"],
    ["so", "source"],
    ["o", "owner"],
    ["v", "value"],
    ["d", "name"],
    ["deal", "name"],
    ["name", "name"],
    ["deal name", "name"],
  ])("%j → %s (still typing: status field)", (text, id) => {
    expect(run(text)).toMatchObject({ status: "field", field: { id }, query: text, trailing: false });
  });

  it.each([
    ["c", "Company and Close date"],
    ["s", "Stage and Source"],
  ])("ambiguous prefix %j (%s) is free text", (text) => {
    expect(run(text)).toEqual({ status: "text", query: text });
  });

  it("a trailing space after the field sets trailing", () => {
    expect(run("stage ")).toMatchObject({ status: "field", field: { id: "stage" }, query: "stage", trailing: true });
    expect(run("close date ")).toMatchObject({ status: "field", field: { id: "closeDate" }, trailing: true });
  });

  it("leading whitespace is ignored", () => {
    expect(run("   sta")).toMatchObject({ status: "field", field: { id: "stage" }, query: "sta" });
  });

  it("multi-word fields with an operator and value", () => {
    expectFilter("deal name contains pilot", "name", "contains", "pilot");
    expectFilter("Deal name contains pilot", "name", "contains", "pilot");
    expectFilter("close date before dec 1", "closeDate", "before", "2026-12-01");
    expectFilter("close date is today", "closeDate", "today", null);
    expectFilter("last activity > 14d", "lastActivity", "older_than", 14);
    expectFilter("last activity is today", "lastActivity", "today", null);
  });

  it("a second word that is a value, not the rest of the field name, stays a value", () => {
    // "close dec 20": "dec" is not a prefix of "date".
    expectFilter("close dec 20", "closeDate", "is", "2026-12-20");
  });

  it("aliases: close → Close date, activity → Last activity, deal/name → Deal name", () => {
    expectFilter("close today", "closeDate", "today", null);
    expectFilter("activity 14d", "lastActivity", "in_last", 14);
    expectFilter("deal contains x", "name", "contains", "x");
    expectFilter("name contains x", "name", "contains", "x");
  });

  it("'last 7 days' with no field reads 'last' as a prefix of Last activity", () => {
    // The spec says fields match by prefix, and "last" only prefixes Last activity.
    expectFilter("last 7 days", "lastActivity", "in_last", 7);
  });

  describe("with custom fields", () => {
    const custom: FieldDef[] = [
      { id: "close", label: "Close date", type: "date", aliases: ["close"] },
      { id: "closer", label: "Closer", type: "text" },
      { id: "expected", label: "Expected close date", type: "date" },
      { id: "echeance", label: "Échéance", type: "date" },
      { id: "inprog", label: "In progress", type: "option", options: [{ value: "y", label: "Yes" }] },
      { id: "team", label: "Owner’s team", type: "text" },
    ];

    it("an exact alias beats a shared prefix", () => {
      expect(run("close", custom)).toMatchObject({ status: "field", field: { id: "close" } });
      expect(run("closer", custom)).toMatchObject({ status: "field", field: { id: "closer" } });
    });

    it("a prefix two different fields share is ambiguous", () => {
      // "clos" prefixes Close date (and its alias) and Closer.
      expect(run("clos", custom)).toEqual({ status: "text", query: "clos" });
    });

    it("the longest name wins: Expected close date over Close date", () => {
      expectFilter("expected close date is today", "expected", "today", null, custom);
      expect(run("expected c", custom)).toMatchObject({ status: "field", field: { id: "expected" } });
    });

    it("accents and case are folded in field names", () => {
      expectFilter("echeance is today", "echeance", "today", null, custom);
      expectFilter("ÉCHÉANCE today", "echeance", "today", null, custom);
    });

    it("a field whose name starts with an operator word still matches", () => {
      expectFilter("in progress is yes", "inprog", "is", ["y"], custom);
    });

    it("straight and curly apostrophes match each other", () => {
      expectFilter("owner's team contains x", "team", "contains", "x", custom);
      expectFilter("owner’s team contains x", "team", "contains", "x", custom);
    });
  });
});

describe("unknown fields", () => {
  it.each([
    ["foo > 5", "foo"],
    ["foo bar > 5", "foo bar"],
    ["foo != bar", "foo"],
    ["foo ~ bar", "foo"],
    ["foo < 2026-12-01", "foo"],
  ])("%j reads as an expression on an unknown field", (text, name) => {
    const result = run(text);
    expect(result).toEqual({ status: "invalid", error: { reason: "unknown-field", query: name } });
  });
});

// ── Operators ───────────────────────────────────────────────────────────────

describe("operator words and symbols", () => {
  describe("text", () => {
    it.each([
      ["contains", "contains"],
      ["has", "contains"],
      ["includes", "contains"],
      ["~", "contains"],
      ["does not contain", "not_contains"],
      ["doesn't contain", "not_contains"],
      ["doesn’t contain", "not_contains"],
      ["doesnt contain", "not_contains"],
      ["not contains", "not_contains"],
      ["excludes", "not_contains"],
      ["!~", "not_contains"],
      ["is", "is"],
      ["=", "is"],
      ["==", "is"],
      ["equals", "is"],
    ])("company %s acme → %s", (word, op) => {
      expect(run(`company ${word} acme`)).toMatchObject({
        status: "complete",
        filter: { field: "company", op, value: "acme" },
        explicitOp: true,
      });
    });

    it.each(["is empty", "empty", "is blank", "IS EMPTY"])("company %s → empty", (word) => {
      expectFilter(`company ${word}`, "company", "empty", null);
    });

    it("symbols work without spaces", () => {
      expectFilter("company~acme", "company", "contains", "acme");
      expectFilter("company!~acme", "company", "not_contains", "acme");
    });
  });

  describe("option", () => {
    it.each([
      ["is", "is"],
      ["=", "is"],
      ["==", "is"],
      ["equals", "is"],
      ["is not", "is_not"],
      ["isn't", "is_not"],
      ["isn’t", "is_not"],
      ["isnt", "is_not"],
      ["not", "is_not"],
      ["!=", "is_not"],
      ["<>", "is_not"],
    ])("stage %s lost → %s", (word, op) => {
      expect(run(`stage ${word} lost`)).toMatchObject({
        status: "complete",
        filter: { field: "stage", op, value: ["Lost"] },
        explicitOp: true,
      });
    });

    it("stage ≠ lost means is not", () => {
      // "≠" is listed as an is_not symbol in OPERATOR_WORDS.option.
      expectFilter("stage ≠ lost", "stage", "is_not", ["Lost"]);
    });

    it.each([
      ["is any of", "any_of"],
      ["any of", "any_of"],
      ["is one of", "any_of"],
      ["one of", "any_of"],
      ["in", "any_of"],
      ["is none of", "none_of"],
      ["none of", "none_of"],
      ["is not any of", "none_of"],
      ["not in", "none_of"],
    ])("stage %s won, lost → %s", (word, op) => {
      expectFilter(`stage ${word} won, lost`, "stage", op as OperatorId, ["Won", "Lost"]);
    });

    it("a list operator with one value reads as is / is not", () => {
      expectFilter("stage is any of won", "stage", "is", ["Won"]);
      expectFilter("stage in won", "stage", "is", ["Won"]);
      expectFilter("stage is none of won", "stage", "is_not", ["Won"]);
      expectFilter("stage not in won", "stage", "is_not", ["Won"]);
    });

    it("is / is not with several values reads as any of / none of", () => {
      expectFilter("stage is won, lost", "stage", "any_of", ["Won", "Lost"]);
      expectFilter("stage is not won, lost", "stage", "none_of", ["Won", "Lost"]);
    });

    it("symbols work without spaces", () => {
      expectFilter("stage!=lost", "stage", "is_not", ["Lost"]);
      expectFilter("stage=lost", "stage", "is", ["Lost"]);
    });

    it("operator words are case-insensitive", () => {
      expectFilter("STAGE IS NOT LOST", "stage", "is_not", ["Lost"]);
      expectFilter("Stage Is Not Lost", "stage", "is_not", ["Lost"]);
    });
  });

  describe("number", () => {
    it.each([
      ["=", "eq"],
      ["==", "eq"],
      ["is", "eq"],
      ["equals", "eq"],
      [">", "gt"],
      ["is more than", "gt"],
      ["more than", "gt"],
      ["is greater than", "gt"],
      ["greater than", "gt"],
      ["over", "gt"],
      ["above", "gt"],
      ["<", "lt"],
      ["is less than", "lt"],
      ["less than", "lt"],
      ["under", "lt"],
      ["below", "lt"],
    ])("value %s 50k → %s", (word, op) => {
      expect(run(`value ${word} 50k`)).toMatchObject({
        status: "complete",
        filter: { field: "value", op, value: 50000 },
        explicitOp: true,
      });
    });

    it.each(["between", "is between"])("value %s 10k and 50k → between", (word) => {
      expectFilter(`value ${word} 10k and 50k`, "value", "between", [10000, 50000]);
    });

    it.each(["is empty", "empty"])("value %s → empty", (word) => {
      expectFilter(`value ${word}`, "value", "empty", null);
    });

    it("symbols work without spaces", () => {
      expectFilter("value>5", "value", "gt", 5);
      expectFilter("value >5", "value", "gt", 5);
      expectFilter("value<5", "value", "lt", 5);
      expectFilter("value=5", "value", "eq", 5);
    });

    it.each(["!=", "<>", "~", "!~"])("value %s 5 is a bad operator", (symbol) => {
      expect(run(`value ${symbol} 5`)).toEqual({
        status: "invalid",
        field: byId("value"),
        error: {
          reason: "bad-operator",
          field: "Value",
          query: symbol,
          operators: ["=", ">", "<", "is between", "is empty"],
        },
      });
    });

    it("value ≠ 5 is not read as = 5", () => {
      // Number fields have no "not equal". "!=" is a bad operator, so "≠" must be too.
      expectError("value ≠ 5", "bad-operator", { field: "Value" });
    });

    it(">= and <= are not in the grammar and never make a filter", () => {
      // Spec: Number operators are =, >, <, between, is empty.
      expect(run("value>=5").status).toBe("invalid");
      expect(run("value <= 5").status).toBe("invalid");
      expect(run("value ≥ 5").status).toBe("invalid");
    });
  });

  describe("date", () => {
    it.each([
      ["is", "is"],
      ["=", "is"],
      ["on", "is"],
      ["is before", "before"],
      ["before", "before"],
      ["until", "before"],
      ["<", "before"],
      ["is after", "after"],
      ["after", "after"],
      ["since", "after"],
      [">", "after"],
    ])("close %s dec 20 → %s", (word, op) => {
      expect(run(`close ${word} dec 20`)).toMatchObject({
        status: "complete",
        filter: { field: "closeDate", op, value: "2026-12-20" },
        explicitOp: true,
      });
    });

    it.each(["between", "is between"])("close %s dec 1 and dec 20 → between", (word) => {
      expectFilter(`close ${word} dec 1 and dec 20`, "closeDate", "between", ["2026-12-01", "2026-12-20"]);
    });

    it.each([
      "is in the last",
      "in the last",
      "in last",
      "within the last",
      "within",
      "past",
      "last",
    ])("activity %s 7 days → in_last 7", (word) => {
      expectFilter(`activity ${word} 7 days`, "lastActivity", "in_last", 7);
    });

    it.each(["is more than", "more than", "older than", "over"])("activity %s 14 days → older_than 14", (word) => {
      expectFilter(`activity ${word} 14 days`, "lastActivity", "older_than", 14);
    });

    it("< and > with a duration mean newer / older than N days", () => {
      expectFilter("activity < 7d", "lastActivity", "in_last", 7);
      expectFilter("activity > 14d", "lastActivity", "older_than", 14);
      expectFilter("close<7d", "closeDate", "in_last", 7);
      expectFilter("close > 2w", "closeDate", "older_than", 14);
    });

    it.each(["today", "this week", "this month"])("close is %s", (keyword) => {
      const op = { today: "today", "this week": "this_week", "this month": "this_month" }[keyword] as OperatorId;
      expect(run(`close is ${keyword}`)).toMatchObject({
        status: "complete",
        filter: { field: "closeDate", op, value: null },
        explicitOp: true,
      });
    });

    it("close ≠ dec 20 is not read as is", () => {
      // Date fields have no "not equal"; "≠" must not silently mean "is".
      expectError("close ≠ dec 20", "bad-operator", { field: "Close date" });
    });

    it.each(["~", "!~", "!="])("close %s dec 20 is a bad operator", (symbol) => {
      expect(run(`close ${symbol} dec 20`)).toMatchObject({
        status: "invalid",
        error: {
          reason: "bad-operator",
          field: "Close date",
          query: symbol,
          // today / this week / this month can't be typed as operators.
          operators: ["is", "is before", "is after", "is between", "is in the last", "is more than"],
        },
      });
    });
  });

  it("an operator the field type doesn't have is a bad operator, with the operators it does have", () => {
    expect(run("stage > 5")).toEqual({
      status: "invalid",
      field: byId("stage"),
      error: { reason: "bad-operator", field: "Stage", query: ">", operators: ["is", "is not", "is any of", "is none of"] },
    });
    expectError("stage ~ lost", "bad-operator", { query: "~" });
    expectError("value i s", "bad-operator", { query: "i" });
  });

  it("text fields reject unsupported symbols instead of searching for them", () => {
    // parse.ts: "foo > 5" reads as an attempt at an expression, and
    // "stage > 5" / "value != 5" are bad operators. A text field has no
    // > or != either, so "company != acme" must not become
    // "Company contains != acme" (a chip that matches nothing).
    expectError("company != acme", "bad-operator", { field: "Company", query: "!=" });
    expectError("company > 5", "bad-operator", { field: "Company", query: ">" });
  });
});

// ── Implied operators ───────────────────────────────────────────────────────

describe("implied operators", () => {
  it.each<[string, string, OperatorId, FilterValue]>([
    ["stage lost", "stage", "is", ["Lost"]],
    ["stage neg", "stage", "is", ["Negotiation"]],
    ["owner anna", "owner", "is", ["anna"]],
    ["stage lost, won", "stage", "any_of", ["Lost", "Won"]],
    ["stage lost or won", "stage", "any_of", ["Lost", "Won"]],
    ["company acme", "company", "contains", "acme"],
    ['company "acme"', "company", "contains", "acme"],
    ["value 50k", "value", "eq", 50000],
    ["value -5", "value", "eq", -5],
    ["value 10k-50k", "value", "between", [10000, 50000]],
    ["value 10k..50k", "value", "between", [10000, 50000]],
    ["value 10k to 50k", "value", "between", [10000, 50000]],
    ["close today", "closeDate", "today", null],
    ["close this week", "closeDate", "this_week", null],
    ["close this month", "closeDate", "this_month", null],
    ["close yesterday", "closeDate", "is", "2026-12-09"],
    ["close dec 20", "closeDate", "is", "2026-12-20"],
    ["close 2026-12-20", "closeDate", "is", "2026-12-20"],
    ["close dec 1 to dec 20", "closeDate", "between", ["2026-12-01", "2026-12-20"]],
    ["activity 14d", "lastActivity", "in_last", 14],
    ["activity 14 days", "lastActivity", "in_last", 14],
    ["activity 14 d", "lastActivity", "in_last", 14],
    ["activity 2w", "lastActivity", "in_last", 14],
    ["activity 1 month", "lastActivity", "in_last", 30],
    ["activity 3 mo", "lastActivity", "in_last", 90],
    ["activity 14d ago", "lastActivity", "older_than", 14],
    ["activity 14 days ago", "lastActivity", "older_than", 14],
  ])("%j → %s %s %j", (text, field, op, value) => {
    expect(run(text)).toMatchObject({ status: "complete", filter: { field, op, value }, explicitOp: false });
  });

  it("a bare number on a date field is not a filter (no unit, no date)", () => {
    // Spec silent: "14" could become "14d" or "14 Dec". It must not commit a chip.
    expect(run("activity 14").status).not.toBe("complete");
  });
});

// ── Partial states ──────────────────────────────────────────────────────────

describe("partial states", () => {
  describe("operator still being typed", () => {
    it.each([
      ["stage i", "stage", "i"],
      ["stage is", "stage", "is"],
      ["stage is not", "stage", "is not"],
      ["stage not", "stage", "not"],
      ["stage !", "stage", "!"],
      ["owner is", "owner", "is"],
      ["value i", "value", "i"],
      ["value is", "value", "is"],
      ["value mo", "value", "mo"],
      ["value more th", "value", "more th"],
      ["value less t", "value", "less t"],
      ["close i", "closeDate", "i"],
      ["close is", "closeDate", "is"],
      ["close bef", "closeDate", "bef"],
      ["activity las", "lastActivity", "las"],
      ["activity in", "lastActivity", "in"],
      ["activity in the", "lastActivity", "in the"],
      ["activity more", "lastActivity", "more"],
      ["company is", "company", "is"],
    ])("%j → operator", (text, id, query) => {
      expect(run(text)).toEqual({ status: "operator", field: byId(id), query });
    });

    // couldBeOperator's doc: "The typed words could still grow into an
    // operator ("is n" → "is not")". When the words after a shorter operator
    // are the start of a longer one and are not a valid value, the person is
    // still typing the operator: no error should flash.
    it.each([
      ["stage is no", "is not", "stage"],
      ["stage is any", "is any of", "stage"],
      ["owner is non", "is none of", "owner"],
      ["stage not i", "not in", "stage"],
      ["value is em", "is empty", "value"],
      ["value is b", "is between", "value"],
      ["value is l", "is less than", "value"],
      ["close is bef", "is before", "closeDate"],
      ["close is in", "is in the last", "closeDate"],
    ])("%j is still an operator (on its way to %s), not a bad value", (text, _, id) => {
      expect(run(text)).toMatchObject({ status: "operator", field: { id } });
    });

    it("a trailing space after whole operator words keeps the operator state", () => {
      // "activity in the " is on its way to "in the last"; without the space it
      // is already "operator". The space must not turn it into a bad operator.
      expect(run("activity in the ")).toMatchObject({ status: "operator", field: { id: "lastActivity" } });
    });

    it("text fields: the start of 'does not contain' is a search, with the operator suggested beside it", () => {
      // Any words are a valid "contains" search on a text field ("does not c"
      // could be real company text), so parse reads them as one. suggest()
      // still offers "does not contain" next to it.
      expect(run("company does not c")).toMatchObject({
        status: "complete",
        filter: { field: "company", op: "contains", value: "does not c" },
      });
      const items = suggest("company does not c", fields, ctx).items;
      expect(items[0]).toMatchObject({ kind: "filter", filter: { op: "contains", value: "does not c" } });
      expect(items.some((item) => item.kind === "operator" && item.op === "not_contains")).toBe(true);
    });

    it("a value that resolves wins over a longer operator ('stage is n' → Negotiation)", () => {
      expectFilter("stage is n", "stage", "is", ["Negotiation"]);
    });
  });

  describe("operator known, value missing", () => {
    it.each<[string, string, OperatorId]>([
      ["stage is ", "stage", "is"],
      ["stage is not ", "stage", "is_not"],
      ["owner is not ", "owner", "is_not"],
      ["stage not in", "stage", "none_of"],
      ["source in", "source", "any_of"],
      ["source in ", "source", "any_of"],
      ["company contains", "company", "contains"],
      ["company contains ", "company", "contains"],
      ["company is ", "company", "is"],
      ["company does not contain", "company", "not_contains"],
      ["value >", "value", "gt"],
      ["value > ", "value", "gt"],
      ["value is ", "value", "eq"],
      ["value between", "value", "between"],
      ["value between ", "value", "between"],
      ["close is ", "closeDate", "is"],
      ["close before", "closeDate", "before"],
      ["close before ", "closeDate", "before"],
      ["close <", "closeDate", "before"],
      ["close between", "closeDate", "between"],
      ["close in the last", "closeDate", "in_last"],
      ["activity last", "lastActivity", "in_last"],
      ["activity last ", "lastActivity", "in_last"],
      ["close more than", "closeDate", "older_than"],
    ])("%j → value %s %s", (text, id, op) => {
      expect(run(text)).toEqual({
        status: "value",
        field: byId(id),
        op,
        picked: [],
        query: "",
        explicitOp: true,
      });
    });
  });

  describe("value unfinished", () => {
    it("an ambiguous option waits for more letters", () => {
      // "l" is both Lead and Lost.
      expect(run("stage is l")).toMatchObject({ status: "value", op: "is", picked: [], query: "l" });
    });

    it("a list keeps what is settled in picked", () => {
      expect(run("owner is anna, ")).toMatchObject({ status: "value", op: "any_of", picked: ["anna"], query: "" });
      expect(run("owner is anna,")).toMatchObject({ status: "value", op: "any_of", picked: ["anna"], query: "" });
      expect(run("owner is anna, ben,")).toMatchObject({
        status: "value",
        op: "any_of",
        picked: ["anna", "ben"],
        query: "",
      });
      expect(run("stage is lead, l")).toMatchObject({ status: "value", op: "any_of", picked: ["Lead"], query: "l" });
      expect(run("owner is not anna, ")).toMatchObject({ status: "value", op: "none_of", picked: ["anna"] });
    });

    it("a list that ends in 'or' waits for the next option, like a trailing comma", () => {
      expect(run("owner is anna or ")).toMatchObject({
        status: "value",
        op: "any_of",
        picked: ["anna"],
        query: "",
      });
    });

    it("half a number range waits for the second bound", () => {
      expect(run("value between 10k")).toMatchObject({ status: "value", op: "between", query: "10k" });
      expect(run("value between 10k..")).toMatchObject({ status: "value", op: "between" });
      expect(run("value 10k..")).toMatchObject({ status: "value", op: "between", explicitOp: false });
      expect(run("value 10k –")).toMatchObject({ status: "value", op: "between" });
    });

    it.each(["value between 10k and ", "value between 10k and", "value between 10k to ", "value 10k to ", "value 10k-"])(
      "%j waits for the second bound instead of failing",
      (text) => {
        // parse.ts returns waiting("between") when a range has no second part;
        // "and", "to" and a bare dash must count as range separators too.
        expect(run(text)).toMatchObject({ status: "value", op: "between" });
      },
    );

    it("half a date range waits for the second day", () => {
      expect(run("close between dec 1")).toMatchObject({ status: "value", op: "between", query: "dec 1" });
      expect(run("close between dec 1..")).toMatchObject({ status: "value", op: "between" });
    });

    it.each(["close between dec 1 and ", "close between dec 1 to ", "close dec 1..", "close dec 1 to "])(
      "%j waits for the second day instead of failing",
      (text) => {
        expect(run(text)).toMatchObject({ status: "value", op: "between" });
      },
    );

    it.each([
      ["close this", "this"],
      ["close this w", "this w"],
      ["close is this m", "this m"],
      ["close is tod", "tod"],
    ])("%j is the start of a date keyword: waiting, not a bad date", (text, query) => {
      // "this" is on its way to "this week" / "this month" (the spec's own
      // "close this month"). suggest() offers keyword completions for a
      // "value" result with op "is", so parse must not call it a bad date.
      expect(run(text)).toMatchObject({ status: "value", field: { id: "closeDate" }, op: "is", query });
    });
  });
});

// ── Options ─────────────────────────────────────────────────────────────────

describe("option values", () => {
  it("owner is anna, ben → any of, with the earlier items in picked", () => {
    expect(run("owner is anna, ben")).toMatchObject({
      status: "complete",
      filter: { field: "owner", op: "any_of", value: ["anna", "ben"] },
      picked: ["anna"],
      query: "ben",
      explicitOp: true,
    });
  });

  it("an unfinished last item that points at one option completes", () => {
    expect(run("owner is anna, b")).toMatchObject({
      status: "complete",
      filter: { op: "any_of", value: ["anna", "ben"] },
      picked: ["anna"],
      query: "b",
    });
  });

  it.each(["owner is anna or ben", "owner is anna OR ben", "owner is anna,ben", "owner is anna ,  ben"])(
    "%j → any of anna, ben",
    (text) => {
      expectFilter(text, "owner", "any_of", ["anna", "ben"]);
    },
  );

  it("empty items in a list are skipped", () => {
    expectFilter("owner is anna, , ben", "owner", "any_of", ["anna", "ben"]);
    expectFilter("owner is ,anna", "owner", "is", ["anna"]);
  });

  it("duplicates collapse", () => {
    expectFilter("owner is Anna, anna", "owner", "is", ["anna"]);
    expectFilter("stage is won, lost, won", "stage", "any_of", ["Won", "Lost"]);
  });

  it("options match by label, later word, value, alias; case and accents folded", () => {
    expectFilter("owner is anna kovalenko", "owner", "is", ["anna"]);
    expectFilter("owner is kovalenko", "owner", "is", ["anna"]);
    expectFilter("owner is ANNA", "owner", "is", ["anna"]);
    expectFilter("stage is NEGOTIATION", "stage", "is", ["Negotiation"]);
    expectFilter("stage is négotiation", "stage", "is", ["Negotiation"]);
    expectFilter("region europe", "region", "is", ["emea"], [region]);
    expectFilter("region is usa", "region", "is", ["us"], [region]);
    expectFilter("region is us", "region", "is", ["us"], [region]);
    expectFilter("region is america, europe", "region", "any_of", ["us", "emea"], [region]);
  });

  it("'owner is a' picks Anna: a label start beats a later word (Farid Aziz)", () => {
    expectFilter("owner is a", "owner", "is", ["anna"]);
  });

  it("unknown options are errors naming the item that didn't fit", () => {
    expect(run("owner is zed")).toEqual({
      status: "invalid",
      field: byId("owner"),
      op: "is",
      error: { reason: "unknown-option", field: "Owner", query: "zed" },
    });
    expectError("owner is anna, zed", "unknown-option", { query: "zed" });
    expectError("owner is anna, zed, ben", "unknown-option", { query: "zed" });
    expectError("stage is x", "unknown-option", { query: "x" });
    // "stage is o" is not an error yet: it is on its way to "is one of".
    expect(run("stage is o")).toMatchObject({ status: "operator", field: { id: "stage" } });
    expectError("owner is anna and ben", "unknown-option");
  });

  it("an ambiguous item before the end of a list is an error", () => {
    expectError("stage is l, lead", "unknown-option", { query: "l" });
  });

  it("trailing whitespace after a complete value is fine", () => {
    expectFilter("stage is lost ", "stage", "is", ["Lost"]);
    expectFilter("owner is anna ", "owner", "is", ["anna"]);
  });

  it("an option whose label starts with an operator word keeps its meaning", () => {
    // filterToText writes "Status is Not started". It must not come back as
    // "is not Started": that inverts the filter.
    expectFilter("Status is Not started", "status", "is", ["ns"], [status]);
    expectFilter("status is in progress", "status", "is", ["ip"], [status]);
    expectFilter("status is none", "status", "is", ["none"], [status]);
  });
});

// ── Numbers ─────────────────────────────────────────────────────────────────

describe("number values in expressions", () => {
  it.each<[string, number]>([
    ["50k", 50000],
    ["50K", 50000],
    ["50 k", 50000],
    ["1.5m", 1500000],
    ["1M", 1000000],
    ["$50,000", 50000],
    ["12,500", 12500],
    ["-5", -5],
    ["+5", 5],
    [".5k", 500],
    ["1.1k", 1100],
    ["2.3m", 2300000],
    ["€500", 500],
    ["500 USD", 500],
    ["1_000", 1000],
    ["0", 0],
  ])("value > %s → %d", (text, n) => {
    expectFilter(`value > ${text}`, "value", "gt", n);
  });

  it.each(["abc", "5x", "5k5", "1e3", "Infinity", "NaN", "--5", "(5)", "50kk"])("value > %s is a bad number", (text) => {
    expect(run(`value > ${text}`)).toEqual({
      status: "invalid",
      field: byId("value"),
      op: "gt",
      error: { reason: "bad-number", field: "Value", query: text },
    });
  });

  it("a bad implied number reports eq", () => {
    expect(run("value abc")).toMatchObject({ status: "invalid", op: "eq", error: { reason: "bad-number" } });
  });

  it("text after 'is empty' is unexpected", () => {
    expect(run("value is empty 5")).toMatchObject({
      status: "invalid",
      op: "empty",
      error: { reason: "unexpected-text", field: "Value", query: "5" },
    });
  });

  describe("ranges", () => {
    it.each<[string, [number, number]]>([
      ["value between 10k and 50k", [10000, 50000]],
      ["value is between 10k and 50k", [10000, 50000]],
      ["value between 10k AND 50k", [10000, 50000]],
      ["value between 10k..50k", [10000, 50000]],
      ["value between 10k to 50k", [10000, 50000]],
      ["value 10k..50k", [10000, 50000]],
      ["value 10k to 50k", [10000, 50000]],
      ["value 10k-50k", [10000, 50000]],
      ["value 10k - 50k", [10000, 50000]],
      ["value 10k – 50k", [10000, 50000]],
      ["value 10k—50k", [10000, 50000]],
      ["value $10,000-$50,000", [10000, 50000]],
      ["value 1.5k-2.5k", [1500, 2500]],
      ["value -10--5", [-10, -5]],
      ["value -10 - -5", [-10, -5]],
      ["value -5-10", [-5, 10]],
      ["value between 10k and 10k", [10000, 10000]],
    ])("%j → between %j", (text, range) => {
      expectFilter(text, "value", "between", range);
    });

    it.each(["value between 50k and 10k", "value 50k-10k", "value 50k..10k", "value 50k to 10k"])(
      "swapped bounds are put in order: %j",
      (text) => {
        expectFilter(text, "value", "between", [10000, 50000]);
      },
    );

    it.each(["value between abc and 5", "value between 5 and abc", "value between abc", "value 5..abc"])(
      "%j is a bad number",
      (text) => {
        expect(run(text)).toMatchObject({ status: "invalid", op: "between", error: { reason: "bad-number" } });
      },
    );
  });
});

describe("parseNumberText", () => {
  it.each<[string, number]>([
    ["50k", 50000],
    ["50K", 50000],
    ["1.5m", 1500000],
    ["1M", 1000000],
    ["2b", 2000000000],
    ["$1.5m", 1500000],
    ["$50,000", 50000],
    ["12,500", 12500],
    ["-5", -5],
    ["+5", 5],
    [".5k", 500],
    ["0.07k", 70],
    ["1.1k", 1100],
    ["2.3m", 2300000],
    ["$-5", -5],
    ["500€", 500],
    ["£1k", 1000],
    ["¥100", 100],
    ["$ 50k", 50000],
    ["500usd", 500],
    ["500 USD", 500],
    ["1_000", 1000],
    ["1 000", 1000],
    ["  42  ", 42],
    ["007", 7],
    ["0", 0],
    ["1.", 1],
  ])("%j → %d", (text, n) => {
    expect(parseNumberText(text)).toBe(n);
  });

  it("float noise is rounded away", () => {
    expect(parseNumberText("0.1")).toBe(0.1);
    expect(parseNumberText("1.0000004")).toBe(1);
  });

  it.each(["", "   ", "k", ".", "-", "$", "abc", "1e3", "0x10", "1/2", "50kk", "5%", "1.2.3", "Infinity", "NaN", "--5", "5k5", "USD 500"])(
    "%j → null",
    (text) => {
      expect(parseNumberText(text)).toBeNull();
    },
  );

  it("a minus sign before the currency symbol is still a number", () => {
    // Doc: "Null if not a number". "$-5" parses; "-$5" is the more common way
    // to write the same amount.
    expect(parseNumberText("-$5")).toBe(-5);
  });
});

// ── Dates ───────────────────────────────────────────────────────────────────

describe("date values in expressions", () => {
  it.each<[string, string]>([
    ["close today", "today"],
    ["close is today", "today"],
    ["close TODAY", "today"],
    ["close this week", "this_week"],
    ["close This Week", "this_week"],
    ["close this  month", "this_month"],
  ])("%j → %s (relative, no fixed day)", (text, op) => {
    expectFilter(text, "closeDate", op as OperatorId, null);
  });

  it.each<[string, string]>([
    ["yesterday", "2026-12-09"],
    ["tomorrow", "2026-12-11"],
    ["2026-12-20", "2026-12-20"],
    ["2026/12/20", "2026-12-20"],
    ["2026-1-5", "2026-01-05"],
    ["dec 20", "2026-12-20"],
    ["Dec 20", "2026-12-20"],
    ["dec. 20", "2026-12-20"],
    ["dec 20th", "2026-12-20"],
    ["20 dec", "2026-12-20"],
    ["1st jan", "2026-01-01"],
    ["December 20 2027", "2027-12-20"],
    ["december 20, 2027", "2027-12-20"],
    ["20 December 2027", "2027-12-20"],
    ["31 dec 2026", "2026-12-31"],
    ["1 jan 2027", "2027-01-01"],
    ["2028-02-29", "2028-02-29"],
    ["1000-01-01", "1000-01-01"],
  ])("close %s → is %s", (text, iso) => {
    expectFilter(`close ${text}`, "closeDate", "is", iso);
  });

  it.each(["feb 30", "2026-02-30", "2026-13-01", "2026-00-10", "2026-12-00", "2027-02-29", "feb 29", "dec 32", "0 dec", "apr 31", "2026-04-31", "0999-01-01", "foo", "today extra"])(
    "close %s is a bad date",
    (text) => {
      expect(run(`close ${text}`)).toMatchObject({
        status: "invalid",
        field: { id: "closeDate" },
        op: "is",
        error: { reason: "bad-date", field: "Close date", query: text },
      });
    },
  );

  it("before / after with a bad day", () => {
    expectError("close before foo", "bad-date", { query: "foo" });
    expect(run("close after 2026-02-30")).toMatchObject({ status: "invalid", op: "after", error: { reason: "bad-date" } });
    expect(run("close > foo")).toMatchObject({ status: "invalid", op: "after", error: { reason: "bad-date" } });
    expectError("close before 2026-12-20 extra", "bad-date");
  });

  it("days: last N days, in the last 2 weeks, more than 14 days ago", () => {
    expectFilter("activity last 7 days", "lastActivity", "in_last", 7);
    expectFilter("activity in the last 2 weeks", "lastActivity", "in_last", 14);
    expectFilter("activity in the last 7d", "lastActivity", "in_last", 7);
    expectFilter("activity in the last 1 day", "lastActivity", "in_last", 1);
    expectFilter("activity last 7", "lastActivity", "in_last", 7);
    expectFilter("activity is last 7 days", "lastActivity", "in_last", 7);
    expectFilter("activity more than 14 days ago", "lastActivity", "older_than", 14);
    expectFilter("activity is more than 14 days ago", "lastActivity", "older_than", 14);
    expectFilter("activity more than 2 weeks ago", "lastActivity", "older_than", 14);
    expectFilter("activity older than 1 month", "lastActivity", "older_than", 30);
    expectFilter("activity more than 14", "lastActivity", "older_than", 14);
  });

  it.each(["close in the last foo", "close in the last -5 days", "close in the last 1.5 days", "close more than 14 years", "activity last foo"])(
    "%j is bad days",
    (text) => {
      expect(run(text)).toMatchObject({ status: "invalid", error: { reason: "bad-days" } });
    },
  );

  describe("between", () => {
    it.each<[string, [string, string]]>([
      ["close between dec 1 and dec 20", ["2026-12-01", "2026-12-20"]],
      ["close is between dec 1 and dec 20", ["2026-12-01", "2026-12-20"]],
      ["close between 2026-12-01 and 2026-12-20", ["2026-12-01", "2026-12-20"]],
      ["close dec 1 to dec 20", ["2026-12-01", "2026-12-20"]],
      ["close dec 1..dec 20", ["2026-12-01", "2026-12-20"]],
      ["close 2026-12-01..2026-12-20", ["2026-12-01", "2026-12-20"]],
      ["close 2026-12-01 - 2026-12-20", ["2026-12-01", "2026-12-20"]],
      ["close 2026-12-01 – 2026-12-20", ["2026-12-01", "2026-12-20"]],
      ["close between yesterday and tomorrow", ["2026-12-09", "2026-12-11"]],
      ["close between 2026-12-20 and jan 5 2027", ["2026-12-20", "2027-01-05"]],
      ["close between feb 28 2028 and mar 1 2028", ["2028-02-28", "2028-03-01"]],
    ])("%j → %j", (text, range) => {
      expectFilter(text, "closeDate", "between", range);
    });

    it.each(["close between dec 20 and dec 1", "close dec 20 to dec 1", "close 2026-12-20..2026-12-01"])(
      "swapped days are put in order: %j",
      (text) => {
        expectFilter(text, "closeDate", "between", ["2026-12-01", "2026-12-20"]);
      },
    );

    it.each(["close between foo", "close between dec 1 and foo", "close between feb 30 and mar 2", "close dec 1 to foo"])(
      "%j is a bad date",
      (text) => {
        expect(run(text)).toMatchObject({ status: "invalid", op: "between", error: { reason: "bad-date" } });
      },
    );

    it("a range without years stays in this year, with the bounds put in order", () => {
      // Days without a year are this year, and swapped bounds are ordered.
      // Reading "Dec 20 to Jan 5" as running into next year is an open
      // decision for Harry (see the todo below), not current behaviour.
      expectFilter("close dec 20 to jan 5", "closeDate", "between", ["2026-01-05", "2026-12-20"]);
      expectFilter("close between dec 20 and jan 5", "closeDate", "between", ["2026-01-05", "2026-12-20"]);
    });

    it.todo("decide: a range that crosses New Year without years runs forward into next year (Dec 20 – Jan 5, 2027)");

    it.each([
      "close dec 1 - 20",
      "close dec 1-20",
      "close Dec 1st – 20th",
      "close dec 1 to 20",
      "close between dec 1 and 20",
      "close 1 - 20 dec",
      "close 2026-12-01 to 20",
    ])("a range inside one month can leave the month off one side: %j", (text) => {
      expectFilter(text, "closeDate", "between", ["2026-12-01", "2026-12-20"]);
    });

    it("a same-month range keeps the year it was given", () => {
      expectFilter("close dec 1 2027 - 20", "closeDate", "between", ["2027-12-01", "2027-12-20"]);
    });

    it.each(["close dec 1 - 32", "close feb 1 - 30", "close 1 - 20"])("%j is a bad date", (text) => {
      expectError(text, "bad-date");
    });
  });

  it("parse resolves relative days against ctx.now", () => {
    const newYear = { now: new Date(2027, 0, 1, 0, 0, 0) };
    expect(parse("close yesterday", fields, newYear)).toMatchObject({ filter: { value: "2026-12-31" } });
    expect(parse("close dec 31", fields, newYear)).toMatchObject({ filter: { value: "2027-12-31" } });
    expect(parse("close feb 29", fields, { now: new Date(2028, 0, 10) })).toMatchObject({
      filter: { op: "is", value: "2028-02-29" },
    });
  });

  it("weekStartsOn doesn't change what 'this week' parses to", () => {
    for (const weekStartsOn of [0, 1] as const) {
      expect(parse("close this week", fields, { now: NOW, weekStartsOn })).toMatchObject({
        status: "complete",
        filter: { field: "closeDate", op: "this_week", value: null },
      });
    }
  });
});

describe("parseDayText", () => {
  it.each<[string, string]>([
    ["today", "2026-12-10"],
    [" Today ", "2026-12-10"],
    ["TODAY", "2026-12-10"],
    ["yesterday", "2026-12-09"],
    ["tomorrow", "2026-12-11"],
    ["2026-12-20", "2026-12-20"],
    ["2026/12/20", "2026-12-20"],
    ["2026-1-5", "2026-01-05"],
    ["Dec 20", "2026-12-20"],
    ["20 Dec", "2026-12-20"],
    ["dec. 20", "2026-12-20"],
    ["December 20 2027", "2027-12-20"],
    ["december 20, 2027", "2027-12-20"],
    ["20 December 2027", "2027-12-20"],
    ["sept 5", "2026-09-05"],
    ["sep 5", "2026-09-05"],
    ["mar 5", "2026-03-05"],
    ["may 5", "2026-05-05"],
    ["jun 5", "2026-06-05"],
    ["jul 5", "2026-07-05"],
    ["decem 5", "2026-12-05"],
    ["1st jan", "2026-01-01"],
    ["2nd feb", "2026-02-02"],
    ["3rd mar", "2026-03-03"],
    ["jan 31", "2026-01-31"],
    ["nov 30", "2026-11-30"],
    ["2026-12-31", "2026-12-31"],
    ["feb 29 2028", "2028-02-29"],
    ["29 feb 2028", "2028-02-29"],
    ["2028-02-29", "2028-02-29"],
    ["14d ago", "2026-11-26"],
    ["14 days ago", "2026-11-26"],
    ["1 day ago", "2026-12-09"],
    ["14d", "2026-11-26"],
    ["0d", "2026-12-10"],
    ["10d ago", "2026-11-30"],
    ["40 days ago", "2026-10-31"],
  ])("%j → %s", (text, iso) => {
    expect(parseDayText(text, ctx)).toBe(iso);
  });

  it.each(["", "foo", "dec", "20", "ma 5", "ju 5", "decembers 5", "feb 30", "feb 29", "2026-02-30", "2026-13-01", "2026-00-10", "2026-12-00", "2027-02-29", "apr 31", "jun 31", "2026-04-31", "dec 32", "0 dec", "0999-01-01", "99999-01-01", "2026-12-20T10:00"])(
    "%j → null",
    (text) => {
      expect(parseDayText(text, ctx)).toBeNull();
    },
  );

  describe("relative days are calendar days, whatever the clock or timezone", () => {
    it.each<[string, Date]>([
      ["midnight", new Date(2026, 11, 10, 0, 0, 0, 0)],
      ["one millisecond before midnight", new Date(2026, 11, 10, 23, 59, 59, 999)],
      ["mid afternoon", NOW],
    ])("today at %s is 2026-12-10", (_, now) => {
      expect(parseDayText("today", { now })).toBe("2026-12-10");
      expect(parseDayText("yesterday", { now })).toBe("2026-12-09");
      expect(parseDayText("tomorrow", { now })).toBe("2026-12-11");
    });

    it.each<[string, Date, string, string]>([
      // [label, now, yesterday, tomorrow]
      ["year end", new Date(2026, 11, 31, 23, 59), "2026-12-30", "2027-01-01"],
      ["year start", new Date(2027, 0, 1, 0, 0), "2026-12-31", "2027-01-02"],
      ["month end (30 days)", new Date(2026, 10, 30, 12), "2026-11-29", "2026-12-01"],
      ["month start", new Date(2026, 11, 1, 12), "2026-11-30", "2026-12-02"],
      ["leap day eve", new Date(2028, 1, 28, 12), "2028-02-27", "2028-02-29"],
      ["day after a leap day", new Date(2028, 2, 1, 12), "2028-02-29", "2028-03-02"],
      ["Mar 1 in a common year", new Date(2027, 2, 1, 12), "2027-02-28", "2027-03-02"],
      ["EU DST start (Mar 29 2026)", new Date(2026, 2, 29, 12), "2026-03-28", "2026-03-30"],
      ["EU DST end (Oct 25 2026)", new Date(2026, 9, 25, 12), "2026-10-24", "2026-10-26"],
      ["US DST start (Mar 8 2026)", new Date(2026, 2, 8, 12), "2026-03-07", "2026-03-09"],
      ["US DST end (Nov 1 2026)", new Date(2026, 10, 1, 12), "2026-10-31", "2026-11-02"],
      ["just after midnight on EU DST start", new Date(2026, 2, 29, 0, 30), "2026-03-28", "2026-03-30"],
    ])("%s", (_, now, yesterday, tomorrow) => {
      expect(parseDayText("yesterday", { now })).toBe(yesterday);
      expect(parseDayText("tomorrow", { now })).toBe(tomorrow);
    });

    it("N days ago across a year boundary and a DST change", () => {
      expect(parseDayText("14d ago", { now: new Date(2027, 0, 5, 9) })).toBe("2026-12-22");
      expect(parseDayText("30 days ago", { now: new Date(2026, 3, 15, 12) })).toBe("2026-03-16");
      expect(parseDayText("1 day ago", { now: new Date(2026, 2, 30, 0, 15) })).toBe("2026-03-29");
    });

    it("a day without a year takes the year of now", () => {
      expect(parseDayText("dec 20", { now: new Date(2027, 5, 1) })).toBe("2027-12-20");
      expect(parseDayText("feb 29", { now: new Date(2028, 5, 1) })).toBe("2028-02-29");
      expect(parseDayText("feb 29", { now: new Date(2027, 5, 1) })).toBeNull();
    });
  });

  describe("without a context it uses the current time", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it("today is the local day of the system clock", () => {
      vi.useFakeTimers();
      vi.setSystemTime(NOW);
      expect(parseDayText("today")).toBe("2026-12-10");
      expect(parseDayText("yesterday")).toBe("2026-12-09");
      expect(parse("close yesterday", fields)).toMatchObject({ filter: { value: "2026-12-09" } });
    });
  });
});

describe("parseDaysText", () => {
  it.each<[string, number]>([
    ["14", 14],
    ["14d", 14],
    ["14days", 14],
    ["14 days", 14],
    ["14 DAYS", 14],
    ["  14  days  ", 14],
    ["1 day", 1],
    ["0", 0],
    ["2w", 14],
    ["2 weeks", 14],
    ["2wk", 14],
    ["2wks", 14],
    ["1 week", 7],
    ["1 month", 30],
    ["2 months", 60],
    ["3mo", 90],
    ["3mos", 90],
    ["14 days ago", 14],
    ["14d ago", 14],
  ])("%j → %d", (text, n) => {
    expect(parseDaysText(text)).toBe(n);
  });

  it.each(["", "d", "-5", "1.5", "14 years", "14 dayz", "14 m", "14 h", "two weeks", "abc", "14 days ago ago"])(
    "%j → null",
    (text) => {
      expect(parseDaysText(text)).toBeNull();
    },
  );
});

// ── Text values ─────────────────────────────────────────────────────────────

describe("text values", () => {
  it.each<[string, string]>([
    ['company contains "acme labs"', "acme labs"],
    ["company contains 'acme'", "acme"],
    ["company contains “acme”", "acme"],
    ["company contains ‘acme’", "acme"],
    ['company contains "acme', "acme"],
    ['company contains "is empty"', "is empty"],
    ['company contains " spaced "', "spaced"],
    ["company contains   acme  ", "acme"],
    ["company contains it's", "it's"],
  ])("%s → %j", (text, value) => {
    expectFilter(text, "company", "contains", value);
  });

  it("values keep their case and accents (matching folds them later)", () => {
    expectFilter("DEAL NAME CONTAINS Foo", "name", "contains", "Foo");
    expectFilter("company contains café", "company", "contains", "café");
    expectFilter("company is Café Olé", "company", "is", "Café Olé");
  });

  it("text has no 'is not': the words after 'is' are the value", () => {
    expectFilter("company is not acme", "company", "is", "not acme");
  });

  it("text after 'is empty' is unexpected", () => {
    expect(run("company is empty now")).toMatchObject({
      status: "invalid",
      op: "empty",
      error: { reason: "unexpected-text", query: "now" },
    });
  });

  it("whitespace-only quoted text is not a value", () => {
    expect(run('company contains "  "').status).not.toBe("complete");
  });
});

// ── Robustness ──────────────────────────────────────────────────────────────

describe("never throws", () => {
  const prefixes = ["", "stage ", "stage is ", "owner is anna, ", "value ", "value between ", "close ", "close between ", "company ", "activity in the last "];
  const tails = [
    "(",
    "[x",
    "\\",
    "*",
    ".*",
    "?",
    "$",
    "^",
    "🙂",
    "((((",
    "!",
    "!!",
    "=",
    "<",
    ">",
    "≠",
    "~",
    "''",
    '"',
    "“",
    ",",
    ", ,",
    "or",
    "..",
    "-",
    "--",
    "–",
    "and",
    "to",
    "1e999",
    "9".repeat(400),
    "a ".repeat(500),
    "\u0000",
    "​",
    "constructor",
    "__proto__",
    "toString",
  ];

  it("returns a known status for every combination", () => {
    const statuses = new Set(["empty", "text", "field", "operator", "value", "complete", "invalid"]);
    for (const prefix of prefixes) {
      for (const tail of tails) {
        const text = prefix + tail;
        let result: ReturnType<typeof run> | undefined;
        expect(() => {
          result = run(text);
        }, text).not.toThrow();
        expect(statuses.has(result!.status), text).toBe(true);
        if (result!.status === "complete") {
          // A complete result is always a clean, usable filter.
          expect(normalizeFilter(result!.filter, result!.field as FieldDef), text).toEqual(result!.filter);
        }
      }
    }
  });

  it("handles very long input", () => {
    const text = "company contains " + "x".repeat(20_000);
    expect(run(text)).toMatchObject({ status: "complete", filter: { op: "contains" } });
  });
});

// ── Round trip: parse(filterToText(F)) gives back F ─────────────────────────

describe("round trip through filterToText", () => {
  const all: FieldDef[] = [...(fields as FieldDef[]), status, client, region, notes];
  const fieldOf = (filter: Filter) => all.find((field) => field.id === filter.field)!;

  const roundTrip = (filter: Filter) => {
    const text = filterToText(filter, fieldOf(filter));
    const result = parse(text, all, ctx);
    return { text, result };
  };

  const filters: Filter[] = [
    // text
    { field: "company", op: "contains", value: "acme" },
    { field: "company", op: "not_contains", value: "acme labs" },
    { field: "company", op: "is", value: "Café Olé" },
    { field: "company", op: "is", value: "not acme" },
    { field: "company", op: "empty", value: null },
    { field: "company", op: "contains", value: "it's" },
    { field: "company", op: "contains", value: "50k" },
    { field: "company", op: "contains", value: "today" },
    { field: "notes", op: "contains", value: "is empty" },
    { field: "notes", op: "contains", value: "does not contain" },
    { field: "name", op: "contains", value: "> 5" },
    { field: "name", op: "contains", value: "Northwind · Pilot" },
    // option
    { field: "stage", op: "is", value: ["Lost"] },
    { field: "stage", op: "is_not", value: ["Lost"] },
    { field: "stage", op: "any_of", value: ["Won", "Lost"] },
    { field: "stage", op: "none_of", value: ["Won", "Lost"] },
    { field: "stage", op: "any_of", value: ["Lead", "Qualified", "Proposal", "Negotiation", "Won", "Lost"] },
    { field: "owner", op: "is", value: ["farid"] },
    { field: "owner", op: "any_of", value: ["anna", "ben", "carla", "farid"] },
    { field: "owner", op: "none_of", value: ["carla", "anna"] },
    { field: "source", op: "is", value: ["Inbound"] },
    { field: "client", op: "is", value: ["acme"] },
    { field: "client", op: "is", value: ["rd"] },
    { field: "client", op: "any_of", value: ["acme", "rd"] },
    { field: "region", op: "is", value: ["us"] },
    { field: "status", op: "is", value: ["ip"] },
    { field: "status", op: "is", value: ["none"] },
    { field: "status", op: "none_of", value: ["none", "done"] },
    // number
    { field: "value", op: "gt", value: 50000 },
    { field: "value", op: "lt", value: 1500000 },
    { field: "value", op: "eq", value: 12345 },
    { field: "value", op: "eq", value: -5 },
    { field: "value", op: "eq", value: 0 },
    { field: "value", op: "eq", value: 0.5 },
    { field: "value", op: "gt", value: 1234.5678 },
    { field: "value", op: "gt", value: 250000 },
    { field: "value", op: "gt", value: 1e21 },
    { field: "value", op: "between", value: [10000, 50000] },
    { field: "value", op: "between", value: [-10, -5] },
    { field: "value", op: "between", value: [-1000, 1000] },
    { field: "value", op: "between", value: [1500, 2500] },
    { field: "value", op: "empty", value: null },
    // date
    { field: "closeDate", op: "is", value: "2026-12-20" },
    { field: "closeDate", op: "is", value: "2028-02-29" },
    { field: "closeDate", op: "before", value: "2026-12-20" },
    { field: "closeDate", op: "after", value: "2027-01-15" },
    { field: "closeDate", op: "between", value: ["2026-12-01", "2026-12-31"] },
    { field: "closeDate", op: "between", value: ["2026-12-20", "2027-01-05"] },
    { field: "closeDate", op: "today", value: null },
    { field: "closeDate", op: "this_week", value: null },
    { field: "closeDate", op: "this_month", value: null },
    { field: "lastActivity", op: "in_last", value: 7 },
    { field: "lastActivity", op: "in_last", value: 1 },
    { field: "lastActivity", op: "in_last", value: 90 },
    { field: "lastActivity", op: "older_than", value: 14 },
    { field: "lastActivity", op: "older_than", value: 1 },
  ];

  it.each(filters.map((filter) => [filterToText(filter, fieldOf(filter)), filter] as const))("%s", (_, filter) => {
    const { text, result } = roundTrip(filter);
    expect(result, text).toMatchObject({ status: "complete" });
    expect(result.status === "complete" && result.filter, text).toEqual(filter);
  });

  // filterToText's doc: "Text that the parser turns back into this exact filter."
  it.each<Filter>([
    { field: "status", op: "is", value: ["ns"] },
    { field: "status", op: "any_of", value: ["ns", "done"] },
  ])("option labels that start with an operator word: $value", (filter) => {
    const { text, result } = roundTrip(filter);
    expect(result.status === "complete" && result.filter, text).toEqual(filter);
  });

  it.each<Filter>([
    { field: "company", op: "is", value: "empty" },
    { field: "company", op: "is", value: "blank" },
    { field: "company", op: "contains", value: '"quoted"' },
  ])("text values that read like an operator or are quoted: $op $value", (filter) => {
    const { text, result } = roundTrip(filter);
    expect(result.status === "complete" && result.filter, text).toEqual(filter);
  });

  it.each<Filter>([
    { field: "value", op: "gt", value: 0.0000001 },
    { field: "value", op: "eq", value: 0.1234567 },
  ])("very small or very precise numbers: $value", (filter) => {
    // compactNumber's doc: "Always parses back exactly."
    const { text, result } = roundTrip(filter);
    expect(result.status === "complete" && result.filter, text).toEqual(filter);
  });
});

// ── Exported helpers from parse.ts ──────────────────────────────────────────

describe("matchFields", () => {
  it("empty text lists every field in order", () => {
    expect(matchFields("", fields).map((f) => f.id)).toEqual(fields.map((f) => f.id));
    expect(matchFields("   ", fields).map((f) => f.id)).toEqual(fields.map((f) => f.id));
  });

  it.each<[string, string[]]>([
    ["c", ["company", "closeDate"]],
    ["S", ["stage", "source"]],
    ["act", ["lastActivity"]],
    ["name", ["name"]],
    ["date", ["closeDate"]],
    ["stage", ["stage"]],
    [" co ", ["company"]],
    ["last a", ["lastActivity"]],
    ["zzz", []],
  ])("%j → %j", (query, ids) => {
    expect(matchFields(query, fields).map((f) => f.id)).toEqual(ids);
  });
});

describe("matchOperators", () => {
  it.each<[string, string, OperatorId[]]>([
    ["is n", "stage", ["is_not", "none_of"]],
    ["", "stage", ["is", "is_not", "any_of", "none_of"]],
    ["not", "stage", ["is_not", "none_of"]],
    [">", "value", ["gt"]],
    ["more", "value", ["gt"]],
    ["in", "closeDate", ["in_last"]],
    ["does", "company", ["not_contains"]],
    ["zzz", "stage", []],
  ])("%j on %s → %j", (query, id, ops) => {
    expect(matchOperators(query, byId(id))).toEqual(ops);
  });
});

describe("matchOptions", () => {
  it("empty text matches every option at rank 1, in order", () => {
    expect(matchOptions("", byId("stage")).map((m) => [m.option.value, m.rank])).toEqual(
      ["Lead", "Qualified", "Proposal", "Negotiation", "Won", "Lost"].map((v) => [v, 1]),
    );
  });

  it.each<[string, string, [string, number][]]>([
    ["a", "owner", [["anna", 1], ["farid", 2]]],
    ["l", "stage", [["Lead", 1], ["Lost", 1]]],
    ["lost", "stage", [["Lost", 0]]],
    ["LOST", "stage", [["Lost", 0]]],
    ["kov", "owner", [["anna", 2]]],
    ["anna kovalenko", "owner", [["anna", 0]]],
    ["zzz", "stage", []],
  ])("%j on %s → %j", (query, id, expected) => {
    expect(matchOptions(query, byId(id)).map((m) => [m.option.value, m.rank])).toEqual(expected);
  });

  it("aliases count", () => {
    expect(matchOptions("europe", region).map((m) => m.option.value)).toEqual(["emea"]);
  });
});
