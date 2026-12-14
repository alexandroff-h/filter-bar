import ts from "typescript";
import { describe, expect, it } from "vitest";
import {
  ACCENT_IDS,
  ACCENTS,
  ALL_DEALS,
  applyPatch,
  CHIP_SHAPE_IDS,
  classNamesFor,
  codegen,
  CORNERS,
  CORNERS_IDS,
  DENSITIES,
  DENSITY_IDS,
  FONT_IDS,
  FONTS,
  overrideVars,
  resolveBarProps,
  THEME_PRESETS,
  UNDO_TIMEOUTS,
  VIEW_MESSAGES,
  VIEW_PLACEHOLDER,
  WORDING_IDS,
  WORDINGS,
  type DemoConfig,
  type DemoConfigPatch,
  type GeneratedCode,
} from "@/demo/config";
import { js, SHADCN_TO_BAR } from "@/demo/config/codegen";
import { VIEW_MESSAGES_SOURCE } from "@/demo/config/presets";
import { themeVars } from "@/demo/config/themes";
import { THEMES } from "@/demo/theme";
import { sameFilters } from "@/registry/filter-bar/core";
import { filterBarThemeVariables } from "@/registry/filter-bar/theme";
import { fillVars } from "./color";

const MODES = ["light", "dark"] as const;
const theme1 = THEME_PRESETS["theme-1"];
const theme2 = THEME_PRESETS["theme-2"];
const theme3 = THEME_PRESETS["theme-3"];

/* ── Helpers ─────────────────────────────────────────────────────────── */

type Element = { type: unknown; props: Record<string, unknown> };

/**
 * The generated code as a module: TypeScript must parse it (the TSX, the
 * typed consts, the Custom tab's setup), then it runs with a stand-in JSX
 * factory and stand-in hooks, so the test reads the props the developer's
 * <FilterBar> would get on its first render, before any filter is added.
 */
function run(code: GeneratedCode, filters: unknown[] = []): Element {
  const source = [
    'const fields = ["the app\'s fields"];',
    'const rows = ["the app\'s rows"];',
    code.presets ?? "",
    code.classNames ?? "",
    code.setup ?? "",
    `export const element = ${code.props};`,
  ].join("\n");
  const output = ts.transpileModule(source, {
    fileName: "usage.tsx",
    reportDiagnostics: true,
    compilerOptions: { jsx: ts.JsxEmit.React, jsxFactory: "h", module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const errors = (output.diagnostics ?? []).map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"));
  expect(errors, source).toEqual([]);
  const exports: { element?: Element } = {};
  const h = (type: unknown, props: Record<string, unknown> | null) => ({ type, props: props ?? {} });
  const useState = () => [filters, () => {}];
  const useMemo = (make: () => unknown) => make();
  new Function("h", "exports", "FilterBar", "useState", "useMemo", "sameFilters", output.outputText)(h, exports, "FilterBar", useState, useMemo, sameFilters);
  return exports.element!;
}

type Css = { root: Map<string, string>; dark: Map<string, string>; rules: string };

/** The generated CSS, split into its :root and .dark variables and the rules after them. */
function parseCss(css: string): Css {
  const blockOf = (selector: string) => {
    const match = css.match(new RegExp(`(?:^|\\n)${selector.replace(".", "\\.")} \\{\\n([^}]*)\\n\\}`));
    const vars = new Map<string, string>();
    for (const line of match?.[1].split("\n") ?? []) {
      // A note for the developer, like where to point the font.
      if (/^ {2}\/\* [^*]+ \*\/$/.test(line)) continue;
      const declaration = line.match(/^ {2}(--[\w-]+): (.+);$/);
      expect(declaration, line).not.toBeNull();
      vars.set(declaration![1], declaration![2]);
    }
    return vars;
  };
  const rules = css.replace(/(?:^|\n)(?::root|\.dark) \{\n[^}]*\n\}/g, "");
  return { root: blockOf(":root"), dark: blockOf(".dark"), rules };
}

const refs = (value: string) => [...value.matchAll(/var\((--[\w-]+)/g)].map((match) => match[1]);
const fillMap = (vars: Map<string, string>, value: string) => fillVars(Object.fromEntries(vars), value);

/** The bar variables the demo window really has in a mode, each filled in, for the variables codegen printed. */
function windowBarValue(config: DemoConfig, mode: "light" | "dark", bar: string): string | undefined {
  const window = { ...themeVars(config.base, mode), ...overrideVars(config, mode) };
  const token = Object.keys(SHADCN_TO_BAR).find((name) => SHADCN_TO_BAR[name] === bar);
  const raw = window[bar] ?? (bar === "--filter-bar-font" ? window["--demo-font"] : token ? window[token] : undefined);
  if (raw === undefined) return undefined;
  // Fill shadcn tokens through the names the generated CSS uses for them.
  const named = Object.fromEntries(Object.entries(window).map(([name, value]) => [name, value]));
  return fillVars(named, raw);
}

/** The shadcn tokens a Theme 1 window has in a mode (an app's own), the configurator's included. */
function appTokens(config: DemoConfig, mode: "light" | "dark"): Map<string, string> {
  const window = { ...themeVars(config.base, mode), ...overrideVars(config, mode) };
  return new Map(Object.entries(window).filter(([name]) => !name.startsWith("--filter-bar-") && !name.startsWith("--demo-")));
}

/** Every knob, one at a time, off each theme. */
function variants(): [string, DemoConfig][] {
  const patches: DemoConfigPatch[] = [
    ...ACCENT_IDS.map((accent) => ({ accent })),
    ...CORNERS_IDS.map((corners) => ({ corners })),
    ...DENSITY_IDS.map((density) => ({ density })),
    ...FONT_IDS.map((font) => ({ font })),
    ...CHIP_SHAPE_IDS.map((chipShape) => ({ chipShape })),
    ...WORDING_IDS.map((wording) => ({ wording })),
    { fieldIcons: false },
    { showCounts: false },
    { maxVisibleChips: 1 },
    { maxVisibleChips: 8 },
    { presets: { enabled: false } },
    { presets: { style: "tabs" } },
    { presets: { style: "buttons" } },
    { presets: { showCounts: false } },
    { presets: { showCounts: false }, showCounts: false },
    { presets: { items: [] } },
    { barStyle: "toolbar" },
    { barStyle: "box" },
    { hotkey: false },
    ...UNDO_TIMEOUTS.map((undoTimeout) => ({ undoTimeout })),
    { accent: "black", corners: "large", density: "compact", font: "system", chipShape: "pill", wording: "symbols", barStyle: "toolbar", presets: { style: "tabs" } },
  ];
  return THEMES.flatMap(({ id }) => patches.map((patch): [string, DemoConfig] => [`${id} ${JSON.stringify(patch)}`, applyPatch(THEME_PRESETS[id], patch)]));
}

/* ── Theme presets ───────────────────────────────────────────────────── */

describe("Theme 1", () => {
  const code = codegen(theme1);

  it("is the smallest real call: fields, rows and the presets it shows, one per line to fit the panel", () => {
    expect(code.props).toBe("<FilterBar\n  fields={fields}\n  rows={rows}\n  presets={presets}\n/>");
    expect(code.setup).toBeNull();
    expect(code.classNames).toBeNull();
  });

  it("uses the app's own shadcn colours in light, and prints only its dark refinements", () => {
    const css = parseCss(code.css);
    expect(css.root.size).toBe(0);
    expect(css.dark.size).toBeGreaterThan(5);
    expect(css.rules).not.toContain("[data-slot");
    // The focus ring stays on the app's own --ring.
    expect(css.dark.get("--filter-bar-shadow-focus")).toContain("var(--ring)");
  });

  it("declares its presets as plain data", () => {
    expect(code.presets).toMatch(/^const presets: FilterPreset\[\] = \[\n/);
    expect(run(code).props.presets).toEqual(theme1.presets.items);
  });

  it("drops presets when they're off", () => {
    const off = codegen(applyPatch(theme1, { presets: { enabled: false } }));
    expect(off.props).toBe("<FilterBar fields={fields} rows={rows} />");
    expect(off.presets).toBeNull();
  });
});

describe("Theme 2", () => {
  const code = codegen(theme2);
  const css = parseCss(code.css);

  it("passes no props beyond Theme 1's: it's CSS variables only", () => {
    expect(code.props).toBe(codegen(theme1).props);
    expect(code.classNames).toBeNull();
  });

  it("prints its font, accent and sizes as the bar's variables", () => {
    expect(css.root.get("--filter-bar-font")).toBe(FONTS.geist.family);
    expect(css.root.get("--filter-bar-accent")).toBe(fillVars(themeVars("theme-2", "light"), themeVars("theme-2", "light")["--primary"]));
    expect(css.root.get("--filter-bar-control-height")).toBe(DENSITIES.roomy.values.control);
    expect(css.root.has("--filter-bar-radius")).toBe(true);
  });

  it("has a dark block, and no layout rules", () => {
    expect(css.dark.size).toBeGreaterThan(5);
    expect(css.rules).not.toContain("[data-slot");
  });
});

describe("Theme 3", () => {
  const code = codegen(theme3);
  const element = run(code);

  it("passes tabs, plain words, pill chips and the toolbar", () => {
    expect(element.props.togglePresets).toBe(false);
    expect(element.props.placeholder).toBe(VIEW_PLACEHOLDER);
    expect(element.props.operatorLabels).toEqual(WORDINGS.plain.operatorLabels);
    expect(element.props.classNames).toEqual(classNamesFor("pill", "tabs", "toolbar"));
    expect((element.props.presets as unknown[])[0]).toEqual(ALL_DEALS);
  });

  it("talks about views", () => {
    const messages = element.props.messages as typeof VIEW_MESSAGES;
    expect(messages.presets).toBe(VIEW_MESSAGES.presets);
    expect(messages.presetUndone).toBe(VIEW_MESSAGES.presetUndone);
    expect(messages.presetApplied("Stalled")).toBe(VIEW_MESSAGES.presetApplied("Stalled"));
    expect(messages.presetAnnouncement("Stalled", "⌘Z")).toBe(VIEW_MESSAGES.presetAnnouncement("Stalled", "⌘Z"));
  });

  it("prints the tabs and toolbar rules for every bar, not the demo's section", () => {
    expect(code.css).toContain('\n[data-slot="filter-bar-presets"] {');
    expect(code.css).toContain('\n[data-slot="filter-bar-bar"] {');
    expect(code.css).not.toContain('data-slot="deals"');
    expect(code.css).not.toContain("data-presets");
  });

  it("prints its pills' tint and its 0.5px dark lines", () => {
    const css = parseCss(code.css);
    expect(css.root.get("--filter-bar-fill")).toBe(ACCENTS.clay.light.tint);
    expect(css.dark.get("--filter-bar-divider-width")).toBe("0.5px");
  });
});

/* ── Each knob ───────────────────────────────────────────────────────── */

describe("each knob off Theme 1", () => {
  const props = (patch: DemoConfigPatch) => run(codegen(applyPatch(theme1, patch))).props;
  const css = (patch: DemoConfigPatch) => parseCss(codegen(applyPatch(theme1, patch)).css);

  it("accent: the bar's accent, ring and range in each mode", () => {
    const { root, dark } = css({ accent: "violet" });
    expect(Object.fromEntries(root)).toEqual({
      "--filter-bar-accent": ACCENTS.violet.light.solid,
      "--filter-bar-accent-ink": ACCENTS.violet.light.onSolid,
      "--filter-bar-ring": ACCENTS.violet.light.ring,
      "--filter-bar-range": ACCENTS.violet.light.tint,
      "--filter-bar-pressed": ACCENTS.violet.light.solid,
      "--filter-bar-pressed-ink": ACCENTS.violet.light.onSolid,
      "--filter-bar-shadow-pressed": `0 0 0 1px ${ACCENTS.violet.light.solid}`,
    });
    expect(dark.get("--filter-bar-accent")).toBe(ACCENTS.violet.dark.solid);
    expect(dark.get("--filter-bar-range")).toBe(ACCENTS.violet.dark.tint);
    expect(dark.get("--filter-bar-pressed")).toBe(ACCENTS.violet.dark.solid);
    // The focus ring follows the bar's ring, now that it's set.
    expect(dark.get("--filter-bar-shadow-focus")).toContain("var(--filter-bar-ring)");
  });

  it("corners: radii, and nothing new in dark since they don't change", () => {
    const { root, dark } = css({ corners: "sharp" });
    expect(Object.fromEntries(root)).toEqual({
      "--filter-bar-radius": CORNERS.sharp.values.bar,
      "--filter-bar-radius-inner": CORNERS.sharp.values.inner,
      "--filter-bar-preset-radius": CORNERS.sharp.values.preset,
    });
    expect(dark).toEqual(parseCss(codegen(theme1).css).dark);
  });

  it("density: control and row heights, none of the demo's table", () => {
    const { root } = css({ density: "compact" });
    expect(Object.fromEntries(root)).toEqual({
      "--filter-bar-control-height": DENSITIES.compact.values.control,
      "--filter-bar-item-height": DENSITIES.compact.values.item,
    });
  });

  it("font: the bar's font", () => {
    expect(Object.fromEntries(css({ font: "figtree" }).root)).toEqual({ "--filter-bar-font": FONTS.figtree.family });
  });

  it("chips: classNames, no CSS beyond Theme 1's", () => {
    const code = codegen(applyPatch(theme1, { chipShape: "pill" }));
    expect(code.css).toBe(codegen(theme1).css);
    expect(run(code).props.classNames).toEqual(classNamesFor("pill", "buttons", "box"));
    expect(code.classNames).toMatch(/^const classNames: FilterBarClassNames = \{\n {2}chip: "rounded-full",\n/);
  });

  it("field icons: a note on the fields", () => {
    expect(codegen(applyPatch(theme1, { fieldIcons: false })).props).toBe(
      "<FilterBar\n  fields={fields} // each field without its `icon`\n  rows={rows}\n  presets={presets}\n/>",
    );
  });

  it("wording: the operator labels", () => {
    expect(props({ wording: "symbols" }).operatorLabels).toEqual(WORDINGS.symbols.operatorLabels);
    expect(props({ wording: "plain" }).operatorLabels).toEqual(WORDINGS.plain.operatorLabels);
    expect(props({ wording: "default" })).not.toHaveProperty("operatorLabels");
  });

  it("counts: off for the bar, and the presets keep theirs unless told", () => {
    expect(props({ showCounts: false })).toMatchObject({ showCounts: false, showPresetCounts: true });
    expect(props({ presets: { showCounts: false } })).toMatchObject({ showPresetCounts: false });
    expect(props({ presets: { showCounts: false } })).not.toHaveProperty("showCounts");
    expect(props({ showCounts: false, presets: { showCounts: false } })).not.toHaveProperty("showPresetCounts");
    expect(props({ showCounts: false, presets: { enabled: false } })).not.toHaveProperty("showPresetCounts");
  });

  it("chips shown, hotkey, undo: printed only off their defaults", () => {
    expect(props({ maxVisibleChips: 6, hotkey: false, undoTimeout: 8000 })).toMatchObject({ maxVisibleChips: 6, hotkeys: false, undoTimeout: 8000 });
    expect(props({ maxVisibleChips: 4, hotkey: true, undoTimeout: 5000 })).toEqual(props({}));
  });

  it("tabs: All deals first, views wording, and the tabs rules", () => {
    const code = codegen(applyPatch(theme1, { presets: { style: "tabs" } }));
    const element = run(code);
    expect((element.props.presets as unknown[])[0]).toEqual(ALL_DEALS);
    expect(element.props).toMatchObject({ togglePresets: false, placeholder: VIEW_PLACEHOLDER });
    expect(code.css).toContain('[data-slot="filter-bar-preset"][aria-pressed="true"]');
    expect(code.css).not.toContain(":root");
  });

  it("tabs: a Custom tab while the filters match no other, as the demo shows", () => {
    const code = codegen(applyPatch(theme1, { presets: { style: "tabs" } }));
    expect(code.setup).toContain("useMemo");
    const tabs = (filters: unknown[]) => run(code, filters).props.presets as { id: string; filters: unknown[] }[];
    const items = theme1.presets.items;
    expect(tabs([]).map((tab) => tab.id)).toEqual([ALL_DEALS.id, ...items.map((item) => item.id)]);
    // A preset's own filters: that tab is open, no Custom.
    expect(tabs(items[0].filters).map((tab) => tab.id)).not.toContain("custom");
    // Anything else: Custom, holding the filters.
    const own = [{ field: "value", op: "gt", value: 12345 }];
    expect(tabs(own).at(-1)).toEqual({ id: "custom", label: "Custom", filters: own });
    expect(run(code, own).props).toMatchObject({ value: own });
  });

  it("toolbar: classNames and the toolbar rules", () => {
    const code = codegen(applyPatch(theme1, { barStyle: "toolbar" }));
    expect(run(code).props.classNames).toEqual(classNamesFor("segmented", "buttons", "toolbar"));
    expect(code.css).toContain('[data-slot="filter-bar-bar"]:has([data-slot="filter-bar-input"]:focus)');
  });

  it("the presets editor: the edited list, as data", () => {
    const items = [
      { id: "won", label: "Won this quarter", filters: [{ field: "stage", op: "is", value: ["Won"] }] },
      { id: "quiet", label: "Quiet \"big\" ones", filters: [{ field: "value", op: "gt", value: 100000 }, { field: "activity", op: "older_than", value: 30 }] },
    ];
    const config = applyPatch(theme1, { presets: { items: items as never } });
    expect(config.presets.items).toEqual(items);
    const code = codegen(config);
    expect(run(code).props.presets).toEqual(items);
    expect(code.presets).toContain('label: "Quiet \\"big\\" ones"');
  });
});

/* ── Every variant ───────────────────────────────────────────────────── */

describe("every knob off every theme", () => {
  const defaults = { showCounts: true, maxVisibleChips: 4, undoTimeout: 5000, togglePresets: true, presets: [] };

  for (const [name, config] of variants()) {
    it(name, () => {
      const code = codegen(config);
      const element = run(code);

      // The copied call behaves like the demo's bar.
      const demo = resolveBarProps(config);
      const copied: Record<string, unknown> = { ...defaults, ...element.props };
      expect(copied.presets).toEqual(demo.presets);
      expect(copied.togglePresets).toBe(demo.togglePresets ?? true);
      expect(copied.operatorLabels).toEqual(demo.operatorLabels);
      expect(copied.showCounts).toBe(demo.showCounts);
      if (demo.presets?.length) expect(copied.showPresetCounts ?? copied.showCounts).toBe(demo.showPresetCounts);
      expect(copied.maxVisibleChips).toBe(demo.maxVisibleChips);
      expect(copied.hotkeys).toBe(demo.hotkeys);
      expect(copied.undoTimeout).toBe(demo.undoTimeout);
      expect(copied.classNames).toEqual(demo.classNames);
      expect(copied.messages === undefined).toBe(demo.messages === undefined);

      if (!code.css) return;
      expect(code.css.split("{").length).toBe(code.css.split("}").length);
      expect(code.css).not.toMatch(/--(demo|ws|navy|fg)-?[\w-]*/);
      const css = parseCss(code.css);

      for (const [mode, vars] of [["light", css.root], ["dark", css.dark]] as const) {
        const scope = mode === "light" ? css.root : new Map([...css.root, ...css.dark]);
        // Theme 1 is the bar on the app's own shadcn tokens: those it may refer to, and the demo's stand in for the app's.
        const app = config.base === "theme-1" ? appTokens(config, mode) : new Map<string, string>();
        for (const [bar, value] of vars) {
          // Only the bar's public variables…
          expect(filterBarThemeVariables, bar).toHaveProperty([bar]);
          // …referring only to ones declared here, next/font's, or (Theme 1) the app's shadcn tokens…
          for (const ref of refs(value)) expect(ref.startsWith("--font-") || scope.has(ref) || app.has(ref), `${bar} → ${ref}`).toBe(true);
          // …with what the demo window shows.
          expect(fillMap(new Map([...app, ...scope]), value), `${mode} ${bar}`).toBe(windowBarValue(config, mode, bar));
        }
      }
      // Dark only restates what changes.
      for (const [bar, value] of css.dark) expect(css.root.get(bar), bar).not.toBe(value);
      // The layout rules read the bar's variables, falling back to shadcn tokens.
      for (const ref of refs(css.rules)) {
        expect(ref.startsWith("--filter-bar-") ? ref in filterBarThemeVariables : ["--foreground", "--muted-foreground", "--primary", "--ring", "--border"].includes(ref), ref).toBe(true);
      }
    });
  }
});

describe("CSS for the theme's own variables", () => {
  for (const { id } of THEMES.slice(1)) {
    it(`${id}: prints every bar variable its blocks set`, () => {
      const css = parseCss(codegen(THEME_PRESETS[id]).css);
      for (const mode of MODES) {
        const scope = mode === "light" ? css.root : new Map([...css.root, ...css.dark]);
        const window = themeVars(id, mode);
        for (const name of Object.keys(window)) {
          const bar = name.startsWith("--filter-bar-") ? name : SHADCN_TO_BAR[name];
          if (!bar || window[name] === themeVars("theme-1", "light")[name]) continue;
          expect(scope.has(bar), `${mode} ${name} → ${bar}`).toBe(true);
        }
      }
    });
  }
});

/* ── Source formatting ───────────────────────────────────────────────── */

describe("VIEW_MESSAGES_SOURCE", () => {
  it("says what VIEW_MESSAGES says", () => {
    const evaluated = Object.fromEntries(Object.entries(VIEW_MESSAGES_SOURCE).map(([name, source]) => [name, new Function(`return (${source})`)()]));
    expect(Object.keys(evaluated)).toEqual(Object.keys(VIEW_MESSAGES));
    for (const [name, value] of Object.entries(VIEW_MESSAGES)) {
      const copy = evaluated[name];
      if (typeof value === "function") expect((copy as (...args: string[]) => string)("Big", "⌘Z")).toBe((value as (...args: string[]) => string)("Big", "⌘Z"));
      else expect(copy).toBe(value);
    }
  });
});

describe("js()", () => {
  it("keeps short, flat values on one line", () => {
    expect(js({ a: 1, "b-c": "x", d: true, e: null }, 0)).toBe('{ a: 1, "b-c": "x", d: true, e: null }');
    expect(js(["a", 2], 0)).toBe('["a", 2]');
    expect(js([], 0)).toBe("[]");
    expect(js({}, 0)).toBe("{}");
  });

  it("leaves out undefined", () => {
    expect(js({ a: undefined, b: 1 }, 0)).toBe("{ b: 1 }");
  });

  it("puts nested objects one per line, indented from where it starts", () => {
    expect(js([{ id: "a", filters: [] }], 1)).toBe('[\n    { id: "a", filters: [] },\n  ]');
    expect(js({ text: { is: "=" }, date: { before: "<" } }, 0)).toBe('{ text: { is: "=" }, date: { before: "<" } }');
  });

  it("breaks a long object", () => {
    const long = js({ a: { x: "a".repeat(40) }, b: { y: "b".repeat(40) } }, 0);
    expect(long).toBe(`{\n  a: { x: "${"a".repeat(40)}" },\n  b: { y: "${"b".repeat(40)}" },\n}`);
  });
});
