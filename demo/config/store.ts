// The live configuration: one store for the theme switcher, the view
// switch, the configurator and the demo itself.
//
// Saved to localStorage under "filter-bar-demo-config", versioned, with the
// base theme also under "filter-bar-demo-theme" (where older visits saved
// it, and where the boot script reads it). A saved configuration that's
// broken, from another version, or for another theme than the saved one
// falls back to that theme's preset. Alongside it, the store saves the
// configuration's inline CSS for each mode, so the boot script can put it on
// the window before the first paint (see themeBootScript in ../theme.ts).

import { useSyncExternalStore } from "react";
import { forgetMemory, store, stored } from "../storage";
import { CONFIG_STORAGE_KEY, CONFIG_VERSION, DEFAULT_THEME, THEME_STORAGE_KEY, themeFromStorage, type ThemeId } from "../theme";
import { DEFAULT_CONFIG, THEME_PRESETS } from "./presets";
import { resolveCssVars, toCssText } from "./resolve";
import type { DemoConfig, DemoConfigPatch } from "./types";
import { applyPatch, isEdited, validateConfig } from "./validate";

/** What's saved: the configuration, and its inline CSS per mode for the boot script. */
export type SavedConfig = { version: number; config: DemoConfig; css: { light: string; dark: string } };

/** A saved value as a configuration for this theme, or null if it can't be one. */
export function configFromStorage(raw: string | null, theme: ThemeId): DemoConfig | null {
  if (!raw) return null;
  try {
    const saved = JSON.parse(raw) as Partial<SavedConfig> | null;
    if (!saved || saved.version !== CONFIG_VERSION) return null;
    const config = validateConfig(saved.config);
    return config && config.base === theme ? config : null;
  } catch {
    return null;
  }
}

/** What to save for a configuration. */
export function savedConfig(config: DemoConfig): SavedConfig {
  return {
    version: CONFIG_VERSION,
    config,
    css: { light: toCssText(resolveCssVars(config, "light")), dark: toCssText(resolveCssVars(config, "dark")) },
  };
}

let current: DemoConfig | null = null;
let edited: { config: DemoConfig; value: boolean } | null = null;
/**
 * The edited configuration a theme switch just replaced, for a one-step
 * Undo. Any other change (or another tab's) drops it.
 */
let discarded: DemoConfig | null = null;

/** The configuration now. Same object until it changes, as useSyncExternalStore needs. */
export function getConfig(): DemoConfig {
  if (!current) {
    const theme = themeFromStorage(stored(THEME_STORAGE_KEY));
    current = configFromStorage(stored(CONFIG_STORAGE_KEY), theme) ?? THEME_PRESETS[theme];
  }
  return current;
}

/** Whether the configuration differs from its theme's preset (the view aside). */
export function getEdited(): boolean {
  const config = getConfig();
  if (edited?.config !== config) edited = { config, value: isEdited(config) };
  return edited.value;
}

const listeners = new Set<() => void>();

function write(config: DemoConfig, replaced: DemoConfig | null = null) {
  current = config;
  discarded = replaced;
  store(THEME_STORAGE_KEY, config.base);
  store(CONFIG_STORAGE_KEY, JSON.stringify(savedConfig(config)));
  listeners.forEach((listener) => listener());
}

function onStorage(event: StorageEvent) {
  // Another tab changed the theme or the configuration.
  if (event.key !== null && event.key !== THEME_STORAGE_KEY && event.key !== CONFIG_STORAGE_KEY) return;
  forgetMemory(event.key);
  if (event.key === null) forgetMemory(THEME_STORAGE_KEY);
  current = null;
  discarded = null;
  listeners.forEach((listener) => listener());
}

export function subscribeConfig(listener: () => void) {
  if (listeners.size === 0) window.addEventListener("storage", onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}

/**
 * Start from a theme: everything goes back to its preset, except the view
 * (table or cards) and the presets list, which is the visitor's data, not
 * the theme's look. If that throws away other edits, undoThemeSwitch()
 * brings them back.
 */
export function setBase(theme: ThemeId) {
  const config = getConfig();
  const preset = THEME_PRESETS[theme];
  const next = { ...preset, view: config.view, presets: { ...preset.presets, items: config.presets.items } };
  // Edits beyond the presets list, compared with the theme they were made on.
  const lost = isEdited({ ...config, presets: { ...config.presets, items: THEME_PRESETS[config.base].presets.items } });
  write(next, lost ? config : null);
}

/** Undo the last theme switch that threw edits away. */
export function undoThemeSwitch() {
  if (discarded) write(discarded);
}

/** The edited configuration the last theme switch replaced, or null. */
export const getDiscarded = () => discarded;

/** Forget it: Undo is no longer offered. */
export function dismissDiscarded() {
  if (!discarded) return;
  discarded = null;
  listeners.forEach((listener) => listener());
}

/** Change any knob but the base. Values that don't fit are ignored; numbers are clamped. */
export function update(patch: DemoConfigPatch) {
  const config = getConfig();
  const next = applyPatch(config, patch);
  if (JSON.stringify(next) !== JSON.stringify(config)) write(next);
}

/** Back to the theme's preset (presets list included), keeping the view. */
export function reset() {
  const config = getConfig();
  write({ ...THEME_PRESETS[config.base], view: config.view });
}

/** The configuration. The server and the first client render see Theme 1's preset. */
export function useDemoConfig(): DemoConfig {
  return useSyncExternalStore(subscribeConfig, getConfig, () => DEFAULT_CONFIG);
}

/** True once anything differs from the theme's preset (the view aside). */
export function useDemoConfigEdited(): boolean {
  return useSyncExternalStore(subscribeConfig, getEdited, () => false);
}

/** What a theme switch just threw away (for its Undo), or null. */
export function useDiscardedEdits(): DemoConfig | null {
  return useSyncExternalStore(subscribeConfig, getDiscarded, () => null);
}

/** The base theme. */
export function useDemoTheme(): ThemeId {
  return useSyncExternalStore(subscribeConfig, () => getConfig().base, () => DEFAULT_THEME);
}
