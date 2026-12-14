import ts from "typescript";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ACCENT_IDS,
  BAR_STYLE_IDS,
  CHIP_SHAPE_IDS,
  codegen,
  CORNERS_IDS,
  DENSITY_IDS,
  FONT_IDS,
  MAX_VISIBLE_CHIPS,
  PRESET_STYLE_IDS,
  resolveBarProps,
  resolveCssVars,
  resolveLayout,
  THEME_PRESETS,
  UNDO_TIMEOUTS,
  usageSource,
  VIEW_IDS,
  WORDING_IDS,
  applyPatch,
  type DemoConfig,
  type DemoConfigPatch,
  type GeneratedCode,
} from "@/demo/config";
import { THEMES, type ThemeId } from "@/demo/theme";

// The configurator's controls as the panel sends them (demo/configurator/
// options-view.tsx): every value each control offers, through the store,
// must change the code a developer copies and what the demo renders. View is
// the one exception: it's the demo's, not the bar's.

type Control = { name: string; values: readonly unknown[]; patch: (value: never) => DemoConfigPatch; read: (config: DemoConfig) => unknown };

const CONTROLS: Control[] = [
  { name: "Accent", values: ACCENT_IDS, patch: (accent) => ({ accent }), read: (c) => c.accent },
  { name: "Corners", values: CORNERS_IDS, patch: (corners) => ({ corners }), read: (c) => c.corners },
  { name: "Density", values: DENSITY_IDS, patch: (density) => ({ density }), read: (c) => c.density },
  { name: "Font", values: FONT_IDS, patch: (font) => ({ font }), read: (c) => c.font },
  { name: "Chip shape", values: CHIP_SHAPE_IDS, patch: (chipShape) => ({ chipShape }), read: (c) => c.chipShape },
  { name: "Field icons", values: [true, false], patch: (fieldIcons) => ({ fieldIcons }), read: (c) => c.fieldIcons },
  { name: "Wording", values: WORDING_IDS, patch: (wording) => ({ wording }), read: (c) => c.wording },
  { name: "Live counts", values: [true, false], patch: (showCounts) => ({ showCounts }), read: (c) => c.showCounts },
  {
    name: "Chips before “+N more”",
    values: Array.from({ length: MAX_VISIBLE_CHIPS.max - MAX_VISIBLE_CHIPS.min + 1 }, (_, i) => MAX_VISIBLE_CHIPS.min + i),
    patch: (maxVisibleChips) => ({ maxVisibleChips }),
    read: (c) => c.maxVisibleChips,
  },
  { name: "Show presets", values: [true, false], patch: (enabled) => ({ presets: { enabled } }), read: (c) => c.presets.enabled },
  { name: "Preset style", values: PRESET_STYLE_IDS, patch: (style) => ({ presets: { style } }), read: (c) => c.presets.style },
  { name: "Counts on presets", values: [true, false], patch: (showCounts) => ({ presets: { showCounts } }), read: (c) => c.presets.showCounts },
  { name: "Bar style", values: BAR_STYLE_IDS, patch: (barStyle) => ({ barStyle }), read: (c) => c.barStyle },
  { name: "View", values: VIEW_IDS, patch: (view) => ({ view }), read: (c) => c.view },
  { name: "“/” jumps to the bar", values: [true, false], patch: (hotkey) => ({ hotkey }), read: (c) => c.hotkey },
  // The segmented control's values are strings; the panel turns them back into ms.
  { name: "Undo stays for", values: UNDO_TIMEOUTS.map(String), patch: (ms: string) => ({ undoTimeout: Number(ms) }), read: (c) => String(c.undoTimeout) },
];

/** What the demo renders from a configuration, comparable as JSON. */
function rendered(config: DemoConfig) {
  const { fields, ...props } = resolveBarProps(config);
  return JSON.stringify({
    props,
    icons: fields.map((field) => Boolean(field.icon)),
    light: resolveCssVars(config, "light"),
    dark: resolveCssVars(config, "dark"),
    layout: resolveLayout(config),
  });
}

/* ── The store, fresh for each test ──────────────────────────────────── */

class FakeStorage {
  data = new Map<string, string>();
  getItem(key: string) {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.data.set(key, value);
  }
}

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal("localStorage", new FakeStorage());
  vi.stubGlobal("window", new EventTarget());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const load = () => import("@/demo/config/store");
const THEME_IDS = THEMES.map((theme) => theme.id) as ThemeId[];

describe("each control, on each theme", () => {
  for (const control of CONTROLS) {
    it(control.name, async () => {
      const store = await load();
      for (const theme of THEME_IDS) {
        store.setBase(theme);
        const start = store.getConfig();
        for (const value of control.values) {
          if (control.read(start) === value) continue;
          store.update(control.patch(value as never));
          const config = store.getConfig();
          const where = `${theme} → ${String(value)}`;

          expect(control.read(config), where).toBe(value);
          expect(rendered(config), where).not.toBe(rendered(start));
          if (control.name === "View") {
            expect(codegen(config), where).toEqual(codegen(start));
            expect(store.getEdited(), where).toBe(false);
          } else {
            expect(codegen(config), where).not.toEqual(codegen(start));
            expect(store.getEdited(), where).toBe(true);
          }

          store.reset();
          if (control.name === "View") {
            // Reset is for the look: the view stays where the visitor put it.
            expect(store.getConfig().view, `${where}, reset`).toBe(value);
            store.update({ view: start.view });
          }
          expect(store.getConfig(), `${where}, reset`).toEqual(start);
          expect(store.getEdited()).toBe(false);
        }
      }
    });
  }

  it("covers every knob the configuration has", () => {
    // A new knob needs a control (and a row above), or a reason it has none.
    const config = THEME_PRESETS["theme-1"];
    const knobs = [...Object.keys(config).filter((key) => key !== "base" && key !== "presets"), ...Object.keys(config.presets).map((key) => `presets.${key}`)];
    const written = CONTROLS.map((control) => {
      const patch = control.patch(control.values[0] as never);
      return patch.presets ? `presets.${Object.keys(patch.presets)[0]}` : Object.keys(patch)[0];
    });
    // The base is "Start from"; the presets list has its own editor.
    expect([...written, "presets.items"].sort()).toEqual(knobs.sort());
  });
});

describe("Start from", () => {
  it("puts each theme's preset in place, keeping the view", async () => {
    const store = await load();
    store.update({ accent: "violet", view: "cards" });
    for (const theme of THEME_IDS) {
      store.setBase(theme);
      expect(store.getConfig()).toEqual({ ...THEME_PRESETS[theme], view: "cards" });
      expect(store.getEdited()).toBe(false);
      expect(codegen(store.getConfig())).toEqual(codegen(THEME_PRESETS[theme]));
    }
  });
});

/* ── The code view's Usage block ─────────────────────────────────────── */

/** Usage, then the consts it refers to, as one file: TypeScript must parse it. */
function compiles(code: GeneratedCode) {
  const source = [usageSource(code).replace(/\n\n<FilterBar/, "\n\nconst fields = [];\nconst rows = [];\n" + [code.presets, code.classNames].filter(Boolean).join("\n") + "\nexport const element = <FilterBar"), ""].join("\n");
  const output = ts.transpileModule(source, {
    fileName: "usage.tsx",
    reportDiagnostics: true,
    compilerOptions: { jsx: ts.JsxEmit.Preserve, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  });
  return (output.diagnostics ?? []).map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"));
}

describe("usageSource", () => {
  const theme1 = THEME_PRESETS["theme-1"];

  it("is the import and the smallest call for Theme 1 untouched, one item per line to fit the panel", () => {
    expect(usageSource(codegen(theme1))).toBe(
      [
        "import {",
        "  FilterBar,",
        "  type FilterPreset,",
        '} from "@/components/filter-bar";',
        "",
        "<FilterBar",
        "  fields={fields}",
        "  rows={rows}",
        "  presets={presets}",
        "/>",
      ].join("\n"),
    );
  });

  it("keeps a call that fits on one line", () => {
    expect(usageSource(codegen(applyPatch(theme1, { presets: { enabled: false } })))).toBe(
      'import { FilterBar } from "@/components/filter-bar";\n\n<FilterBar fields={fields} rows={rows} />',
    );
  });

  it("imports only the types the consts use", () => {
    const imported = (config: DemoConfig) => {
      const source = usageSource(codegen(config));
      const match = /^import \{([^}]*)\} from "@\/components\/filter-bar";/m.exec(source);
      return match ? match[1].split(",").map((name) => name.trim()).filter(Boolean) : null;
    };
    expect(imported(applyPatch(theme1, { presets: { enabled: false } }))).toEqual(["FilterBar"]);
    expect(imported(applyPatch(theme1, { chipShape: "pill" }))).toEqual(["FilterBar", "type FilterBarClassNames", "type FilterPreset"]);
    expect(imported(applyPatch(theme1, { chipShape: "pill", presets: { enabled: false } }))).toEqual(["FilterBar", "type FilterBarClassNames"]);
  });

  it("parses, with its consts, for every theme and every control's values", () => {
    for (const theme of THEME_IDS) {
      for (const control of CONTROLS) {
        for (const value of control.values) {
          const config = applyPatch(THEME_PRESETS[theme], control.patch(value as never));
          expect(compiles(codegen(config)), `${theme} ${control.name} ${String(value)}`).toEqual([]);
        }
      }
    }
  });
});
