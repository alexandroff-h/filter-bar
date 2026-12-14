import { afterEach, describe, expect, it } from "vitest";
import { modeBootScript, modeFromStorage, resolveMode, switcherBootScript, themeBootScript, themeFromStorage } from "@/demo/theme";

describe("themeFromStorage", () => {
  it("keeps a current theme id", () => {
    expect(themeFromStorage("theme-2")).toBe("theme-2");
  });

  it("maps ids saved by older versions", () => {
    expect(themeFromStorage("neutral")).toBe("theme-1");
    expect(themeFromStorage("alexandroff")).toBe("theme-2");
    expect(themeFromStorage("saas")).toBe("theme-3");
  });

  it("falls back to the default for anything else", () => {
    expect(themeFromStorage(null)).toBe("theme-1");
    expect(themeFromStorage("")).toBe("theme-1");
    expect(themeFromStorage("toString")).toBe("theme-1");
    expect(themeFromStorage("THEME-2")).toBe("theme-1");
  });
});

describe("modeFromStorage", () => {
  it("reads light and dark", () => {
    expect(modeFromStorage("light")).toBe("light");
    expect(modeFromStorage("dark")).toBe("dark");
  });

  it("is null when nothing valid is saved, so the system decides", () => {
    expect(modeFromStorage(null)).toBeNull();
    expect(modeFromStorage("")).toBeNull();
    expect(modeFromStorage("system")).toBeNull();
    expect(modeFromStorage("Dark")).toBeNull();
  });
});

describe("resolveMode", () => {
  it("follows the system when nothing is saved", () => {
    expect(resolveMode(null, true)).toBe("dark");
    expect(resolveMode(null, false)).toBe("light");
    expect(resolveMode("nonsense", true)).toBe("dark");
  });

  it("lets a saved mode win over the system", () => {
    expect(resolveMode("light", true)).toBe("light");
    expect(resolveMode("dark", false)).toBe("dark");
  });
});

type Radio = { value: string; checked: boolean; getAttribute: (name: string) => string | null };

/** A stand-in page: <html>, the demo window's wrapper, the switchers' radios, storage and the system setting. */
function fakePage(options: {
  saved?: Record<string, string>;
  systemDark?: boolean;
  storageThrows?: boolean;
  mode?: string;
  scope?: boolean;
}) {
  const globals = globalThis as Record<string, unknown>;
  const storage = { ...options.saved };
  const html: Record<string, string> = options.mode ? { "data-mode": options.mode } : {};
  const scope: Record<string, string> = { "data-theme": "theme-1" };
  const style = { cssText: "" };
  const radio = (sync: string, value: string, checked: boolean): Radio => ({
    value,
    checked,
    getAttribute: (name) => (name === "data-sync" ? sync : null),
  });
  // As the server renders them: Theme 1, Light, Table.
  const radios = [
    ...["theme-1", "theme-2", "theme-3"].map((value) => radio("theme", value, value === "theme-1")),
    ...["light", "dark"].map((value) => radio("mode", value, value === "light")),
    ...["table", "cards"].map((value) => radio("view", value, value === "table")),
  ];
  const element = (attributes: Record<string, string>, extra: object = {}) => ({
    getAttribute: (name: string) => attributes[name] ?? null,
    setAttribute: (name: string, value: string) => (attributes[name] = value),
    ...extra,
  });
  globals.document = {
    documentElement: element(html),
    getElementById: (id: string) => (id === "demo-theme" && options.scope !== false ? element(scope, { style }) : null),
    querySelectorAll: (selector: string) => (selector === "input[data-sync]" ? radios : []),
  };
  globals.localStorage = {
    getItem: (key: string) => {
      if (options.storageThrows) throw new Error("blocked");
      return Object.hasOwn(storage, key) ? storage[key] : null;
    },
    setItem: (key: string, value: string) => {
      if (options.storageThrows) throw new Error("blocked");
      storage[key] = value;
    },
  };
  globals.matchMedia = (query: string) => ({ matches: query === "(prefers-color-scheme: dark)" && Boolean(options.systemDark) });
  const checked = (sync: string) => radios.filter((r) => r.getAttribute("data-sync") === sync && r.checked).map((r) => r.value);
  return { html, scope, style, storage, checked, run: (script: string) => new Function(script)() };
}

function cleanUp() {
  const globals = globalThis as Record<string, unknown>;
  delete globals.document;
  delete globals.localStorage;
  delete globals.matchMedia;
}

describe("modeBootScript", () => {
  afterEach(cleanUp);

  it("puts the saved mode on <html>", () => {
    const page = fakePage({ saved: { "filter-bar-demo-mode": "dark" } });
    page.run(modeBootScript);
    expect(page.html["data-mode"]).toBe("dark");
  });

  it("follows the system when no mode is saved", () => {
    const dark = fakePage({ systemDark: true });
    dark.run(modeBootScript);
    expect(dark.html["data-mode"]).toBe("dark");
    const light = fakePage({ systemDark: false, saved: { "filter-bar-demo-mode": "system" } });
    light.run(modeBootScript);
    expect(light.html["data-mode"]).toBe("light");
  });

  it("lets a saved mode win over the system", () => {
    const page = fakePage({ systemDark: true, saved: { "filter-bar-demo-mode": "light" } });
    page.run(modeBootScript);
    expect(page.html["data-mode"]).toBe("light");
  });

  it("still follows the system when storage is blocked", () => {
    const page = fakePage({ systemDark: true, storageThrows: true });
    page.run(modeBootScript);
    expect(page.html["data-mode"]).toBe("dark");
  });
});

describe("themeBootScript", () => {
  afterEach(cleanUp);

  const config = (base: string, view = "table", css = { light: "--ring: #6b4fd8;", dark: "--ring: #9a85f3;" }) =>
    JSON.stringify({ version: 1, config: { base, view }, css });

  it("puts the saved theme on the demo window", () => {
    const page = fakePage({ mode: "light", saved: { "filter-bar-demo-theme": "theme-2" } });
    page.run(themeBootScript);
    expect(page.scope["data-theme"]).toBe("theme-2");
    expect(page.style.cssText).toBe("");
  });

  it("maps and re-saves an old theme id", () => {
    const page = fakePage({ mode: "light", saved: { "filter-bar-demo-theme": "alexandroff" } });
    page.run(themeBootScript);
    expect(page.scope["data-theme"]).toBe("theme-2");
    expect(page.storage["filter-bar-demo-theme"]).toBe("theme-2");
  });

  it("uses the default theme for an unknown id", () => {
    const page = fakePage({ mode: "light", saved: { "filter-bar-demo-theme": "something-else" } });
    page.run(themeBootScript);
    expect(page.scope["data-theme"]).toBe("theme-1");
  });

  it("applies the saved overrides for the mode on <html>, and the saved view", () => {
    const saved = { "filter-bar-demo-theme": "theme-3", "filter-bar-demo-config": config("theme-3", "cards") };
    const dark = fakePage({ mode: "dark", saved });
    dark.run(themeBootScript);
    expect(dark.style.cssText).toBe("--ring: #9a85f3;");
    expect(dark.scope["data-view"]).toBe("cards");
    const light = fakePage({ mode: "light", saved });
    light.run(themeBootScript);
    expect(light.style.cssText).toBe("--ring: #6b4fd8;");
  });

  it("ignores a configuration saved for another theme, another version, or broken", () => {
    for (const raw of [config("theme-2"), JSON.stringify({ version: 99, config: { base: "theme-3" }, css: { light: "--x: 1;" } }), "{not json"]) {
      const page = fakePage({ mode: "light", saved: { "filter-bar-demo-theme": "theme-3", "filter-bar-demo-config": raw } });
      page.run(themeBootScript);
      expect(page.scope["data-theme"]).toBe("theme-3");
      expect(page.style.cssText).toBe("");
      expect(page.scope["data-view"]).toBeUndefined();
    }
  });

  it("checks the switchers above it to the saved theme, mode and view", () => {
    const page = fakePage({ mode: "dark", saved: { "filter-bar-demo-theme": "theme-3", "filter-bar-demo-config": config("theme-3", "cards") } });
    page.run(themeBootScript);
    expect(page.checked("theme")).toEqual(["theme-3"]);
    expect(page.checked("mode")).toEqual(["dark"]);
    expect(page.checked("view")).toEqual(["cards"]);
  });

  it("still works when storage is blocked", () => {
    const page = fakePage({ mode: "dark", storageThrows: true });
    page.run(themeBootScript);
    expect(page.scope["data-theme"]).toBe("theme-1");
    expect(page.checked("mode")).toEqual(["dark"]);
  });
});

describe("switcherBootScript", () => {
  afterEach(cleanUp);

  it("checks the mode from <html> even before the demo window exists", () => {
    const page = fakePage({ mode: "dark", scope: false });
    page.run(switcherBootScript);
    expect(page.checked("mode")).toEqual(["dark"]);
    // No window yet: the theme and view radios keep the server's choice.
    expect(page.checked("theme")).toEqual(["theme-1"]);
    expect(page.checked("view")).toEqual(["table"]);
  });

  it("leaves the server's choice when the page already shows the defaults", () => {
    const page = fakePage({ mode: "light" });
    page.run(switcherBootScript);
    expect(page.checked("theme")).toEqual(["theme-1"]);
    expect(page.checked("mode")).toEqual(["light"]);
    expect(page.checked("view")).toEqual(["table"]);
  });
});
