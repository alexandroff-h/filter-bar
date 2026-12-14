// The demo's filters right now, for code outside the demo that needs them:
// the configurator's "Save current filters as a preset". DealsDemo owns the
// filters and publishes every change here. Code outside can ask it to show
// other filters (requestFilters): the configurator does, once, so its chip
// settings have chips to show on.

import { useSyncExternalStore } from "react";
import type { Filter } from "@/registry/filter-bar";

const NONE: readonly Filter[] = [];
let filters: readonly Filter[] = NONE;
const listeners = new Set<() => void>();

/** Called by DealsDemo only. */
export function publishFilters(next: readonly Filter[]) {
  if (next === filters) return;
  filters = next;
  listeners.forEach((listener) => listener());
}

export function getCurrentFilters(): readonly Filter[] {
  return filters;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The demo's current filters. Empty until the demo has loaded. */
export function useCurrentFilters(): readonly Filter[] {
  return useSyncExternalStore(subscribe, getCurrentFilters, () => NONE);
}

let applier: ((next: Filter[]) => void) | null = null;

/** Called by DealsDemo only: how it takes filters asked for from outside. Returns the cleanup. */
export function handleFilterRequests(apply: (next: Filter[]) => void) {
  applier = apply;
  return () => {
    if (applier === apply) applier = null;
  };
}

/** Asks the demo to show these filters. False while the demo isn't there to take them. */
export function requestFilters(next: readonly Filter[]): boolean {
  if (!applier) return false;
  applier(next.map((filter) => ({ ...filter }) as Filter));
  return true;
}
