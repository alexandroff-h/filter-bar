import { describe, expect, it } from "vitest";
import {
  addPreset,
  applyPatch,
  checkSave,
  codegen,
  DEFAULT_PRESET_ITEMS,
  filterLabel,
  MAX_PRESET_LABEL,
  MAX_PRESETS,
  movePreset,
  newPresetId,
  removePreset,
  renamePreset,
  resolveBarProps,
  sameFilterSet,
  savableFilters,
  suggestLabel,
  THEME_PRESETS,
  validateConfig,
  type PresetItem,
} from "@/demo/config";
import type { Filter } from "@/registry/filter-bar";

const items = DEFAULT_PRESET_ITEMS;
const ids = (list: readonly PresetItem[]) => list.map((item) => item.id);
const labels = (list: readonly PresetItem[]) => list.map((item) => item.label);

const won: Filter = { field: "stage", op: "is", value: ["Won"] };
const big: Filter = { field: "value", op: "gt", value: 50000 };
const notLost: Filter = { field: "stage", op: "is_not", value: ["Lost"] };

/** A list of n presets, each with its own filters. */
const listOf = (n: number): PresetItem[] =>
  Array.from({ length: n }, (_, i) => ({ id: `p${i}`, label: `Preset ${i}`, filters: [{ field: "value", op: "gt", value: i * 1000 }] }));

describe("renamePreset", () => {
  it("renames one preset and leaves the rest", () => {
    const next = renamePreset(items, "stalled", "Gone quiet");
    expect(labels(next)).toEqual(["Closing this month", "Gone quiet", "Big in negotiation"]);
    expect(next[1].filters).toBe(items[1].filters);
    expect(items[1].label).toBe("Stalled");
  });

  it("keeps one line, trimmed", () => {
    expect(renamePreset(items, "big", "  Big\n deals  ")[2].label).toBe("Big deals");
  });

  it("returns the same list for an empty, too long or unchanged label, or a missing preset", () => {
    expect(renamePreset(items, "big", "   ")).toBe(items);
    expect(renamePreset(items, "big", "x".repeat(MAX_PRESET_LABEL + 1))).toBe(items);
    expect(renamePreset(items, "big", "Big in negotiation")).toBe(items);
    expect(renamePreset(items, "nope", "Anything")).toBe(items);
  });

  it("takes the longest label there is", () => {
    const label = "x".repeat(MAX_PRESET_LABEL);
    expect(renamePreset(items, "big", label)[2].label).toBe(label);
  });
});

describe("removePreset", () => {
  it("drops the preset", () => {
    expect(ids(removePreset(items, "stalled"))).toEqual(["closing", "big"]);
  });

  it("returns the same list for a missing preset", () => {
    expect(removePreset(items, "nope")).toBe(items);
  });

  it("can empty the list", () => {
    const empty = items.reduce((list, item) => removePreset(list, item.id), items);
    expect(empty).toEqual([]);
  });
});

describe("movePreset", () => {
  it("moves one place up or down", () => {
    expect(ids(movePreset(items, "stalled", -1))).toEqual(["stalled", "closing", "big"]);
    expect(ids(movePreset(items, "stalled", 1))).toEqual(["closing", "big", "stalled"]);
  });

  it("returns the same list at either end, or for a missing preset", () => {
    expect(movePreset(items, "closing", -1)).toBe(items);
    expect(movePreset(items, "big", 1)).toBe(items);
    expect(movePreset(items, "nope", 1)).toBe(items);
  });

  it("doesn't touch the list it was given", () => {
    movePreset(items, "closing", 1);
    expect(ids(items)).toEqual(["closing", "stalled", "big"]);
  });
});

describe("savableFilters", () => {
  it("keeps complete filters, cleaned up", () => {
    expect(savableFilters([won, { field: "name", op: "contains", value: "  Acme " }])).toEqual([won, { field: "name", op: "contains", value: "Acme" }]);
  });

  it("drops half-made filters, unknown fields and repeats", () => {
    const halfMade: Filter = { field: "value", op: "gt", value: null };
    const unknown: Filter = { field: "colour", op: "is", value: ["Red"] };
    const blank: Filter = { field: "name", op: "contains", value: "   " };
    expect(savableFilters([halfMade, won, unknown, blank, { ...won }])).toEqual([won]);
  });
});

describe("sameFilterSet", () => {
  it("ignores order", () => {
    expect(sameFilterSet([won, big], [big, won])).toBe(true);
  });

  it("tells different sets apart", () => {
    expect(sameFilterSet([won], [won, big])).toBe(false);
    expect(sameFilterSet([won], [notLost])).toBe(false);
  });
});

describe("checkSave", () => {
  it("needs at least one complete filter", () => {
    expect(checkSave(items, [])).toEqual({ ok: false, reason: "no-filters" });
    expect(checkSave(items, [{ field: "value", op: "gt", value: null }])).toEqual({ ok: false, reason: "no-filters" });
  });

  it("refuses filters a preset already has, in any order", () => {
    const check = checkSave(items, [...items[2].filters].reverse());
    expect(check).toEqual({ ok: false, reason: "duplicate", match: items[2] });
  });

  it("refuses a ninth preset", () => {
    expect(checkSave(listOf(MAX_PRESETS), [won])).toEqual({ ok: false, reason: "full" });
    expect(checkSave(listOf(MAX_PRESETS - 1), [won]).ok).toBe(true);
  });

  it("says no filters before full, and duplicate before full", () => {
    const full = listOf(MAX_PRESETS);
    expect(checkSave(full, [])).toEqual({ ok: false, reason: "no-filters" });
    expect(checkSave(full, full[0].filters)).toMatchObject({ ok: false, reason: "duplicate" });
  });

  it("hands back the cleaned filters", () => {
    expect(checkSave(items, [won, { field: "value", op: "gt", value: null }, won])).toEqual({ ok: true, filters: [won] });
  });
});

describe("newPresetId", () => {
  it("counts up past the ids in use", () => {
    expect(newPresetId(items)).toBe("saved-1");
    expect(newPresetId([...items, { id: "saved-1", label: "A", filters: [won] }])).toBe("saved-2");
    expect(newPresetId([{ id: "saved-2", label: "A", filters: [won] }])).toBe("saved-1");
  });

  it("never takes an id the tabs use", () => {
    for (let n = 1; n < 20; n++) {
      const list = listOf(n).map((item, i) => ({ ...item, id: `saved-${i + 1}` }));
      expect(["all", "custom"]).not.toContain(newPresetId(list));
    }
  });
});

describe("filterLabel", () => {
  it("reads the chip in each wording", () => {
    expect(filterLabel(big, "default")).toBe("Value > $50,000");
    expect(filterLabel(big, "plain")).toBe("Value over $50,000");
    expect(filterLabel(notLost, "default")).toBe("Stage is not Lost");
    expect(filterLabel(notLost, "symbols")).toBe("Stage ≠ Lost");
  });

  it("falls back to the field id for a field the demo doesn't have", () => {
    expect(filterLabel({ field: "colour", op: "is", value: ["Red"] }, "default")).toBe("colour");
  });
});

describe("suggestLabel", () => {
  it("names one filter by its chip", () => {
    expect(suggestLabel([won], "default")).toBe("Stage is Won");
  });

  it("names several by the first and a count", () => {
    expect(suggestLabel([won, big], "plain")).toBe("Stage is Won and 1 more");
    expect(suggestLabel([won, big, { field: "source", op: "is", value: ["Referral"] }], "default")).toBe("Stage is Won and 2 more");
  });

  it("fits a long one to the longest label, with an ellipsis", () => {
    const long: Filter = { field: "name", op: "contains", value: "a very long company name that goes on and on" };
    const label = suggestLabel([long], "default");
    expect(label.length).toBeLessThanOrEqual(MAX_PRESET_LABEL);
    expect(label.endsWith("…")).toBe(true);
    expect(label.startsWith("Deal name contains")).toBe(true);
  });

  it("is empty when there's nothing to save", () => {
    expect(suggestLabel([], "default")).toBe("");
    expect(suggestLabel([{ field: "value", op: "gt", value: null }], "default")).toBe("");
  });
});

describe("addPreset", () => {
  it("adds the filters at the end, with the label given", () => {
    const next = addPreset(items, "  Won deals ", [won], "default");
    expect(next).toHaveLength(4);
    expect(next.slice(0, 3)).toEqual(items);
    expect(next[3]).toEqual({ id: "saved-1", label: "Won deals", filters: [won] });
  });

  it("names it after its filters when the label is empty", () => {
    expect(addPreset(items, "", [won, big], "plain")[3].label).toBe("Stage is Won and 1 more");
    expect(addPreset(items, "   ", [notLost], "symbols")[3].label).toBe("Stage ≠ Lost");
  });

  it("shortens a label that's too long instead of dropping it", () => {
    const label = addPreset(items, "x".repeat(MAX_PRESET_LABEL + 10), [won], "default")[3].label;
    expect(label).toHaveLength(MAX_PRESET_LABEL);
    expect(label.endsWith("…")).toBe(true);
  });

  it("returns the same list when the filters can't be saved", () => {
    expect(addPreset(items, "Nothing", [], "default")).toBe(items);
    expect(addPreset(items, "Again", items[0].filters, "default")).toBe(items);
    const full = listOf(MAX_PRESETS);
    expect(addPreset(full, "One more", [won], "default")).toBe(full);
  });

  it("gives each save its own id", () => {
    const once = addPreset(items, "Won", [won], "default");
    const twice = addPreset(once, "Big", [big], "default");
    expect(new Set(ids(twice)).size).toBe(5);
  });
});

describe("an edited list in the configuration", () => {
  // Every operation the editor offers, one after another, as the panel sends them.
  let list: readonly PresetItem[] = items;
  list = renamePreset(list, "closing", "This month");
  list = movePreset(list, "big", -1);
  list = removePreset(list, "stalled");
  list = addPreset(list, "", [won, big], "default");
  const config = applyPatch(THEME_PRESETS["theme-1"], { presets: { items: [...list] } });

  it("survives the store's checks and a reload", () => {
    expect(config.presets.items).toEqual(list);
    expect(validateConfig(JSON.parse(JSON.stringify(config)))).toEqual(config);
  });

  it("reaches the bar in its order", () => {
    expect(resolveBarProps(config).presets?.map((preset) => preset.label)).toEqual(["This month", "Big in negotiation", "Stage is Won and 1 more"]);
  });

  it("is printed in the code, in its order", () => {
    const code = codegen(config).presets ?? "";
    const at = (label: string) => code.indexOf(`"${label}"`);
    expect(at("This month")).toBeGreaterThan(-1);
    expect(at("This month")).toBeLessThan(at("Big in negotiation"));
    expect(at("Big in negotiation")).toBeLessThan(at("Stage is Won and 1 more"));
    expect(code).not.toContain("Stalled");
    expect(code).toContain('id: "saved-1"');
  });
});
