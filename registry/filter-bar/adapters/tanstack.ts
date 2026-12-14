// Adapter for TanStack Table v8 (@tanstack/react-table 8.x). The only file
// that knows about TanStack.
//
//   // Once, outside the component (or in useMemo with the fields).
//   const filterFn = createFilterFn(fields)
//
//   function DealsTable({ deals }: { deals: Deal[] }) {
//     const [filters, setFilters] = useState<Filter[]>([])
//     const table = useReactTable({
//       data: deals,
//       columns,                        // column ids = field ids
//       defaultColumn: { filterFn },
//       // Safe inline: the same filters give back the same array.
//       state: { columnFilters: toColumnFilters(filters) },
//       getCoreRowModel: getCoreRowModel(),
//       getFilteredRowModel: getFilteredRowModel(),
//     })
//     …
//   }

import type { ColumnFiltersState, FilterFn, Row } from "@tanstack/react-table";
import { pinToday, todayFrom } from "../core/dates";
import { compileFilters, readsToday } from "../core/operators";
import type { FieldDef, Filter, MatchContext } from "../core/types";

const columnFiltersOf = new WeakMap<readonly Filter[], ColumnFiltersState>();

/**
 * Group filters by field: one TanStack column filter per field id. The same
 * filters array always gives back the same column filters, so passing
 * `toColumnFilters(filters)` straight into the table's state is safe: a new
 * array on every render would make TanStack filter again each time, and with
 * pagination's auto reset, render forever. (The bar never changes a filters
 * array in place; it sends a new one.)
 */
export function toColumnFilters(filters: readonly Filter[]): ColumnFiltersState {
  let columnFilters = columnFiltersOf.get(filters);
  if (!columnFilters) {
    const byField = new Map<string, Filter[]>();
    for (const filter of filters) {
      byField.set(filter.field, [...(byField.get(filter.field) ?? []), filter]);
    }
    columnFilters = [...byField].map(([id, value]) => ({ id, value }));
    columnFiltersOf.set(filters, columnFilters);
  }
  return columnFilters;
}

/** Back from TanStack column filters to the bar's flat list. */
export function fromColumnFilters(columnFilters: ColumnFiltersState): Filter[] {
  return columnFilters.flatMap(({ value }) => (Array.isArray(value) ? (value as Filter[]) : []));
}

/**
 * A TanStack filterFn that runs the bar's filters for a column. Values are
 * read the way the bar reads them for its counts: the field's `accessor`, so
 * the table and the counts agree. A field without one falls back to the
 * column's value (`row.getValue`). The bar itself then reads `row[field.id]`,
 * so give a field an `accessor` whenever its id isn't a key on the row.
 *
 * `ctx` sets "today" for relative dates; pass a getter to read it fresh. The
 * getter is read on every call and the filters are compiled again when the
 * day changes. TanStack only filters again when the data or the column
 * filters change, so after midnight change one of them (a new filter list is
 * enough) to refresh the rows. Columns without a relative date filter
 * ("today", "in the last 7 days") never read `ctx` or the clock.
 */
export function createFilterFn<TRow>(
  fields: readonly FieldDef<TRow>[],
  ctx?: MatchContext | (() => MatchContext),
): FilterFn<TRow> {
  const byId = new Map(fields.map((field) => [field.id, field]));
  // One compiled predicate per column per filter list per day, not one per row.
  type Compiled = { stamp: string; test: (row: Row<TRow>) => boolean };
  const cache = new WeakMap<Filter[], Map<string, Compiled>>();

  const filterFn: FilterFn<TRow> = (row, columnId, filterValue: unknown) => {
    // Anything but a list of filters is no filter (see autoRemove), and a
    // WeakMap can't take it as a key.
    if (!Array.isArray(filterValue) || filterValue.length === 0) return true;
    const field = byId.get(columnId);
    if (!field) return true;
    const filters = filterValue as Filter[];
    // Only relative dates depend on the day, so only they read the clock.
    const dated = field.type === "date" && filters.some(readsToday);
    // One "today" for the stamp and the compiled test.
    const resolved = dated ? pinToday(typeof ctx === "function" ? ctx() : ctx) : undefined;
    const stamp = dated ? `${todayFrom(resolved)}|${resolved?.weekStartsOn ?? 1}` : "";

    let perColumn = cache.get(filters);
    if (!perColumn) {
      perColumn = new Map();
      cache.set(filters, perColumn);
    }
    let compiled = perColumn.get(columnId);
    if (!compiled || compiled.stamp !== stamp) {
      const read = field.accessor;
      const fromCell: FieldDef<Row<TRow>> = {
        ...(field as FieldDef),
        accessor: read ? (r: Row<TRow>) => read(r.original) : (r: Row<TRow>) => r.getValue(columnId),
      };
      compiled = { stamp, test: compileFilters(filters, [fromCell], resolved) };
      perColumn.set(columnId, compiled);
    }
    return compiled.test(row);
  };

  // An empty list means "no filter" to TanStack.
  filterFn.autoRemove = (value: unknown) => !Array.isArray(value) || value.length === 0;
  return filterFn;
}
