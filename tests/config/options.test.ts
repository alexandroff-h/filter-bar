import { describe, expect, it } from "vitest";
import {
  ACCENT_IDS,
  ACCENTS,
  CORNERS,
  DENSITIES,
  FONTS,
  MAX_VISIBLE_CHIPS,
  THEME_PRESETS,
  UNDO_TIMEOUT,
  UNDO_TIMEOUTS,
  WORDINGS,
} from "@/demo/config";
import { THEMES } from "@/demo/theme";
import { themeVars, TINTED_CHIPS } from "@/demo/config/themes";
import { contrast, fillVars, isHex } from "./color";

const MODES = ["light", "dark"] as const;

// Every surface a ring, a tick or a chip can sit on in a theme and mode.
const SURFACES = [
  "--background",
  "--card",
  "--popover",
  "--accent",
  "--muted",
  "--filter-bar-surface",
  "--filter-bar-popup-surface",
  "--filter-bar-fill",
  "--filter-bar-highlight",
  "--filter-bar-selected",
];

function surfaces(theme: (typeof THEMES)[number]["id"], mode: "light" | "dark"): Record<string, string> {
  const vars = themeVars(theme, mode);
  const out: Record<string, string> = {};
  for (const name of SURFACES) {
    if (!(name in vars)) continue;
    const value = fillVars(vars, vars[name]);
    if (isHex(value)) out[name] = value;
  }
  return out;
}

describe("accents", () => {
  for (const id of ACCENT_IDS) {
    for (const mode of MODES) {
      const accent = ACCENTS[id][mode];

      it(`${id} ${mode}: text on the solid and on the tint reads at 4.5:1`, () => {
        expect(contrast(accent.solid, accent.onSolid)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(accent.tint, accent.tintInk)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(accent.tint, accent.tintMuted)).toBeGreaterThanOrEqual(4.5);
      });

      it(`${id} ${mode}: the ring shows at 3:1 on every surface of every theme`, () => {
        for (const { id: theme } of THEMES) {
          const list = surfaces(theme, mode);
          expect(Object.keys(list).length).toBeGreaterThan(2);
          // A theme that tints its chips with the accent puts the ring on the new tint too.
          if (TINTED_CHIPS[theme]) list["accent tint"] = accent.tint;
          for (const [name, surface] of Object.entries(list)) {
            expect(contrast(accent.ring, surface), `${theme} ${name} ${surface}`).toBeGreaterThanOrEqual(3);
          }
        }
      });

      it(`${id} ${mode}: every theme's text reads on the date range band`, () => {
        for (const { id: theme } of THEMES) {
          const vars = themeVars(theme, mode);
          const ink = fillVars(vars, vars["--foreground"]);
          expect(contrast(accent.tint, ink), theme).toBeGreaterThanOrEqual(4.5);
        }
      });
    }
  }

  it("are all hex colours", () => {
    for (const id of ACCENT_IDS) {
      for (const mode of MODES) {
        for (const value of Object.values(ACCENTS[id][mode])) expect(isHex(value), `${id} ${mode} ${value}`).toBe(true);
      }
    }
  });
});

describe("a theme's own choices", () => {
  for (const { id } of THEMES) {
    const preset = THEME_PRESETS[id];
    const light = themeVars(id, "light");

    it(`${id}: its font is the preset's font`, () => {
      expect(light["--demo-font"]).toBe(FONTS[preset.font].family);
      expect(light["--demo-font-features"]).toBe(FONTS[preset.font].features);
      expect(light["--demo-tracking"]).toBe(FONTS[preset.font].tracking);
    });

    it(`${id}: its table rows are the preset density's`, () => {
      expect(light["--demo-row-h"]).toBe(DENSITIES[preset.density].values.row);
    });
  }
});

describe("option values", () => {
  it("are CSS lengths", () => {
    for (const { values } of Object.values(CORNERS)) for (const value of Object.values(values)) expect(value).toMatch(/^\d+px$/);
    for (const { values } of Object.values(DENSITIES)) for (const value of Object.values(values)) expect(value).toMatch(/^\d+px$/);
  });

  it("grow in order", () => {
    const px = (value: string) => parseInt(value, 10);
    expect(px(DENSITIES.compact.values.control)).toBeLessThan(px(DENSITIES.regular.values.control));
    expect(px(DENSITIES.regular.values.control)).toBeLessThan(px(DENSITIES.roomy.values.control));
    expect(px(CORNERS.sharp.values.bar)).toBeLessThan(px(CORNERS.small.values.bar));
    expect(px(CORNERS.medium.values.bar)).toBeLessThan(px(CORNERS.large.values.bar));
  });

  it("keep each inner radius inside its outer one", () => {
    const px = (value: string) => parseInt(value, 10);
    for (const { values } of Object.values(CORNERS)) expect(px(values.inner)).toBeLessThan(px(values.bar));
  });

  it("name each font with a fallback, so the copied CSS works without next/font", () => {
    for (const font of Object.values(FONTS)) expect(font.family).toMatch(/sans-serif$/);
    for (const id of ["inter", "geist", "figtree"] as const) expect(FONTS[id].family).toMatch(/^var\(--font-\w+, "\w+"\)/);
  });

  it("offer undo timeouts in range, the default among them", () => {
    for (const value of UNDO_TIMEOUTS) {
      expect(value).toBeGreaterThanOrEqual(UNDO_TIMEOUT.min);
      expect(value).toBeLessThanOrEqual(UNDO_TIMEOUT.max);
    }
    expect(UNDO_TIMEOUTS).toContain(UNDO_TIMEOUT.default);
    expect(MAX_VISIBLE_CHIPS.default).toBe(4);
  });

  it("word symbols for every operator they change", () => {
    expect(WORDINGS.default.operatorLabels).toBeNull();
    expect(WORDINGS.symbols.operatorLabels.option.is_not).toBe("≠");
    expect(WORDINGS.plain.operatorLabels.number.gt).toBe("over");
  });
});
