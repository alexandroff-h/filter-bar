// Every command and code sample the page shows, in one place, so a test
// (tests/site-snippets.test.ts) can check them against the real API: each
// name imported from the filter bar must be one of its exports, and each
// prop on <FilterBar> one of FilterBarProps.
//
// Imports use "@/components/filter-bar", where the shadcn CLI puts it.

import { SITE } from "./constants";

/** Where code imports the bar from, once installed. */
export const IMPORT_PATH = "@/components/filter-bar";

export type PackageManager = "npm" | "pnpm" | "yarn" | "bun";

/** The shadcn CLI, run through each package manager. */
export const INSTALL: Record<PackageManager, string> = {
  npm: `npx shadcn@latest add ${SITE.registryItem}`,
  pnpm: `pnpm dlx shadcn@latest add ${SITE.registryItem}`,
  yarn: `yarn dlx shadcn@latest add ${SITE.registryItem}`,
  bun: `bunx --bun shadcn@latest add ${SITE.registryItem}`,
};

/** The TanStack Table adapter: its own registry item, so apps without TanStack never install it. */
export const TANSTACK_ITEM = `${SITE.url}/r/filter-bar-tanstack.json`;

/** Adds the adapter. The bar itself comes with it if it isn't there yet. */
export const INSTALL_TANSTACK = `npx shadcn@latest add ${TANSTACK_ITEM}`;

/** For an AI coding tool: one plain sentence it can act on. */
export const PROMPT = `Add the filter bar from ${SITE.url} to my app: install it with ${INSTALL.npm} (add ${TANSTACK_ITEM} too if my table uses TanStack Table) and connect it to my data table.`;

/** Usage: the smallest real setup. Fields, rows, and the filters back as plain data. */
export const USAGE = `"use client";

import { useState } from "react";
import { FilterBar, type Filter, type FilterBarField } from "${IMPORT_PATH}";
import type { Deal } from "./data";

const stages = ["Lead", "Qualified", "Proposal", "Negotiation", "Won", "Lost"];

const fields: FilterBarField<Deal>[] = [
  { id: "name", label: "Deal name", type: "text" },
  {
    id: "stage",
    label: "Stage",
    type: "option",
    options: stages.map((stage) => ({ value: stage, label: stage })),
  },
  { id: "value", label: "Value", type: "number" },
  { id: "closeDate", label: "Close date", type: "date" },
];

export function DealsFilters({ deals }: { deals: Deal[] }) {
  const [filters, setFilters] = useState<Filter[]>([]);
  return (
    <FilterBar fields={fields} rows={deals} value={filters} onChange={setFilters} />
  );
}`;

/** What a filter looks like, shown under the usage code. */
export const DATA_SHAPE = `[{ field: "value", op: "gt", value: 50000 }]`;

// "Works with anything": each sample keeps only the lines that connect the
// bar, about a screen's worth. The Usage sample above is the full setup.

/** This demo's table: shadcn's data table (TanStack Table underneath). */
export const TANSTACK = `import { FilterBar, type Filter } from "${IMPORT_PATH}";
import {
  createFilterFn,
  toColumnFilters,
} from "${IMPORT_PATH}/adapters/tanstack";

const filterFn = createFilterFn(fields);

export function DealsTable({ deals }: { deals: Deal[] }) {
  const [filters, setFilters] = useState<Filter[]>([]);
  const columnFilters = useMemo(() => toColumnFilters(filters), [filters]);
  const table = useReactTable({
    // …your data, columns and row models, as they are
    defaultColumn: { filterFn },
    state: { columnFilters },
  });

  return (
    <>
      <FilterBar fields={fields} rows={deals} value={filters} onChange={setFilters} />
      <DataTable table={table} />
    </>
  );
}`;

/** Any array, no table library. What the Cards view does. */
export const ANY_LIST = `import { FilterBar, applyFilters, type Filter } from "${IMPORT_PATH}";

export function DealCards({ deals }: { deals: Deal[] }) {
  const [filters, setFilters] = useState<Filter[]>([]);
  const shown = applyFilters(deals, filters, fields);

  return (
    <>
      <FilterBar fields={fields} rows={deals} value={filters} onChange={setFilters} />
      {shown.map((deal) => (
        <DealCard key={deal.id} deal={deal} />
      ))}
    </>
  );
}`;

/** Rows on a server. The client sends the filters as query params… */
export const SERVER_CLIENT = `import { FilterBar, filtersToSearch, type Filter } from "${IMPORT_PATH}";

export function Deals() {
  const [filters, setFilters] = useState<Filter[]>([]);
  const deals = useDeals(\`/api/deals\${filtersToSearch(filters, fields)}\`);
  const count = useFacetCounts(filters); // (filters) => number, from a cache

  return (
    <>
      <FilterBar fields={fields} value={filters} onChange={setFilters} count={count} />
      <DealsList deals={deals} />
    </>
  );
}`;

/** …and the API reads them back. */
export const SERVER_ROUTE = `import { applyFilters, filtersFromSearch } from "${IMPORT_PATH}";

export async function GET(request: Request) {
  const filters = filtersFromSearch(new URL(request.url).search, fields);
  return Response.json(applyFilters(await getDeals(), filters, fields));
}`;

/** Every code sample with JSX or imports from the bar, for the test. */
export const CODE_SNIPPETS = { USAGE, TANSTACK, ANY_LIST, SERVER_CLIENT, SERVER_ROUTE } as const;
