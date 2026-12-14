import { describe, expect, it } from "vitest";
import {
  applyPatch,
  cleanLabel,
  DEFAULT_PRESET_ITEMS,
  isEdited,
  MAX_PRESET_LABEL,
  MAX_PRESETS,
  sameConfig,
  THEME_PRESETS,
  validateConfig,
  validPresetItem,
  type DemoConfig,
} from "@/demo/config";

const theme1 = THEME_PRESETS["theme-1"];
const clone = (config: DemoConfig): Record<string, unknown> => JSON.parse(JSON.stringify(config));
const withChange = (change: (raw: Record<string, unknown>) => void) => {
  const raw = clone(theme1);
  change(raw);
  return raw;
};

describe("validateConfig", () => {
  it("accepts every theme preset as it is", () => {
    for (const preset of Object.values(THEME_PRESETS)) {
      const valid = validateConfig(clone(preset));
      expect(valid).toEqual(preset);
      expect(JSON.stringify(valid)).toBe(JSON.stringify(preset));
    }
  });

  it("puts keys in one order and drops unknown ones", () => {
    const shuffled = Object.fromEntries(Object.entries(clone(theme1)).reverse());
    const valid = validateConfig({ ...shuffled, extra: 1 });
    expect(JSON.stringify(valid)).toBe(JSON.stringify(theme1));
  });

  it("rejects anything that isn't a configuration", () => {
    for (const raw of [null, undefined, "theme-1", 4, [], [theme1]]) expect(validateConfig(raw)).toBeNull();
  });

  it("rejects a missing or unknown choice", () => {
    const breaks: ((raw: Record<string, unknown>) => void)[] = [
      (raw) => delete raw.accent,
      (raw) => (raw.base = "theme-9"),
      (raw) => (raw.base = "saas"),
      (raw) => (raw.accent = "pink"),
      (raw) => (raw.corners = "round"),
      (raw) => (raw.density = 2),
      (raw) => (raw.font = "Inter"),
      (raw) => (raw.chipShape = "square"),
      (raw) => (raw.fieldIcons = "yes"),
      (raw) => (raw.wording = null),
      (raw) => (raw.showCounts = 1),
      (raw) => (raw.barStyle = "card"),
      (raw) => (raw.view = "list"),
      (raw) => (raw.hotkey = undefined),
      (raw) => (raw.presets = null),
      (raw) => ((raw.presets as Record<string, unknown>).style = "chips"),
      (raw) => ((raw.presets as Record<string, unknown>).enabled = "true"),
    ];
    for (const change of breaks) expect(validateConfig(withChange(change)), change.toString()).toBeNull();
  });

  it("rejects numbers out of range or not whole", () => {
    for (const value of [0, 9, 2.5, "4", NaN]) expect(validateConfig(withChange((raw) => (raw.maxVisibleChips = value)))).toBeNull();
    for (const value of [999, 30001, 5000.5, Infinity]) expect(validateConfig(withChange((raw) => (raw.undoTimeout = value)))).toBeNull();
    expect(validateConfig(withChange((raw) => (raw.maxVisibleChips = 1)))?.maxVisibleChips).toBe(1);
    expect(validateConfig(withChange((raw) => (raw.undoTimeout = 30000)))?.undoTimeout).toBe(30000);
  });

  it("rejects broken preset lists", () => {
    const items = (raw: Record<string, unknown>) => (raw.presets as { items: unknown[] }).items;
    const breaks: ((raw: Record<string, unknown>) => void)[] = [
      (raw) => items(raw).push({ ...DEFAULT_PRESET_ITEMS[0] }), // the same id twice
      (raw) => items(raw).push(...Array.from({ length: MAX_PRESETS }, (_, i) => ({ id: `p${i}`, label: "P", filters: [] }))),
      (raw) => items(raw).push({ id: "x", label: "   ", filters: [] }),
      (raw) => items(raw).push({ id: "x", label: "a".repeat(MAX_PRESET_LABEL + 1), filters: [] }),
      (raw) => items(raw).push({ id: "", label: "Empty id", filters: [] }),
      (raw) => items(raw).push({ id: "x", label: "No filters" }),
      (raw) => items(raw).push({ id: "x", label: "Unknown field", filters: [{ field: "colour", op: "is", value: ["red"] }] }),
      (raw) => items(raw).push({ id: "x", label: "Unknown operator", filters: [{ field: "stage", op: "around", value: ["Won"] }] }),
    ];
    for (const change of breaks) expect(validateConfig(withChange(change)), change.toString()).toBeNull();
  });

  it("keeps an empty preset list, and up to the most presets", () => {
    expect(validateConfig(withChange((raw) => ((raw.presets as { items: unknown[] }).items = [])))?.presets.items).toEqual([]);
    const full = Array.from({ length: MAX_PRESETS }, (_, i) => ({ id: `p${i}`, label: `Preset ${i}`, filters: [] }));
    expect(validateConfig(withChange((raw) => ((raw.presets as { items: unknown[] }).items = full)))?.presets.items).toHaveLength(MAX_PRESETS);
  });
});

describe("preset items", () => {
  it("clean labels to one trimmed line", () => {
    expect(cleanLabel("  Big \n  deals  ")).toBe("Big deals");
    expect(cleanLabel("")).toBeNull();
    expect(cleanLabel(" \t ")).toBeNull();
    expect(cleanLabel(42)).toBeNull();
    expect(cleanLabel("a".repeat(MAX_PRESET_LABEL))).toHaveLength(MAX_PRESET_LABEL);
  });

  it("keep their filters, cleaned up against the deal fields", () => {
    const item = validPresetItem({ id: "won", label: " Won ", filters: [{ field: "stage", op: "is", value: ["Won"] }] });
    expect(item).toEqual({ id: "won", label: "Won", filters: [{ field: "stage", op: "is", value: ["Won"] }] });
  });

  it("are null when anything in them doesn't fit", () => {
    expect(validPresetItem(null)).toBeNull();
    expect(validPresetItem({ id: "x", label: "X", filters: [null] })).toBeNull();
    expect(validPresetItem({ id: 3, label: "X", filters: [] })).toBeNull();
  });
});

describe("applyPatch", () => {
  it("changes what the patch names and keeps the rest", () => {
    const next = applyPatch(theme1, { accent: "violet", density: "compact" });
    expect(next).toEqual({ ...theme1, accent: "violet", density: "compact" });
    expect(JSON.stringify(Object.keys(next))).toBe(JSON.stringify(Object.keys(theme1)));
  });

  it("never touches the input", () => {
    const before = JSON.stringify(theme1);
    applyPatch(theme1, { accent: "green", presets: { enabled: false } });
    expect(JSON.stringify(theme1)).toBe(before);
  });

  it("ignores a value that doesn't fit, and the base", () => {
    const patch = { accent: "pink", corners: 3, fieldIcons: "no", view: "grid", base: "theme-2" } as never;
    expect(applyPatch(theme1, patch)).toEqual(theme1);
  });

  it("rounds and clamps numbers", () => {
    expect(applyPatch(theme1, { maxVisibleChips: 20 }).maxVisibleChips).toBe(8);
    expect(applyPatch(theme1, { maxVisibleChips: 0 }).maxVisibleChips).toBe(1);
    expect(applyPatch(theme1, { maxVisibleChips: 2.6 }).maxVisibleChips).toBe(3);
    expect(applyPatch(theme1, { maxVisibleChips: NaN }).maxVisibleChips).toBe(4);
    expect(applyPatch(theme1, { undoTimeout: 10 }).undoTimeout).toBe(1000);
    expect(applyPatch(theme1, { undoTimeout: 1e9 }).undoTimeout).toBe(30000);
    expect(applyPatch(theme1, { undoTimeout: "8000" as never }).undoTimeout).toBe(5000);
  });

  it("merges a presets patch and checks its items", () => {
    const next = applyPatch(theme1, { presets: { style: "tabs", showCounts: false } });
    expect(next.presets).toEqual({ ...theme1.presets, style: "tabs", showCounts: false });

    const items = [{ id: "won", label: "Won", filters: [{ field: "stage", op: "is", value: ["Won"] }] }];
    expect(applyPatch(theme1, { presets: { items: items as never } }).presets.items).toEqual(items);
    expect(applyPatch(theme1, { presets: { items: [{ id: "x" }] as never } }).presets.items).toBe(theme1.presets.items);
    expect(applyPatch(theme1, { presets: { items: [] } }).presets.items).toEqual([]);
    expect(applyPatch(theme1, { presets: { style: "chips" as never } }).presets.style).toBe("buttons");
  });

  it("returns a configuration validateConfig accepts", () => {
    const next = applyPatch(THEME_PRESETS["theme-3"], { accent: "black", corners: "sharp", maxVisibleChips: 7, presets: { enabled: false } });
    expect(validateConfig(clone(next))).toEqual(next);
  });
});

describe("edited", () => {
  it("is false on every preset", () => {
    for (const preset of Object.values(THEME_PRESETS)) expect(isEdited(preset)).toBe(false);
  });

  it("is true once a knob moves off the preset, false when it moves back", () => {
    const edited = applyPatch(theme1, { corners: "large" });
    expect(isEdited(edited)).toBe(true);
    expect(isEdited(applyPatch(edited, { corners: "medium" }))).toBe(false);
  });

  it("doesn't count the view", () => {
    const cards = applyPatch(theme1, { view: "cards" });
    expect(isEdited(cards)).toBe(false);
    expect(sameConfig(cards, theme1)).toBe(true);
  });

  it("counts a preset list change", () => {
    expect(isEdited(applyPatch(theme1, { presets: { items: theme1.presets.items.slice(1) } }))).toBe(true);
  });
});
