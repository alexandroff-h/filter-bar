"use client";

// Shared menu parts: a popover shell and a keyboard listbox. Every menu in
// the bar (fields, conditions, values) is built from these, so they all look
// and behave the same.

import { Popover } from "@base-ui/react/popover";
import { Check } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";
import { useFilterBarContext } from "./context";
import { popupSurfaceClass } from "./theme";

export const MenuRoot = Popover.Root;
export const MenuTrigger = Popover.Trigger;

/** The open menu was opened from the keyboard. */
const OpenedByKeyboard = createContext(false);

/** Mounts with the menu, so it keeps how the menu was opened. */
function OpenedBy({ keyboard, children }: { keyboard: boolean; children: ReactNode }) {
  const [opened] = useState(keyboard);
  return <OpenedByKeyboard.Provider value={opened}>{children}</OpenedByKeyboard.Provider>;
}

const TABBABLE =
  'input:not([disabled]):not([type="hidden"]), button:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

/**
 * Where focus goes as a menu opens: where Base UI would put it (the first
 * field or row; the menu itself after a touch, so no keyboard pops up), but
 * without scrolling the page. The menus portal into the bar, a positioned
 * box, and Base UI measures the first frame from the page's corner instead,
 * so the menu briefly sits as far below its trigger as the bar is from the
 * top of the page. Focusing it there with scrolling on jumped the page down
 * to that spot and left the menu off screen.
 */
function focusWithoutScroll(popup: HTMLElement | null, openType: string): false {
  if (!popup || popup.contains(document.activeElement)) return false;
  const first = openType === "touch" ? null : popup.querySelector<HTMLElement>(TABBABLE);
  (first ?? popup).focus({ preventScroll: true });
  return false;
}

type FinalFocus = ComponentProps<typeof Popover.Popup>["finalFocus"];
type CloseType = Parameters<Extract<FinalFocus, (closeType: never) => unknown>>[0];

/**
 * Where focus goes as a menu closes, decided once the menu has faded out. If
 * focus moved on while it faded (a click in the input, on another chip, or
 * into the next menu), it stays where it went: a menu that's already closed
 * never pulls focus back to its chip. Otherwise `finalFocus` decides, as usual.
 */
function focusOnClose(popup: HTMLElement | null, finalFocus: FinalFocus, closeType: CloseType) {
  const active = document.activeElement;
  if (active && active !== document.body && !popup?.contains(active)) return false;
  if (typeof finalFocus === "function") return finalFocus(closeType);
  if (finalFocus === undefined) return true;
  return typeof finalFocus === "boolean" ? finalFocus : finalFocus.current;
}

type MenuContentProps = Omit<ComponentProps<typeof Popover.Popup>, "style" | "className"> & {
  className?: string;
  align?: "start" | "center" | "end";
  sideOffset?: number;
  /** Accessible name of the menu. */
  label: string;
};

/**
 * The floating surface: the popup surface (the bar's, unless a theme lifts
 * popups), a fine ring, a crisp short shadow.
 * Every trigger sits inside the bar, 6px in from its edge: 12px below the
 * trigger clears the bar by 6px, the same gap as the suggestions.
 */
export function MenuContent({ className, align = "start", sideOffset = 12, label, finalFocus, children, ...props }: MenuContentProps) {
  const { motion, classNames, portalContainer, instant, keyboard } = useFilterBarContext();
  const popupRef = useRef<HTMLDivElement>(null);
  return (
    <Popover.Portal container={portalContainer}>
      <Popover.Positioner side="bottom" align={align} sideOffset={sideOffset} collisionPadding={8} className="z-50">
        <Popover.Popup
          ref={popupRef}
          initialFocus={(openType) => focusWithoutScroll(popupRef.current, openType)}
          finalFocus={(closeType) => focusOnClose(popupRef.current, finalFocus, closeType)}
          data-slot="filter-bar-menu"
          aria-label={label}
          style={
            {
              "--fb-menu-in": `${motion.menu.in}ms`,
              "--fb-menu-out": `${motion.menu.out}ms`,
              "--fb-menu-scale": motion.menu.scale,
            } as CSSProperties
          }
          className={cn(
            "flex w-64 max-w-[calc(100vw-1rem)] origin-(--transform-origin) flex-col rounded-(--fb-radius) bg-(--fb-surface) p-1 text-(length:--fb-text) leading-5 text-(--fb-ink) outline-none",
            "shadow-(--fb-shadow-popup)",
            popupSurfaceClass,
            "transition-[opacity,scale] duration-(--fb-menu-in) ease-[cubic-bezier(.23,1,.32,1)]",
            "data-starting-style:scale-(--fb-menu-scale) data-starting-style:opacity-0",
            "data-ending-style:scale-(--fb-menu-scale) data-ending-style:opacity-0 data-ending-style:duration-(--fb-menu-out)",
            "motion-reduce:data-starting-style:scale-100 motion-reduce:data-ending-style:scale-100",
            // Keyboard opens and Escape closes happen at once: Base UI marks them
            // data-instant, and menus the bar opens itself follow the last input.
            "data-instant:transition-none",
            instant && "transition-none",
            className,
            classNames.menu,
          )}
          {...props}
        >
          <OpenedBy keyboard={keyboard}>{children}</OpenedBy>
        </Popover.Popup>
      </Popover.Positioner>
    </Popover.Portal>
  );
}

/** Arrow-key movement through a list, for a search input that owns focus. */
export function useListNav(count: number) {
  const [active, setActive] = useState(0);
  const current = count === 0 ? -1 : Math.min(Math.max(active, 0), count - 1);

  const move = useCallback(
    (delta: number) => {
      if (count === 0) return;
      setActive((i) => (Math.min(Math.max(i, 0), count - 1) + delta + count) % count);
    },
    [count],
  );

  /** Handles Up and Down. Returns true when it used the key. */
  const onKeyDown = (event: KeyboardEvent): boolean => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      move(1);
      return true;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      move(-1);
      return true;
    }
    return false;
  };

  return { active: current, setActive, onKeyDown };
}

type MenuSearchProps = Omit<ComponentProps<"input">, "onChange"> & {
  value: string;
  onValueChange: (value: string) => void;
  listId?: string;
  activeId?: string;
};

/** The text field at the top of a menu. It keeps focus; the list follows it. */
export function MenuSearch({ value, onValueChange, listId, activeId, className, ...props }: MenuSearchProps) {
  const { classNames } = useFilterBarContext();
  return (
    <div className="-mx-1 -mt-1 mb-1 border-b-(length:--fb-divider-w) border-(--fb-divider) px-1">
      <input
        data-slot="filter-bar-menu-search"
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        role={listId ? "combobox" : undefined}
        aria-controls={listId}
        aria-expanded={listId ? true : undefined}
        aria-activedescendant={activeId}
        aria-autocomplete={listId ? "list" : undefined}
        autoComplete="off"
        spellCheck={false}
        className={cn(
          // At least 16px on touch screens, or iOS zooms the page into the field.
          "h-[calc(var(--fb-item-h)+4px)] w-full bg-transparent px-2 text-(length:--fb-text) font-[450] text-(--fb-ink) outline-none placeholder:text-(--fb-muted) pointer-coarse:h-11 pointer-coarse:text-[length:max(16px,var(--fb-text))]",
          className,
          classNames.menuSearch,
        )}
        {...props}
      />
    </div>
  );
}

export function MenuList({
  id,
  label,
  multiselectable,
  children,
  className,
  ...props
}: Omit<ComponentProps<"div">, "id"> & {
  id: string;
  label: string;
  multiselectable?: boolean;
  children: ReactNode;
}) {
  const { classNames } = useFilterBarContext();
  return (
    <div
      id={id}
      role="listbox"
      aria-label={label}
      aria-multiselectable={multiselectable || undefined}
      data-slot="filter-bar-menu-list"
      className={cn(
        "group/list flex max-h-72 scroll-py-1 flex-col gap-px overflow-y-auto overscroll-contain rounded-(--fb-radius-inner) outline-none",
        className,
        classNames.menuList,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

type MenuItemProps = {
  id: string;
  index: number;
  active: boolean;
  selected?: boolean;
  /** Single-choice rows mark the current choice, apart from the highlight. */
  chosen?: boolean;
  dimmed?: boolean;
  /**
   * The list's search field owns focus, so the highlight always shows. Without
   * one, it shows only while the list itself has focus (or under the pointer).
   */
  searchOwned?: boolean;
  onActivate: (index: number) => void;
  onSelect: () => void;
  children: ReactNode;
  className?: string;
};

/**
 * One row. Highlight follows the pointer and the arrow keys and moves
 * instantly: list navigation happens too often to animate.
 */
export function MenuItem({ id, index, active, selected, chosen, dimmed, searchOwned, onActivate, onSelect, children, className }: MenuItemProps) {
  const { classNames } = useFilterBarContext();
  const openedByKeyboard = useContext(OpenedByKeyboard);
  useEffect(() => {
    if (active) document.getElementById(id)?.scrollIntoView({ block: "nearest" });
  }, [active, id]);
  return (
    <div
      id={id}
      role="option"
      aria-selected={selected ?? active}
      data-slot="filter-bar-menu-item"
      data-active={active || undefined}
      data-chosen={chosen || undefined}
      data-dimmed={dimmed || undefined}
      onPointerMove={() => {
        if (!active) onActivate(index);
      }}
      // Keep focus in the search field while clicking.
      onPointerDown={(event) => event.preventDefault()}
      onClick={onSelect}
      className={cn(
        "flex h-(--fb-item-h) shrink-0 cursor-default items-center gap-2 rounded-(--fb-radius-inner) px-2 font-[450] text-(--fb-ink) select-none pointer-coarse:h-11",
        searchOwned
          ? cn(
              "data-active:bg-(--fb-highlight)",
              // Opened from the keyboard: the search field keeps focus, so the row Enter picks shows the ring.
              openedByKeyboard && "data-active:shadow-[inset_0_0_0_2px_var(--fb-ring)]",
            )
          : // Keyboard focus on the list: the highlighted row also gets the ring.
            "hover:bg-(--fb-highlight) group-focus/list:data-active:bg-(--fb-highlight) group-focus-visible/list:data-active:shadow-[inset_0_0_0_2px_var(--fb-ring)]",
        // The current choice: a step darker than the highlight, and it wins when both apply.
        "data-chosen:bg-(--filter-bar-selected,color-mix(in_srgb,var(--fb-ink)_9%,var(--fb-surface))) data-chosen:font-[550]",
        "data-dimmed:text-(--fb-muted)",
        className,
        classNames.menuItem,
      )}
    >
      {children}
    </div>
  );
}

/** Right-aligned row count. Screen readers hear "18 deals". */
export function Count({ n, className }: { n: number | undefined; className?: string }) {
  const { messages, classNames, showCounts, format } = useFilterBarContext();
  if (!showCounts || n === undefined) return null;
  return (
    <span
      data-slot="filter-bar-count"
      className={cn(
        "ml-auto pl-3 tabular-nums text-(--fb-muted)",
        // On the darker chosen row, grey moves a third of the way to the main colour, so it stays readable.
        "in-data-chosen:text-[color-mix(in_srgb,var(--fb-muted)_67%,var(--fb-ink))]",
        className,
        classNames.count,
      )}
    >
      <span aria-hidden>{n.toLocaleString(format.locale ?? "en-US")}</span>
      <span className="sr-only">, {messages.count(n)}</span>
    </span>
  );
}

/** A square checkbox mark for multi-select rows. */
export function CheckMark({ checked }: { checked: boolean }) {
  const { classNames } = useFilterBarContext();
  return (
    <span
      aria-hidden
      data-slot="filter-bar-checkbox"
      data-checked={checked || undefined}
      className={cn(
        "grid size-3.5 shrink-0 place-items-center rounded-[4px] bg-(--fb-surface) shadow-[0_0_0_1px_color-mix(in_srgb,var(--fb-ink)_22%,transparent)]",
        "data-checked:bg-(--fb-accent) data-checked:text-(--fb-accent-ink) data-checked:shadow-[0_0_0_1px_var(--fb-accent)]",
        classNames.checkbox,
      )}
    >
      {checked ? <Check className="size-2.5" strokeWidth={3} /> : null}
    </span>
  );
}

export function MenuEmpty({ children }: { children: ReactNode }) {
  const { classNames } = useFilterBarContext();
  return (
    <div data-slot="filter-bar-menu-empty" className={cn("flex h-(--fb-item-h) items-center px-2 text-(--fb-muted)", classNames.menuEmpty)}>
      {children}
    </div>
  );
}

export function MenuSeparator() {
  const { classNames } = useFilterBarContext();
  return <div role="separator" data-slot="filter-bar-menu-separator" className={cn("-mx-1 my-1 h-(--fb-divider-w) shrink-0 bg-(--fb-divider)", classNames.menuSeparator)} />;
}

/** Stable ids for a list and its options. */
export function useListIds() {
  const base = useId();
  return { listId: `${base}-list`, optionId: (i: number) => `${base}-opt-${i}` };
}

export type SelectListItem = {
  key: string;
  label: ReactNode;
  /** Plain text of the label, for screen readers when `label` is rich. */
  text?: string;
  icon?: ReactNode;
  count?: number;
  selected?: boolean;
  /** Multi-select rows show a checkbox. */
  checkbox?: boolean;
  dimmed?: boolean;
  trailing?: ReactNode;
};

type SelectListProps = {
  label: string;
  items: SelectListItem[];
  onSelect: (index: number) => void;
  /** Show a search field above the list. */
  search?: { value: string; onValueChange: (value: string) => void; placeholder: string };
  multiselectable?: boolean;
  empty?: string;
  /** Extra keys for the focused element (search field or list). */
  onKeyDown?: (event: KeyboardEvent) => void;
};

/**
 * A keyboard list. With a search field, focus stays in the field and the
 * highlight moves with Up and Down (aria-activedescendant). Without one, the
 * list itself takes focus.
 */
export function SelectList({ label, items, onSelect, search, multiselectable, empty, onKeyDown }: SelectListProps) {
  const { messages } = useFilterBarContext();
  const { listId, optionId } = useListIds();
  const nav = useListNav(items.length);
  const activeId = nav.active >= 0 ? optionId(nav.active) : undefined;

  const handleKeyDown = (event: KeyboardEvent) => {
    onKeyDown?.(event);
    if (event.defaultPrevented) return;
    if (nav.onKeyDown(event)) return;
    if (event.key === "Enter" && nav.active >= 0) {
      event.preventDefault();
      onSelect(nav.active);
    } else if (event.key === " " && !search && nav.active >= 0) {
      event.preventDefault();
      onSelect(nav.active);
    } else if (event.key === "Home" && !search) {
      event.preventDefault();
      nav.setActive(0);
    } else if (event.key === "End" && !search) {
      event.preventDefault();
      nav.setActive(items.length - 1);
    }
  };

  // Without a search field the list itself takes focus and the keys.
  const focusProps = search ? {} : { tabIndex: 0, "aria-activedescendant": activeId, onKeyDown: handleKeyDown };
  const list = (
    <MenuList id={listId} label={label} multiselectable={multiselectable} {...focusProps}>
      {items.length === 0 ? (
        <MenuEmpty>{empty ?? messages.noMatches}</MenuEmpty>
      ) : (
        items.map((item, index) => (
          <MenuItem
            key={item.key}
            id={optionId(index)}
            index={index}
            active={index === nav.active}
            selected={item.selected ?? false}
            chosen={item.selected && !item.checkbox}
            dimmed={item.dimmed}
            searchOwned={Boolean(search)}
            onActivate={nav.setActive}
            onSelect={() => onSelect(index)}
          >
            {item.checkbox ? <CheckMark checked={Boolean(item.selected)} /> : null}
            {item.icon ? <span className="flex size-4 shrink-0 items-center justify-center text-(--fb-muted)">{item.icon}</span> : null}
            <span className="min-w-0 truncate">{item.label}</span>
            {item.trailing}
            <Count n={item.count} />
          </MenuItem>
        ))
      )}
    </MenuList>
  );

  if (search) {
    return (
      <>
        <MenuSearch
          value={search.value}
          onValueChange={(value) => {
            search.onValueChange(value);
            nav.setActive(0);
          }}
          placeholder={search.placeholder}
          aria-label={search.placeholder}
          listId={listId}
          activeId={activeId}
          onKeyDown={handleKeyDown}
        />
        {list}
      </>
    );
  }

  return list;
}
