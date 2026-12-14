// The configuration as code a developer copies: the <FilterBar> props, the
// classNames and presets they refer to, and the CSS. Only what differs from
// the defaults: Theme 1 untouched is the smallest real call.
//
// "The defaults" are the bar's defaults plus what any app passes anyway:
// its fields and rows. The demo's own placeholder and count wording
// ("Filter deals…", "18 deals") are the demo's data, like the deals, and
// aren't printed.
//
// The CSS comes from the same theme blocks as the page (./themes.ts),
// turned into the bar's own --filter-bar-* variables: shadcn tokens become
// their --filter-bar-* names, a theme's private variables (--navy, --ws-*)
// are filled in, and the demo's chrome (--demo-*) is left out. So it can be
// pasted on :root without touching the rest of an app. Theme 1 is the bar
// on your own shadcn tokens: in light it prints no CSS of its own; in dark,
// the few bar variables its dark block sets (popups a step above the bar,
// 0.5px edges, no soft focus halo), with references to your shadcn tokens
// left as they are.
//
// Presets as tabs need a few lines of the app's own: a "Custom" tab for
// filters no other tab matches, so one tab is always open. code.setup holds
// them, and the bar becomes controlled.

import { THEMES } from "../theme";
import { WORDINGS, type Mode } from "./options";
import { ALL_DEALS, VIEW_MESSAGES_SOURCE, VIEW_PLACEHOLDER } from "./presets";
import { classNamesFor, overrideVars } from "./resolve";
import { tabsRules, toolbarRules } from "./rules";
import { THEME_BLOCKS, themeVars } from "./themes";
import type { DemoConfig } from "./types";

export type GeneratedCode = {
  /** The <FilterBar … /> element. */
  props: string;
  /** Statements before the element (the filters' state and the Custom tab), or null when it needs none. */
  setup: string | null;
  /** `const classNames: FilterBarClassNames = { … };`, or null when it passes none. */
  classNames: string | null;
  /** `const presets: FilterPreset[] = [ … ];`, or null when presets are off. */
  presets: string | null;
  /** Light (:root) and dark (.dark) variables, then any layout rules. Empty when nothing differs. */
  css: string;
};

const DEFAULT_MAX_VISIBLE_CHIPS = 4;
const DEFAULT_UNDO_TIMEOUT = 5000;
/** Wider than this, the element and the import go one item per line: the configurator's code is about this many characters wide. */
const LINE = 42;

/** Tabs keep one open: the Custom tab, while the filters match no other. What DealsDemo's useCustomView does. */
const TABS_SETUP = `const [filters, setFilters] = useState<Filter[]>([]);
// A “Custom” tab while the filters match no other tab,
// so one tab is always open.
const tabs = useMemo(() => {
  const open = presets.some((tab) =>
    sameFilters(tab.filters, filters),
  );
  if (open || filters.length === 0) return presets;
  return [...presets, { id: "custom", label: "Custom", filters }];
}, [filters]);`;

export function codegen(config: DemoConfig): GeneratedCode {
  const tabs = config.presets.enabled && config.presets.style === "tabs";
  const presetList = !config.presets.enabled ? [] : tabs ? [ALL_DEALS, ...config.presets.items] : config.presets.items;
  const classNames = classNamesFor(config.chipShape, tabs ? "tabs" : config.presets.enabled ? "buttons" : "off", config.barStyle);
  const operatorLabels = WORDINGS[config.wording].operatorLabels;

  // [attribute, value or null for a bare boolean, trailing comment]
  const props: [string, string | null, string?][] = [
    ["fields", "{fields}", config.fieldIcons ? undefined : "each field without its `icon`"],
    ["rows", "{rows}"],
  ];
  if (tabs) {
    props.push(["value", "{filters}"]);
    props.push(["onChange", "{setFilters}"]);
  }
  if (presetList.length > 0) props.push(["presets", tabs ? "{tabs}" : "{presets}"]);
  if (tabs) {
    props.push(["togglePresets", "{false}"]);
    props.push(["placeholder", JSON.stringify(VIEW_PLACEHOLDER)]);
  }
  if (operatorLabels) props.push(["operatorLabels", `{${js(operatorLabels, 1)}}`]);
  if (tabs) props.push(["messages", `{${objectSource(VIEW_MESSAGES_SOURCE, 1)}}`]);
  if (!config.showCounts) props.push(["showCounts", "{false}"]);
  if (presetList.length > 0 && config.presets.showCounts !== config.showCounts) {
    props.push(["showPresetCounts", config.presets.showCounts ? null : "{false}"]);
  }
  if (config.maxVisibleChips !== DEFAULT_MAX_VISIBLE_CHIPS) props.push(["maxVisibleChips", `{${config.maxVisibleChips}}`]);
  if (!config.hotkey) props.push(["hotkeys", "{false}"]);
  if (config.undoTimeout !== DEFAULT_UNDO_TIMEOUT) props.push(["undoTimeout", `{${config.undoTimeout}}`]);
  if (classNames) props.push(["classNames", "{classNames}"]);

  return {
    props: element("FilterBar", props),
    setup: tabs ? TABS_SETUP : null,
    classNames: classNames ? `const classNames: FilterBarClassNames = ${js(classNames, 0)};` : null,
    presets: presetList.length > 0 ? `const presets: FilterPreset[] = ${js(presetList, 0)};` : null,
    css: cssFor(config),
  };
}

/** Where the generated code imports the bar from: where `shadcn add` puts it. */
export const IMPORT_PATH = "@/components/filter-bar";

/**
 * The element as a snippet to paste into a page: the import (with the types
 * the presets and classNames consts use), then the <FilterBar>. `fields` and
 * `rows` are the app's own; the consts are code.presets and code.classNames.
 */
export function usageSource(code: GeneratedCode, options: { toolbar?: boolean } = {}): string {
  const names = [
    "FilterBar",
    code.setup ? "sameFilters" : null,
    code.setup ? "type Filter" : null,
    code.classNames ? "type FilterBarClassNames" : null,
    code.presets ? "type FilterPreset" : null,
  ].filter((name): name is string => name !== null);
  const parts = [code.setup ? `import { useMemo, useState } from "react";\n${importLine(names)}` : importLine(names)];
  if (code.setup) parts.push(code.setup);
  parts.push(options.toolbar ? `// Toolbar: put the bar and your table in one card.\n${code.props}` : code.props);
  return parts.join("\n\n");
}

/** One name stays on one line, as Prettier prints it; more go one per line once the line is too wide. */
function importLine(names: string[]): string {
  const line = `import { ${names.join(", ")} } from "${IMPORT_PATH}";`;
  if (names.length === 1 || line.length <= LINE) return line;
  return `import {\n${names.map((name) => `  ${name},`).join("\n")}\n} from "${IMPORT_PATH}";`;
}

/* ── JSX ─────────────────────────────────────────────────────────────── */

function element(name: string, props: [string, string | null, string?][]): string {
  const attrs = props.map(([key, value]) => (value === null ? key : `${key}=${value}`));
  const oneLine = `<${name} ${attrs.join(" ")} />`;
  if (oneLine.length <= LINE && !props.some(([, value, note]) => note || value?.includes("\n"))) return oneLine;
  const lines = props.map(([, , note], i) => `  ${attrs[i]}${note ? ` // ${note}` : ""}`);
  return `<${name}\n${lines.join("\n")}\n/>`;
}

/* ── JS values as source ─────────────────────────────────────────────── */

const identifier = /^[A-Za-z_$][\w$]*$/;
const key = (name: string) => (identifier.test(name) ? name : JSON.stringify(name));
const pad = (depth: number) => "  ".repeat(depth);

/** Plain data as TypeScript source, one item per line once it gets long. `depth` is the indent of the line it starts on. */
export function js(value: unknown, depth: number): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "undefined";
  const entries = Array.isArray(value)
    ? value.map((item) => js(item, depth + 1))
    : Object.entries(value as Record<string, unknown>)
        .filter(([, item]) => item !== undefined)
        .map(([name, item]) => `${key(name)}: ${js(item, depth + 1)}`);
  const [open, close] = Array.isArray(value) ? ["[", "]"] : ["{", "}"];
  if (entries.length === 0) return `${open}${close}`;
  const inline = Array.isArray(value) ? `[${entries.join(", ")}]` : `{ ${entries.join(", ")} }`;
  const nested = Object.values(value as object).some((item) => item !== null && typeof item === "object" && Object.keys(item).length > 0);
  // Arrays of plain values stay on one line; objects too, unless they hold objects or run long.
  if (!inline.includes("\n") && (Array.isArray(value) ? !nested : !nested || inline.length <= 72) && pad(depth).length + inline.length <= 96) {
    return inline;
  }
  return `${open}\n${entries.map((entry) => `${pad(depth + 1)}${entry},`).join("\n")}\n${pad(depth)}${close}`;
}

/** An object whose values are already source (functions, strings), one per line. */
function objectSource(values: Record<string, string>, depth: number): string {
  return `{\n${Object.entries(values)
    .map(([name, value]) => `${pad(depth + 1)}${key(name)}: ${value},`)
    .join("\n")}\n${pad(depth)}}`;
}

/* ── CSS ─────────────────────────────────────────────────────────────── */

/** The shadcn tokens the bar falls back to, and the bar variable each one stands in for. */
export const SHADCN_TO_BAR: Readonly<Record<string, string>> = {
  "--popover": "--filter-bar-surface",
  "--foreground": "--filter-bar-ink",
  "--muted-foreground": "--filter-bar-muted",
  "--accent": "--filter-bar-highlight",
  "--ring": "--filter-bar-ring",
  "--primary": "--filter-bar-accent",
  "--primary-foreground": "--filter-bar-accent-ink",
  "--destructive": "--filter-bar-danger",
  "--radius": "--filter-bar-radius",
};

/** The bar variable a window variable is referred to as: its own name, or the one its shadcn token stands in for. */
function barReference(name: string): string | null {
  if (name.startsWith("--filter-bar-")) return name;
  return SHADCN_TO_BAR[name] ?? null;
}

/** The bar variable a window variable becomes, or null when the bar never reads it (demo chrome, private theme variables). */
function barName(name: string): string | null {
  return name === "--demo-font" ? "--filter-bar-font" : barReference(name);
}

const reference = /var\((--[\w-]+)\)/g;

/**
 * The bar's variables for one mode: the theme's own (Themes 2 and 3) and
 * the configurator's overrides, with every reference either kept (to a bar
 * variable, declared alongside) or filled in.
 */
export function barVariables(config: DemoConfig, mode: Mode, declared: ReadonlyMap<string, string> = new Map()): Map<string, string> {
  const window = { ...themeVars(config.base, mode), ...overrideVars(config, mode) };
  const blocks = THEME_BLOCKS[config.base];
  // Theme 1 is the bar on the app's own shadcn tokens: only its dark block's bar variables are its own.
  const ownTokens = config.base === THEMES[0].id;
  const own = ownTokens
    ? mode === "dark"
      ? Object.keys(blocks.dark).filter((name) => name.startsWith("--filter-bar-"))
      : []
    : [...Object.keys(blocks.light), ...(mode === "dark" ? Object.keys(blocks.dark) : [])];
  const names = [...new Set([...own, ...Object.keys(overrideVars(config, mode))])];
  const direct = new Set(names.filter((name) => name.startsWith("--filter-bar-")));
  const needed = new Set<string>();

  const fill = (value: string, seen: Set<string> = new Set()): string =>
    value.replace(reference, (whole, name: string) => {
      const bar = barReference(name);
      if (bar) {
        // On Theme 1 a shadcn token is the app's own: the reference stays, unless the bar's variable is set here.
        if (ownTokens && bar !== name && !direct.has(bar)) return whole;
        needed.add(bar);
        return `var(${bar})`;
      }
      if (name in window && !seen.has(name)) return fill(window[name], new Set([...seen, name]));
      return whole;
    });

  const out = new Map<string, string>();
  for (const name of names) {
    const bar = barName(name);
    // A theme that sets both --ring and --filter-bar-ring: the bar's own wins.
    if (!bar || (bar !== name && direct.has(bar)) || out.has(bar)) continue;
    out.set(bar, fill(window[name]));
  }
  // Every bar variable a value refers to is declared, here or in the light block.
  for (const bar of needed) {
    if (out.has(bar) || declared.has(bar)) continue;
    const source = bar in window ? bar : Object.keys(SHADCN_TO_BAR).find((token) => SHADCN_TO_BAR[token] === bar);
    if (source && source in window) out.set(bar, fill(window[source]));
  }
  return out;
}

function cssFor(config: DemoConfig): string {
  const light = barVariables(config, "light");
  const darkAll = barVariables(config, "dark", light);
  // Dark only restates what changes.
  const dark = new Map([...darkAll].filter(([name, value]) => light.get(name) !== value));

  // next/font names its variables per app (create-next-app's Geist is --font-geist-sans), so say where to point it.
  const line = ([name, value]: [string, string]) =>
    name === "--filter-bar-font" ? `  /* Point this at your app's font variable. */\n  ${name}: ${value};` : `  ${name}: ${value};`;
  const block = (selector: string, vars: Map<string, string>) => `${selector} {\n${[...vars].map(line).join("\n")}\n}`;
  const parts: string[] = [];
  if (light.size) parts.push(block(":root", light));
  if (dark.size) parts.push(`/* Dark mode, on shadcn's .dark class. */\n${block(".dark", dark)}`);
  if (config.presets.enabled && config.presets.style === "tabs") parts.push(tabsRules(""));
  if (config.barStyle === "toolbar") parts.push(toolbarRules(""));
  if (!parts.length) return "";
  return `/* In your global CSS, outside any @layer, so the rules win over the bar's classes. */\n${parts.join("\n\n")}`;
}
