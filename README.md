# Filter bar

A Linear-style filter bar for React data tables. Type to filter, and every suggestion shows how many rows it would leave.

**Live demo:** [filters.alexandroff.design](https://filters.alexandroff.design)

![The demo: a filter bar with a "Value > $50,000" chip and "neg" typed in, suggesting "Stage is Negotiation" with a count of 15, above a table of deals](docs/screenshot.png)

- Type a value from any column ("neg") and get the whole filter, "Stage is Negotiation", with its count.
- Type a whole filter: `value > 50k`, `stage is not lost`, `close this month`.
- Chips you can edit part by part, presets, undo, full keyboard control.
- Works with shadcn's data table (TanStack Table), any array, or data on your server.
- One plain array of filters in and out, ready for the URL.

## Install

You need:

- React 19.2 or newer
- Tailwind CSS v4
- shadcn/ui set up in the project (`npx shadcn@latest init`)

Add the bar with the shadcn CLI:

```bash
npx shadcn@latest add https://filters.alexandroff.design/r/filter-bar.json
```

It copies the source into `components/filter-bar/`, adds `@base-ui/react`, `lucide-react` and `motion`, and the shadcn `calendar` (with `react-day-picker` and `date-fns`). Import it from `@/components/filter-bar`.

If your table uses TanStack Table, add the adapter too. It brings `@tanstack/react-table` and the bar, if you don't have it yet:

```bash
npx shadcn@latest add https://filters.alexandroff.design/r/filter-bar-tanstack.json
```

Two things to know:

- **Next.js with Cache Components** (on in new Next.js 16 apps): a bar that starts empty, or with filters that have no dates, needs nothing. A bar that starts with a date filter, or has presets with date filters, reads today's date on its first render, so put that one inside `<Suspense>`. In development, TanStack Table reads the clock as it renders too, so put the table inside `<Suspense>` as well.
- **Older shadcn calendar:** the date menu uses `CalendarDayButton`. If your `components/ui/calendar.tsx` doesn't export it, update it with `npx shadcn@latest add calendar --overwrite`.

## Usage

```tsx
"use client";

import { useState } from "react";
import { FilterBar, type Filter, type FilterBarField } from "@/components/filter-bar";

type Deal = {
  id: string;
  name: string;
  stage: string;
  value: number;
  closeDate: string;
  lastActivity: string;
};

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
  { id: "closeDate", label: "Close date", type: "date", aliases: ["close"] },
  { id: "lastActivity", label: "Last activity", type: "date", aliases: ["activity"] },
];

export function DealsFilters({ deals }: { deals: Deal[] }) {
  const [filters, setFilters] = useState<Filter[]>([]);
  return <FilterBar fields={fields} rows={deals} value={filters} onChange={setFilters} />;
}
```

The bar uses `rows` only for its counts. It doesn't filter your table: you get `filters` back and apply them with the TanStack adapter, `applyFilters`, or your server (see below). The samples below reuse these `fields` and `Deal`. Names like `DataTable` and `useDeals` stand for your own code.

### A filter

The whole state is an array of plain objects:

```ts
[
  { field: "stage", op: "none_of", value: ["Won", "Lost"] },
  { field: "value", op: "gt", value: 50000 },
]
```

A row has to pass every filter. Two filters on the same field both apply (`value > 10k` and `value < 50k`).

| Type | `op` | `value` |
| --- | --- | --- |
| text | `contains`, `not_contains`, `is` | a string. Case and accents are ignored |
| text | `empty` | `null` |
| option | `is`, `is_not`, `any_of`, `none_of` | an array of option values. `is` with several values works like `any_of` |
| number | `eq`, `gt`, `lt` | a number |
| number | `between` | `[min, max]`, both included |
| number | `empty` | `null` |
| date | `is`, `before`, `after` | a day, `"2026-12-20"`. `before` and `after` leave that day out |
| date | `between` | `["2026-12-01", "2026-12-31"]`, both included |
| date | `in_last` | days: `7` is today and the 6 days before |
| date | `older_than` | days: `14` is 15 or more days before today |
| date | `today`, `this_week`, `this_month` | `null` |

Date cells can be `"2026-12-20"` strings (that day, in every time zone), or `Date` objects, timestamps and full ISO date-times (the local day they fall on).

### Fields

| Key | What it does |
| --- | --- |
| `id` | Stable id. It goes in filters and the URL, and it's the TanStack column id |
| `label` | Shown in chips and menus. Typing its start finds the field |
| `type` | `"text"`, `"option"`, `"number"` or `"date"` |
| `options` | Option fields: `{ value, label, aliases?, icon? }`. Filters store `value` |
| `aliases` | More words that find the field when typed: `["close"]` |
| `accessor` | Reads the value from a row. Defaults to `row[id]`. Option cells can hold one value or an array |
| `operators` | Limit or reorder the conditions offered: `["is", "is_not"]` |
| `format` | Number fields: how a number reads, e.g. `(n) => "$" + n.toLocaleString()` |
| `icon` | Anything to show before the field name (or an option's label) |

Give a field an `accessor` whenever its `id` isn't a key on the row. The counts and the TanStack adapter both read it.

### What people can type

- The start of a field name: `sta` suggests Stage, then its conditions, then its values, each with a count.
- A value from any field: `neg` suggests "Stage is Negotiation". Exact prefix matches come first, then the biggest counts. Suggestions with no rows stay, dimmed, at the end.
- A whole filter: `value > 50k`, `stage is not lost`, `stage != won`, `close this month`, `close before dec 20`, `value 10k to 50k`, `deal contains acme`.
- Numbers take `k`, `m` and `b`, commas and currency signs: `$12,500`, `1.5m`.
- Dates take `today`, `yesterday`, `this week`, `this month`, `last 7 days`, `14d`, `Dec 20`, `2026-12-20`.

Enter adds the filter. Text the bar can't read shows a hint under the input and adds nothing. Typed words are English.

### Good to know

- **Only complete filters reach `onChange`.** A chip still waiting for its value lives inside the bar. If its menu closes without a value, a new chip goes away and an edited one goes back to how it was.
- **Rebuilt values are fine.** Chips are matched by what they filter, not by object identity, so `value={filtersFromSearch(search, fields)}` keeps chips and open menus in place.
- **Server Components:** fields, `messages` and `count` can hold functions, which can't be passed from a Server Component to a client one. Keep them in a client component or a plain module it imports, and pass only data, like `rows`, from the server.
- **Uncontrolled:** leave out `value` and use `defaultValue` for the starting filters.

### Props

| Prop | Default | What it does |
| --- | --- | --- |
| `fields` | required | What can be filtered |
| `value`, `onChange` | | The filters, controlled |
| `defaultValue` | `[]` | Starting filters when uncontrolled |
| `rows` | | Rows in memory, for live counts |
| `count` | | `(filters) => number`, for data that isn't in memory (see below) |
| `showCounts` | on with `rows` or `count` | Show counts in suggestions and menus |
| `presets` | none | One-click filter sets above the bar |
| `showPresetCounts` | `showCounts` | Show how many rows each preset gives |
| `togglePresets` | `true` | Pressing the preset that's on clears it. `false` makes presets act like tabs |
| `placeholder` | `"Filter…"` | Input placeholder while there are no chips |
| `messages` | `defaultMessages` | Any word the bar shows or announces |
| `operatorLabels` | | Condition wording per field type |
| `locale` | `"en-US"` | Numbers, dates and the calendar |
| `now` | when first needed | "Today" for relative dates, as a `Date` |
| `weekStartsOn` | `1` (Monday) | `0` for Sunday. Used by "this week" |
| `maxVisibleChips` | `4` | Chips left showing when the rest fold into "+N more". Chips only fold past two lines, and never on phones |
| `hotkeys` | `["f", "/"]` | Keys that focus the input. `false` turns them off |
| `undoTimeout` | `5000` | How long Undo stays, in ms. It waits while hovered or focused |
| `suggestionLimit` | `8` | Most suggestions shown while typing |
| `motion` | `defaultMotion` | Tune or calm the motion |
| `classNames` | | Class names per part |
| `className` | | Class names on the root |
| `ref` | | `focus()`, `removeLast()` and `clearAll()` |

### Actions from outside the bar

An empty state or a toolbar can act through the bar's `ref`. The change can then be undone, it's announced to screen readers, and focus lands in the input:

```tsx
const bar = useRef<FilterBarHandle>(null);

<FilterBar ref={bar} fields={fields} rows={deals} value={filters} onChange={setFilters} />
<button onClick={() => bar.current?.removeLast()}>Remove last filter</button>
<button onClick={() => bar.current?.clearAll()}>Clear all</button>
```

## With shadcn's data table or TanStack Table

shadcn's data table is TanStack Table underneath, so the adapter works there as is. It's for TanStack Table v8 (`@tanstack/react-table` 8.x).

```tsx
"use client";

import { useState } from "react";
import { getCoreRowModel, getFilteredRowModel, useReactTable } from "@tanstack/react-table";
import { FilterBar, type Filter } from "@/components/filter-bar";
import { createFilterFn, toColumnFilters } from "@/components/filter-bar/adapters/tanstack";

// Once, outside the component.
const filterFn = createFilterFn(fields);

export function DealsTable({ deals }: { deals: Deal[] }) {
  const [filters, setFilters] = useState<Filter[]>([]);
  const table = useReactTable({
    data: deals,
    columns, // column ids are the field ids
    defaultColumn: { filterFn },
    state: { columnFilters: toColumnFilters(filters) },
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  return (
    <>
      <FilterBar fields={fields} rows={deals} value={filters} onChange={setFilters} />
      <DataTable table={table} />
    </>
  );
}
```

- Each column's id has to be its field's id (`accessorKey: "stage"` gives the id `stage`).
- `toColumnFilters` gives back the same array for the same filters, so it's safe inline in `state`. `fromColumnFilters` turns column filters back into the bar's list.
- The filter function reads each field's `accessor` when it has one, so the table and the counts agree. Without one, it reads the column's value.
- If you pass `now` or `weekStartsOn` to the bar, pass the same to the table: `createFilterFn(fields, { now, weekStartsOn })`.
- TanStack Table v9 isn't supported yet.

## With any list

No table library needed. `applyFilters` runs the same matching the counts use:

```tsx
import { useState } from "react";
import { FilterBar, applyFilters, type Filter } from "@/components/filter-bar";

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
}
```

For one row at a time, `compileFilters(filters, fields)` gives you a single `(row) => boolean`.

## With a server

Send the filters as query params, and give the bar a `count` function instead of `rows`:

```tsx
import { useState } from "react";
import { FilterBar, filtersToSearch, type Filter } from "@/components/filter-bar";

export function Deals() {
  const [filters, setFilters] = useState<Filter[]>([]);
  const deals = useDeals(`/api/deals${filtersToSearch(filters, fields)}`);
  const count = useFacetCounts(); // (filters) => number, from data you already have

  return (
    <>
      <FilterBar fields={fields} value={filters} onChange={setFilters} count={count} />
      <DealsList deals={deals} />
    </>
  );
}
```

Read them back on the server. `core` is the same code without React:

```ts
import { applyFilters, filtersFromSearch } from "@/components/filter-bar/core";

export async function GET(request: Request) {
  const filters = filtersFromSearch(new URL(request.url).search, fields);
  return Response.json(applyFilters(await getDeals(), filters, fields));
}
```

- `count(filters)` returns how many rows match all the filters it's given: the applied ones plus one candidate. The bar calls it for every suggestion, preset and menu row while it renders, so it has to answer right away, from a cache of facet counts or an index. Leave it out and the bar shows no counts.
- `filtersFromSearch` drops anything invalid, so the server can trust what it gets. For filters from elsewhere (saved views, an API), `normalizeFilter(filter, field)` checks and cleans one.
- Querying a database? Turn each filter into a condition yourself. The table under "A filter" says what each one means.
- Keep `fields` in a module without `"use client"`, so the server can import it too.

### Filters in the URL

The query string reads like the bar: `?stage=none_of:Won,Lost&closeDate=this_month&value=between:10000..50000`. Other params stay as they are.

```tsx
"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { FilterBar, filtersFromSearch, filtersToSearch, type Filter } from "@/components/filter-bar";

export function UrlFilters({ deals }: { deals: Deal[] }) {
  const params = useSearchParams();
  const [filters, setFilters] = useState(() => filtersFromSearch(params, fields));

  const change = (next: Filter[]) => {
    setFilters(next);
    const { pathname, search, hash } = window.location;
    window.history.replaceState(null, "", pathname + filtersToSearch(next, fields, search) + hash);
  };

  return <FilterBar fields={fields} rows={deals} value={filters} onChange={change} />;
}
```

The address bar changes without a page load, and Next.js keeps `useSearchParams` in step with it. Pass `{ prefix: "f." }` as the last argument to both functions to keep filter params apart (`?f.stage=…`). In Next.js, a component that calls `useSearchParams` needs a `<Suspense>` around it.

## Presets

Presets are one-click filter sets shown above the bar. Clicking one replaces the current filters. Clicking the one that's on clears them. Both can be undone.

```tsx
import { FilterBar, type FilterPreset } from "@/components/filter-bar";

const presets: FilterPreset[] = [
  {
    id: "stalled",
    label: "Stalled",
    filters: [
      { field: "stage", op: "none_of", value: ["Won", "Lost"] },
      { field: "lastActivity", op: "older_than", value: 14 },
    ],
  },
];

<FilterBar fields={fields} rows={deals} presets={presets} />;
```

- Leave out `presets` (or pass `[]`) for no preset row.
- Each preset shows how many rows it gives. Turn that off with `showPresetCounts={false}`. With server data, the counts come from `count`.
- A preset with a date filter, like this one, makes the bar read today's date on its first render. With Next.js Cache Components, put that bar inside `<Suspense>` (see Install).
- If a preset's `label` isn't a string, give it a `text` for screen readers.
- Presets that don't fit on one line wrap.

For presets that act like view tabs, pass `togglePresets={false}`: pressing the one that's on does nothing. Add one with `filters: []` ("All deals"), and a tab is pressed whenever nothing is filtered:

```tsx
<FilterBar presets={[{ id: "all", label: "All deals", filters: [] }, ...presets]} togglePresets={false} … />
```

Filters that match no tab (a shared link, a tab plus one more chip) leave no tab pressed. To keep one pressed, add a last preset that holds the current filters while no other one matches. The demo's Theme 3 does this with a "Custom" tab (`useCustomView` in `demo/deals-demo.tsx`).

## Theming

Every colour, corner, size and shadow comes from a CSS variable. Set them on any wrapper to restyle the bar, its presets, menus and suggestions:

```css
.my-app {
  --filter-bar-font: "Inter", sans-serif;
  --filter-bar-accent: #5e6ad2;
  --filter-bar-ring: #5e6ad2;
  --filter-bar-radius: 6px;
  --filter-bar-control-height: 26px;
}
```

Unset variables fall back to your shadcn/ui tokens (`--popover`, `--foreground`, `--muted-foreground`, `--accent`, `--ring`, `--primary`, `--destructive`, `--radius`), then to neutral defaults. So in a shadcn app the bar follows your theme and its `.dark` mode with no extra CSS. Lines and hovers are mixed from the ink colour, so a dark theme only needs a dark surface and light ink. Menus render inside the bar, so variables set on a wrapper reach them too.

| Variable | Styles | Default |
| --- | --- | --- |
| `--filter-bar-font` | Font family | inherited |
| `--filter-bar-font-size` | Text size. Phones never go below 15px, and fields on touch screens never below 16px, or iOS zooms in. For bigger text, raise the control height too | `13px` |
| `--filter-bar-surface` | Background of the bar and presets, and of menus and suggestions unless the popup surface is set | `--popover`, white |
| `--filter-bar-popup-surface` | Background of menus, suggestions and the calendar. Set it a step lighter than the surface to lift popups in a dark theme | surface |
| `--filter-bar-ink` | Main text. Hovers, fills and lines mix from it | `--foreground`, `#202020` |
| `--filter-bar-muted` | Conditions, counts, placeholders | `--muted-foreground`, `#6f6f6f` |
| `--filter-bar-chip-ink` | Chip text: the field name and value. Hover and open fills inside chips mix from it | ink |
| `--filter-bar-chip-muted` | Chip condition, icons and ×, and the "+N more" button | muted |
| `--filter-bar-border` | 1px edge of the bar, chips, presets and menus | ink at 9% |
| `--filter-bar-divider` | Lines between chip parts, menu separators | ink at 7% |
| `--filter-bar-divider-width` | Width of those lines. Chip dividers stop this far from the chip's edge, so give the chip edge the same width | `1px` |
| `--filter-bar-fill` | Chip and "+N more" background. Set it solid: avatars in chips take their ring from it | ink at 4% |
| `--filter-bar-highlight` | Highlighted row in menus and suggestions | `--accent`, `#f1f1f1` |
| `--filter-bar-selected` | Current choice in single-choice menus | ink at 9% on the popup surface |
| `--filter-bar-range` | Band between the two picked days of a date range | highlight |
| `--filter-bar-ring` | Focus ring | `--ring`, `#0275f4` |
| `--filter-bar-accent` | Ticked checkboxes, picked calendar days | `--primary`, `#026fe6` |
| `--filter-bar-accent-ink` | Tick on the accent | `--primary-foreground`, white |
| `--filter-bar-pressed` | Background of the pressed preset | ink |
| `--filter-bar-pressed-ink` | Text on the pressed preset | surface |
| `--filter-bar-pressed-border` | Edge of the pressed preset | pressed |
| `--filter-bar-danger` | Parse errors, invalid values | `--destructive`, `#d93036` |
| `--filter-bar-radius` | Corners of the bar and menus | `--radius`, `0.5rem` |
| `--filter-bar-radius-inner` | Corners of chips, buttons and rows | radius × 0.8 |
| `--filter-bar-preset-radius` | Corners of presets | `9999px` |
| `--filter-bar-control-height` | Chips, buttons, presets, input. On touch screens, tap areas are 44px tall whatever the height | `28px` |
| `--filter-bar-item-height` | Rows in menus and suggestions | control height + 4px |
| `--filter-bar-shadow-color` | Colour the drop shadows mix from | `#000` |
| `--filter-bar-shadow` | Bar and presets at rest | 1px border + 1px soft shadow |
| `--filter-bar-shadow-focus` | Bar while you type in it | 1px ring + 4px soft ring |
| `--filter-bar-shadow-pressed` | Edge of the pressed preset | 1px ring in the pressed border colour |
| `--filter-bar-shadow-popup` | Menus and suggestions | 1px border + short drop shadow |
| `--filter-bar-chip-shadow` | Edge of chips and "+N more" | 1px inset ring, border at 70% |

The same list ships in code as `filterBarThemeVariables`.

### Class names and slots

For changes variables can't make, `classNames` adds classes to any part, after the defaults: `root`, `presets`, `preset`, `bar`, `addButton`, `chips`, `chip`, `chipPart`, `chipRemove`, `chipDivider`, `more`, `input`, `trailing`, `clearButton`, `undo`, `undoButton`, `suggestions`, `suggestion`, `hint`, `menu`, `menuSearch`, `menuList`, `menuItem`, `menuSeparator`, `menuEmpty`, `checkbox`, `valueInput`, `result`, `count`.

Every part also has a `data-slot` attribute for plain CSS: `filter-bar`, `filter-bar-presets`, `filter-bar-preset`, `filter-bar-bar`, `filter-bar-chip`, `filter-bar-input`, `filter-bar-menu`, `filter-bar-suggestions` and so on. Chip parts have `data-part` (`field`, `op`, `value`, `remove`).

```css
/* Phones: presets without their counts */
@media (max-width: 639px) {
  [data-slot="filter-bar-preset-count"] {
    display: none;
  }
}
```

Below Tailwind's `sm` width, the `chips` box draws nothing (`display: contents`): the chips and the input lay out in `bar`, so style spacing there.

### The demo's themes

The demo window shows the same bar three ways, each in light and dark. Themes 1 and 2 are only CSS variables. Theme 3 adds props and class names: presets as tabs, the bar as a card's toolbar, plain-word conditions. Their code is in `demo/config/themes.ts`, and the demo's Customize panel prints the props and CSS for whatever you set up.

## Messages and wording

Every word the bar shows or announces can be replaced with `messages`. Unset keys keep the defaults (`defaultMessages`). Keys with a value in them are functions:

```tsx
<FilterBar
  fields={fields}
  rows={deals}
  placeholder="Filter deals…"
  messages={{
    addFilter: "Add a filter",
    clearAll: "Reset",
    count: (n) => (n === 1 ? "1 deal" : `${n} deals`),
  }}
  operatorLabels={{ number: { gt: "over", lt: "under" }, date: { in_last: "within" } }}
  locale="de-DE"
/>
```

- `count` is what screen readers hear for a count ("18 deals"). The screen shows the number.
- `operatorLabels` changes the condition wording in chips, menus and suggestions, per field type.
- `locale` formats numbers and dates and sets the calendar's month and weekday names.
- Not translatable yet: the words people type (English), relative dates inside chips ("today", "this month", "14 days ago"), and the calendar's day labels for screen readers.

## Motion

Pass `motion` to tune it: `chip.spring`, `chip.exit`, `chip.scale`, `chip.blur`, `chip.press` (scale while held, `1` turns it off), `menu.in`, `menu.out` (ms), `menu.scale`. The defaults are in `defaultMotion`.

Changes made from the keyboard (Enter, Backspace, ⌘Z, arrow keys, menus opened with keys) happen at once, because they happen too often to animate. Set `chip.keyboard: true` to animate them too. Typing and the suggestion list never animate. With reduced motion, only short fades remain.

## Keyboard

| Keys | Where | What it does |
| --- | --- | --- |
| `F` or `/` | anywhere, unless you're typing in a field | Focus the input. Change the keys with `hotkeys` |
| ↑ ↓ | input | Move through the suggestions. ↓ opens them |
| Enter | input | Pick the highlighted suggestion, or add the typed filter |
| Tab | input | Complete the highlighted suggestion's text |
| Esc | input | Close the suggestions, then leave the input |
| Backspace or ← | empty input | Focus the last chip |
| ← → | chip | Previous or next chip. → on the last chip goes back to the input |
| Home, End | chip | First or last chip |
| Enter, Space or ↓ | chip part | Open that part's menu |
| Backspace or Delete | chip | Remove it, with Undo |
| Esc | chip | Back to the input |
| ↑ ↓, Enter | menu | Move and pick. Typing searches. Space ticks in lists without a search field |
| Esc | menu | Close it, and go back to the chip |
| ⌘Z or Ctrl+Z | while Undo shows, unless you're typing in another field | Undo the last removal, Clear or preset |

## Accessibility

- The input is a combobox. Suggestions are a listbox it controls, and the highlight moves with `aria-activedescendant`, so focus stays in the input. Hints are tied to it with `aria-describedby`.
- Each chip is a labelled group. Its parts are buttons with full names ("Stage is Negotiation, edit", "Remove filter Stage is Negotiation"). Only one chip is in the Tab order. Arrow keys move between them.
- Menus are listboxes with the current choice marked. Multi-choice menus say so.
- A polite live region announces filters added, removed (with the undo shortcut), restored and duplicated, and presets applied.
- Counts are read as words ("18 matches"). Presets are toggle buttons (`aria-pressed`).
- Focus is always visible, and lands somewhere sensible after every change.
- On touch screens, tap areas are at least 44px tall, and tapping ×, Clear or Undo doesn't open the on-screen keyboard.
- With reduced motion, only short fades remain.

Your part: announce the result count when the filters change (a polite live region next to the table, as the demo does), and keep every field's `label` clear on its own.

## Developing

```bash
pnpm install
pnpm dev             # the site at http://localhost:3000
pnpm typecheck
pnpm lint
pnpm test            # Vitest: the core, the bar, the registry, the site's code samples
pnpm test:tz         # the date tests in seven time zones
pnpm test:e2e        # Playwright: builds the site and serves it on port 3100 (or E2E_PORT)
pnpm registry:build  # registry.json to public/r, with the live URL
```

`pnpm build` runs `registry:build` before `next build`, so a deploy always ships fresh registry files. To try the install command against a local server, build somewhere else so `public/r` keeps the live URL: `REGISTRY_URL=http://localhost:4100/r REGISTRY_OUT=/tmp/r pnpm registry:build`.

```
registry/filter-bar/     the bar, as the CLI installs it
  core/                  plain TypeScript: filters, operators, parser, suggestions, counts, URL
  adapters/tanstack.ts   the TanStack adapter, the only file that imports a table library
  value-menus/           field, condition and value menus
registry.json            the two registry items
public/r/                built registry files
app/, demo/              the site
tests/, e2e/             Vitest and Playwright
PLAN.md                  the spec, build order and the "Later" list
```

### The demo site

One page (`app/page.tsx`) in the style of [alexandroff.design](https://alexandroff.design). The page is the docs, and the framed demo window is your app: only the window takes a theme.

- **Demo window** (`demo/demo-window.tsx`): Acmio's "Deals" with presets, the bar, and a Table view (shadcn's table on TanStack, `demo/deals-table.tsx`) or a Cards view (`applyFilters`, no table library, `demo/deals-cards.tsx`). Seeded data, so counts never change between reloads.
- **Customize** (`demo/configurator/`): changes the demo live and prints the code for it. Every choice, its CSS and its code come from `demo/config/`.
- **Saved choices:** mode, theme and settings live in `localStorage`, and boot scripts (`demo/theme.ts`) apply them before the page paints. The filters live in the URL, so any view is a link.
- **Code samples** on the page come from `demo/site/snippets.ts`, and a test checks them against the real exports and props.
- **Development only:** a DialKit panel for tuning motion and Agentation for leaving notes on the page (`demo/site/dev-tools.tsx`). Production builds load neither.

## License

MIT © 2026 Harry Alexandroff. See [LICENSE](LICENSE).

Made by [Harry Alexandroff](https://alexandroff.design).
