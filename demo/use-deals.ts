"use client";

import { useSyncExternalStore } from "react";
import { buildDeals, type Deal } from "./data";

let cached: Deal[] | null = null;

function getSnapshot() {
  // Built once per page load, on the client, so dates resolve against the
  // visitor's real "today" and the server-rendered HTML never goes stale.
  cached ??= buildDeals();
  return cached;
}

const getServerSnapshot = () => null;
const subscribe = () => () => {};

/** The seeded deals, or null during server render and hydration. */
export function useDeals(): Deal[] | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
