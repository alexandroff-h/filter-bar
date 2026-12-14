import { describe, expect, it } from "vitest";
import { THEMES } from "@/demo/theme";
import { BASE, renderThemeCss, TABS_SCOPE, THEME_BLOCKS, themeVars, TOOLBAR_SCOPE } from "@/demo/config/themes";
import { filterBarThemeVariables } from "@/registry/filter-bar/theme";

const MODES = ["light", "dark"] as const;
const css = renderThemeCss();

describe("renderThemeCss", () => {
  it("puts the default look on every themed window", () => {
    expect(css.startsWith("[data-theme] {\n")).toBe(true);
    for (const name of Object.keys(BASE)) expect(css).toContain(`  ${name}: `);
  });

  it("has each theme's light block, and its dark block under the page's mode", () => {
    for (const { id } of THEMES) {
      if (Object.keys(THEME_BLOCKS[id].light).length) expect(css).toContain(`[data-theme="${id}"] {`);
      expect(css).toContain(`:root[data-mode="dark"] [data-theme="${id}"] {`);
    }
  });

  it("scopes the tabs and toolbar rules to the deals section", () => {
    expect(css).toContain(`${TABS_SCOPE} [data-slot="filter-bar-preset"]`);
    expect(css).toContain(`${TOOLBAR_SCOPE} [data-slot="filter-bar-bar"]`);
  });

  it("no longer reads the mode from :has() or shadcn's .dark class", () => {
    expect(css).not.toContain(":has([data-theme");
    expect(css).not.toMatch(/(^|\s)\.dark\b/);
  });

  it("is balanced", () => {
    expect(css.split("{").length).toBe(css.split("}").length);
  });
});

describe("theme blocks", () => {
  for (const { id } of THEMES) {
    for (const mode of MODES) {
      it(`${id} ${mode}: every variable it refers to without a fallback is set`, () => {
        const vars = themeVars(id, mode);
        for (const [name, value] of Object.entries(vars)) {
          for (const [, ref] of value.matchAll(/var\((--[\w-]+)\)/g)) {
            // next/font variables come from <body>; the bar's own come from its root with defaults.
            if (ref.startsWith("--font-")) continue;
            expect(ref in vars, `${name} refers to ${ref}`).toBe(true);
          }
        }
      });
    }

    it(`${id}: sets only the bar's public variables`, () => {
      const names = [...Object.keys(THEME_BLOCKS[id].light), ...Object.keys(THEME_BLOCKS[id].dark)].filter((name) => name.startsWith("--filter-bar-"));
      for (const name of names) expect(filterBarThemeVariables, name).toHaveProperty([name]);
    });

    it(`${id}: dark mode changes no size, radius or font`, () => {
      const sizes = /height|-h$|radius|font|tracking|control|item/;
      for (const name of Object.keys(THEME_BLOCKS[id].dark)) expect(name, name).not.toMatch(sizes);
    });
  }
});
