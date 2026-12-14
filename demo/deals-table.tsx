"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Filter } from "@/registry/filter-bar";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
  type OnChangeFn,
  type SortingState,
} from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { createFilterFn, toColumnFilters } from "@/registry/filter-bar/adapters/tanstack";
import { OWNERS, STAGES, type Deal } from "./data";
import { IconStack } from "@/registry/filter-bar/chip";
import { CARD_LIMIT, formatDay, ownerNames, shownCount } from "./deal-card";
import { CountLine, DealsFooter, EmptyState, ShowAll, useWindowed } from "./deals-parts";
import { Avatar, dealFields, formatUsd, StageDot } from "./fields";
import type { DealsViewProps } from "./deals-view";
import { THEME_SCOPE_ID } from "./theme";

const ownerById = new Map<string, (typeof OWNERS)[number]>(OWNERS.map((o) => [o.id, o]));

/**
 * The narrowest the deal name column gets before the table scrolls
 * sideways. It takes whatever room is left; in a tight window its longest
 * names end in "…" (the whole name is on hover) instead of the table
 * scrolling for a few pixels.
 */
const NAME_COLUMN_MIN = 240;

const col = createColumnHelper<Deal>();

// Column ids match the filter bar's field ids; that's all the adapter needs.
const columns = [
  col.accessor("name", { id: "name", header: "Deal name", cell: (info) => info.getValue() }),
  // Phones: the deal's name starts with its company, and the room goes to Stage and Value.
  col.accessor("company", { id: "company", header: "Company", meta: { phone: false } }),
  col.accessor("stage", {
    id: "stage",
    header: "Stage",
    cell: (info) => (
      <span className="flex items-center gap-2">
        <StageDot stage={info.getValue()} />
        {info.getValue()}
      </span>
    ),
    // Pipeline order, not alphabetical: Lead, Qualified, … Won, Lost.
    sortingFn: (a, b) => STAGES.indexOf(a.original.stage) - STAGES.indexOf(b.original.stage),
  }),
  col.accessor("owners", {
    id: "owner",
    header: "Owner",
    cell: (info) => (
      <span className="flex items-center gap-2">
        <IconStack icons={info.getValue().map((id) => <Avatar key={id} id={id} size={18} />)} ringClass="ring-card" />
        {ownerNames(info.getValue())}
      </span>
    ),
    sortingFn: (a, b) =>
      ownerById.get(a.original.owners[0])!.name.localeCompare(ownerById.get(b.original.owners[0])!.name),
    // Names sort A to Z first, like the other text columns.
    sortDescFirst: false,
  }),
  col.accessor("value", {
    id: "value",
    header: "Value",
    cell: (info) => formatUsd(info.getValue()),
    meta: { align: "right" },
  }),
  col.accessor("source", { id: "source", header: "Source" }),
  col.accessor("closeDate", { id: "close", header: "Close date", cell: (info) => formatDay(info.getValue()) }),
  col.accessor("lastActivity", { id: "activity", header: "Last activity", cell: (info) => formatDay(info.getValue()) }),
];

declare module "@tanstack/react-table" {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData, TValue> {
    align?: "right";
    /** False: hidden under 640px. */
    phone?: false;
  }
}

export type DealsTableProps = DealsViewProps & {
  /** Held by DealsDemo, so the sort survives a trip to the cards and back. */
  sorting: SortingState;
  onSortingChange: OnChangeFn<SortingState>;
};

export function DealsTable({ deals, filters, now, onRemoveLast, onClearAll, workspace, link, sorting, onSortingChange }: DealsTableProps) {
  // TanStack Table returns functions React Compiler can't memoize safely.
  "use no memo";

  const filterFn = useMemo(() => createFilterFn(dealFields, { now }), [now]);
  const columnFilters = useMemo(() => toColumnFilters(filters), [filters]);

  // eslint-disable-next-line react-hooks/incompatible-library -- handled by "use no memo" above
  const table = useReactTable({
    data: deals,
    columns,
    defaultColumn: { filterFn },
    state: { sorting, columnFilters },
    onSortingChange,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  const rows = table.getRowModel().rows;

  // Column widths are measured once from every deal, then fixed: filtering
  // only changes the rows, never where a column sits. Measured again when
  // the theme, the configurator's overrides (font, density), the fonts
  // themselves or the phone text size change.
  const tableRef = useRef<HTMLTableElement>(null);
  const [widths, setWidths] = useState<number[] | null>(null);
  useLayoutEffect(() => {
    if (widths || !tableRef.current) return;
    setWidths([...tableRef.current.querySelectorAll("thead th")].map((th) => th.getBoundingClientRect().width));
  }, [widths]);
  useEffect(() => {
    const measure = () => setWidths(null);
    const scope = document.getElementById(THEME_SCOPE_ID);
    const themes = new MutationObserver(measure);
    if (scope) themes.observe(scope, { attributes: true, attributeFilter: ["data-theme", "style"] });
    const phone = window.matchMedia("(max-width: 639.98px)");
    phone.addEventListener("change", measure);
    document.fonts.addEventListener("loadingdone", measure);
    return () => {
      themes.disconnect();
      phone.removeEventListener("change", measure);
      document.fonts.removeEventListener("loadingdone", measure);
    };
  }, []);
  // Outside the desktop window (phones, tablets) the page scrolls past the
  // rows, so they stop at the first CARD_LIMIT with "Show all", like the
  // cards. "Show all" holds for the filters it was pressed with.
  const windowed = useWindowed();
  const [expandedFor, setExpandedFor] = useState<readonly Filter[] | null>(null);
  const shown = windowed ? rows : rows.slice(0, shownCount(rows.length, expandedFor === filters));
  // After "Show all", focus moves to the first row that just appeared, where the button was.
  const firstNew = useRef<HTMLTableRowElement>(null);
  const focusFirstNew = useRef(false);
  useLayoutEffect(() => {
    if (!focusFirstNew.current || expandedFor !== filters) return;
    focusFirstNew.current = false;
    firstNew.current?.focus();
  }, [expandedFor, filters]);

  // While measuring (before anything paints), every deal is in the table at its natural width.
  const bodyRows = widths ? shown : table.getCoreRowModel().rows;

  // Whether more of the table waits past an edge, for the fades there (app/globals.css): below the
  // desktop window's edge, and to the right wherever the columns scroll sideways (a phone, or the
  // window beside the configurator).
  useEffect(() => {
    const container = tableRef.current?.parentElement;
    if (!container) return;
    const update = () => {
      if (windowed && container.scrollHeight - container.scrollTop - container.clientHeight > 1) container.dataset.more = "";
      else delete container.dataset.more;
      if (container.scrollWidth - container.scrollLeft - container.clientWidth > 1) container.dataset.moreRight = "";
      else delete container.dataset.moreRight;
    };
    update();
    container.addEventListener("scroll", update, { passive: true });
    const sizes = new ResizeObserver(update);
    sizes.observe(container);
    if (tableRef.current) sizes.observe(tableRef.current);
    return () => {
      container.removeEventListener("scroll", update);
      sizes.disconnect();
      delete container.dataset.more;
      delete container.dataset.moreRight;
    };
  }, [windowed]);

  return (
    <div data-slot="deals-view" className={cn("flex min-h-0 flex-col", workspace ? "flex-1" : "windowed:flex-1")}>
      {workspace ? null : <CountLine count={rows.length}>{link}</CountLine>}
      <div
        data-slot="deals-table"
        className={cn(
          "flex min-h-0 flex-col",
          // In the desktop window, shadcn's container is the one box that scrolls, both ways, so the
          // header can stick to its top. It hugs the rows: with a few, the card ends under the last one.
          "windowed:[&>[data-slot=table-container]]:min-h-0 windowed:[&>[data-slot=table-container]]:overflow-y-auto windowed:[&>[data-slot=table-container]]:overscroll-y-auto windowed:[&>[data-slot=table-container]]:[scrollbar-width:thin]",
          workspace ? "flex-1" : "overflow-hidden rounded-(--demo-card-radius) bg-card shadow-(--demo-card-shadow)",
        )}
      >
        {/* shadcn's Table: its container is the only part that scrolls sideways,
            so the empty state below always sits in view. Its default classes are
            retuned to the theme's --demo-* variables. */}
        <Table
          ref={tableRef}
          className={cn(
            // Body text size and line height, not shadcn's text-sm.
            "border-collapse text-left text-[length:inherit]",
            widths ? "w-full table-fixed" : "w-max",
          )}
          style={
            widths
              ? { minWidth: Math.ceil(widths.slice(1).reduce((sum, width) => sum + width, Math.min(widths[0], NAME_COLUMN_MIN))) }
              : undefined
          }
        >
          {widths ? (
            <colgroup>
              {/* The first column takes the room left over. A column hidden on phones measures 0
                  and gets no <col>, or the cells after it would shift into its place. */}
              {widths.map((width, i) => (width > 0 || i === 0 ? <col key={i} style={i === 0 ? undefined : { width }} /> : null))}
            </colgroup>
          ) : null}
          {/* Sticks to the top of the window's scroll box. Opaque, so rows pass under it; its line is
              an inset shadow on the cells, because a collapsed table's borders stay behind when it sticks. */}
          <TableHeader className="sticky top-0 z-[1] [&_tr]:border-b-0">
            {table.getHeaderGroups().map((group) => (
              <TableRow key={group.id} className="border-b-0 bg-card bg-[linear-gradient(var(--demo-head-bg),var(--demo-head-bg))] hover:bg-card">
                {group.headers.map((header) => {
                  const sorted = header.column.getIsSorted();
                  const right = header.column.columnDef.meta?.align === "right";
                  return (
                    <TableHead
                      key={header.id}
                      scope="col"
                      data-column={header.column.id}
                      aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : "none"}
                      className={cn(
                        "h-(--demo-head-h) px-3 shadow-[inset_0_calc(-1*var(--demo-line-width))_0_var(--demo-line)] font-(family-name:--demo-head-font) text-(length:--demo-head-size) leading-4 font-medium tracking-(--demo-head-tracking) text-muted-foreground [text-transform:var(--demo-head-case)]",
                        "max-sm:text-[length:calc(var(--demo-head-size)+1px)]",
                        right && "text-right",
                        header.column.columnDef.meta?.phone === false && "max-sm:hidden",
                      )}
                    >
                      <button
                        type="button"
                        onClick={header.column.getToggleSortingHandler()}
                        className={cn(
                          "relative -mx-1.5 inline-flex h-6 items-center pointer-coarse:before:absolute pointer-coarse:before:inset-x-0 pointer-coarse:before:-inset-y-2.5 pointer-coarse:before:content-[''] gap-1 rounded-[calc(var(--demo-card-radius)*0.5)] px-1.5 [text-transform:inherit] [letter-spacing:inherit] outline-none transition-colors duration-150 hover:text-foreground focus-visible:shadow-[0_0_0_2px_var(--ring)]",
                          right && "flex-row-reverse",
                          sorted && "text-foreground",
                        )}
                      >
                        {flexRender(header.column.columnDef.header, header.getContext())}
                        {sorted === "asc" ? (
                          <ArrowUp className="size-3" aria-hidden />
                        ) : sorted === "desc" ? (
                          <ArrowDown className="size-3" aria-hidden />
                        ) : (
                          <ChevronsUpDown className="size-3 opacity-40" aria-hidden />
                        )}
                      </button>
                    </TableHead>
                  );
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {bodyRows.map((row, index) => (
              <TableRow
                key={row.id}
                // The first row after "Show all": focusable from code only.
                ref={widths && index === CARD_LIMIT ? firstNew : undefined}
                tabIndex={widths && index === CARD_LIMIT ? -1 : undefined}
                className="scroll-my-3 border-b-(length:--demo-line-width) border-(--demo-row-line) duration-150 outline-none hover:bg-foreground/[0.02] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--ring)"
              >
                {row.getVisibleCells().map((cell, i) => (
                  <TableCell
                    key={cell.id}
                    data-column={cell.column.id}
                    title={i === 0 ? row.original.name : undefined}
                    className={cn(
                      "h-(--demo-row-h) overflow-hidden px-3 py-0 text-ellipsis",
                      i === 0 ? "font-[450] text-foreground" : "text-fg-2",
                      cell.column.columnDef.meta?.align === "right" && "text-right tabular-nums",
                      cell.column.columnDef.meta?.phone === false && "max-sm:hidden",
                    )}
                  >
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {rows.length === 0 && filters.length > 0 ? <EmptyState onRemoveLast={onRemoveLast} onClearAll={onClearAll} /> : null}
      </div>
      {shown.length < rows.length ? (
        <ShowAll
          total={rows.length}
          // In the workspace card the button sits on the card, above its footer.
          className={workspace ? "mt-0 py-4" : undefined}
          onClick={() => {
            focusFirstNew.current = true;
            setExpandedFor(filters);
          }}
        />
      ) : null}
      {workspace ? <DealsFooter count={rows.length}>{link}</DealsFooter> : null}
    </div>
  );
}
