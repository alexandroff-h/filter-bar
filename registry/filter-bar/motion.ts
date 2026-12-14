// Motion settings. Defaults follow one rule set: the strong ease-out for
// anything the user caused, quick in and quicker out, scale from .97 (never
// from 0), and only opacity when the user prefers reduced motion.
//
// Pass `motion` to the bar to change any value. Typing, arrow keys and the
// suggestion list never animate: they happen hundreds of times a day. Changes
// made from the keyboard (Enter to add, Backspace to remove, ⌘Z) are instant
// too, unless `chip.keyboard` is true.

import type { Transition } from "motion/react";

export type FilterBarMotion = {
  chip: {
    /** How a new chip appears and how the others make room. */
    spring: Transition;
    /** Exit is quicker than entry. */
    exit: Transition;
    /** Starting scale of a new chip (and ending scale of a removed one). */
    scale: number;
    /** Blur in px while a chip fades in or out. Hides the crossfade seam. */
    blur: number;
    /** Scale while a chip, button or preset is pressed. 1 turns it off. */
    press: number;
    /** Animate chips for keyboard changes too. Off: they appear and go at once. */
    keyboard: boolean;
  };
  menu: {
    /** Open, in ms. */
    in: number;
    /** Close, in ms. */
    out: number;
    /** Starting scale, from the trigger. */
    scale: number;
  };
};

export const EASE_OUT = [0.23, 1, 0.32, 1] as const;

export const defaultMotion: FilterBarMotion = {
  chip: {
    spring: { type: "spring", visualDuration: 0.22, bounce: 0 },
    exit: { duration: 0.12, ease: EASE_OUT },
    scale: 0.96,
    blur: 2,
    press: 0.97,
    keyboard: false,
  },
  menu: {
    in: 150,
    out: 120,
    scale: 0.97,
  },
};

export type FilterBarMotionInput = {
  chip?: Partial<FilterBarMotion["chip"]>;
  menu?: Partial<FilterBarMotion["menu"]>;
};

export function resolveMotion(input?: FilterBarMotionInput): FilterBarMotion {
  return {
    chip: { ...defaultMotion.chip, ...input?.chip },
    menu: { ...defaultMotion.menu, ...input?.menu },
  };
}
