"use client";

// The deals as cards: the proof that the bar works with any list, not just a
// table. The rows are filtered with the core's applyFilters, with the same
// fields and "today" as the bar and the table, and no table library.
//
// DealsDemo renders this instead of the table when config.view is "cards",
// with the same props (./deals-view.ts), and shares the count, the empty
// state and the workspace footer with the table (./deals-parts.tsx).
//
// The first CARD_LIMIT cards show, then "Show all N deals". Filtering again
// starts from the first CARD_LIMIT. Nothing animates: cards come and go as
// you type, and typing never waits on motion.

import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type Ref } from "react";
import { applyFilters, type Filter } from "@/registry/filter-bar";
import { IconStack } from "@/registry/filter-bar/chip";
import { cn } from "@/lib/utils";
import type { Deal } from "./data";
import { CARD_LIMIT, closeLabel, dealTitle, ownerNames, shownCount } from "./deal-card";
import { CountLine, DealsFooter, EmptyState, ShowAll } from "./deals-parts";
import type { DealsViewProps } from "./deals-view";
import { Avatar, dealFields, formatUsd, StageDot, STAGE_COLORS } from "./fields";

export function DealsCards({ deals, filters, now, onRemoveLast, onClearAll, workspace, link }: DealsViewProps) {
  const rows = useMemo(() => applyFilters(deals, filters, dealFields, { now }), [deals, filters, now]);

  // "Show all" holds for the filters it was pressed with; any change starts over at CARD_LIMIT.
  const [expandedFor, setExpandedFor] = useState<readonly Filter[] | null>(null);
  const expanded = expandedFor === filters;
  const shown = rows.slice(0, shownCount(rows.length, expanded));

  // After "Show all", focus moves to the first card that just appeared, where
  // the button was, so the keyboard carries on from there.
  const firstNew = useRef<HTMLLIElement>(null);
  const focusFirstNew = useRef(false);
  useLayoutEffect(() => {
    if (!expanded || !focusFirstNew.current) return;
    focusFirstNew.current = false;
    firstNew.current?.focus();
  }, [expanded]);

  const empty = rows.length === 0 && filters.length > 0;

  return (
    <div data-slot="deals-view" className={cn("flex min-h-0 flex-col", workspace ? "flex-1" : "windowed:flex-1")}>
      {workspace ? null : <CountLine count={rows.length}>{link}</CountLine>}
      <div
        data-slot="deals-cards"
        className={cn(
          "min-h-0 flex-1 [scrollbar-width:thin] windowed:overflow-y-auto windowed:overscroll-y-auto",
          workspace
            ? // A board sunk into the card, in the window's ground, so the cards stand on it
              // in light and dark alike, the way they stand on the ground when the bar is a box.
              "bg-background p-3"
            : // In the window, the cards scroll out at its bottom edge, not at an invisible line
              // above it. The 4px of padding keeps the cards' edges and focus rings from being cut.
              "windowed:-mx-1 windowed:-mt-1 windowed:-mb-(--demo-window-pad) windowed:px-1 windowed:pt-1 windowed:pb-(--demo-window-pad)",
        )}
      >
        {empty ? (
          // In the desktop window the empty panel fills the space the cards would take, so the window doesn't look half-built.
          <div
            className={cn(
              "windowed:flex windowed:min-h-full windowed:flex-col windowed:justify-center",
              !workspace && "rounded-(--demo-card-radius) bg-card shadow-(--demo-card-shadow)",
            )}
          >
            <EmptyState onRemoveLast={onRemoveLast} onClearAll={onClearAll} />
          </div>
        ) : (
          <>
            {/* A list, so screen readers say how many cards there are. role="list" keeps that in Safari, which drops it for unstyled lists. */}
            <ul role="list" aria-label="Deals" className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-3">
              {shown.map((deal, i) => (
                <DealCard
                  key={deal.id}
                  deal={deal}
                  now={now}
                  workspace={workspace}
                  focusTarget={i === CARD_LIMIT}
                  ref={i === CARD_LIMIT ? firstNew : undefined}
                />
              ))}
            </ul>
            {shown.length < rows.length ? (
              <ShowAll
                total={rows.length}
                onClick={() => {
                  focusFirstNew.current = true;
                  setExpandedFor(filters);
                }}
              />
            ) : null}
          </>
        )}
      </div>
      {workspace ? <DealsFooter count={rows.length}>{link}</DealsFooter> : null}
    </div>
  );
}

/**
 * One deal: what it is and for whom, its value and stage, who owns it and
 * when it closes. Not a link or a button (there's nowhere to go), so it has
 * no hover. Its facts are a description list with hidden terms, so a screen
 * reader says "Value, $185,000" where the eye needs no label.
 */
function DealCard({
  deal,
  now,
  workspace,
  focusTarget,
  ref,
}: {
  deal: Deal;
  now: Date;
  workspace: boolean;
  /** The first card after "Show all": focusable from code only. */
  focusTarget: boolean;
  ref?: Ref<HTMLLIElement>;
}) {
  return (
    <li
      ref={ref}
      tabIndex={focusTarget ? -1 : undefined}
      data-slot="deal-card"
      className={cn(
        // scroll-my keeps the focus ring clear of the scroller edge when focus scrolls a card in.
        "flex min-w-0 scroll-my-3 flex-col bg-card px-3.5 pt-3 pb-2.5 shadow-(--demo-card-shadow) outline-none",
        "focus-visible:shadow-[0_0_0_2px_var(--ring),var(--demo-card-shadow)]",
        // Inside the workspace card, a step rounder than its padding allows would look loose.
        workspace ? "rounded-[calc(var(--demo-card-radius)-4px)]" : "rounded-(--demo-card-radius)",
      )}
    >
      <p className="truncate font-[450] text-foreground">{dealTitle(deal)}</p>
      <p className="truncate text-muted-foreground">{deal.company}</p>
      <dl className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] items-center">
        <div className="min-w-0">
          <dt className="sr-only">Value</dt>
          <dd className="truncate text-[15px] leading-6 font-medium text-foreground tabular-nums max-sm:text-[17px]">{formatUsd(deal.value)}</dd>
        </div>
        <div className="justify-self-end pl-3">
          <dt className="sr-only">Stage</dt>
          <dd>
            <span
              data-slot="deal-stage"
              style={{ "--stage": STAGE_COLORS[deal.stage] } as CSSProperties}
              className="inline-flex items-center gap-1.5 rounded-full bg-[color-mix(in_srgb,var(--stage)_var(--demo-stage-tint),transparent)] px-(--demo-stage-pad) whitespace-nowrap text-fg-2"
            >
              <StageDot stage={deal.stage} />
              {deal.stage}
            </span>
          </dd>
        </div>
        {/* One hairline across the card: it's on both cells, which touch. */}
        <div className="mt-2.5 flex min-w-0 items-center gap-2 border-t-(length:--demo-line-width) border-(--demo-row-line) pt-2.5">
          <dt className="sr-only">{deal.owners.length === 1 ? "Owner" : "Owners"}</dt>
          <dd className="flex min-w-0 items-center gap-2 text-fg-2">
            <IconStack icons={deal.owners.map((id) => <Avatar key={id} id={id} size={18} />)} ringClass="ring-card" />
            <span className="truncate">{ownerNames(deal.owners)}</span>
          </dd>
        </div>
        <div className="mt-2.5 border-t-(length:--demo-line-width) border-(--demo-row-line) pt-2.5 pl-3">
          <dt className="sr-only">Close date</dt>
          <dd className="text-right whitespace-nowrap text-muted-foreground tabular-nums">{closeLabel(deal, now)}</dd>
        </div>
      </dl>
    </li>
  );
}
