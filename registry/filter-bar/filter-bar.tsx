"use client";

import { ListFilter } from "lucide-react";
import { AnimatePresence, cancelFrame, frame, motion, MotionConfig } from "motion/react";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from "react";
import { cn } from "@/lib/utils";
import { createCounter, createCounterFromFn, type Counter } from "./core/counts";
import { lazyNow } from "./core/dates";
import { filterToLabel, type FormatOptions } from "./core/format";
import { applyFilters, defaultOperator, normalizeFilter, sameFilter, sameFilters } from "./core/operators";
import { suggest, type Suggestion } from "./core/suggest";
import type { FieldDef, Filter, MatchContext } from "./core/types";
import { Chip, type ChipPart } from "./chip";
import { markFirstLine } from "./lines";
import {
  asField,
  FilterBarProvider,
  type FilterBarClassNames,
  type FilterBarContextValue,
  type FilterBarField,
} from "./context";
import { MenuContent, MenuRoot, MenuTrigger } from "./menu";
import { defaultMessages, type FilterBarMessages } from "./messages";
import { resolveMotion, type FilterBarMotionInput } from "./motion";
import { Suggestions } from "./suggestions";
import { filterBarThemeStyle } from "./theme";
import { FieldMenu } from "./value-menus/field-menu";

/** A one-click set of filters shown above the bar. Clicking it replaces the current filters. */
export type FilterPreset = {
  /** Stable id, used as the React key. */
  id: string;
  label: ReactNode;
  /** Plain text of the label, for screen readers when `label` isn't a string. */
  text?: string;
  filters: readonly Filter[];
};

/**
 * Bar actions for controls outside it (an empty state, a toolbar). They go
 * through the bar, so they're undoable, announced, and leave focus in the input.
 */
export type FilterBarHandle = {
  /** Focus the bar's input. */
  focus: () => void;
  /** Remove the last filter. Offers Undo, like Backspace in the bar. */
  removeLast: () => void;
  /** Remove every filter. Offers Undo, like the bar's Clear button. */
  clearAll: () => void;
};

export type FilterBarProps<TRow = unknown> = {
  /** What can be filtered. Field ids must be stable: they go in the URL. */
  fields: readonly FilterBarField<TRow>[];
  /**
   * The filters (controlled). Pair with `onChange`. Only complete filters are
   * ever sent to `onChange`: a chip still waiting for its value stays inside the bar.
   */
  value?: readonly Filter[];
  /** Starting filters when uncontrolled. */
  defaultValue?: readonly Filter[];
  onChange?: (filters: Filter[]) => void;
  /** Rows in memory, for live counts. */
  rows?: readonly TRow[];
  /** Or count yourself (server data): rows matching all these filters. */
  count?: (filters: Filter[]) => number;
  /** Show counts. Defaults to true when `rows` or `count` is given. */
  showCounts?: boolean;
  placeholder?: string;
  /** Replace any text, e.g. for another language or your product's voice. */
  messages?: Partial<FilterBarMessages>;
  /** Tune or turn down motion. */
  motion?: FilterBarMotionInput;
  classNames?: FilterBarClassNames;
  className?: string;
  /** "Today" for relative dates. Defaults to the time the bar first needs it, then stays put. */
  now?: Date;
  /** 1 = Monday (default), 0 = Sunday. */
  weekStartsOn?: 0 | 1;
  /** Locale for numbers, dates and the calendar. Defaults to "en-US". */
  locale?: string;
  /** Replace operator labels, per field type: `{ date: { in_last: "within" } }`. */
  operatorLabels?: FormatOptions["operatorLabels"];
  /**
   * Chips shown once the rest collapse into "+N more". Defaults to 4. Chips
   * only collapse when showing them all would take more than two lines.
   * Narrow screens never collapse: every chip shows, on as many lines as it takes.
   */
  maxVisibleChips?: number;
  /** Keys that focus the input from anywhere on the page. `false` turns them off. */
  hotkeys?: string[] | false;
  /** How long undo stays available after a removal, in ms. Defaults to 5000. Paused while hovered or focused. */
  undoTimeout?: number;
  /** Most suggestions shown while typing. Defaults to 8. */
  suggestionLimit?: number;
  /**
   * One-click filter sets, shown as buttons above the bar. Omit or pass []
   * for none. Applying one is undoable, like any other change.
   */
  presets?: readonly FilterPreset[];
  /** Show how many rows each preset gives. Defaults to `showCounts`. */
  showPresetCounts?: boolean;
  /**
   * Pressing the preset that's already on clears the filters. Defaults to
   * true. Set false for presets that act like tabs: pressing the current one
   * does nothing. Pair it with a preset whose `filters` is `[]` ("All"), so
   * one tab is always on.
   */
  togglePresets?: boolean;
  /** Bar actions for outside controls: `focus`, `removeLast`, `clearAll`. */
  ref?: Ref<FilterBarHandle>;
};

type OpenMenu = { key: string; part: ChipPart } | null;
type Undo = { previous: readonly Filter[]; previousKeys: string[]; text: string; restored: string } | null;
/**
 * A chip that isn't a complete filter yet. It lives only in the bar, never in
 * `onChange`. `isNew`: added from "+ Filter" (it goes if closed without a
 * value). Otherwise it stands in for an existing chip mid-edit, and closing
 * without a value puts the original back.
 */
type Draft = { key: string; filter: Filter; isNew: boolean } | null;
type Keyed = { filters: readonly Filter[]; keys: string[] };

const NO_PRESETS: readonly FilterPreset[] = [];
/** A second tap this soon (ms) and this close (px) to the one before is a double tap. */
const DOUBLE_TAP = { ms: 500, px: 24 };

/** Same filters, in the same order. */
function sameList(a: readonly Filter[], b: readonly Filter[]): boolean {
  return a.length === b.length && a.every((filter, i) => sameFilter(filter, b[i]));
}

const presetText = (preset: FilterPreset) => preset.text ?? (typeof preset.label === "string" ? preset.label : preset.id);

let keySeed = 0;
const newKey = () => `chip-${++keySeed}`;
/**
 * Keys for the chips a bar starts with: by place, so a server render and the
 * browser's first render agree. The counter above lives as long as the server
 * does, so it would number them differently on each request and the chips'
 * `data-chip-key` would never match after hydration.
 */
const firstKey = (_: Filter, index: number) => `chip-first-${index}`;

/**
 * Chip keys for a new value. Keys follow the filter, not the object, so a
 * parent that rebuilds the array (from the URL, a store, a clone) keeps every
 * chip and its open menu in place.
 */
function reconcileKeys(next: readonly Filter[], prev: Keyed): string[] {
  const used = new Set<string>();
  const out: (string | null)[] = next.map(() => null);
  const take = (i: number, j: number) => {
    out[i] = prev.keys[j];
    used.add(prev.keys[j]);
  };
  // The same object, then the same filter in the same place, then anywhere.
  next.forEach((filter, i) => {
    const j = prev.filters.indexOf(filter);
    if (j >= 0 && !used.has(prev.keys[j])) take(i, j);
  });
  next.forEach((filter, i) => {
    if (out[i] === null && i < prev.filters.length && !used.has(prev.keys[i]) && sameFilter(filter, prev.filters[i])) take(i, i);
  });
  next.forEach((filter, i) => {
    if (out[i] !== null) return;
    const j = prev.filters.findIndex((other, k) => !used.has(prev.keys[k]) && sameFilter(filter, other));
    if (j >= 0) take(i, j);
  });
  return out.map((key) => key ?? newKey());
}

/** Is the event target somewhere the user types? */
function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
  if (target instanceof HTMLInputElement) {
    return !["button", "checkbox", "radio", "range", "submit", "reset", "color", "file", "image"].includes(target.type);
  }
  return false;
}

const noSubscribe = () => () => {};

/** Apple devices show ⌘Z, everyone else Ctrl Z. The server guesses Apple. */
function useApple(): boolean {
  return useSyncExternalStore(
    noSubscribe,
    () => {
      const platform = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ?? navigator.platform;
      return /mac|iphone|ipad|ipod|ios/i.test(platform || navigator.userAgent);
    },
    () => true,
  );
}

/** Follows a media query. The server assumes it doesn't match. */
function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** Counters per left-out filter, made on first use and kept for this render's filters. */
function makeCounterFor(args: {
  showCounts: boolean;
  count?: (filters: Filter[]) => number;
  rows?: readonly unknown[];
  filters: readonly Filter[];
  fields: FieldDef[];
  match: MatchContext;
}) {
  const cache = new Map<number | undefined, Counter>();
  return (exclude?: number): Counter | undefined => {
    if (!args.showCounts) return undefined;
    let counter = cache.get(exclude);
    if (!counter) {
      if (args.count) counter = createCounterFromFn(args.count, args.filters, args.fields, { exclude });
      else if (args.rows) counter = createCounter(args.rows, args.filters, args.fields, { ...args.match, exclude });
      else return undefined;
      cache.set(exclude, counter);
    }
    return counter;
  };
}

/**
 * A Linear-style filter bar: chips you can edit part by part, and one input
 * where typing suggests whole filters with live counts.
 */
export function FilterBar<TRow>(props: FilterBarProps<TRow>) {
  const {
    fields: fieldsProp,
    rows,
    count,
    placeholder,
    className,
    weekStartsOn = 1,
    locale,
    operatorLabels,
    maxVisibleChips = 4,
    hotkeys = ["f", "/"],
    undoTimeout = 5000,
    suggestionLimit = 8,
    presets = NO_PRESETS,
    value,
    defaultValue,
    onChange: onChangeProp,
    messages: messagesProp,
    motion: motionProp,
    classNames: classNamesProp,
    now: nowProp,
    showCounts: showCountsProp,
    showPresetCounts: showPresetCountsProp,
    togglePresets = true,
    ref,
  } = props;
  const fields = fieldsProp as readonly FilterBarField[];

  // ── Value (controlled or not) ──────────────────────────────────────────
  const [inner, setInner] = useState<readonly Filter[]>(defaultValue ?? []);
  const controlled = value !== undefined;
  const filters = value ?? inner;
  const [undo, setUndo] = useState<Undo>(null);
  const [draft, setDraftState] = useState<Draft>(null);

  // Stable chip keys. When a new value arrives, keys carry over by filter.
  const [keyed, setKeyed] = useState<Keyed>(() => ({ filters, keys: filters.map(firstKey) }));
  let keys = keyed.keys;
  if (keyed.filters !== filters) {
    keys = reconcileKeys(filters, keyed);
    setKeyed({ filters, keys });
    // The value changed from outside the bar: an old Undo would bring back the wrong thing.
    if (undo && !sameList(filters, keyed.filters)) setUndo(null);
    if (draft && !draft.isNew && !keys.includes(draft.key)) setDraftState(null);
  }

  // Handlers read the newest state from here, so two changes in one event
  // (pick a value, then close the menu) don't step on each other.
  const latest = useRef({ filters, keys, draft });
  useLayoutEffect(() => {
    latest.current = { filters, keys, draft };
  });

  const emit = useCallback(
    (next: Filter[], nextKeys: string[]) => {
      latest.current = { ...latest.current, filters: next, keys: nextKeys };
      setKeyed({ filters: next, keys: nextKeys });
      if (!controlled) setInner(next);
      onChangeProp?.(next);
    },
    [controlled, onChangeProp],
  );

  const writeDraft = (next: Draft) => {
    latest.current = { ...latest.current, draft: next };
    setDraftState(next);
  };

  // ── Settings ───────────────────────────────────────────────────────────
  // "Today" for relative dates: the `now` prop, or the clock, read the first
  // time a date needs it (a date chip, its count, a typed date) and kept after
  // that, so every label and count in the bar agrees. A bar with no date
  // filters never reads it while rendering, so Next.js can prerender the page.
  const [clock] = useState<() => Date>(lazyNow);
  const now = nowProp ?? clock;
  const match = useMemo<MatchContext>(() => ({ now, weekStartsOn }), [now, weekStartsOn]);
  const format = useMemo<FormatOptions>(() => ({ now, weekStartsOn, locale, operatorLabels }), [now, weekStartsOn, locale, operatorLabels]);
  const messages = useMemo(() => ({ ...defaultMessages, ...messagesProp }), [messagesProp]);
  const motionSettings = useMemo(() => resolveMotion(motionProp), [motionProp]);
  const classNames = useMemo(() => classNamesProp ?? {}, [classNamesProp]);
  const byId = useMemo(() => new Map(fields.map((field) => [field.id, field])), [fields]);
  const coreFields = useMemo(() => fields.map(asField), [fields]);
  const showCounts = showCountsProp ?? Boolean(rows || count);
  const showPresetCounts = (showPresetCountsProp ?? showCounts) && Boolean(rows || count);
  const apple = useApple();
  // Below Tailwind's `sm`: every chip shows, wrapped onto as many lines as it
  // takes, instead of collapsing into "+N more".
  const narrow = useMedia("(max-width: 639.98px)");
  // Reduced motion is handled here (fades only), so Motion is told not to
  // second-guess it below.
  const reduceMotion = useMedia("(prefers-reduced-motion: reduce)");

  const counterFor = useMemo(
    () => makeCounterFor({ showCounts, count, rows: rows as readonly unknown[] | undefined, filters, fields: coreFields, match }),
    [showCounts, count, rows, filters, coreFields, match],
  );

  // Rows each preset gives on its own (presets replace, they don't add).
  const presetCounts = useMemo(() => {
    if (!showPresetCounts || presets.length === 0) return null;
    return presets.map((preset) =>
      count ? count([...preset.filters]) : applyFilters(rows as readonly unknown[], preset.filters, coreFields, match).length,
    );
  }, [showPresetCounts, presets, count, rows, coreFields, match]);

  // Was the last thing the user did on the keyboard? Then chips and menus
  // change at once: keyboard actions happen too often to animate.
  const [keyboard, setKeyboard] = useState(false);
  const instant = keyboard && !motionSettings.chip.keyboard;

  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // The last press on the page: a touch or a mouse, when and where, and whether
  // the input had focus then (on a phone: the on-screen keyboard was up). Key presses reset it.
  type Press = { touch: boolean; inputFocused: boolean; at: number; x: number; y: number };
  const press = useRef<Press | null>(null);
  // The tap that last removed filters. Undo can land under that finger; see the Undo button.
  const removedBy = useRef<Press | null>(null);
  const context = useMemo<FilterBarContextValue>(
    () => ({
      fields,
      byId,
      messages,
      motion: motionSettings,
      classNames,
      format,
      match,
      showCounts,
      counterFor,
      portalContainer: rootRef,
      inputRef,
      instant,
      keyboard,
    }),
    [fields, byId, messages, motionSettings, classNames, format, match, showCounts, counterFor, instant, keyboard],
  );

  // ── UI state ───────────────────────────────────────────────────────────
  const [text, setText] = useState("");
  const [listOpen, setListOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [hint, setHint] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [rovingKey, setRovingKey] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  // Showing every chip would take more than two lines: the first ones fold
  // into "+N more". `at`: the chips the fold last changed for. That change
  // came from measuring, before anything painted, so those chips swap at once
  // instead of animating.
  const [fold, setFold] = useState({ crowded: false, at: "" });
  const [announcement, setAnnouncement] = useState("");
  const [heldUndo, setHeldUndo] = useState<Undo>(null);

  const chipsRef = useRef<HTMLDivElement>(null);
  const undoRef = useRef<HTMLSpanElement>(null);
  const addHandingOver = useRef(false);
  const ids = useId();
  const listId = `${ids}-suggestions`;
  const hintId = `${ids}-hint`;
  const optionId = useCallback((i: number) => `${ids}-suggestion-${i}`, [ids]);
  const spokenKeys = messages.undoKeysSpoken(apple);

  const announce = (message: string) => {
    // Re-set so the same message is announced twice in a row.
    setAnnouncement("");
    requestAnimationFrame(() => setAnnouncement(message));
  };

  const labelOf = (filter: Filter) => {
    const field = byId.get(filter.field);
    return field ? filterToLabel(filter, asField(field), format) : filter.field;
  };

  // ── Chips on screen: the filters, with a draft standing in or added ────
  const shown = filters.map((filter, index) => ({
    filter: draft && !draft.isNew && draft.key === keys[index] ? draft.filter : filter,
    key: keys[index],
    index,
    isNew: false,
  }));
  if (draft?.isNew) shown.push({ filter: draft.filter, key: draft.key, index: filters.length, isNew: true });
  const shownKeys = shown.map((chip) => chip.key);

  // ── Suggestions ────────────────────────────────────────────────────────
  const result = useMemo(
    () => suggest(text, coreFields, { ...match, counter: counterFor(), limit: suggestionLimit }),
    [text, coreFields, match, counterFor, suggestionLimit],
  );
  // Filters already applied aren't worth suggesting: choosing one would do nothing.
  const fresh = useMemo(
    () => result.items.filter((item) => item.kind !== "filter" || !filters.some((existing) => sameFilter(existing, item.filter))),
    [result.items, filters],
  );
  const items = listOpen ? fresh : [];
  const activeIndex = items.length ? Math.min(active, items.length - 1) : -1;

  const typedHint = (): string | null =>
    result.error
      ? messages.error(result.error)
      : result.expect
        ? messages.expect(result.expect, result.parse.status === "value" ? result.parse.field.label : "")
        : null;

  const liveHint = hint?.text ?? (text.trim() && fresh.length === 0 ? typedHint() : null);
  const hintTone: "info" | "error" = hint ? hint.tone : result.error ? "error" : "info";
  const showPopup = listOpen && (items.length > 0 || Boolean(liveHint));

  // Line the list up under the input, inside the bar.
  const [listLeft, setListLeft] = useState(0);
  useLayoutEffect(() => {
    if (!showPopup || !rootRef.current || !inputRef.current) return;
    const root = rootRef.current.getBoundingClientRect();
    const input = inputRef.current.getBoundingClientRect();
    const width = Math.min(352, root.width);
    setListLeft(Math.max(0, Math.min(input.left - root.left, root.width - width)));
  }, [showPopup, shown.length, text]);

  const keyList = shownKeys.join(" ");

  // ── Changing filters ───────────────────────────────────────────────────
  const commitFilter = (filter: Filter) => {
    const current = latest.current;
    const label = labelOf(filter);
    if (current.filters.some((existing) => sameFilter(existing, filter))) {
      // Keep the text, say why nothing happened.
      setHint({ text: messages.duplicate(label), tone: "info" });
      setListOpen(true);
      announce(messages.duplicate(label));
      return;
    }
    setUndo(null);
    emit([...current.filters, filter], [...current.keys, newKey()]);
    announce(messages.added(label));
    setText("");
    setHint(null);
    setListOpen(false);
    setActive(0);
  };

  /** A chip changed. Complete filters go out through onChange; incomplete ones stay a draft. */
  const changeChip = (key: string, edited: Filter) => {
    const current = latest.current;
    const mine = current.draft?.key === key ? current.draft : null;
    const field = byId.get(edited.field);
    // A complete filter goes out the way the core writes it, like a typed one:
    // a range low to high ("between 50k and 10k" is 10k–50k), text trimmed,
    // each option once. A server reading the value can trust it.
    const next = field ? normalizeFilter(edited, asField(field)) : null;
    if (!next) {
      writeDraft({ key, filter: edited, isNew: mine?.isNew ?? false });
      return;
    }
    if (mine) writeDraft(null);
    const index = current.keys.indexOf(key);
    if (index === -1) {
      emit([...current.filters, next], [...current.keys, key]);
      announce(messages.added(labelOf(next)));
    } else {
      emit(
        current.filters.map((filter, i) => (i === index ? next : filter)),
        current.keys,
      );
    }
    // Undo only ever means "the last change": an older offer would throw this one away.
    setUndo(null);
  };

  /**
   * A tap on a touch screen while the input didn't have focus. Focus then
   * stays out of the input after ×, Clear or Undo: focusing it would open the
   * on-screen keyboard over the table the user just changed.
   */
  const tapOutsideInput = () => Boolean(press.current?.touch && !press.current.inputFocused);

  /**
   * Removing the bottom chip can bring Undo up right under the finger. A second
   * tap there that soon is a double tap, not a change of mind: it doesn't undo.
   */
  const doubleTap = () => {
    const now = press.current;
    const then = removedBy.current;
    return Boolean(
      now?.touch && then && now.at - then.at < DOUBLE_TAP.ms && Math.hypot(now.x - then.x, now.y - then.y) < DOUBLE_TAP.px,
    );
  };

  /** After a tap removed a chip: focus the chip now in its place, or the one before. */
  const focusChipAfterTap = (index: number) => {
    const { keys: current } = latest.current;
    const key = index < 0 ? undefined : current[Math.min(index, current.length - 1)];
    if (!key) return;
    requestAnimationFrame(() => {
      rootRef.current
        ?.querySelector<HTMLElement>(`[data-chip-key="${key}"] [data-slot=filter-bar-chip-remove]`)
        ?.focus({ preventScroll: true });
    });
  };

  const removeChip = (key: string, focusInput: boolean) => {
    const current = latest.current;
    if (current.draft?.key === key) writeDraft(null);
    setOpenMenu((menu) => (menu?.key === key ? null : menu));
    if (rovingKey === key) setRovingKey(null);
    const index = current.keys.indexOf(key);
    if (index !== -1) {
      const label = labelOf(current.filters[index]);
      setUndo({ previous: current.filters, previousKeys: current.keys, text: messages.removed(label), restored: messages.restored });
      emit(
        current.filters.filter((_, i) => i !== index),
        current.keys.filter((_, i) => i !== index),
      );
      announce(messages.removedAnnouncement(label, spokenKeys));
      removedBy.current = press.current?.touch ? press.current : null;
    }
    if (!focusInput) return;
    if (tapOutsideInput()) focusChipAfterTap(index);
    else inputRef.current?.focus();
  };

  const clearAll = (focusInput = true) => {
    const current = latest.current;
    writeDraft(null);
    setOpenMenu(null);
    setRovingKey(null);
    if (current.filters.length > 0) {
      const one = current.filters.length === 1;
      setUndo({
        previous: current.filters,
        previousKeys: current.keys,
        text: one ? messages.removed(labelOf(current.filters[0])) : messages.removedMany(current.filters.length),
        restored: messages.restored,
      });
      emit([], []);
      announce(one ? messages.removedAnnouncement(labelOf(current.filters[0]), spokenKeys) : messages.removedMany(current.filters.length));
      removedBy.current = press.current?.touch ? press.current : null;
    }
    if (focusInput && !tapOutsideInput()) inputRef.current?.focus();
  };

  // A preset replaces the filters. Pressing the one already on clears it
  // (or, with `togglePresets` off, does nothing, like a tab that's open).
  // Either way the previous filters go into Undo, replacing any older offer.
  const applyPreset = (preset: FilterPreset) => {
    const current = latest.current;
    if (sameFilters(preset.filters, current.filters)) {
      if (togglePresets) clearAll(false);
      return;
    }
    const label = presetText(preset);
    writeDraft(null);
    setUndo({ previous: current.filters, previousKeys: current.keys, text: messages.presetApplied(label), restored: messages.presetUndone });
    emit(
      preset.filters.map((filter) => ({ ...filter })),
      preset.filters.map(newKey),
    );
    announce(messages.presetAnnouncement(label, spokenKeys));
    setRovingKey(null);
    setExpanded(false);
    setOpenMenu(null);
  };

  const restore = () => {
    if (!undo) return;
    // The Undo button is about to go: don't drop keyboard focus on the page.
    const hadFocus = Boolean(undoRef.current?.contains(document.activeElement));
    writeDraft(null);
    setOpenMenu(null);
    emit([...undo.previous], undo.previousKeys);
    setUndo(null);
    announce(undo.restored);
    if (hadFocus && !tapOutsideInput()) inputRef.current?.focus();
  };

  // Undo expires, unless the pointer or focus is on it.
  useEffect(() => {
    if (!undo || heldUndo === undo) return;
    const timer = setTimeout(() => setUndo(null), undoTimeout);
    return () => clearTimeout(timer);
  }, [undo, heldUndo, undoTimeout]);

  // ── Menus on chips ─────────────────────────────────────────────────────
  const setChipMenu = (key: string, part: ChipPart | null) => {
    if (part) {
      setOpenMenu({ key, part });
      return;
    }
    setOpenMenu((menu) => (menu?.key === key ? null : menu));
    const current = latest.current;
    const mine = current.draft?.key === key ? current.draft : null;
    if (mine && !mine.isNew) {
      // Closed mid-edit without a value: the chip goes back to how it was.
      writeDraft(null);
      return;
    }
    if (mine?.isNew) {
      // A new chip closed before it got a value. It goes once its menu has
      // closed (dropChip), so focus can move to the input first.
      announce(messages.notAdded);
      return;
    }
    // An edit made this chip the same as another: keep this one.
    const index = current.keys.indexOf(key);
    const filter = current.filters[index];
    const twin = filter ? current.filters.findIndex((other, i) => i !== index && sameFilter(other, filter)) : -1;
    if (twin !== -1) {
      emit(
        current.filters.filter((_, i) => i !== twin),
        current.keys.filter((_, i) => i !== twin),
      );
      announce(messages.duplicate(labelOf(filter)));
    }
  };

  /**
   * A chip's menu finished closing. A new chip that never got a value goes
   * now. If the part focus would return to is gone (the chip went back to
   * "is today", which has no value part), focus lands on the chip instead.
   */
  const dropChip = (key: string) => {
    const mine = latest.current.draft;
    if (mine?.key === key && mine.isNew && !openMenuRef.current) {
      writeDraft(null);
      return;
    }
    const index = latest.current.keys.indexOf(key);
    if (index !== -1 && !openMenuRef.current && document.activeElement === document.body) focusChip(index, "op");
  };
  const openMenuRef = useRef<OpenMenu>(null);
  useLayoutEffect(() => {
    openMenuRef.current = openMenu;
  });

  const addFromMenu = (field: FilterBarField) => {
    const key = newKey();
    addHandingOver.current = true;
    writeDraft({ key, filter: { field: field.id, op: defaultOperator(asField(field)), value: null }, isNew: true });
    setAddOpen(false);
    setExpanded(true);
    setOpenMenu({ key, part: "value" });
  };

  // ── Focus and keyboard ─────────────────────────────────────────────────
  const hidden = !expanded && !narrow && fold.crowded && shown.length > maxVisibleChips ? shown.length - maxVisibleChips : 0;
  const visibleKeys = shownKeys.slice(hidden);
  const tabbableKey = rovingKey && visibleKeys.includes(rovingKey) ? rovingKey : visibleKeys[visibleKeys.length - 1];

  // Fold only when there's no room. Every chip is measured while it shows
  // (folded ones keep their last width), then laid out the way the row wraps,
  // with the input at its smallest after them.
  const chipWidths = useRef(new Map<string, number>());
  const [rowWidth, setRowWidth] = useState(0);
  const foldKey = `${keyList}|${expanded}|${narrow}`;
  useEffect(() => {
    const row = chipsRef.current;
    if (!row) return;
    const observer = new ResizeObserver(() => setRowWidth(row.clientWidth));
    observer.observe(row);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const row = chipsRef.current;
    const input = inputRef.current;
    if (!row || !input || narrow) return;
    const keys = keyList.split(" ");
    for (const el of row.querySelectorAll<HTMLElement>("[data-chip-key]")) {
      const key = el.dataset.chipKey;
      if (key && keys.includes(key)) chipWidths.current.set(key, el.offsetWidth);
    }
    const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
    const widths = [...keys.map((key) => chipWidths.current.get(key) ?? 0), parseFloat(getComputedStyle(input).minWidth) || 0];
    let lines = 1;
    let x = 0;
    for (const width of widths) {
      if (x > 0 && x + gap + width > row.clientWidth + 0.5) {
        lines += 1;
        x = width;
      } else {
        x = x > 0 ? x + gap + width : width;
      }
    }
    const crowded = lines > 2;
    if (crowded !== fold.crowded) setFold({ crowded, at: foldKey });
    // Chip widths change with their values (filters, draft) and the row's width.
  }, [narrow, keyList, foldKey, filters, draft, rowWidth, expanded, fold.crowded]);

  const focusChip = (index: number, part: ChipPart | "remove" = "value") => {
    if (index < hidden) setExpanded(true);
    setRovingKey(latest.current.keys[index] ?? shownKeys[index]);
    requestAnimationFrame(() => {
      const root = rootRef.current;
      if (!root) return;
      const order: (ChipPart | "remove")[] = [part, "value", "op", "field"];
      for (const name of order) {
        const el = root.querySelector<HTMLElement>(`[data-chip-index="${index}"][data-part="${name}"]`);
        if (el) {
          el.focus();
          el.scrollIntoView({ block: "nearest", inline: "nearest" });
          return;
        }
      }
    });
  };

  const onPartKeyDown = (index: number, key: string) => (event: KeyboardEvent<HTMLButtonElement>, part: ChipPart | "remove") => {
    switch (event.key) {
      case "ArrowLeft":
        event.preventDefault();
        if (index > 0) focusChip(index - 1, part);
        break;
      case "ArrowRight":
        event.preventDefault();
        if (index < shown.length - 1) focusChip(index + 1, part);
        else inputRef.current?.focus();
        break;
      case "Home":
        event.preventDefault();
        focusChip(0, part);
        break;
      case "End":
        event.preventDefault();
        focusChip(shown.length - 1, part);
        break;
      case "Backspace":
      case "Delete":
        event.preventDefault();
        removeChip(key, true);
        break;
      case "Escape":
        event.preventDefault();
        inputRef.current?.focus();
        break;
    }
  };

  const accept = (item: Suggestion) => {
    setText(item.text);
    setActive(0);
    setHint(null);
    setListOpen(true);
  };

  const choose = (item: Suggestion) => {
    if (item.kind === "filter") commitFilter(item.filter);
    else accept(item);
  };

  const onInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const atStart = input.selectionStart === 0 && input.selectionEnd === 0;
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        if (!listOpen) {
          setListOpen(true);
          setActive(0);
        } else if (items.length) {
          setActive((activeIndex + 1) % items.length);
        }
        break;
      case "ArrowUp":
        if (!listOpen || !items.length) break;
        event.preventDefault();
        setActive((activeIndex - 1 + items.length) % items.length);
        break;
      case "Enter": {
        if (event.nativeEvent.isComposing) break;
        event.preventDefault();
        if (activeIndex >= 0 && items[activeIndex]) {
          choose(items[activeIndex]);
          break;
        }
        if (!text.trim()) break;
        if (result.parse.status === "complete") {
          commitFilter(result.parse.filter);
        } else {
          const why = typedHint() ?? messages.nothingToAdd(text.trim(), fields[0]?.label ?? "");
          setListOpen(true);
          setHint({ text: why, tone: "error" });
          // The hint is visual; say it too, since focus doesn't move.
          announce(why);
        }
        break;
      }
      case "Tab": {
        if (event.shiftKey || !listOpen || !items.length) break;
        const item = items[Math.max(activeIndex, 0)];
        // Nothing to complete: let Tab leave the input.
        if (item.text === text) break;
        event.preventDefault();
        accept(item);
        break;
      }
      case "Escape":
        event.preventDefault();
        if (listOpen) {
          setListOpen(false);
          setHint(null);
        } else {
          input.blur();
        }
        break;
      case "Backspace":
        if (text === "" && atStart && shown.length) {
          event.preventDefault();
          focusChip(shown.length - 1);
        }
        break;
      case "ArrowLeft":
        if (text === "" && atStart && shown.length) {
          event.preventDefault();
          focusChip(shown.length - 1);
        }
        break;
    }
  };

  // "F" or "/" focuses the input, unless you're typing somewhere else.
  const onDocumentKeyDown = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (event.defaultPrevented) return;
    const mod = event.metaKey || event.ctrlKey;
    if (mod && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "z" && undo) {
      const inOurEmptyInput = event.target === inputRef.current && text === "";
      if (isEditable(event.target) && !inOurEmptyInput) return;
      event.preventDefault();
      setKeyboard(true);
      restore();
      return;
    }
    if (!hotkeys || mod || event.altKey) return;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (!hotkeys.includes(key) || (key === "f" && event.shiftKey)) return;
    if (isEditable(event.target)) return;
    if (document.querySelector("[data-slot=filter-bar-menu]")) return;
    event.preventDefault();
    inputRef.current?.focus();
  });
  useEffect(() => {
    const listener = (event: globalThis.KeyboardEvent) => onDocumentKeyDown(event);
    document.addEventListener("keydown", listener);
    return () => document.removeEventListener("keydown", listener);
  }, []);

  // Remember how the last press came (see `press`). On the whole page, so
  // outside controls that call the bar's handle count too.
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      press.current = {
        touch: event.pointerType !== "mouse",
        inputFocused: document.activeElement === inputRef.current,
        at: event.timeStamp,
        x: event.clientX,
        y: event.clientY,
      };
    };
    const onKeyDown = () => {
      press.current = null;
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
    };
  }, []);

  // Collapse overflow again once focus leaves the bar and its menus.
  const onBlurCapture = (event: React.FocusEvent) => {
    const next = event.relatedTarget as HTMLElement | null;
    if (next && (rootRef.current?.contains(next) || next.closest("[data-slot=filter-bar-menu]"))) return;
    if (!openMenu && !addOpen) setExpanded(false);
  };

  useImperativeHandle(ref, () => ({
    focus: () => inputRef.current?.focus(),
    removeLast: () => {
      const { keys: current } = latest.current;
      if (current.length) removeChip(current[current.length - 1], true);
      else inputRef.current?.focus();
    },
    clearAll: () => clearAll(true),
  }));

  // ── Render ─────────────────────────────────────────────────────────────
  const chip = motionSettings.chip;
  const visible = shown.slice(hidden);
  const activeId = activeIndex >= 0 && showPopup && items.length ? optionId(activeIndex) : undefined;
  const still = Boolean(reduceMotion);
  const layout = still || instant ? false : "position";
  // Chips come and go at once for keyboard changes and for a fold nobody saw happen.
  const atOnce = instant || fold.at === foldKey;
  // Chips slide when one comes or goes, or the fold changes; not when one gets wider.
  const layoutKey = `${shown.length}:${hidden}`;
  // Phones: when chips come, the input line drops at once, out of the way of
  // the new chips fading in where it was. When chips go, it glides up with
  // them. When every chip goes (Clear, a preset), it waits for them to fade
  // out first, so it never rises through them.
  const [lineChange, setLineChange] = useState({ keys: keyList, grew: false, replaced: false });
  if (lineChange.keys !== keyList) {
    const before = lineChange.keys ? lineChange.keys.split(" ") : [];
    setLineChange({
      keys: keyList,
      grew: shown.length > before.length,
      replaced: before.length > 0 && !before.some((key) => shownKeys.includes(key)),
    });
  }
  const lineLayout = narrow && lineChange.grew ? false : layout;
  const exitTime = typeof chip.exit.duration === "number" ? chip.exit.duration : 0.12;
  const lineTransition = narrow && lineChange.replaced ? { ...chip.spring, delay: exitTime } : chip.spring;

  // Phones: when a chip goes, every line below it glides up on the chips'
  // spring, the input line too. The bar's height follows the input line frame
  // by frame, so nothing draws outside the bar and the page below moves with
  // it. Meanwhile the bar clips: chips fading out stay inside it. When chips
  // come, the bar grows at once with the input line.
  const barRef = useRef<HTMLDivElement>(null);
  const presetsRef = useRef<HTMLDivElement>(null);
  const barMotion = useRef<{ height: number; step: (() => void) | null; timer: number }>({ height: 0, step: null, timer: 0 });
  const stopFollowing = () => {
    const state = barMotion.current;
    if (state.step) cancelFrame(state.step);
    state.step = null;
    window.clearTimeout(state.timer);
    const bar = barRef.current;
    if (bar) {
      bar.style.height = "";
      bar.style.overflow = "";
    }
  };
  const followHeight = useEffectEvent(() => {
    const bar = barRef.current;
    const input = inputRef.current;
    const state = barMotion.current;
    if (!bar || !input) return;
    const from = state.step ? bar.getBoundingClientRect().height : state.height;
    stopFollowing();
    const to = bar.getBoundingClientRect().height;
    state.height = to;
    if (!narrow || !from || to > from - 0.5) return;
    bar.style.overflow = "clip";
    if (lineLayout === false) {
      // Nothing glides (reduced motion, keyboard): just clip while chips fade out.
      state.timer = window.setTimeout(stopFollowing, 250);
      return;
    }
    // The input's box reaches past its line on touch phones (a taller tap area, negative margins): end at the line.
    const pad = (parseFloat(getComputedStyle(bar).paddingBottom) || 0) + (parseFloat(getComputedStyle(input).marginBottom) || 0);
    bar.style.height = `${from}px`;
    const started = performance.now();
    let frames = 0;
    // After Motion has placed the input for this frame: the bar ends where the input line does.
    const step = () => {
      const height = input.getBoundingClientRect().bottom - bar.getBoundingClientRect().top + pad;
      bar.style.height = `${height}px`;
      frames += 1;
      if ((frames > 2 && Math.abs(height - to) < 0.5) || performance.now() - started > 1500) stopFollowing();
    };
    state.step = step;
    frame.postRender(step, true);
  });
  useLayoutEffect(() => {
    followHeight();
  }, [layoutKey]);
  useEffect(() => stopFollowing, []);

  // Chips and presets on the first line get their whole touch area upward; the
  // others reach only halfway to the line above (see lines.ts).
  const markLines = useCallback(() => {
    markFirstLine([...(rootRef.current?.querySelectorAll<HTMLElement>("[data-chip-key]:not([data-motion-pop-id])") ?? [])]);
    markFirstLine([...(presetsRef.current?.querySelectorAll<HTMLElement>("[data-slot=filter-bar-preset]") ?? [])]);
  }, []);
  useLayoutEffect(markLines, [markLines, keyList, filters, draft, narrow, hidden, presets, presetCounts]);
  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const observer = new ResizeObserver(() => {
      if (!barMotion.current.step) barMotion.current.height = bar.getBoundingClientRect().height;
      markLines();
    });
    observer.observe(bar);
    return () => observer.disconnect();
  }, [markLines]);
  // A preset that grows or shrinks (its count, the font loading) can move to another line.
  useEffect(() => {
    const group = presetsRef.current;
    if (!group) return;
    const observer = new ResizeObserver(markLines);
    observer.observe(group);
    for (const preset of group.children) observer.observe(preset);
    return () => observer.disconnect();
  }, [markLines, presets]);

  // Keyboard changes (and reduced motion) skip scale and blur; keyboard ones skip the fade too.
  const chipVariants = {
    hidden: (now: boolean) =>
      now ? { opacity: 1, scale: 1, filter: "blur(0px)" } : { opacity: 0, scale: still ? 1 : chip.scale, filter: `blur(${still ? 0 : chip.blur}px)` },
    shown: { opacity: 1, scale: 1, filter: "blur(0px)" },
    gone: (now: boolean) =>
      now
        ? { opacity: 0, transition: { duration: 0 } }
        : { opacity: 0, scale: still ? 1 : chip.scale, filter: `blur(${still ? 0 : chip.blur}px)`, transition: still ? { duration: 0.1 } : chip.exit },
  };

  const pressClass = "transition-[background-color,color,box-shadow,scale] duration-150 ease-[cubic-bezier(.23,1,.32,1)] active:scale-(--fb-press)";
  // Touch screens: a 44px tall hit area around any control height, without changing the look.
  const touchHit = "pointer-coarse:before:absolute pointer-coarse:before:inset-x-0 pointer-coarse:before:-inset-y-(--fb-hit) pointer-coarse:before:content-['']";
  // Presets wrap, so like chips they reach all the way up only on the first line,
  // and halfway to the line above on the others.
  const presetHit = cn(
    "pointer-coarse:before:absolute pointer-coarse:before:inset-x-0 pointer-coarse:before:content-['']",
    "pointer-coarse:before:top-[calc(-1*var(--fb-hit-top))] pointer-coarse:before:-bottom-(--fb-hit)",
    "[--fb-hit-top:min(var(--fb-hit),calc(var(--fb-preset-gap)/2))] data-first-line:[--fb-hit-top:var(--fb-hit)]",
  );

  const addButton = (
    <MenuRoot
      open={addOpen}
      onOpenChange={(open) => {
        if (open) addHandingOver.current = false;
        setAddOpen(open);
      }}
    >
      <MenuTrigger
        data-slot="filter-bar-add"
        aria-label={messages.addFilter}
        className={cn(
          "relative grid size-(--fb-h) shrink-0 place-items-center self-start rounded-(--fb-radius-inner) text-(--fb-muted) outline-none max-sm:order-1",
          pressClass,
          touchHit,
          "hover:bg-(--fb-ink)/[0.05] hover:text-(--fb-ink) data-popup-open:bg-(--fb-ink)/[0.07] data-popup-open:text-(--fb-ink)",
          "focus-visible:shadow-[0_0_0_2px_var(--fb-ring)]",
          classNames.addButton,
        )}
      >
        <ListFilter aria-hidden className="size-4" />
      </MenuTrigger>
      <MenuContent label={messages.addFilter} finalFocus={() => !addHandingOver.current}>
        <FieldMenu onSelect={addFromMenu} />
      </MenuContent>
    </MenuRoot>
  );

  return (
    <FilterBarProvider value={context}>
      <MotionConfig reducedMotion="never">
        <div
          ref={rootRef}
          data-slot="filter-bar"
          onBlurCapture={onBlurCapture}
          onKeyDownCapture={(event) => {
            if (!["Shift", "Meta", "Control", "Alt"].includes(event.key) && !keyboard) setKeyboard(true);
          }}
          onPointerDownCapture={() => {
            if (keyboard) setKeyboard(false);
          }}
          style={{ ...filterBarThemeStyle, "--fb-press": chip.press } as CSSProperties}
          className={cn(
            // 13px text unless a theme sets the size; at least 15px on phones, where smaller text is hard to read.
            "group/filter-bar relative w-full text-(length:--fb-text) leading-5 text-(--fb-ink)",
            "[--fb-text:var(--fb-font-size)] max-sm:[--fb-text:max(15px,var(--fb-font-size))]",
            className,
            classNames.root,
          )}
        >
          {presets.length > 0 ? (
            <div
              ref={presetsRef}
              role="group"
              aria-label={messages.presets}
              data-slot="filter-bar-presets"
              className={cn(
                "mb-3 flex flex-wrap items-center gap-x-1.5 gap-y-(--fb-preset-gap)",
                // Space between lines of presets. On touch screens it's at least as tall as
                // a preset's extra touch area, so neighbouring lines split it half and half.
                "[--fb-preset-gap:6px] pointer-coarse:[--fb-preset-gap:max(6px,var(--fb-hit))]",
                classNames.presets,
              )}
            >
              {presets.map((preset, i) => {
                const pressed = sameFilters(preset.filters, filters);
                const n = presetCounts?.[i];
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-slot="filter-bar-preset"
                    aria-pressed={pressed}
                    onClick={() => applyPreset(preset)}
                    className={cn(
                      "relative flex h-(--fb-h) items-center gap-2 rounded-(--fb-preset-radius) bg-(--fb-surface) px-3 font-[450] text-(--fb-ink) outline-none select-none",
                      // One line, never wider than the row: a label too long for it shortens with "…".
                      "max-w-full whitespace-nowrap",
                      "shadow-(--fb-shadow)",
                      pressClass,
                      presetHit,
                      "hover:bg-[color-mix(in_srgb,var(--fb-ink)_4%,var(--fb-surface))]",
                      "aria-pressed:bg-(--fb-pressed) aria-pressed:text-(--fb-pressed-ink) aria-pressed:shadow-(--fb-shadow-pressed)",
                      // Toward the text colour, so hover shows on light and dark pressed fills alike.
                      "aria-pressed:hover:bg-[color-mix(in_srgb,var(--fb-pressed)_88%,var(--fb-pressed-ink))]",
                      // The pressed edge would otherwise win over the focus ring. A pressed preset's ring
                      // stands 1px off its fill, so it shows even when the fill is the ring's own colour.
                      "focus-visible:shadow-[0_0_0_2px_var(--fb-ring)] aria-pressed:focus-visible:shadow-[0_0_0_1px_var(--fb-surface),0_0_0_3px_var(--fb-ring)]",
                      classNames.preset,
                    )}
                  >
                    <span className="min-w-0 truncate">{preset.label}</span>
                    {n !== undefined ? (
                      <span
                        data-slot="filter-bar-preset-count"
                        className={cn(
                          "shrink-0 tabular-nums text-(--fb-muted) in-aria-pressed:text-[color-mix(in_srgb,var(--fb-pressed-ink)_85%,var(--fb-pressed))]",
                          classNames.count,
                        )}
                      >
                        <span aria-hidden>{n.toLocaleString(locale ?? "en-US")}</span>
                        <span className="sr-only">, {messages.count(n)}</span>
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          ) : null}
          <div
            ref={barRef}
            role="group"
            aria-label={messages.label}
            data-slot="filter-bar-bar"
            className={cn(
              "flex min-h-[calc(var(--fb-h)+12px)] items-center gap-1 rounded-(--fb-radius) bg-(--fb-surface) p-1.5",
              // Phones: the chips get the bar's whole width, on as many lines as they
              // need, and the add button, input and Clear share one line below them.
              // Lines stack from the top, so they stay put while the height moves.
              "max-sm:relative max-sm:flex-wrap max-sm:content-start max-sm:gap-y-0",
              // Space between chip lines. On touch phones it's as tall as a control's
              // extra touch area, so neighbouring lines split it half and half.
              "[--fb-row-gap:4px] max-sm:pointer-coarse:[--fb-row-gap:max(4px,var(--fb-hit))]",
              "shadow-(--fb-shadow)",
              "has-[[data-slot=filter-bar-input]:focus]:shadow-(--fb-shadow-focus)",
              classNames.bar,
            )}
          >
            {narrow ? null : addButton}

            <div
              ref={chipsRef}
              data-slot="filter-bar-chips"
              className={cn(
                "relative flex min-w-0 flex-1 flex-wrap items-center gap-1",
                // Phones: this box steps aside, so the chips and the input line up in the bar itself.
                "max-sm:contents",
                classNames.chips,
              )}
            >
              {hidden > 0 ? (
                <button
                  type="button"
                  data-slot="filter-bar-more"
                  onClick={() => {
                    setExpanded(true);
                    focusChip(0);
                  }}
                  className={cn(
                    "relative h-(--fb-h) shrink-0 rounded-(--fb-radius-inner) px-2 font-[450] text-(--fb-chip-muted) outline-none",
                    pressClass,
                    touchHit,
                    "bg-(--fb-fill) shadow-(--fb-chip-shadow) hover:text-(--fb-chip-ink) focus-visible:shadow-[0_0_0_2px_var(--fb-ring)]",
                    classNames.more,
                  )}
                >
                  {messages.more(hidden)}
                </button>
              ) : null}
              <AnimatePresence mode="popLayout" initial={false} custom={atOnce}>
                {visible.map(({ filter, index, key, isNew }) => (
                  <motion.div
                    key={key}
                    data-chip-key={key}
                    custom={atOnce}
                    layout={layout}
                    layoutDependency={layoutKey}
                    variants={chipVariants}
                    initial="hidden"
                    animate="shown"
                    exit="gone"
                    transition={still ? { duration: 0.15 } : chip.spring}
                    className={cn(
                      "flex shrink-0",
                      // Phones: a chip wider than the bar shortens its value instead of running out.
                      "max-sm:mb-(--fb-row-gap) max-sm:max-w-full",
                      // How far the chip's touch area reaches up: all the way on the first line,
                      // half the gap on the others, so it never takes taps from the line above.
                      "[--fb-hit-top:min(var(--fb-hit),calc(var(--fb-row-gap)/2))] data-first-line:[--fb-hit-top:var(--fb-hit)]",
                    )}
                  >
                    <Chip
                      filter={filter}
                      index={index}
                      isNew={isNew}
                      tabbable={key === tabbableKey}
                      openPart={openMenu?.key === key ? openMenu.part : null}
                      onOpenPart={(part) => setChipMenu(key, part)}
                      onMenuClosed={() => dropChip(key)}
                      onChange={(next) => changeChip(key, next)}
                      onRemove={() => removeChip(key, true)}
                      onPartKeyDown={onPartKeyDown(index, key)}
                      onPartFocus={() => setRovingKey(key)}
                    />
                  </motion.div>
                ))}
              </AnimatePresence>
              {/* Phones: ends the chips' lines, so the add button, input and Clear start a line of their own.
                  On touch, it also leaves room between the chips' touch areas and theirs, so a tap
                  just under a chip never lands on Clear, the add button or the input. */}
              {shown.length > 0 ? (
                <span
                  aria-hidden
                  className="hidden max-sm:block max-sm:basis-full max-sm:pointer-coarse:h-[max(0px,calc(2*var(--fb-hit)-var(--fb-row-gap)))]"
                />
              ) : null}
              {/* Phones: after the chips in the page too, so Tab follows what you see. */}
              {narrow ? (
                <motion.div
                  layout={lineLayout}
                  layoutDependency={layoutKey}
                  transition={lineTransition}
                  className="order-1 flex shrink-0 self-start"
                >
                  {addButton}
                </motion.div>
              ) : null}
              <motion.input
                ref={inputRef}
                // Moves with the chips, so they don't slide over it. Phones: the add
                // button and Clear move with it, on the same spring.
                layout={lineLayout}
                layoutDependency={layoutKey}
                transition={lineTransition}
                data-slot="filter-bar-input"
                value={text}
                placeholder={shown.length ? messages.placeholderMore : (placeholder ?? messages.placeholder)}
                onChange={(event) => {
                  setText(event.target.value);
                  setListOpen(event.target.value.trim() !== "");
                  setActive(0);
                  setHint(null);
                }}
                onKeyDown={onInputKeyDown}
                onBlur={() => {
                  setListOpen(false);
                  setHint(null);
                }}
                role="combobox"
                aria-label={messages.label}
                aria-expanded={showPopup && items.length > 0}
                aria-controls={showPopup && items.length > 0 ? listId : undefined}
                aria-activedescendant={activeId}
                aria-autocomplete="list"
                aria-describedby={showPopup && liveHint ? hintId : undefined}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                enterKeyHint="done"
                className={cn(
                  // Positioned, so a chip's touch area reaching down never takes taps on the input itself.
                  "relative h-(--fb-h) min-w-[8rem] flex-1 bg-transparent px-1.5 font-[450] text-(--fb-ink) outline-none placeholder:font-normal placeholder:text-(--fb-muted)",
                  // At least 16px on touch screens, or iOS zooms the page into the field.
                  "pointer-coarse:text-[length:max(16px,var(--fb-text))]",
                  // Touch phones: 44px to tap, like the add button and Clear beside it, in the
                  // same line height. The line above it leaves room for this (see the spacer).
                  "max-sm:pointer-coarse:-my-(--fb-hit) max-sm:pointer-coarse:h-[calc(var(--fb-h)+2*var(--fb-hit))]",
                  "max-sm:order-1",
                  // With chips, wider screens show no placeholder: the input sits right after them.
                  shown.length > 0 && "sm:placeholder:text-transparent",
                  classNames.input,
                )}
              />
            </div>

            <motion.div
              layout={narrow ? lineLayout : false}
              layoutDependency={layoutKey}
              transition={lineTransition}
              data-slot="filter-bar-trailing"
              className={cn(
                "flex shrink-0 items-center justify-end gap-1 self-start max-sm:order-1",
                // Room for the wider of Clear and Undo, so swapping them never moves the row.
                (filters.length > 0 || undo) && "max-sm:min-w-[3.75rem] sm:min-w-[5.5rem]",
                classNames.trailing,
              )}
            >
              {undo ? (
                <span
                  ref={undoRef}
                  data-slot="filter-bar-undo"
                  onPointerEnter={() => setHeldUndo(undo)}
                  onPointerLeave={() => setHeldUndo(null)}
                  onFocus={() => setHeldUndo(undo)}
                  onBlur={() => setHeldUndo(null)}
                  className={cn("flex h-(--fb-h) items-center", classNames.undo)}
                >
                  <button
                    type="button"
                    data-slot="filter-bar-undo-button"
                    onClick={() => {
                      if (doubleTap()) return;
                      restore();
                    }}
                    title={undo.text}
                    aria-describedby={`${ids}-undo-text`}
                    aria-keyshortcuts="Meta+Z Control+Z"
                    className={cn(
                      "relative h-(--fb-h) rounded-(--fb-radius-inner) px-2 font-[450] whitespace-nowrap text-(--fb-ink) outline-none hover:bg-(--fb-ink)/[0.05] focus-visible:shadow-[0_0_0_2px_var(--fb-ring)]",
                      pressClass,
                      touchHit,
                      classNames.undoButton,
                    )}
                  >
                    {messages.undo}
                    <kbd aria-hidden className="ml-1.5 font-[inherit] text-(--fb-muted) max-sm:hidden">
                      {messages.undoKeys(apple)}
                    </kbd>
                  </button>
                  <span id={`${ids}-undo-text`} className="sr-only">
                    {undo.text}
                  </span>
                </span>
              ) : filters.length > 0 ? (
                <button
                  type="button"
                  data-slot="filter-bar-clear"
                  onClick={() => clearAll()}
                  className={cn(
                    "relative h-(--fb-h) rounded-(--fb-radius-inner) px-2 text-(--fb-muted) outline-none hover:bg-(--fb-ink)/[0.05] hover:text-(--fb-ink) focus-visible:shadow-[0_0_0_2px_var(--fb-ring)]",
                    pressClass,
                    touchHit,
                    classNames.clearButton,
                  )}
                >
                  {messages.clearAll}
                </button>
              ) : null}
            </motion.div>
          </div>

          {showPopup ? (
            <Suggestions
              id={listId}
              optionId={optionId}
              items={items}
              active={activeIndex}
              onActivate={setActive}
              onSelect={(i) => choose(items[i])}
              hint={liveHint ? { id: hintId, text: liveHint, tone: hintTone } : null}
              style={{ left: listLeft }}
            />
          ) : null}

          <div aria-live="polite" aria-atomic className="sr-only">
            {announcement}
          </div>
        </div>
      </MotionConfig>
    </FilterBarProvider>
  );
}
