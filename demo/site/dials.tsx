"use client";

// Feel values for the site's own parts, on DialKit while Harry tunes them.
// One <SiteDials /> (app/layout.tsx) registers the panels; parts read the
// values from here, so a part rendered many times (every copy button)
// doesn't register its panel many times. DialKit hides itself in
// production; the defaults below are what ships until values are dialed in.

import { useDialKit } from "dialkit";
import { useEffect, useSyncExternalStore } from "react";

export type CopyMotion = {
  /** Seconds for the copy icon to turn into a tick and back. */
  duration: number;
  /** Scale the leaving icon shrinks to (and the arriving one grows from). */
  scale: number;
  /** Blur in px on the leaving and arriving icon, so the swap reads as one motion. */
  blur: number;
  /** How long the tick stays, in seconds. */
  hold: number;
};

const DEFAULT_COPY: CopyMotion = { duration: 0.16, scale: 0.6, blur: 2, hold: 1.5 };

let copy = DEFAULT_COPY;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The copy button's motion. */
export function useCopyMotion(): CopyMotion {
  return useSyncExternalStore(subscribe, () => copy, () => DEFAULT_COPY);
}

/** Mounted once, in the root layout. */
export function SiteDials() {
  const dials = useDialKit("Copy", {
    duration: [DEFAULT_COPY.duration, 0.08, 0.4, 0.01],
    scale: [DEFAULT_COPY.scale, 0.3, 1, 0.05],
    blur: [DEFAULT_COPY.blur, 0, 6, 0.5],
    hold: [DEFAULT_COPY.hold, 0.8, 3, 0.1],
  });
  const { duration, scale, blur, hold } = dials;
  useEffect(() => {
    copy = { duration, scale, blur, hold };
    listeners.forEach((listener) => listener());
  }, [duration, scale, blur, hold]);
  return null;
}
