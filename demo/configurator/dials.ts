"use client";

// The configurator's feel values, on DialKit while Harry tunes them, in one
// "Customize" panel. ConfiguratorPanel (mounted once) registers the panel;
// its parts read the values from here. DialKit hides itself in production;
// the defaults are what ships until a value is dialed in.

import { useDialKit } from "dialkit";
import { useEffect, useSyncExternalStore } from "react";

export type KnobSpring = { type: "spring"; visualDuration?: number; bounce?: number };

export type ConfiguratorMotion = {
  /** Desktop panel: slide and fade in, ms. */
  panelIn: number;
  /** Desktop panel: out, ms (faster than in). */
  panelOut: number;
  /** How far the panel slides in from, px to the right. */
  panelOffset: number;
  /** Phone sheet rising, ms. */
  sheetUp: number;
  /** Phone sheet sinking (×, backdrop, Escape), ms. */
  sheetDown: number;
  /** A sheet let go short of closing: back to rest, ms. */
  springBack: number;
  /** A sheet flicked or pulled far enough: out from where it is, ms. */
  releaseOut: number;
  /** The switches' knob. */
  knob: KnobSpring;
};

export const DEFAULT_MOTION: ConfiguratorMotion = {
  panelIn: 240,
  panelOut: 180,
  panelOffset: 16,
  sheetUp: 320,
  sheetDown: 200,
  springBack: 400,
  releaseOut: 300,
  knob: { type: "spring", visualDuration: 0.45, bounce: 0.2 },
};

let motion = DEFAULT_MOTION;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function useConfiguratorMotion(): ConfiguratorMotion {
  return useSyncExternalStore(subscribe, () => motion, () => DEFAULT_MOTION);
}

/** Registers the "Customize" dials. Called once, by ConfiguratorPanel. */
export function useConfiguratorDials(): ConfiguratorMotion {
  const d = DEFAULT_MOTION;
  const dials = useDialKit("Customize", {
    panelIn: [d.panelIn, 120, 400, 10],
    panelOut: [d.panelOut, 80, 300, 10],
    panelOffset: [d.panelOffset, 0, 48, 2],
    sheetUp: [d.sheetUp, 200, 500, 10],
    sheetDown: [d.sheetDown, 120, 350, 10],
    springBack: [d.springBack, 200, 600, 10],
    releaseOut: [d.releaseOut, 150, 450, 10],
    knob: d.knob,
  });
  const { panelIn, panelOut, panelOffset, sheetUp, sheetDown, springBack, releaseOut } = dials;
  const knob = dials.knob as KnobSpring;
  useEffect(() => {
    motion = { panelIn, panelOut, panelOffset, sheetUp, sheetDown, springBack, releaseOut, knob };
    listeners.forEach((listener) => listener());
    // The knob is an object DialKit rebuilds each render; its fields are what change.
  }, [panelIn, panelOut, panelOffset, sheetUp, sheetDown, springBack, releaseOut, knob.visualDuration, knob.bounce]); // eslint-disable-line react-hooks/exhaustive-deps
  return useConfiguratorMotion();
}
