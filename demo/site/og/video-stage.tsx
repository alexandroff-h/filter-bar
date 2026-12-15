"use client";

// The link preview video's stage: the share picture's frame (share-image.tsx),
// with the real bar and real rows in it. scripts/og-video.mjs opens it at
// 800×420 and 1.5× pixels, so every frame comes out at 1200×630 and lines up
// with the picture. It types, picks and removes a filter through the bar
// itself, so the counts, the chip's motion and the rows are the product's.
//
// Only app/og-video/page.tsx renders it, and only in a build made for the
// recording (OG_CAPTURE=1).

import { useEffect, useMemo, useState } from "react";
import { applyFilters, FilterBar, type Filter } from "@/registry/filter-bar";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { resolveBarProps } from "@/demo/config/resolve";
import { useDemoConfig } from "@/demo/config/store";
import { ownerNames } from "@/demo/deal-card";
import { useMotionDials } from "@/demo/deals-demo";
import { ResultCount } from "@/demo/deals-parts";
import { Avatar, dealFields, formatUsd, StageDot } from "@/demo/fields";
import { ThemeScope } from "@/demo/theme-scope";
import { useDeals } from "@/demo/use-deals";
import { cn } from "@/lib/utils";
import type { Deal } from "@/demo/data";
import { BLUE, DOT, FRAME_LINES, gridPaths, H, LEFT, MARK, MUTED, NAVY, RAIL, RIGHT, SLASH, TICK, TOP, W } from "./frame";

/** The stage in CSS pixels: the 1200×630 frame at 1.5× pixels. */
const SCALE = 1.5;
const px = (n: number) => n / SCALE;

/** Where the recording starts, and loops back to: the picture's chip. */
const START: Filter[] = [{ field: "stage", op: "is", value: ["Negotiation"] }];

export function VideoStage() {
  const deals = useDeals();
  const grid = useMemo(() => gridPaths(), []);
  return (
    <div
      data-slot="og-stage"
      className="relative overflow-hidden bg-white font-(family-name:--font-geist)"
      style={{ width: px(W), height: px(H) }}
    >
      {/* Grid, rails, rule and ticks: the picture's, drawn in its own 1200×630 units. */}
      <svg width={px(W)} height={px(H)} viewBox={`0 0 ${W} ${H}`} className="absolute inset-0" aria-hidden>
        {grid.map((g) => (
          <path key={g.opacity} d={g.d} fill={DOT} fillOpacity={g.opacity} />
        ))}
        <path d={FRAME_LINES.rails} stroke={RAIL} strokeWidth={1} />
        <path d={FRAME_LINES.rule} stroke={RAIL} strokeWidth={1} />
        <path d={FRAME_LINES.ruleOut} stroke={RAIL} strokeWidth={1} strokeDasharray="2 2" />
        <path d={FRAME_LINES.ticks} stroke={TICK} strokeWidth={1} />
      </svg>

      {/* The nav: Harry's mark, a slash and the name; who made it on the right. */}
      <div className="absolute top-0 flex items-center" style={{ left: px(LEFT + 32), right: px(W - RIGHT + 32), height: px(TOP) }}>
        <svg width={px(34)} height={px(24)} viewBox="0 0 28 20" aria-hidden>
          <path d={MARK} fill={NAVY} />
        </svg>
        <svg width={px(14)} height={px(28)} viewBox="0 0 10 20" style={{ margin: `0 ${px(6)}px` }} aria-hidden>
          <path d="M7.5 2.5 2.5 17.5" stroke={SLASH} strokeWidth={1.25} strokeLinecap="round" />
        </svg>
        <div className="font-medium" style={{ fontSize: px(23), letterSpacing: "-0.02em", color: NAVY }}>
          Filter bar
        </div>
        <div className="ml-auto" style={{ fontSize: px(20), letterSpacing: "-0.01em", color: MUTED }}>
          by<span className="font-medium" style={{ marginLeft: px(6), color: NAVY }}>Harry Alexandroff</span>
        </div>
      </div>

      {/* The headline, as in the hero. */}
      <div
        className="absolute flex flex-col items-center font-medium"
        style={{ top: px(128), left: px(LEFT), right: px(W - RIGHT), fontSize: px(62), lineHeight: `${px(70)}px`, letterSpacing: "-0.04em" }}
      >
        <div style={{ color: NAVY }}>A filter bar for data tables,</div>
        <div style={{ color: BLUE }}>with a count on every suggestion.</div>
      </div>

      {/* The product: the bar, its count and the rows, in Theme 1. */}
      <ThemeScope className="absolute inset-0">
        <div className="absolute flex flex-col" style={{ top: px(318), bottom: 0, left: px((W - 840) / 2), width: px(840) }}>
          {deals ? <Product deals={deals} /> : null}
        </div>
      </ThemeScope>
    </div>
  );
}

function Product({ deals }: { deals: Deal[] }) {
  const [now] = useState(() => new Date());
  const [filters, setFilters] = useState<Filter[]>(START);
  const motion = useMotionDials();
  const config = useDemoConfig();
  const barProps = useMemo(() => resolveBarProps(config), [config]);
  const messages = useMemo(() => ({ count: (n: number) => (n === 1 ? "1 deal" : `${n} deals`) }), []);
  const rows = useMemo(() => applyFilters(deals, filters, dealFields, { now }), [deals, filters, now]);

  // The recording waits for this: deals built and fonts in.
  useEffect(() => {
    let live = true;
    document.fonts.ready.then(() => {
      if (live) document.documentElement.dataset.ogReady = "true";
    });
    return () => {
      live = false;
    };
  }, []);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {/* The demo's bar as it ships, without its preset buttons: the frame has room for the bar alone. */}
      <FilterBar {...barProps} presets={[]} rows={deals} value={filters} onChange={setFilters} now={now} motion={motion} messages={messages} />
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="mb-2 px-0.5">
          <ResultCount count={rows.length} />
        </div>
        <RowsHint rows={rows} />
      </div>
    </div>
  );
}

/** The table's first rows, dissolving into the page at the frame's bottom edge, like the picture's. */
function RowsHint({ rows }: { rows: Deal[] }) {
  return (
    // Its bottom edge is past the frame's, so the card has no bottom corners in view.
    <div className="relative -mb-1 min-h-0 flex-1 overflow-hidden rounded-(--demo-card-radius) bg-card shadow-(--demo-card-shadow)">
      <Table className="w-full table-fixed border-collapse text-left text-[length:inherit]">
        <colgroup>
          <col />
          <col style={{ width: 128 }} />
          <col style={{ width: 120 }} />
          <col style={{ width: 96 }} />
        </colgroup>
        <TableHeader className="[&_tr]:border-b-0">
          <TableRow className="border-b-0 bg-card bg-[linear-gradient(var(--demo-head-bg),var(--demo-head-bg))] hover:bg-card">
            {["Deal name", "Stage", "Owner", "Value"].map((name, i) => (
              <TableHead
                key={name}
                scope="col"
                className={cn(
                  "h-(--demo-head-h) px-3 shadow-[inset_0_calc(-1*var(--demo-line-width))_0_var(--demo-line)] font-(family-name:--demo-head-font) text-(length:--demo-head-size) leading-4 font-medium tracking-(--demo-head-tracking) text-muted-foreground [text-transform:var(--demo-head-case)]",
                  i === 3 && "text-right",
                )}
              >
                {name}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.slice(0, 5).map((deal) => (
            <TableRow key={deal.id} className="border-b-(length:--demo-line-width) border-(--demo-row-line) hover:bg-transparent">
              <TableCell className="h-(--demo-row-h) truncate px-3 py-0 font-[450] text-foreground">{deal.name}</TableCell>
              <TableCell className="h-(--demo-row-h) px-3 py-0 text-fg-2">
                <span className="flex items-center gap-2">
                  <StageDot stage={deal.stage} />
                  {deal.stage}
                </span>
              </TableCell>
              <TableCell className="h-(--demo-row-h) px-3 py-0 text-fg-2">
                <span className="flex items-center gap-2">
                  <Avatar id={deal.owners[0]} size={18} />
                  <span className="truncate">{ownerNames(deal.owners)}</span>
                </span>
              </TableCell>
              <TableCell className="h-(--demo-row-h) px-3 py-0 text-right text-fg-2 tabular-nums">{formatUsd(deal.value)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {/* The fade: rows dissolve into the page toward the frame's bottom edge. */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-[linear-gradient(to_bottom,rgb(255_255_255/0),#fff_90%)]" style={{ height: px(80) }} />
    </div>
  );
}
