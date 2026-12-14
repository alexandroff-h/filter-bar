"use client";

// What the configurator needs to know about the device and the last input:
// desktop or phone (side panel or bottom sheet), and whether the last thing
// the visitor did was on the keyboard (keyboard actions never animate).

import { useSyncExternalStore } from "react";

/** Desktop gets the side panel; under this width the panel is a bottom sheet. */
export const DESKTOP_QUERY = "(min-width: 768px)";

function subscribeQuery(query: string) {
  return (listener: () => void) => {
    const list = window.matchMedia(query);
    list.addEventListener("change", listener);
    return () => list.removeEventListener("change", listener);
  };
}

const subscribeDesktop = subscribeQuery(DESKTOP_QUERY);

/** True at 768px and wider. The server (and the first render) assume desktop; the panel starts closed, so nothing jumps. */
export function useIsDesktop(): boolean {
  return useSyncExternalStore(subscribeDesktop, () => window.matchMedia(DESKTOP_QUERY).matches, () => true);
}

const REDUCED_QUERY = "(prefers-reduced-motion: reduce)";
const subscribeReduced = subscribeQuery(REDUCED_QUERY);

export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribeReduced, () => window.matchMedia(REDUCED_QUERY).matches, () => false);
}

// The last input: a key press (not a shortcut with ⌘, Ctrl or Alt) or a
// pointer press. Read when something is about to move, so a switch flipped
// with Space or a panel opened with Enter changes at once.
let keyboard = false;
if (typeof window !== "undefined") {
  window.addEventListener(
    "keydown",
    (event) => {
      if (!event.metaKey && !event.ctrlKey && !event.altKey) keyboard = true;
    },
    true,
  );
  window.addEventListener("pointerdown", () => (keyboard = false), true);
}

export const lastInputWasKeyboard = () => keyboard;
