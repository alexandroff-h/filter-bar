// Light or dark, for the whole page: the site and the demo window together.
//
// A saved mode wins; with none saved, the page follows the system's
// light/dark setting, live. The boot script in ./theme.ts puts the mode on
// <html> before the first paint; from then on this store keeps it in step.
// The demo window's theme lives in ./config/store.ts.

import { useSyncExternalStore } from "react";
import { forgetMemory, store, stored, withoutTransitions } from "./storage";
import { applyThemeColor, DEFAULT_MODE, MODE_STORAGE_KEY, resolveMode, SYSTEM_DARK_QUERY, type Mode } from "./theme";

/** The mode on screen: the saved one, else the system's. */
export function readMode(): Mode {
  return resolveMode(stored(MODE_STORAGE_KEY), window.matchMedia(SYSTEM_DARK_QUERY).matches);
}

/** Puts the current mode on <html>, if it changed. */
function apply() {
  const root = document.documentElement;
  const mode = readMode();
  applyThemeColor(mode);
  if (root.getAttribute("data-mode") === mode) return;
  withoutTransitions(() => root.setAttribute("data-mode", mode));
}

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

function listen() {
  // Another tab picked a mode.
  const onStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== MODE_STORAGE_KEY) return;
    forgetMemory(event.key);
    apply();
    emit();
  };
  // The system turned light or dark. Followed only while no mode is saved.
  const system = window.matchMedia(SYSTEM_DARK_QUERY);
  const onSystem = () => {
    apply();
    emit();
  };
  window.addEventListener("storage", onStorage);
  system.addEventListener("change", onSystem);
  // In case the system flipped between the boot script and now.
  apply();
  return () => {
    window.removeEventListener("storage", onStorage);
    system.removeEventListener("change", onSystem);
  };
}

let stop: (() => void) | null = null;

function subscribe(listener: () => void) {
  listeners.add(listener);
  stop ??= listen();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      stop?.();
      stop = null;
    }
  };
}

/** Saves the mode. From then on it wins over the system's setting. */
export function setDemoMode(mode: Mode) {
  store(MODE_STORAGE_KEY, mode);
  apply();
  emit();
}

/** The mode on screen: the saved one, else the system's. The server sees light. */
export function useDemoMode(): Mode {
  return useSyncExternalStore(subscribe, readMode, () => DEFAULT_MODE);
}

/** Runs `listener` whenever the mode changes. For non-React code; returns the unsubscribe. */
export const subscribeMode = subscribe;
