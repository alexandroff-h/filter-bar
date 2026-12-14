import { describe, expect, it } from "vitest";
import {
  ACCENTS,
  ALL_DEALS,
  applyPatch,
  classNamesFor,
  CORNERS,
  CUSTOM_VIEW,
  dealFieldsWithoutIcons,
  DENSITIES,
  FONTS,
  PLACEHOLDER,
  resolve,
  resolveBarProps,
  resolveCssVars,
  resolveLayout,
  THEME_PRESETS,
  toCssText,
  VIEW_MESSAGES,
  VIEW_PLACEHOLDER,
  WORDINGS,
} from "@/demo/config";
import { dealFields } from "@/demo/fields";

const MODES = ["light", "dark"] as const;
const theme1 = THEME_PRESETS["theme-1"];
const theme3 = THEME_PRESETS["theme-3"];

describe("CSS variables", () => {
  it("are empty on every theme's preset, in both modes", () => {
    for (const preset of Object.values(THEME_PRESETS)) {
      for (const mode of MODES) expect(resolveCssVars(preset, mode)).toEqual({});
    }
  });

  it("stay empty when only behaviour or layout changes", () => {
    const config = applyPatch(theme1, {
      chipShape: "pill",
      fieldIcons: false,
      wording: "symbols",
      showCounts: false,
      maxVisibleChips: 2,
      barStyle: "toolbar",
      view: "cards",
      hotkey: false,
      undoTimeout: 12000,
      presets: { style: "tabs" },
    });
    expect(resolveCssVars(config, "light")).toEqual({});
  });

  it("set an accent in each mode", () => {
    for (const mode of MODES) {
      const accent = ACCENTS.violet[mode];
      expect(resolveCssVars(applyPatch(theme1, { accent: "violet" }), mode)).toEqual({
        "--primary": accent.solid,
        "--primary-foreground": accent.onSolid,
        "--ring": accent.ring,
        "--filter-bar-accent": accent.solid,
        "--filter-bar-accent-ink": accent.onSolid,
        "--filter-bar-ring": accent.ring,
        "--filter-bar-range": accent.tint,
        // The pressed preset takes the accent, so it shows at rest, not only in menus and focus.
        "--filter-bar-pressed": accent.solid,
        "--filter-bar-pressed-ink": accent.onSolid,
        "--filter-bar-shadow-pressed": mode === "dark" ? `0 0 0 0.5px ${accent.solid}, 0 1px 2px 0 rgb(0 0 0 / 0.5)` : `0 0 0 1px ${accent.solid}`,
      });
    }
  });

  it("re-tint the chips of a theme that tints them", () => {
    const vars = resolveCssVars(applyPatch(theme3, { accent: "green" }), "dark");
    expect(vars["--filter-bar-fill"]).toBe(ACCENTS.green.dark.tint);
    expect(vars["--filter-bar-chip-ink"]).toBe(ACCENTS.green.dark.tintInk);
    expect(vars["--filter-bar-chip-muted"]).toBe(ACCENTS.green.dark.tintMuted);
    expect(resolveCssVars(applyPatch(theme1, { accent: "green" }), "dark")).not.toHaveProperty("--filter-bar-fill");
  });

  it("treat a theme's own accent as no change, and another theme's as one", () => {
    expect(resolveCssVars(applyPatch(theme3, { accent: "clay" }), "light")).toEqual({});
    expect(resolveCssVars(applyPatch(theme1, { accent: "clay" }), "light")["--primary"]).toBe(ACCENTS.clay.light.solid);
  });

  it("set corners, the same in both modes", () => {
    const config = applyPatch(theme1, { corners: "sharp" });
    const values = CORNERS.sharp.values;
    expect(resolveCssVars(config, "light")).toEqual({
      "--radius": values.bar,
      "--filter-bar-radius": values.bar,
      "--filter-bar-radius-inner": values.inner,
      "--filter-bar-preset-radius": values.preset,
      "--demo-card-radius": values.card,
      "--demo-button-radius": values.inner,
    });
    expect(resolveCssVars(config, "dark")).toEqual(resolveCssVars(config, "light"));
  });

  it("set density", () => {
    const values = DENSITIES.compact.values;
    expect(resolveCssVars(applyPatch(theme1, { density: "compact" }), "light")).toEqual({
      "--filter-bar-control-height": values.control,
      "--filter-bar-item-height": values.item,
      "--demo-row-h": values.row,
      "--demo-head-h": values.head,
    });
    // Theme 2 starts roomy: regular is a change there.
    expect(resolveCssVars(applyPatch(THEME_PRESETS["theme-2"], { density: "regular" }), "light")["--demo-row-h"]).toBe(DENSITIES.regular.values.row);
  });

  it("set the font with its features and tracking", () => {
    expect(resolveCssVars(applyPatch(theme1, { font: "system" }), "dark")).toEqual({
      "--demo-font": FONTS.system.family,
      "--demo-font-features": FONTS.system.features,
      "--demo-tracking": FONTS.system.tracking,
    });
  });

  it("read as a style attribute", () => {
    expect(toCssText({ "--a": "1px", "--b": 'var(--font-inter, "Inter")' })).toBe('--a: 1px; --b: var(--font-inter, "Inter");');
    expect(toCssText({})).toBe("");
  });
});

describe("bar props", () => {
  it("are the bar's defaults on Theme 1, with the demo's presets and placeholder", () => {
    const props = resolveBarProps(theme1);
    expect(props.fields).toBe(dealFields);
    expect(props.presets).toEqual(theme1.presets.items);
    expect(props.togglePresets).toBeUndefined();
    expect(props.placeholder).toBe(PLACEHOLDER);
    expect(props.operatorLabels).toBeUndefined();
    expect(props.messages).toBeUndefined();
    expect(props.showCounts).toBe(true);
    expect(props.showPresetCounts).toBe(true);
    expect(props.maxVisibleChips).toBe(4);
    expect(props.hotkeys).toBeUndefined();
    expect(props.undoTimeout).toBe(5000);
    expect(props.classNames).toBeUndefined();
  });

  it("make Theme 3 a workspace: tabs, plain words, pill chips, a toolbar", () => {
    const props = resolveBarProps(theme3);
    expect(props.presets?.[0]).toBe(ALL_DEALS);
    expect(props.presets?.slice(1)).toEqual(theme3.presets.items);
    expect(props.togglePresets).toBe(false);
    expect(props.placeholder).toBe(VIEW_PLACEHOLDER);
    expect(props.operatorLabels).toBe(WORDINGS.plain.operatorLabels);
    expect(props.messages).toBe(VIEW_MESSAGES);
    expect(props.classNames).toBe(classNamesFor("pill", "tabs", "toolbar"));
  });

  it("set every prop, so nothing carries over from the last configuration", () => {
    const keys = Object.keys(resolveBarProps(theme1)).sort();
    expect(Object.keys(resolveBarProps(theme3)).sort()).toEqual(keys);
    expect(keys).toEqual(
      ["classNames", "fields", "hotkeys", "maxVisibleChips", "messages", "operatorLabels", "placeholder", "presets", "showCounts", "showPresetCounts", "togglePresets", "undoTimeout"].sort(),
    );
  });

  it("pass no presets when they're off", () => {
    const props = resolveBarProps(applyPatch(theme3, { presets: { enabled: false } }));
    expect(props.presets).toEqual([]);
    expect(props.togglePresets).toBeUndefined();
    expect(props.placeholder).toBe(PLACEHOLDER);
    expect(props.messages).toBeUndefined();
  });

  it("drop the field icons, keeping one array", () => {
    const props = resolveBarProps(applyPatch(theme1, { fieldIcons: false }));
    expect(props.fields).toBe(dealFieldsWithoutIcons);
    expect(props.fields.map((field) => field.id)).toEqual(dealFields.map((field) => field.id));
    expect(props.fields.some((field) => "icon" in field)).toBe(false);
    expect(dealFields.every((field) => field.icon)).toBe(true);
  });

  it("turn the hotkey off, and pass each other behaviour through", () => {
    const props = resolveBarProps(applyPatch(theme1, { hotkey: false, showCounts: false, maxVisibleChips: 2, undoTimeout: 12000, presets: { showCounts: false } }));
    expect(props.hotkeys).toBe(false);
    expect(props.showCounts).toBe(false);
    expect(props.showPresetCounts).toBe(false);
    expect(props.maxVisibleChips).toBe(2);
    expect(props.undoTimeout).toBe(12000);
  });

  it("word conditions with symbols", () => {
    expect(resolveBarProps(applyPatch(theme1, { wording: "symbols" })).operatorLabels).toBe(WORDINGS.symbols.operatorLabels);
  });
});

describe("classNames", () => {
  it("are none for the bar as it ships", () => {
    expect(classNamesFor("segmented", "buttons", "box")).toBeUndefined();
    expect(classNamesFor("segmented", "off", "box")).toBeUndefined();
  });

  it("are one object per combination", () => {
    expect(classNamesFor("pill", "tabs", "toolbar")).toBe(classNamesFor("pill", "tabs", "toolbar"));
    expect(classNamesFor("pill", "off", "box")).not.toBe(classNamesFor("pill", "buttons", "box"));
  });

  it("combine chips, presets and the toolbar", () => {
    expect(Object.keys(classNamesFor("pill", "off", "box")!)).toEqual(["chip", "chipDivider", "chipPart", "chipRemove", "more"]);
    expect(Object.keys(classNamesFor("segmented", "tabs", "box")!)).toEqual(["presets", "preset"]);
    expect(classNamesFor("segmented", "tabs", "box")!.presets).toMatch(/^px-0 /);
    expect(classNamesFor("segmented", "tabs", "toolbar")!.presets).toMatch(/^mb-0 px-1 /);
    expect(Object.keys(classNamesFor("segmented", "buttons", "toolbar")!)).toEqual(["presets", "bar", "addButton", "suggestions"]);
    expect(Object.keys(classNamesFor("segmented", "off", "toolbar")!)).toEqual(["bar", "addButton", "suggestions"]);
    expect(Object.keys(classNamesFor("pill", "tabs", "toolbar")!)).toHaveLength(5 + 2 + 3);
  });
});

describe("layout", () => {
  it("follows the configuration", () => {
    expect(resolveLayout(theme1)).toEqual({ barStyle: "box", presetsStyle: "buttons", view: "table", customView: null });
    expect(resolveLayout(theme3)).toEqual({ barStyle: "toolbar", presetsStyle: "tabs", view: "table", customView: CUSTOM_VIEW });
    expect(resolveLayout(applyPatch(theme3, { presets: { enabled: false }, view: "cards" }))).toEqual({
      barStyle: "toolbar",
      presetsStyle: "off",
      view: "cards",
      customView: null,
    });
  });

  it("comes with the props and variables from resolve()", () => {
    const config = applyPatch(theme3, { accent: "blue" });
    const resolved = resolve(config, "dark");
    expect(resolved.layout).toEqual(resolveLayout(config));
    expect(resolved.cssVars).toEqual(resolveCssVars(config, "dark"));
    expect(resolved.barProps.classNames).toBe(resolveBarProps(config).classNames);
  });
});
