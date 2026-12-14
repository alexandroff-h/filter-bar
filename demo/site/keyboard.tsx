"use client";

// Keyboard: every shortcut the bar handles (registry/filter-bar/filter-bar.tsx,
// chip.tsx, menu.tsx), with keycaps. Undo shows ⌘Z on Apple devices and
// Ctrl Z elsewhere, like the bar's own Undo button. Arrows and ⌘ are
// lucide icons, not text: no font on the page has all of them, and the
// fallbacks drew each at its own weight.

import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Command } from "lucide-react";
import { useSyncExternalStore, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { GUTTER } from "./blueprint";
import { Heading, Lead, Section } from "./section";

const noSubscribe = () => () => {};

/** Apple devices get ⌘, everyone else Ctrl. The server guesses Apple, like the bar. */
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

function Key({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <kbd
      className="inline-flex h-6 min-w-6 items-center justify-center rounded-[6px] bg-(--site-key-fill) px-1.5 font-sans text-[13px] leading-5 font-medium tracking-normal text-site-heading shadow-(--site-key-shadow) max-sm:h-7 max-sm:min-w-7 max-sm:text-[15px] [&_svg]:size-3.5 [&_svg]:stroke-2 max-sm:[&_svg]:size-4"
    >
      {/* Icons are hidden from screen readers: the key's name is read instead. */}
      {label ? <span className="sr-only">{label}</span> : null}
      {children}
    </kbd>
  );
}

const Or = () => <span className="text-[14px] text-site-muted max-sm:text-[15px]">or</span>;

type Shortcut = { keys: ReactNode; text: string };

function shortcuts(apple: boolean): Shortcut[] {
  return [
    {
      keys: (
        <>
          <Key>F</Key>
          <Or />
          <Key>/</Key>
        </>
      ),
      text: "Focus the filter bar, unless you’re typing somewhere else",
    },
    {
      keys: (
        <>
          <Key label="Up"><ArrowUp aria-hidden /></Key>
          <Key label="Down"><ArrowDown aria-hidden /></Key>
        </>
      ),
      text: "Move through the suggestions",
    },
    { keys: <Key>Enter</Key>, text: "Add the highlighted filter" },
    { keys: <Key>Tab</Key>, text: "Complete the top suggestion" },
    { keys: <Key>Backspace</Key>, text: "In an empty input, select the last chip. Press again to remove it" },
    {
      keys: (
        <>
          <Key label="Left"><ArrowLeft aria-hidden /></Key>
          <Key label="Right"><ArrowRight aria-hidden /></Key>
        </>
      ),
      text: "Move between chips and back to the input",
    },
    {
      keys: (
        <>
          <Key>Enter</Key>
          <Or />
          <Key label="Down"><ArrowDown aria-hidden /></Key>
        </>
      ),
      text: "Open the menu for the chip part in focus",
    },
    { keys: <Key>Esc</Key>, text: "Close a menu or the suggestions, then leave the bar" },
    {
      keys: apple ? (
        <>
          <Key label="Command"><Command aria-hidden /></Key>
          <Key>Z</Key>
        </>
      ) : (
        <>
          <Key>Ctrl</Key>
          <Key>Z</Key>
        </>
      ),
      text: "Undo the last removal or preset, while Undo shows",
    },
  ];
}

export function Keyboard() {
  const apple = useApple();
  return (
    <Section id="keyboard">
      <div className={cn(GUTTER, "grid gap-8 py-14 md:py-20 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-14")}>
        <div>
          <Heading id="keyboard" lead="Keyboard." rest="Filter without the mouse." newLine />
          <Lead>Try them in the demo above. Each one works the same in the bar you install.</Lead>
        </div>
        <dl className="self-start sm:grid sm:grid-cols-[minmax(0,auto)_minmax(0,1fr)] sm:gap-x-8">
          {shortcuts(apple).map((shortcut, i) => (
            // One row per shortcut, so its dashed line runs under both columns.
            // Phones: the keys above their meaning.
            <div
              key={i}
              className={cn(
                "flex min-h-[52px] flex-col gap-2 py-3 sm:col-span-2 sm:grid sm:grid-cols-subgrid sm:items-center sm:gap-x-8 sm:gap-y-0",
                i > 0 && "border-t border-dashed border-site-rail",
              )}
            >
              <dt className="flex flex-wrap items-center gap-1.5">{shortcut.keys}</dt>
              <dd className="text-site-ink">{shortcut.text}</dd>
            </div>
          ))}
        </dl>
      </div>
    </Section>
  );
}
