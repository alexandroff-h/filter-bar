// The browser's bar (theme-color) follows the site's own light/dark switch,
// not only the system setting: the boot script and the mode store give every
// theme-color tag the mode's colour, the page colour of app/site.css.

import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { applyThemeColor, modeBootScript, THEME_COLORS } from "@/demo/theme";

type Meta = { media: string; content: string; setAttribute: (name: string, value: string) => void };

/** <html>, the two theme-color tags the server renders (one per system setting), storage and the system setting. */
function fakePage(options: { saved?: string; systemDark?: boolean }) {
  const globals = globalThis as Record<string, unknown>;
  const html: Record<string, string> = {};
  const meta = (media: string, content: string): Meta => {
    const tag: Meta = { media, content, setAttribute: (name, value) => name === "content" && (tag.content = value) };
    return tag;
  };
  const metas = [meta("(prefers-color-scheme: light)", "#ffffff"), meta("(prefers-color-scheme: dark)", "#081829")];
  globals.document = {
    documentElement: { getAttribute: (name: string) => html[name] ?? null, setAttribute: (name: string, value: string) => (html[name] = value) },
    querySelectorAll: (selector: string) => (selector === 'meta[name="theme-color"]' ? metas : []),
  };
  globals.localStorage = { getItem: (key: string) => (key === "filter-bar-demo-mode" ? (options.saved ?? null) : null) };
  globals.matchMedia = (query: string) => ({ matches: query === "(prefers-color-scheme: dark)" && Boolean(options.systemDark) });
  return { html, colours: () => metas.map((tag) => tag.content), run: (script: string) => new Function(script)() };
}

afterEach(() => {
  const globals = globalThis as Record<string, unknown>;
  delete globals.document;
  delete globals.localStorage;
  delete globals.matchMedia;
});

describe("theme-color", () => {
  it("is the page colour of each mode", () => {
    const css = readFileSync(path.join(process.cwd(), "app/site.css"), "utf8");
    const pages = [...css.matchAll(/--site-page:\s*(#[0-9a-f]{6})/gi)].map((match) => match[1].toLowerCase());
    expect(pages).toEqual([THEME_COLORS.light, THEME_COLORS.dark]);
    expect(THEME_COLORS).toEqual({ light: "#ffffff", dark: "#081829" });
  });

  it.each([
    { saved: "dark", systemDark: false, mode: "dark" },
    { saved: "light", systemDark: true, mode: "light" },
    { saved: undefined, systemDark: true, mode: "dark" },
    { saved: undefined, systemDark: false, mode: "light" },
  ] as const)("the boot script gives both tags the mode's colour (saved $saved, system dark $systemDark)", ({ saved, systemDark, mode }) => {
    const page = fakePage({ saved, systemDark });
    page.run(modeBootScript);
    expect(page.html["data-mode"]).toBe(mode);
    expect(page.colours()).toEqual([THEME_COLORS[mode], THEME_COLORS[mode]]);
  });

  it("the mode switch moves every tag to the new mode's colour", () => {
    const page = fakePage({ systemDark: false });
    page.run(modeBootScript);
    applyThemeColor("dark");
    expect(page.colours()).toEqual(["#081829", "#081829"]);
    applyThemeColor("light");
    expect(page.colours()).toEqual(["#ffffff", "#ffffff"]);
  });
});
