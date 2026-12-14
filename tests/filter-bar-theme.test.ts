import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { markFirstLine } from "@/registry/filter-bar/lines";
import { filterBarThemeStyle, filterBarThemeVariables } from "@/registry/filter-bar/theme";

const repo = fileURLToPath(new URL("..", import.meta.url));
const barDir = join(repo, "registry/filter-bar");

/** Every source file of the bar, as text. */
function barSources(): Record<string, string> {
  const files = readdirSync(barDir, { recursive: true, encoding: "utf8" }).filter((file) => /\.tsx?$/.test(file));
  return Object.fromEntries(files.map((file) => [file, readFileSync(join(barDir, file), "utf8")]));
}

const names = (text: string, prefix: string) => new Set(text.match(new RegExp(`${prefix}[a-z0-9]+(?:-[a-z0-9]+)*`, "g")) ?? []);
const style = filterBarThemeStyle as Record<string, string>;

describe("theme variables", () => {
  const documented = new Set(Object.keys(filterBarThemeVariables));

  it("documents every public variable the bar reads, and reads every one it documents", () => {
    // theme.ts only through its token defaults: its comments and descriptions name variables too.
    const parts = Object.entries(barSources()).filter(([file]) => file !== "theme.ts");
    const read = names(Object.values(style).join(" ") + parts.map(([, text]) => text).join(" "), "--filter-bar-");
    expect([...read].sort()).toEqual([...documented].sort());
  });

  it("lists every documented variable in the README's theming table", () => {
    const readme = readFileSync(join(repo, "README.md"), "utf8");
    const rows = new Set([...readme.matchAll(/^\| `(--filter-bar-[a-z-]+)` \|/gm)].map((match) => match[1]));
    expect([...rows].sort()).toEqual([...documented].sort());
  });

  it("defines every internal token the parts read", () => {
    const sources = Object.values(barSources()).join("\n");
    const defined = new Set([
      ...Object.keys(style),
      // Set by a part's class (`[--fb-x:…]`) or style object (`"--fb-x": …`).
      ...[...sources.matchAll(/\[(--fb-[a-z0-9-]+):/g)].map((match) => match[1]),
      ...[...sources.matchAll(/"(--fb-[a-z0-9-]+)":/g)].map((match) => match[1]),
    ]);
    const undefinedTokens = [...names(sources, "--fb-")].filter((name) => !defined.has(name));
    expect(undefinedTokens).toEqual([]);
  });

  it("keeps today's look when the newer levers are unset", () => {
    // Popups use the bar's surface, chips the bar's ink and muted, text 13px.
    expect(style["--fb-popup-surface"]).toBe("var(--filter-bar-popup-surface, var(--fb-surface))");
    expect(style["--fb-chip-ink"]).toBe("var(--filter-bar-chip-ink, var(--fb-ink))");
    expect(style["--fb-chip-muted"]).toBe("var(--filter-bar-chip-muted, var(--fb-muted))");
    expect(style["--fb-font-size"]).toBe("var(--filter-bar-font-size, 13px)");
  });
});

describe("markFirstLine", () => {
  /** A stand-in element at a given offsetTop that records its attribute. */
  const el = (offsetTop: number, first = false) => {
    const node = {
      offsetTop,
      first,
      toggleAttribute(name: string, force?: boolean) {
        expect(name).toBe("data-first-line");
        node.first = Boolean(force);
        return node.first;
      },
    };
    return node;
  };

  it("marks the elements on the top line only", () => {
    const row = [el(0), el(0), el(34), el(34), el(68)];
    markFirstLine(row);
    expect(row.map((node) => node.first)).toEqual([true, true, false, false, false]);
  });

  it("counts sub-pixel offsets as the same line", () => {
    const row = [el(12.4), el(12), el(12.9), el(46)];
    markFirstLine(row);
    expect(row.map((node) => node.first)).toEqual([true, true, true, false]);
  });

  it("clears a mark left from before the row rewrapped", () => {
    const row = [el(0, true), el(36, true)];
    markFirstLine(row);
    expect(row.map((node) => node.first)).toEqual([true, false]);
  });

  it("does nothing for an empty row", () => {
    expect(() => markFirstLine([])).not.toThrow();
  });
});
