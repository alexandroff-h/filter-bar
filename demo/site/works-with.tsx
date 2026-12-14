"use client";

// "Works with anything": where the rows live decides how the bar connects.
// Harry's segmented cards pick one of three; under them, what it means in
// two lines and the code. From lg up, where the text and the code sit side
// by side, every panel is laid out in the same grid cell, so the section is
// always as tall as the tallest and switching never moves the page below.
// Narrower, where they stack, only the open panel is laid out: sharing the
// cell there left a tall gap between a shorter panel's text and its code.

import { LayoutGrid, Server, Table2, type LucideIcon } from "lucide-react";
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { CodeBlock } from "./code-block";
import type { CodeLanguage } from "./highlight";
import { Heading, InlineCode, Lead, Section, SECTION_PAD } from "./section";
import { ANY_LIST, INSTALL_TANSTACK, SERVER_CLIENT, SERVER_ROUTE, TANSTACK } from "./snippets";

type Way = {
  id: string;
  icon: LucideIcon;
  title: string;
  /** Under the title, in the tab. */
  note: string;
  /** Above the points, small and muted. */
  label: string;
  points: ReactNode[];
  files: { name: string; code: string; language?: CodeLanguage; copyLabel?: string }[];
};

const Code = InlineCode;

const WAYS: Way[] = [
  {
    id: "shadcn",
    icon: Table2,
    title: "shadcn data table",
    note: "This demo’s table",
    label: "Keep your columns and cells, add three lines.",
    points: [
      <>
        <Code>createFilterFn</Code> turns the filters into the table’s filter function, so the rows always match the counts.
      </>,
      "Column ids are the field ids. That’s the whole mapping.",
    ],
    files: [
      // The adapter is its own install, so apps without TanStack never get it.
      { name: "Add the adapter", code: INSTALL_TANSTACK, language: "bash", copyLabel: "Copy the adapter’s install command" },
      { name: "deals-table.tsx", code: TANSTACK },
    ],
  },
  {
    id: "list",
    icon: LayoutGrid,
    title: "Any list",
    note: "No table library",
    label: "What the demo’s Cards view uses.",
    points: [
      <>
        <Code>applyFilters</Code> gives back the rows that match. Render them as cards, a list, a map, anything.
      </>,
      "The core is plain TypeScript, so the same call works in tests and on a server.",
    ],
    files: [{ name: "deal-cards.tsx", code: ANY_LIST }],
  },
  {
    id: "server",
    icon: Server,
    title: "Your server",
    note: "Your API, your counts",
    label: "Rows in a database? Send the filters there.",
    points: [
      <>
        <Code>filtersToSearch</Code> writes them as query params, and your API reads them back with <Code>filtersFromSearch</Code>.
      </>,
      <>
        Pass <Code>count</Code> instead of <Code>rows</Code>, and the bar asks it for each suggestion’s number.
      </>,
    ],
    files: [
      { name: "deals.tsx", code: SERVER_CLIENT },
      { name: "app/api/deals/route.ts", code: SERVER_ROUTE },
    ],
  },
];

export function WorksWith() {
  return (
    <Section id="works-with">
      <div className={SECTION_PAD}>
        <Heading id="works-with" lead="Works with anything." rest="A table, a list or your server." newLine />
        <Lead>Switch the demo between Table and Cards: same bar, same filters.</Lead>
        <WayTabs />
      </div>
    </Section>
  );
}

function WayTabs() {
  const [selected, setSelected] = useState(0);
  const base = useId();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  const pick = (index: number) => {
    setSelected(index);
    tabs.current[index]?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const last = WAYS.length - 1;
    const keys: Record<string, number> = {
      ArrowRight: selected === last ? 0 : selected + 1,
      ArrowDown: selected === last ? 0 : selected + 1,
      ArrowLeft: selected === 0 ? last : selected - 1,
      ArrowUp: selected === 0 ? last : selected - 1,
      Home: 0,
      End: last,
    };
    if (!(event.key in keys)) return;
    event.preventDefault();
    pick(keys[event.key]);
  };

  return (
    <>
      <div
        role="tablist"
        aria-label="Where your rows live"
        className="mt-10 grid gap-1 rounded-[14px] bg-site-tile p-1 sm:grid-cols-3"
      >
        {WAYS.map((way, i) => {
          const on = i === selected;
          // A line between two tabs that are both off, like Harry's.
          const divider = i > 0 && !on && selected !== i - 1;
          return (
            <button
              key={way.id}
              ref={(el) => {
                tabs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`${base}-tab-${way.id}`}
              aria-selected={on}
              aria-controls={`${base}-panel-${way.id}`}
              tabIndex={on ? 0 : -1}
              onClick={() => setSelected(i)}
              onKeyDown={onKeyDown}
              className={cn(
                "relative flex min-h-16 items-start gap-3 rounded-[10px] px-4 py-3 text-left outline-none",
                "transition-[background-color,box-shadow] duration-150 ease-[cubic-bezier(.23,1,.32,1)]",
                on
                  ? "bg-(--site-segment-fill) shadow-(--site-segment-shadow)"
                  : "[@media(hover:hover)_and_(pointer:fine)]:hover:bg-[color-mix(in_srgb,var(--site-card)_50%,transparent)]",
                "focus-visible:shadow-[0_0_0_2px_var(--site-focus)]",
                divider &&
                  "sm:before:absolute sm:before:inset-y-3 sm:before:-left-[2.5px] sm:before:w-px sm:before:bg-site-rail sm:before:content-['']",
              )}
            >
              <way.icon aria-hidden className={cn("mt-[3px] size-[18px] shrink-0", on ? "text-site-icon" : "text-site-icon-muted")} />
              <span className="flex min-w-0 flex-col">
                <span className="text-[16px] leading-6 font-medium text-site-heading">{way.title}</span>
                <span className="text-[14px] leading-5 text-site-muted max-sm:text-[15px]">{way.note}</span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-8 grid md:mt-10">
        {WAYS.map((way, i) => {
          const on = i === selected;
          return (
            <div
              key={way.id}
              role="tabpanel"
              id={`${base}-panel-${way.id}`}
              aria-labelledby={`${base}-tab-${way.id}`}
              inert={!on}
              aria-hidden={!on}
              className={cn(
                "col-start-1 row-start-1 grid min-w-0 content-start items-start gap-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-14",
                !on && "invisible max-lg:hidden",
              )}
            >
              <div className="min-w-0">
                <p className="text-[14px] leading-5 text-site-muted max-sm:text-[15px] max-sm:leading-[22px]">{way.label}</p>
                <ul className="mt-3">
                  {way.points.map((point, j) => (
                    <li
                      key={j}
                      className="border-dashed border-site-rail py-3.5 text-[17px] leading-[26px] tracking-[-0.011em] text-site-heading not-last:border-b"
                    >
                      {point}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="flex min-w-0 flex-col gap-3">
                {way.files.map((file) => (
                  <CodeBlock key={file.name} code={file.code} language={file.language} label={file.name} copyLabel={file.copyLabel} />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}
