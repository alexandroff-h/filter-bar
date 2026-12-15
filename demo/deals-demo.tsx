"use client";

import type { SortingState } from "@tanstack/react-table";
import { useDialKit } from "dialkit";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import {
  FilterBar,
  filtersFromSearch,
  filtersToSearch,
  sameFilter,
  sameFilters,
  type Filter,
  type FilterBarHandle,
  type FilterBarMotionInput,
  type FilterPreset,
} from "@/registry/filter-bar";
import { cn } from "@/lib/utils";
import { handleFilterRequests, publishFilters } from "./config/current-filters";
import { resolveBarProps, resolveLayout, type DemoLayout } from "./config/resolve";
import { useDemoConfig } from "./config/store";
import type { Deal } from "./data";
import { DealsCards } from "./deals-cards";
import { ViewLink } from "./deals-parts";
import { DealsTable } from "./deals-table";
import { dealFields } from "./fields";
import { useDeals } from "./use-deals";

type DialTransition = { type: "spring"; visualDuration?: number; bounce?: number } | { type: "easing"; duration: number; ease: [number, number, number, number] };

/** DialKit's easing config → a Motion transition. Springs pass through. */
function toTransition(t: DialTransition) {
  return t.type === "easing" ? { duration: t.duration, ease: t.ease } : t;
}

export function DealsDemo() {
  const deals = useDeals();
  if (!deals) {
    // Same height as the bar and the table's first screen, so nothing jumps. In the desktop window, the room the window has.
    return <div className="h-[34rem] windowed:h-auto windowed:flex-1" aria-hidden />;
  }
  return <Demo deals={deals} />;
}

function Demo({ deals }: { deals: Deal[] }) {
  // This only renders in the browser, after the deals are built.
  const [now] = useState(() => new Date());
  // A link can repeat a filter (?stage=is:Won&stage=is:Won): keep one of each.
  const [initial] = useState<Filter[]>(() => {
    const loaded = filtersFromSearch(window.location.search, dealFields);
    return loaded.filter((filter, i) => loaded.findIndex((other) => sameFilter(other, filter)) === i);
  });
  const [filters, setFilters] = useState<Filter[]>(initial);
  const bar = useRef<FilterBarHandle>(null);
  // The table's sort lives here, not in the table, so it's still there after a look at the cards.
  const [sorting, setSorting] = useState<SortingState>([]);
  const motion = useMotionDials();
  // Everything the configurator sets: the bar's props (they go last, so they
  // win; messages merge with the demo's own) and the layout around it.
  const config = useDemoConfig();
  const configBar = useMemo(() => resolveBarProps(config), [config]);
  const layout = useMemo(() => resolveLayout(config), [config]);
  const { messages: configMessages, presets: configPresets = [], ...configProps } = configBar;
  const messages = useMemo(() => ({ count: (n: number) => (n === 1 ? "1 deal" : `${n} deals`), ...configMessages }), [configMessages]);
  const presets = useCustomView(configPresets, layout.customView, filters);
  const root = useRef<HTMLElement>(null);
  useCustomViewFocus(root, presets.length > configPresets.length);

  // The configurator's "Save current filters as a preset" reads them from here.
  useEffect(() => publishFilters(filters), [filters]);
  // And it can ask for a sample, so its chip settings have chips to show on.
  useEffect(() => handleFilterRequests(setFilters), []);

  // The address bar follows the filters, so any view is a link. Not on load:
  // the link as opened stays as it is, other parameters included.
  useEffect(() => {
    if (filters === initial) return;
    const search = filtersToSearch(filters, dealFields, window.location.search);
    const url = `${window.location.pathname}${search}${window.location.hash}`;
    if (url !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
      window.history.replaceState(window.history.state, "", url);
    }
  }, [filters, initial]);

  const query = filtersToSearch(filters, dealFields);
  // Bar style "toolbar": one card holds the presets, the bar as its toolbar, the rows and a footer.
  const workspace = layout.barStyle === "toolbar";
  const tabs = layout.presetsStyle === "tabs";
  useOpenTabInView(root, tabs, presets.find((preset) => sameFilters(preset.filters, filters))?.id);

  const filterBar = (
    <FilterBar
      ref={bar}
      // fields (with or without icons), placeholder, operatorLabels, classNames, … from the configuration.
      {...configProps}
      rows={deals}
      value={filters}
      onChange={setFilters}
      now={now}
      motion={motion}
      messages={messages}
      presets={presets}
    />
  );

  // The link to this view, on the count's line: above the rows, or in the workspace footer.
  const link = <ViewLink query={query} />;

  const viewProps = {
    deals,
    filters,
    now,
    // Through the bar, so these are undoable, announced, and focus lands in the input.
    onRemoveLast: () => bar.current?.removeLast(),
    onClearAll: () => bar.current?.clearAll(),
    // Toolbar: the rows sit in the card with the bar, and the count and link move to its footer.
    workspace,
    link,
  };
  // Table or cards: only this part changes, so the bar (its focus, an Undo offer) stays as it is.
  const view = layout.view === "cards" ? <DealsCards {...viewProps} /> : <DealsTable {...viewProps} sorting={sorting} onSortingChange={setSorting} />;

  // Both layouts are the same elements in the same places, with other
  // classes, so switching theme or bar style keeps the bar (its focus, an
  // Undo offer) and the table (its sorting) as they are. The data attributes
  // hang the layout rules (demo/config/rules.ts) and let tests and CSS tell
  // the layouts apart.
  return (
    <section
      ref={root}
      data-slot="deals"
      data-layout={workspace ? "workspace" : "stack"}
      data-bar={layout.barStyle}
      data-presets={layout.presetsStyle}
      data-view={layout.view}
      className={cn(
        // In the desktop window it takes the window's height, and the rows or cards scroll inside.
        "flex flex-col windowed:min-h-0 windowed:flex-1",
        workspace
          ? // One card: the presets are its view tabs, the bar its toolbar, then
            // the rows and a footer. No overflow clipping on the card, so the
            // bar's menus and suggestions can reach past it.
            "rounded-(--demo-card-radius) bg-card shadow-(--demo-card-shadow)"
          : "gap-3",
      )}
    >
      {filterBar}
      {view}
    </section>
  );
}

/**
 * The configured presets, plus the custom view (see DemoLayout.customView)
 * while the filters match none of them. The custom one is last, so the
 * other tabs never move when it comes or goes. It holds the current
 * filters, so it's the pressed tab, with their count.
 */
function useCustomView(presets: readonly FilterPreset[], custom: DemoLayout["customView"], filters: Filter[]) {
  return useMemo(() => {
    if (!custom || filters.length === 0 || presets.some((preset) => sameFilters(preset.filters, filters))) return presets;
    return [...presets, { ...custom, filters }];
  }, [presets, custom, filters]);
}

const PRESET = "[data-slot=filter-bar-preset]";

/**
 * The custom tab goes when the filters match a view again, say on ⌘Z while
 * it has focus. Focus then moves to the tab that's open now, instead of
 * dropping to the page.
 */
function useCustomViewFocus(root: RefObject<HTMLElement | null>, shown: boolean) {
  const hadFocus = useRef(false);
  const shownNow = useRef(shown);
  useEffect(() => {
    shownNow.current = shown;
  }, [shown]);
  useEffect(() => {
    // Whether the last thing focused was the custom tab (always the last preset).
    const onFocusIn = (event: FocusEvent) => {
      hadFocus.current = shownNow.current && event.target === root.current?.querySelector(`${PRESET}:last-child`);
    };
    // A click elsewhere (even on nothing) ends it: focus has moved on.
    const onPointerDown = () => {
      hadFocus.current = false;
    };
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [root]);
  useLayoutEffect(() => {
    if (shown || !hadFocus.current) return;
    hadFocus.current = false;
    const active = document.activeElement;
    if (active && active !== document.body) return;
    root.current?.querySelector<HTMLElement>(`${PRESET}[aria-pressed="true"]`)?.focus();
  }, [root, shown]);
}

/**
 * Tabs are one row that scrolls sideways on phones. When the open
 * tab changes (or a link opens on the custom view, last in the row), scroll
 * just enough to show it whole, so its underline is always in sight. Only
 * the row scrolls, never the page.
 */
function useOpenTabInView(root: RefObject<HTMLElement | null>, tabs: boolean, openId: string | undefined) {
  useLayoutEffect(() => {
    if (!tabs || openId === undefined) return;
    const reveal = () => {
      const row = root.current?.querySelector<HTMLElement>("[data-slot=filter-bar-presets]");
      const tab = row?.querySelector<HTMLElement>(`${PRESET}[aria-pressed="true"]`);
      if (!row || !tab || row.scrollWidth <= row.clientWidth) return;
      const pad = parseFloat(getComputedStyle(row).paddingInlineEnd) || 0;
      const box = row.getBoundingClientRect();
      const edges = tab.getBoundingClientRect();
      if (edges.right + pad > box.right) row.scrollLeft += edges.right + pad - box.right;
      else if (edges.left - pad < box.left) row.scrollLeft -= box.left - (edges.left - pad);
    };
    reveal();
    // Tab widths change once the theme's font arrives.
    let live = true;
    document.fonts.ready.then(() => {
      if (live) reveal();
    });
    return () => {
      live = false;
    };
  }, [root, tabs, openId]);
}

/** Feel values on dials while we tune them. DialKit hides itself in production. The preview video uses them too. */
export function useMotionDials(): FilterBarMotionInput {
  const chip = useDialKit("Chip", {
    spring: { type: "spring", visualDuration: 0.22, bounce: 0 },
    exit: { type: "easing", duration: 0.12, ease: [0.23, 1, 0.32, 1] },
    scale: [0.96, 0.85, 1, 0.01],
    blur: [2, 0, 8, 0.5],
    // Scale while a chip, button or preset is held down.
    press: [0.97, 0.9, 1, 0.005],
    // Off: keyboard changes (Enter, Backspace, ⌘Z) and keyboard-opened menus happen at once.
    keyboard: false,
  });
  const menus = useDialKit("Menus", {
    in: [150, 60, 320, 10],
    out: [120, 40, 260, 10],
    scale: [0.97, 0.9, 1, 0.005],
  });
  return useMemo(
    () => ({
      chip: {
        spring: toTransition(chip.spring as DialTransition),
        exit: toTransition(chip.exit as DialTransition),
        scale: chip.scale,
        blur: chip.blur,
        press: chip.press,
        keyboard: chip.keyboard,
      },
      menu: { in: menus.in, out: menus.out, scale: menus.scale },
    }),
    [chip.spring, chip.exit, chip.scale, chip.blur, chip.press, chip.keyboard, menus.in, menus.out, menus.scale],
  );
}
