"use client";

// The configurator ("Customize"): every choice the demo offers, live, and
// the code for the setup on screen.
//
// - <CustomizeButton>: opens and closes the panel. The demo window's toolbar
//   has one; the site can place more (hero, "Make it yours"). Pass a
//   className to restyle it, children to relabel it.
// - <ConfiguratorPanel>: mounted once, in app/layout.tsx. On desktop a
//   non-modal side panel (the page and the demo stay usable and follow each
//   change); under 768px a modal bottom sheet you can swipe down.
// - openConfigurator / setConfiguratorOpen / useConfiguratorOpen: the open
//   state, for anything else that needs it.
//
// Focus moves into the panel on open and back to the button that opened it
// on close. On desktop the panel sits in the tab order right after that
// button: Shift+Tab from its top goes back to it, Tab past its end goes on
// to what follows it, and Shift+Tab from there comes back into it. Escape
// closes it while focus is in it (Escape in the demo stays the bar's).
// Opened or closed from the keyboard, it appears and goes at once.
//
// From 1280px the page makes room for the panel (app/site.css): it slides
// over with the panel, and whatever you clicked stays where it was on screen.
// The first time it opens on an empty bar, it presses a preset in the demo,
// so the chip settings have chips to show on.
//
// Everything it edits goes through demo/config (update, setBase, reset), so
// it's saved and the demo follows; the code comes from codegen().

import { Dialog } from "@base-ui/react/dialog";
import { RotateCcw, SlidersHorizontal, X } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";
import { getCurrentFilters, requestFilters } from "../config/current-filters";
import { getConfig, reset, useDemoConfig, useDemoConfigEdited } from "../config/store";
import { Segmented, type SegmentedOption } from "../site/segmented";
import { THEMES } from "../theme";
import { CodeView } from "./code-view";
import { IconButton, SecondaryButton } from "./controls";
import { useConfiguratorDials } from "./dials";
import { lastInputWasKeyboard, useIsDesktop, useReducedMotion } from "./env";
import { nextTabbableAfter, tabbables } from "./focus";
import { OptionsView } from "./options-view";
import { useSheetDrag } from "./sheet-drag";
import "./configurator.css";

export const CONFIGURATOR_PANEL_ID = "configurator";

/* ── Open state ──────────────────────────────────────────────────────── */

type OpenState = { open: boolean; instant: boolean; hold: boolean };

let state: OpenState = { open: false, instant: false, hold: true };
/** What had focus when the panel opened: focus goes back there on close. */
let opener: HTMLElement | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export type ConfiguratorOpenOptions = {
  /** Open or close without animating. Defaults to whether the last input was the keyboard. */
  instant?: boolean;
  /** Where focus goes back to on close. Defaults to what has focus now. */
  opener?: HTMLElement | null;
  /**
   * Keep what's on screen in place while the page makes room for the panel
   * (from 1280px). Default true; false when the caller scrolls the page itself.
   */
  hold?: boolean;
};

export function setConfiguratorOpen(next: boolean, options: ConfiguratorOpenOptions = {}) {
  if (next === state.open) return;
  if (next) {
    const active = document.activeElement;
    opener = options.opener ?? (active instanceof HTMLElement && active !== document.body ? active : null);
  }
  state = { open: next, instant: options.instant ?? lastInputWasKeyboard(), hold: options.hold ?? true };
  listeners.forEach((listener) => listener());
}

export const openConfigurator = () => setConfiguratorOpen(true);

export function useConfiguratorOpen(): boolean {
  return useSyncExternalStore(subscribe, () => state.open, () => false);
}

const CLOSED: OpenState = { open: false, instant: false, hold: true };
const useOpenState = () => useSyncExternalStore(subscribe, () => state, () => CLOSED);

/** The preset the first open presses on an empty bar: two chips, a field of each kind. */
const SAMPLE_PRESET_ID = "big";
let sampled = false;

/**
 * While the page makes room for the panel (or takes it back), keeps one
 * element at the same height on screen: the button you pressed, or, if it's
 * out of view, what's at the top of the screen. The page's own scroll
 * anchoring stops working while its padding changes, so this scrolls by
 * however far that element moved, every frame. Returns the stop.
 */
function holdInPlace(preferred: Element | null, duration: number): () => void {
  if (!window.matchMedia(PAGE_MAKES_ROOM).matches) return () => {};
  const inView = (el: Element | null) => {
    const box = el?.isConnected ? el.getBoundingClientRect() : null;
    return Boolean(box && box.height > 0 && box.bottom > 0 && box.top < window.innerHeight);
  };
  const main = document.querySelector("main")?.getBoundingClientRect();
  const fallback = main ? document.elementFromPoint(main.left + 48, 96) : null;
  const anchor = inView(preferred) ? preferred! : inView(fallback) ? fallback! : null;
  if (!anchor) return () => {};
  const top = anchor.getBoundingClientRect().top;
  const end = performance.now() + duration + 80;
  let frame = 0;
  const keep = () => {
    const moved = anchor.getBoundingClientRect().top - top;
    if (Math.abs(moved) >= 0.5) window.scrollBy({ top: moved, behavior: "instant" });
  };
  const tick = (now: number) => {
    keep();
    frame = now < end ? requestAnimationFrame(tick) : 0;
  };
  // Instant changes land in this frame: catch them before it paints.
  queueMicrotask(keep);
  frame = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(frame);
}

/** Where the page makes room for the panel instead of lying under it (app/site.css). */
const PAGE_MAKES_ROOM = "(min-width: 1280px)";

/* ── Button ──────────────────────────────────────────────────────────── */

/** Harry's secondary button. While the panel is open its icon turns blue. */
export function CustomizeButton({ className, children }: { className?: string; children?: ReactNode }) {
  const isOpen = useConfiguratorOpen();
  return (
    <button
      type="button"
      aria-expanded={isOpen}
      aria-controls={isOpen ? CONFIGURATOR_PANEL_ID : undefined}
      onClick={(event) =>
        setConfiguratorOpen(!isOpen, {
          // Enter or Space: detail is 0.
          instant: event.detail === 0 || lastInputWasKeyboard(),
          opener: event.currentTarget,
        })
      }
      className={cn(
        "relative inline-flex h-7 items-center gap-1.5 rounded-[8px] bg-site-card px-2.5 text-[13px] leading-5 font-medium max-sm:text-[15px] text-site-heading shadow-site-button outline-none",
        "transition-[scale,background-color] duration-150 ease-[cubic-bezier(.23,1,.32,1)] active:scale-[.97]",
        "focus-visible:shadow-[0_0_0_2px_var(--site-focus)]",
        "pointer-coarse:before:absolute pointer-coarse:before:inset-x-0 pointer-coarse:before:-inset-y-2 pointer-coarse:before:content-['']",
        "[&_svg]:size-3.5 [&_svg]:text-site-muted [&_svg]:transition-colors [&_svg]:duration-150 aria-expanded:[&_svg]:text-site-accent",
        className,
      )}
    >
      {children ?? (
        <>
          <SlidersHorizontal aria-hidden />
          Customize
        </>
      )}
    </button>
  );
}

/* ── Panel ───────────────────────────────────────────────────────────── */

type Tab = "options" | "code";
const TABS: SegmentedOption<Tab>[] = [
  { value: "options", label: "Options" },
  { value: "code", label: "Code" },
];

export function ConfiguratorPanel() {
  const { open, instant, hold } = useOpenState();
  const desktop = useIsDesktop();
  const reduced = useReducedMotion();
  const motion = useConfiguratorDials();
  const [tab, setTab] = useState<Tab>("options");
  const [message, setMessage] = useState("");
  const popupRef = useRef<HTMLDivElement | null>(null);
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const [sheet, setSheet] = useState<HTMLDivElement | null>(null);

  const popupNode = useCallback(
    (el: HTMLDivElement | null) => {
      popupRef.current = el;
      setSheet(desktop ? null : el);
    },
    [desktop],
  );

  // A polite announcement for changes the controls don't speak for themselves.
  // A trailing space toggles, so the same words twice are read twice.
  const announce = useCallback((text: string) => setMessage((last) => (last === text ? `${text} ` : text)), []);

  // On wide screens the page makes room for the side panel (app/site.css), so the whole demo shows
  // beside it. It moves with the panel, at the panel's pace; opened from the keyboard, at once.
  const { panelIn, panelOut } = motion;
  useLayoutEffect(() => {
    const root = document.documentElement;
    const wanted = open && desktop;
    if (wanted === (root.dataset.configurator === "open")) return;
    const duration = instant || reduced ? 0 : wanted ? panelIn : panelOut;
    const stop = hold ? holdInPlace(opener, duration) : undefined;
    root.style.setProperty("--cfg-page-duration", `${duration}ms`);
    root.dataset.configuratorMoving = "";
    if (wanted) root.dataset.configurator = "open";
    else delete root.dataset.configurator;
    const done = window.setTimeout(() => delete root.dataset.configuratorMoving, duration + 50);
    return () => {
      window.clearTimeout(done);
      stop?.();
    };
  }, [open, desktop, instant, reduced, panelIn, panelOut, hold]);

  // Once a visit, opening on an empty bar presses a preset in the demo: without chips, half the
  // settings here (shape, icons, wording, accent) would change nothing you can see.
  // Once the panel has slid in: the demo's re-render would stall the slide, and the chips
  // arriving after the panel reads as the panel's doing.
  useEffect(() => {
    if (!open || sampled) return;
    const timer = window.setTimeout(
      () => {
        sampled = true;
        if (getCurrentFilters().length > 0) return;
        const items = getConfig().presets.items;
        const sample = items.find((item) => item.id === SAMPLE_PRESET_ID) ?? items.find((item) => item.filters.length > 1) ?? items[0];
        if (sample && requestFilters(sample.filters)) announce(`Pressed “${sample.label}” in the demo, so the chip settings show`);
      },
      instant || reduced ? 16 : panelIn + 40,
    );
    return () => window.clearTimeout(timer);
  }, [open, announce, instant, reduced, panelIn]);

  const closeFromDrag = useCallback(() => setConfiguratorOpen(false, { instant: false }), []);
  useSheetDrag(sheet, backdropRef, { enabled: open && !desktop, onClose: closeFromDrag, reduced, springBackMs: motion.springBack });

  const onOpenChange = (next: boolean, details: Dialog.Root.ChangeEventDetails) => {
    if (next) return setConfiguratorOpen(true);
    const event = details.event as Event | undefined;
    if (details.reason === "escape-key") {
      // Escape belongs to what has focus: the bar's menus in the demo, a preset name being undone.
      const target = event?.target;
      const inside = target instanceof Node && Boolean(popupRef.current?.contains(target));
      if (event?.defaultPrevented || (!inside && target !== document.body)) return;
    }
    setConfiguratorOpen(false, { instant: details.reason === "escape-key" || lastInputWasKeyboard() });
  };

  // Back to the button that opened it, unless focus has already moved on to the page.
  const finalFocus = () => {
    const active = document.activeElement;
    const inPanel = !active || active === document.body || Boolean(popupRef.current?.contains(active));
    if (inPanel && opener?.isConnected) opener.focus({ preventScroll: !lastInputWasKeyboard() });
    return false;
  };

  // Desktop: the panel sits in the tab order right after the button that opened it (./focus.ts).
  // Tab on that button goes into the panel; the panel's own keys handle its edges.
  // Shift+Tab on what follows the opener comes back into the panel, at its end.
  useEffect(() => {
    if (!open || !desktop) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const panel = popupRef.current;
      if (event.key !== "Tab" || event.defaultPrevented || !opener?.isConnected || !panel || !(event.target instanceof Element)) return;
      if (panel.contains(event.target)) return;
      if (event.shiftKey ? event.target !== nextTabbableAfter(opener, panel) : event.target !== opener) return;
      const inside = tabbables(panel);
      const target = event.shiftKey ? inside.at(-1) : inside[0];
      if (!target) return;
      event.preventDefault();
      target.focus();
    };
    // Capture: it's the browser's own Tab move this replaces.
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [open, desktop]);

  const onPanelKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const panel = popupRef.current;
    if (!desktop || event.key !== "Tab" || event.defaultPrevented || !panel || !opener?.isConnected) return;
    const inside = tabbables(panel);
    const active = document.activeElement;
    if (event.shiftKey) {
      if (active !== panel && active !== inside[0]) return;
      event.preventDefault();
      opener.focus();
      return;
    }
    if (active !== inside.at(-1) && !(active === panel && inside.length === 0)) return;
    const next = nextTabbableAfter(opener, panel);
    if (!next) return;
    event.preventDefault();
    next.focus();
  };

  const timing = {
    "--cfg-in": `${motion.panelIn}ms`,
    "--cfg-out": `${motion.panelOut}ms`,
    "--cfg-offset": `${motion.panelOffset}px`,
    "--cfg-sheet-in": `${motion.sheetUp}ms`,
    "--cfg-sheet-out": `${motion.sheetDown}ms`,
    "--cfg-release": `${motion.releaseOut}ms`,
  } as CSSProperties;

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange} modal={!desktop} disablePointerDismissal={desktop}>
      <Dialog.Portal>
        {desktop ? null : <Dialog.Backdrop ref={backdropRef} className="cfg-backdrop" data-instant={instant || undefined} style={timing} />}
        <Dialog.Popup
          ref={popupNode}
          id={CONFIGURATOR_PANEL_ID}
          initialFocus={popupRef}
          finalFocus={finalFocus}
          data-instant={instant || undefined}
          style={timing}
          onKeyDown={onPanelKeyDown}
          className={cn(desktop ? "cfg-panel" : "cfg-sheet", "flex flex-col text-site-ink outline-none")}
        >
          {desktop ? null : (
            <Dialog.Close data-sheet-handle aria-label="Close" className="cfg-handle">
              <span aria-hidden />
            </Dialog.Close>
          )}
          <Header desktop={desktop} tab={tab} onTab={setTab} announce={announce} />
          <Dialog.Description className="sr-only">Every change shows in the demo right away and stays after a reload.</Dialog.Description>
          <div
            // A new tab starts at its top.
            key={tab}
            data-sheet-scroll
            className={cn(
              "min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 [scrollbar-width:thin]",
              desktop ? "pb-5" : "pb-[max(24px,calc(12px+env(safe-area-inset-bottom)))]",
            )}
          >
            {tab === "options" ? <OptionsView desktop={desktop} announce={announce} /> : <CodeView />}
          </div>
          <p className="sr-only" aria-live="polite">
            {message}
          </p>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Header({ desktop, tab, onTab, announce }: { desktop: boolean; tab: Tab; onTab: (tab: Tab) => void; announce: (text: string) => void }) {
  const config = useDemoConfig();
  const edited = useDemoConfigEdited();
  const theme = THEMES.find((entry) => entry.id === config.base)!.label;
  return (
    <div className="flex shrink-0 touch-none flex-col gap-3 px-5 pt-4 pb-3 select-none shadow-[inset_0_-1px_0_var(--site-hairline)] max-md:pt-5 max-md:pb-4">
      <div className="flex min-h-7 items-center gap-2">
        <Dialog.Title className="m-0 text-[16px] leading-6 font-medium tracking-[-0.01em] text-site-heading max-md:text-[20px] max-md:leading-7">
          Customize
        </Dialog.Title>
        <span className="truncate text-[13px] leading-5 text-site-muted pointer-coarse:text-[15px]">{theme}</span>
        {edited ? (
          <span className="inline-flex h-5 shrink-0 items-center rounded-full bg-site-accent-tint px-2 text-[12px] leading-5 font-medium text-(--cfg-badge-ink) shadow-(--cfg-badge-shadow) pointer-coarse:h-6 pointer-coarse:text-[15px]">
            Edited
          </span>
        ) : null}
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          <SecondaryButton
            // aria-disabled, not disabled: after a Reset from the keyboard, focus stays on it.
            aria-disabled={!edited}
            onClick={() => {
              if (!edited) return;
              reset();
              announce(`Back to ${theme} as it ships`);
            }}
            className="aria-disabled:opacity-50 aria-disabled:active:scale-100"
          >
            <RotateCcw aria-hidden />
            Reset
          </SecondaryButton>
          {desktop ? (
            <Dialog.Close
              render={
                <IconButton label="Close">
                  <X aria-hidden />
                </IconButton>
              }
            />
          ) : null}
        </div>
      </div>
      <Segmented legend="Show" options={TABS} value={tab} onChange={onTab} size={desktop ? "sm" : "md"} block />
    </div>
  );
}
