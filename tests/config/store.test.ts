import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyPatch, THEME_PRESETS, type DemoConfig } from "@/demo/config";
import { CONFIG_STORAGE_KEY, CONFIG_VERSION, THEME_STORAGE_KEY } from "@/demo/theme";

// The store keeps module state (the current configuration, storage's memory
// of this visit), so each test loads it fresh against a fake localStorage.

class FakeStorage {
  data = new Map<string, string>();
  broken = false;
  getItem(key: string) {
    if (this.broken) throw new Error("SecurityError");
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    if (this.broken) throw new Error("QuotaExceededError");
    this.data.set(key, value);
  }
}

let storage: FakeStorage;
let page: EventTarget;

beforeEach(() => {
  vi.resetModules();
  storage = new FakeStorage();
  page = new EventTarget();
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("window", page);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const load = () => import("@/demo/config/store");
const save = (config: unknown, version = CONFIG_VERSION) => storage.data.set(CONFIG_STORAGE_KEY, JSON.stringify({ version, config, css: { light: "", dark: "" } }));
const saved = () => JSON.parse(storage.data.get(CONFIG_STORAGE_KEY)!) as { version: number; config: DemoConfig; css: { light: string; dark: string } };
const violet3 = applyPatch(THEME_PRESETS["theme-3"], { accent: "violet" });

describe("reading", () => {
  it("starts on Theme 1 when nothing is saved", async () => {
    const { getConfig, getEdited } = await load();
    expect(getConfig()).toEqual(THEME_PRESETS["theme-1"]);
    expect(getEdited()).toBe(false);
  });

  it("starts on the saved theme's preset", async () => {
    storage.data.set(THEME_STORAGE_KEY, "theme-3");
    const { getConfig } = await load();
    expect(getConfig()).toEqual(THEME_PRESETS["theme-3"]);
  });

  it("maps a theme id saved by an older version", async () => {
    storage.data.set(THEME_STORAGE_KEY, "alexandroff");
    const { getConfig } = await load();
    expect(getConfig().base).toBe("theme-2");
  });

  it("restores a saved configuration for the saved theme", async () => {
    storage.data.set(THEME_STORAGE_KEY, "theme-3");
    save(violet3);
    const { getConfig, getEdited } = await load();
    expect(getConfig()).toEqual(violet3);
    expect(getEdited()).toBe(true);
  });

  it("returns the same object until something changes", async () => {
    const { getConfig, getEdited } = await load();
    expect(getConfig()).toBe(getConfig());
    expect(getEdited()).toBe(getEdited());
  });

  it("falls back to the theme's preset for a broken, older or mismatched save", async () => {
    const cases: [string, () => void][] = [
      ["another theme", () => save(violet3)],
      ["another version", () => (storage.data.set(THEME_STORAGE_KEY, "theme-3"), save(violet3, CONFIG_VERSION + 1))],
      ["not JSON", () => (storage.data.set(THEME_STORAGE_KEY, "theme-3"), storage.data.set(CONFIG_STORAGE_KEY, "{oops"))],
      ["null", () => (storage.data.set(THEME_STORAGE_KEY, "theme-3"), storage.data.set(CONFIG_STORAGE_KEY, "null"))],
      ["an invalid config", () => (storage.data.set(THEME_STORAGE_KEY, "theme-3"), save({ ...violet3, accent: "pink" }))],
    ];
    for (const [name, arrange] of cases) {
      vi.resetModules();
      storage.data.clear();
      arrange();
      const { getConfig } = await load();
      const theme = storage.data.get(THEME_STORAGE_KEY) === "theme-3" ? "theme-3" : "theme-1";
      expect(getConfig(), name).toEqual(THEME_PRESETS[theme]);
    }
  });

  it("works where storage is blocked", async () => {
    storage.broken = true;
    const { getConfig, update } = await load();
    expect(getConfig()).toEqual(THEME_PRESETS["theme-1"]);
    update({ density: "roomy" });
    expect(getConfig().density).toBe("roomy");
  });
});

describe("configFromStorage and savedConfig", () => {
  it("round-trip, with each mode's inline CSS for the boot script", async () => {
    const { configFromStorage, savedConfig } = await load();
    const config = applyPatch(THEME_PRESETS["theme-1"], { accent: "violet", corners: "large" });
    const record = savedConfig(config);
    expect(record.version).toBe(CONFIG_VERSION);
    expect(record.css.light).toContain("--primary: #6b4fd8;");
    expect(record.css.dark).toContain("--primary: #9a85f3;");
    expect(record.css.light).toContain("--filter-bar-radius: 14px;");
    expect(configFromStorage(JSON.stringify(record), "theme-1")).toEqual(config);
    expect(configFromStorage(JSON.stringify(record), "theme-2")).toBeNull();
    expect(configFromStorage(null, "theme-1")).toBeNull();
  });

  it("saves no CSS for a preset", async () => {
    const { savedConfig } = await load();
    expect(savedConfig(THEME_PRESETS["theme-2"]).css).toEqual({ light: "", dark: "" });
  });
});

describe("writing", () => {
  it("update changes a knob, saves it and tells subscribers once", async () => {
    const { getConfig, getEdited, subscribeConfig, update } = await load();
    const listener = vi.fn();
    subscribeConfig(listener);
    update({ accent: "green" });
    expect(getConfig().accent).toBe("green");
    expect(getEdited()).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(saved().config).toEqual(getConfig());
    expect(saved().css.light).toContain("--filter-bar-accent: #1e7a4c;");
    expect(storage.data.get(THEME_STORAGE_KEY)).toBe("theme-1");
  });

  it("update does nothing when nothing changes or the value doesn't fit", async () => {
    const { getConfig, subscribeConfig, update } = await load();
    const listener = vi.fn();
    subscribeConfig(listener);
    const before = getConfig();
    update({ accent: "blue" });
    update({ accent: "pink" as never });
    expect(listener).not.toHaveBeenCalled();
    expect(getConfig()).toBe(before);
    expect(storage.data.has(CONFIG_STORAGE_KEY)).toBe(false);
  });

  it("the view isn't an edit", async () => {
    const { getConfig, getEdited, update } = await load();
    update({ view: "cards" });
    expect(getConfig().view).toBe("cards");
    expect(getEdited()).toBe(false);
  });

  it("setBase starts from a theme's preset and keeps the view", async () => {
    const { getConfig, getEdited, setBase, update } = await load();
    update({ accent: "black", view: "cards" });
    setBase("theme-2");
    expect(getConfig()).toEqual({ ...THEME_PRESETS["theme-2"], view: "cards" });
    expect(getEdited()).toBe(false);
    expect(storage.data.get(THEME_STORAGE_KEY)).toBe("theme-2");
    expect(saved().config.base).toBe("theme-2");
  });

  it("setBase keeps the presets list, and offers the other edits it drops back once", async () => {
    const { getConfig, getDiscarded, setBase, undoThemeSwitch, update } = await load();
    const items = [{ id: "quiet", label: "Gone quiet", filters: [{ field: "value", op: "gt", value: 100000 }] }];
    update({ accent: "violet", chipShape: "pill", presets: { items: items as never } });
    const edited = getConfig();
    setBase("theme-2");
    expect(getConfig().presets.items).toEqual(items);
    expect(getConfig().accent).toBe(THEME_PRESETS["theme-2"].accent);
    expect(getDiscarded()).toEqual(edited);
    undoThemeSwitch();
    expect(getConfig()).toEqual(edited);
    expect(getDiscarded()).toBeNull();
  });

  it("setBase offers no Undo when only the presets list was edited, since it keeps it", async () => {
    const { getConfig, getDiscarded, setBase, update } = await load();
    const items = [{ id: "quiet", label: "Gone quiet", filters: [{ field: "value", op: "gt", value: 100000 }] }];
    update({ presets: { items: items as never } });
    setBase("theme-3");
    expect(getConfig().presets.items).toEqual(items);
    expect(getDiscarded()).toBeNull();
  });

  it("the next change forgets the Undo", async () => {
    const { getDiscarded, setBase, update } = await load();
    update({ accent: "violet" });
    setBase("theme-2");
    expect(getDiscarded()).not.toBeNull();
    update({ density: "compact" });
    expect(getDiscarded()).toBeNull();
  });

  it("reset goes back to the theme's preset and keeps the view", async () => {
    storage.data.set(THEME_STORAGE_KEY, "theme-3");
    const { getConfig, reset, update } = await load();
    update({ corners: "sharp", view: "cards", presets: { enabled: false } });
    reset();
    expect(getConfig()).toEqual({ ...THEME_PRESETS["theme-3"], view: "cards" });
  });

  it("survives a reload", async () => {
    const first = await load();
    first.setBase("theme-3");
    first.update({ density: "compact", maxVisibleChips: 2 });
    vi.resetModules();
    const second = await load();
    expect(second.getConfig()).toEqual(first.getConfig());
  });
});

describe("other tabs", () => {
  it("follow a change made in another tab", async () => {
    const { getConfig, subscribeConfig } = await load();
    const listener = vi.fn();
    const unsubscribe = subscribeConfig(listener);
    expect(getConfig().base).toBe("theme-1");

    storage.data.set(THEME_STORAGE_KEY, "theme-3");
    save(violet3);
    page.dispatchEvent(Object.assign(new Event("storage"), { key: CONFIG_STORAGE_KEY }));
    expect(listener).toHaveBeenCalledTimes(1);
    expect(getConfig()).toEqual(violet3);

    page.dispatchEvent(Object.assign(new Event("storage"), { key: "something-else" }));
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    page.dispatchEvent(Object.assign(new Event("storage"), { key: null }));
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("drop what this visit remembered when another tab clears storage", async () => {
    const { getConfig, setBase, subscribeConfig } = await load();
    subscribeConfig(() => {});
    setBase("theme-2");
    storage.data.clear();
    page.dispatchEvent(Object.assign(new Event("storage"), { key: null }));
    expect(getConfig()).toEqual(THEME_PRESETS["theme-1"]);
  });
});
