"use client";

// Swipe the phone sheet down to close it (Emil Kowalski's drag rules, as
// written up in tactile-design's mobile notes):
// - A press on the grab handle is a drag at once; anywhere else it becomes
//   one after 4px, and only downward-ish (sideways is left to the code
//   blocks, which scroll). A tap stays a tap.
// - The body scrolls as usual; it drags the sheet only when it's at its top
//   and pulled down.
// - Closes past min(64px, 15% of the sheet) or on a downward flick faster
//   than 0.11 px/ms (velocity over the last 100ms). Otherwise it springs back.
// - Dragging up only gives, tiring out towards 32px.
// - The first finger owns the drag; others are ignored. A press that
//   catches the sheet springing back takes it from where it is.
// - The click that ends a drag is swallowed, so the row it began on doesn't fire.
// Drag moves the sheet with the CSS `translate` property, set on the element
// itself (not a variable its children would recalculate for), so it stacks
// on the enter/exit `transform` without interrupting it.
//
// Touch events, not pointer events: a scrolling body can only hand the
// gesture to the sheet if the sheet may cancel its touchmove.

import { useEffect, type RefObject } from "react";

const SLOP = 4;
const FLICK = 0.11;
const WINDOW_MS = 100;
const GIVE = 32;
const EASE_DRAWER = "cubic-bezier(.32,.72,0,1)";

/** Dragging up: tires out towards 32px. */
export const rubberBand = (distance: number) => (1 - 1 / ((distance * 0.55) / GIVE + 1)) * GIVE;

/** Whether a release closes the sheet: far enough down, or a downward flick. */
export function releaseCloses(offset: number, velocity: number, height: number): boolean {
  return offset > Math.min(64, height * 0.15) || (offset > 0 && velocity > FLICK);
}

type Sample = { t: number; y: number };

type Track = {
  id: number;
  x0: number;
  y0: number;
  /** Where the sheet was when the press began (mid-spring, or 0). */
  base: number;
  /** The finger's y when the press became a drag. */
  origin: number;
  handle: boolean;
  scroller: HTMLElement | null;
  state: "pending" | "drag" | "skip";
  offset: number;
  samples: Sample[];
};

export type SheetDragOptions = {
  enabled: boolean;
  /** The release closed it: close without animating the transform from rest (the sheet slides out from where it is). */
  onClose: () => void;
  reduced: boolean;
  springBackMs: number;
};

/**
 * Wires the drag to the sheet element (pass it from a callback ref: it mounts with the dialog). The grab handle is `[data-sheet-handle]`, the
 * scrolling body `[data-sheet-scroll]`. Sets `data-dragging` on the sheet and
 * the backdrop while a finger moves it, `data-released` when a release
 * closes it, and `--drag` (0 to 1) on the backdrop so it fades with the pull.
 */
export function useSheetDrag(sheet: HTMLElement | null, backdropRef: RefObject<HTMLElement | null>, options: SheetDragOptions) {
  const { enabled, onClose, reduced, springBackMs } = options;

  useEffect(() => {
    if (!enabled || !sheet) return;
    let track: Track | null = null;
    let swallowClickUntil = 0;

    const backdrop = () => backdropRef.current;
    const height = () => sheet.getBoundingClientRect().height || 1;
    const find = (list: TouchList, id: number) => Array.from(list).find((touch) => touch.identifier === id);

    /** Where the sheet is now, mid-spring included. */
    const currentOffset = () => {
      const value = getComputedStyle(sheet).translate;
      if (!value || value === "none") return 0;
      return parseFloat(value.split(" ")[1] ?? "0") || 0;
    };

    const place = (offset: number) => {
      sheet.style.translate = `0 ${offset}px`;
      backdrop()?.style.setProperty("--drag", String(Math.min(1, Math.max(0, offset / height()))));
    };

    const dragging = (on: boolean) => {
      for (const el of [sheet, backdrop()]) {
        if (!el) continue;
        if (on) el.setAttribute("data-dragging", "");
        else el.removeAttribute("data-dragging");
      }
    };

    const settle = () => {
      sheet.style.transition = "";
      sheet.style.translate = "";
      backdrop()?.style.removeProperty("--drag");
    };

    const springBack = () => {
      if (reduced) return settle();
      sheet.style.transition = `translate ${springBackMs}ms ${EASE_DRAWER}`;
      place(0);
      const done = (event: TransitionEvent) => {
        if (event.target !== sheet || event.propertyName !== "translate") return;
        sheet.removeEventListener("transitionend", done);
        // A new press may have caught it on the way.
        if (!track) settle();
      };
      sheet.addEventListener("transitionend", done);
    };

    const close = () => {
      // The exit transform takes it from here, from where it is.
      sheet.style.transition = "";
      sheet.setAttribute("data-released", "");
      onClose();
    };

    const onStart = (event: TouchEvent) => {
      // The first finger owns the gesture.
      if (track) return;
      const touch = event.changedTouches[0];
      const target = event.target instanceof Element ? event.target : null;
      const base = currentOffset();
      if (base !== 0) {
        // Caught mid-spring: hold it where it is.
        sheet.style.transition = "none";
        place(base);
      }
      const handle = Boolean(target?.closest("[data-sheet-handle]"));
      track = {
        id: touch.identifier,
        x0: touch.clientX,
        y0: touch.clientY,
        base,
        origin: touch.clientY,
        handle,
        scroller: target?.closest<HTMLElement>("[data-sheet-scroll]") ?? null,
        state: handle ? "drag" : "pending",
        offset: base,
        samples: [{ t: event.timeStamp, y: touch.clientY }],
      };
      if (handle) dragging(true);
    };

    const onMove = (event: TouchEvent) => {
      if (!track) return;
      const touch = find(event.changedTouches, track.id);
      if (!touch) return;
      const dx = touch.clientX - track.x0;
      const dy = touch.clientY - track.y0;
      if (track.state === "pending") {
        if (Math.abs(dx) <= SLOP && Math.abs(dy) <= SLOP) return;
        const scroller = track.scroller;
        if (Math.abs(dx) > Math.abs(dy) || (scroller && (dy < 0 || scroller.scrollTop > 0))) {
          track.state = "skip";
          return;
        }
        track.state = "drag";
        // From here, so the sheet doesn't jump by the slop.
        track.origin = touch.clientY;
        dragging(true);
      }
      if (track.state !== "drag") return;
      if (event.cancelable) event.preventDefault();
      const distance = track.base + touch.clientY - track.origin;
      track.offset = distance >= 0 ? distance : -rubberBand(-distance);
      place(track.offset);
      track.samples.push({ t: event.timeStamp, y: touch.clientY });
      while (track.samples.length > 2 && event.timeStamp - track.samples[0].t > WINDOW_MS) track.samples.shift();
    };

    const onEnd = (event: TouchEvent) => {
      if (!track) return;
      const touch = find(event.changedTouches, track.id);
      if (!touch) return;
      const ended = track;
      track = null;
      dragging(false);
      if (ended.state !== "drag") {
        if (ended.base !== 0) springBack();
        return;
      }
      swallowClickUntil = performance.now() + 400;
      if (event.type === "touchcancel") return springBack();
      // A tap on the handle closes, like its click would.
      if (ended.handle && Math.abs(touch.clientY - ended.y0) <= SLOP && Math.abs(touch.clientX - ended.x0) <= SLOP) {
        settle();
        return close();
      }
      const first = ended.samples.find((sample) => event.timeStamp - sample.t <= WINDOW_MS) ?? ended.samples[0];
      const elapsed = event.timeStamp - first.t;
      const velocity = elapsed > 0 ? (touch.clientY - first.y) / elapsed : 0;
      if (releaseCloses(ended.offset, velocity, height())) close();
      else springBack();
    };

    const onClick = (event: MouseEvent) => {
      if (performance.now() < swallowClickUntil) {
        event.preventDefault();
        event.stopPropagation();
      }
    };

    sheet.addEventListener("touchstart", onStart, { passive: true });
    sheet.addEventListener("touchmove", onMove, { passive: false });
    sheet.addEventListener("touchend", onEnd);
    sheet.addEventListener("touchcancel", onEnd);
    sheet.addEventListener("click", onClick, true);
    return () => {
      sheet.removeEventListener("touchstart", onStart);
      sheet.removeEventListener("touchmove", onMove);
      sheet.removeEventListener("touchend", onEnd);
      sheet.removeEventListener("touchcancel", onEnd);
      sheet.removeEventListener("click", onClick, true);
    };
  }, [sheet, backdropRef, enabled, onClose, reduced, springBackMs]);
}
