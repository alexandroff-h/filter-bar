# Filter bar v1: build plan

Owner and art director: Harry. Builder: Claude Code. Target: published by 18 Dec 2026.

## Goal

A Linear-style filter bar for data tables, released free (MIT) as proof that Harry designs **and ships** production UI. Audience: SaaS and fintech founders and development studios. The signature is **type to filter with live counts**: every suggestion shows how many rows it would match.

## Stack

- Next.js (App Router), TypeScript strict, Tailwind CSS, shadcn/ui primitives (Calendar, Table), Base UI for menus
- TanStack Table v8 for the demo table and the adapter only
- `motion` for animation, `dialkit` for tuning
- Vitest for the core (model, operators, parser, counts, URL)
- Playwright for 3 to 5 keyboard flows
- Seeded fake data (fixed seed, so counts never change between reloads)
- pnpm

Scaffold into a temporary folder and move it in, so `CLAUDE.md`, `PLAN.md` and `references/` stay.

## Structure

```
registry/filter-bar/         the component as users install it
  core/                      no React, no table library
    types.ts                 Filter, FieldDef, Operator
    operators.ts             operators per type + match functions
    parse.ts                 text -> Filter | suggestions
    counts.ts                rows matched per candidate filter
    url.ts                   Filter[] <-> URL params
  filter-bar.tsx             the bar: chips + input
  chip.tsx, suggestions.tsx, value-menus/*.tsx
  adapters/tanstack.ts       Filter[] -> TanStack columnFilters / filterFns
app/                         demo site
references/                  Harry's art direction (read it before any UI phase)
```

Data shape, one array: `{ field: "value", op: "gt", value: 50000 }`.

## Spec

### Demo data: CRM deals table

About 200 deals for a made-up B2B CRM. Brand name: Acmio (Harry, 14 Dec 2026).

| Column | Type | Values |
|---|---|---|
| Deal name | text | |
| Company | text | |
| Stage | option | Lead, Qualified, Proposal, Negotiation, Won, Lost |
| Owner | option, multi | 6 to 8 people with avatars |
| Value | number, USD | 1,000 to 250,000, skewed low |
| Source | option | Inbound, Outbound, Referral, Partner, Event |
| Close date | date | |
| Last activity | date | |

Make the data tell stories: some stalled deals, a few big ones in Negotiation, a cluster closing this month.

Presets (one click each, they replace current filters):
- **Closing this month**: Stage is none of Won, Lost · Close date is this month
- **Stalled**: Stage is none of Won, Lost · Last activity more than 14 days ago
- **Big in negotiation**: Stage is Negotiation · Value > 50,000

### Operators per type

- Text: contains, does not contain, is, is empty
- Option: is, is not, is any of, is none of
- Number: =, >, <, between, is empty
- Date: is, before, after, between, in the last N days, more than N days ago, today, this week, this month

### Signature: type to filter with live counts

One input sits after the chips. Every suggestion shows `· N`, the rows it would match **together with the filters already applied**.

1. Typing a field name suggests fields: `sta` → Stage.
2. Typing a value suggests whole filters across all fields: `ann` → "Owner is Anna · 18", `neg` → "Stage is Negotiation · 23". This is the main demo moment. Rank exact prefix matches first, then by count.
3. After a field, suggest operators, then values, each with counts.
4. Full expressions parse: `value > 50k`, `stage is not lost`, `close this month`, `activity > 14d`.
5. Zero-match suggestions stay visible, dimmed, sorted last.
6. Enter commits a chip. Tab accepts the top suggestion. Unparseable text shows an inline hint and makes no chip.
7. The same counts show in value menus when a chip is edited with the mouse.

Grammar: `<field> <operator> <value>`. Operators accept words and symbols (is, is not, >, <, between, contains, before, after). Numbers accept `k` and `m`. Dates accept today, this week, this month, last N days, `Nd`. Fields match by prefix and simple aliases (`activity` → Last activity, `close` → Close date).

No free natural language. No AI.

### Chip

`[ Field | operator | value | × ]`. Each part opens its own menu, and editing one part keeps the others. Multi values collapse to "Anna, Ben +2".

### Keyboard

- `F` or `/` focuses the input (not while typing in another field)
- Up and Down move through suggestions, Enter commits, Tab accepts the top suggestion
- Backspace on an empty input selects the last chip, a second Backspace removes it
- Left and Right move between chips when one is selected, Enter edits it
- Esc closes a menu, then leaves the bar
- Cmd+Z / Ctrl+Z undoes the last removal

### States

- No filters: placeholder "Filter deals… try 'stage' or a name"
- Typing: suggestions with counts
- Parse error: inline hint, no chip
- Zero results in the table: empty state with "Remove last filter" and "Clear all"
- Overflow: past about 4 chips, the rest collapse into "+N more"
- Narrow screens: every chip shows whole, on as many lines as it needs (a value too long for the bar shortens with "…"; several options keep their count, "Anna Kovalenko +3"); the add button, input and Clear share one line below the chips, and that line glides with the chips when one comes or goes
- Touch: neighbouring chip lines split the gap between them, so a tap lands on the nearer chip; Clear and the add button keep clear of the chips' touch areas. A tap on ×, Clear or Undo doesn't open the on-screen keyboard, and a quick second tap on the same spot doesn't press the Undo that appeared there
- Removal: the chip exits with motion, undo stays for 5 seconds

### Accessibility

Combobox pattern for the input and suggestions (`aria-activedescendant`). Chips are buttons with full labels ("Stage is Negotiation, edit"). Table result count is announced politely when filters change. Visible focus everywhere. Respect `prefers-reduced-motion`.

## Phases

Rough days are Claude Code sessions, not calendar days. Harry's review time is about 30 to 60 minutes per checkpoint.

### Phase 0: Scaffold (day 1)
Next.js + Tailwind + shadcn + TanStack Table + motion + DialKit (`<DialRoot />` in the root layout). Seeded data. Plain demo table with sorting. Vitest and Playwright wired up.

### Phase 1: Core, no UI (day 1 to 2)
`types`, `operators`, `counts`, `url` with unit tests for every operator and edge case (empty values, timezones on dates, between with swapped bounds). TanStack adapter. URL sync on the demo page: the address bar updates live.

### Phase 2: Chips and menus with mouse (day 2 to 3)
`+ Filter` button → field list → operator → value menu, all with counts. Chips with editable parts. Clear all. Read `references/` first and follow it. If it's empty, default to quiet and dense: neutral grays, one accent, 13px UI text, 28px controls, Geist or Inter.

> **CHECKPOINT A: look and structure.** Harry reviews chips, menus and table against `references/`. Expect visual changes before continuing.

### Phase 3: Type to filter (day 3 to 5)
Step 1: suggestions (fields, then value-first whole filters) with counts and ranking. Step 2: the full-expression parser with tests for every grammar case.

**Cut line:** if the parser isn't solid by the end of day 5, ship step 1 only and move step 2 to "Later".

> **CHECKPOINT B: typing feel.** Harry types real queries. He decides: keep the parser or cut it.

### Phase 4: Keyboard, accessibility, states (day 5 to 6)
Full keyboard map, undo, overflow, empty and narrow states, screen-reader labels. Playwright: add by typing, edit a chip, remove and undo, keyboard-only preset flow.

### Phase 5: Motion (day 6)
Chip enter, exit and reflow (springs), suggestion list open and close, highlight movement, table row changes. Every value goes on a DialKit dial with a thoughtful range.

> **CHECKPOINT C: dial session.** Harry dials values and says which are final. Inline them and remove those dials.

### Phase 6: Demo page (day 6 to 7)
Hero line, the live table, preset buttons, visible URL state, install command, short "how it works" with the data shape, link to GitHub. Brand name from Harry. Works on mobile.

**Status (14 Dec 2026): built, waiting for Checkpoint D.** The page follows Harry's art direction (his site's style, the live demo as the hero): nav with light/dark, hero with the install command, the framed demo window (Theme 1/2/3, Table/Cards, Customize), "Works with anything", "Make it yours", Install with an AI prompt tab, Usage, Keyboard, footer. The configurator is a side panel on desktop (the page makes room for it from 1280px) and a bottom sheet on phones, with live code for the setup on screen. Checked at 1440, 1280, 1024, 768, 390 and 360 wide, light and dark, keyboard only and with reduced motion. Typecheck, lint, Vitest and Playwright pass with no console errors. The README's "The demo site" says where everything lives. Not done yet: the GitHub link (hidden until `SITE.github` is set) and the registry item the install command points to (Phase 7).

Update (14 Dec 2026): both are done. `SITE.github` points at github.com/alexandroff-h/filter-bar, and the install command's registry item is built (Phase 7).

> **CHECKPOINT D: final review.** Harry does a keyboard-only pass and a phone pass.

### Phase 7: Ship prep (day 7)
- shadcn registry: `registry.json`, build to `public/r/`, test the install command in a fresh Next.js app
- README: what it is, install, data shape, TanStack example, "any table" example, keyboard map, license
- MIT `LICENSE` with Harry's name
- Edge-case pass: long values, 10+ chips, invalid numbers and dates, 320px width, reduced motion
- Vercel preview deploy
- Registry packaging: ship two items. `filter-bar` (core and UI) and `filter-bar-tanstack` (the adapter, which depends on the first plus `@tanstack/react-table`), so projects without TanStack still typecheck. Give every file an explicit target that keeps the folder tree (`components/filter-bar/core/parse.ts`, …): there are two `index.ts` files and relative imports between folders. State "Tailwind v4 required" (`origin-(--transform-origin)`, `pointer-coarse:`).

**Status (14 Dec 2026): done, except the deploy from this repo.**
- Registry: `registry.json` has two items, `filter-bar` and `filter-bar-tanstack` (for TanStack Table v8), each file with a target under `components/filter-bar/`. `pnpm registry:build` builds `public/r` with the live URL, and `pnpm build` runs it first. Both items were installed in fresh Next.js 16.5 apps: typecheck, build and a browser run with no console errors.
- Cache Components: the bar only reads the clock when a date needs it, so a bar without date filters prerenders. One that starts with a date filter, or has presets with date filters, still needs `<Suspense>`. The install note and the README say so.
- README: rewritten for the public repo (install, usage, filter shape, fields, props, TanStack, any list, server and URL, presets, theming, wording, motion, keyboard, accessibility, developing, license). Every code sample was compiled against the real exports.
- LICENSE: MIT, Harry Alexandroff.
- Edge cases: `tests/core/edge-values.test.ts` and `e2e/edges.spec.ts`.
- Deploy: live at filters.alexandroff.design, deployed from this repo with the Vercel CLI (14 Dec; no Git auto-deploy).
- Link preview (15 Dec): the picture (`app/opengraph-image.tsx`) plus a 5.9 s looping video recorded from the real bar, `public/og/filter-bar.mp4` (`og:video`). After a visible change to the bar, record it again: `OG_CAPTURE=1 pnpm build && pnpm start --port 3160`, then `node scripts/og-video.mjs`.

> **STOP.** Harry makes the repo public and promotes to production. Do not do either. (14 Dec 2026: Harry gave the go for this launch; see the status above.)

## Done when

- [ ] Every item in Spec works, or is listed under "Later" by a Harry decision
- [ ] Typecheck, Vitest and Playwright pass. No console errors or warnings.
- [ ] Every action works keyboard-only
- [x] Registry install works in a fresh project
- [x] README and LICENSE are done
- [ ] Preview URL ready for Harry

## Out of scope (v1)

Saved views. AND/OR groups. Adapters other than TanStack (the README shows how to map to any table). Virtualization. Free natural language and AI. Any promise of maintenance.

## Later

(Add items here instead of building them.)

- `icons` prop to swap the bar's own icons (add, remove, chevrons, enter, check) for another icon set. Today they're lucide imports.
- Export a `dateRange(filter, ctx)` helper that turns relative date filters (today, this week, in the last N days, …) into inclusive ISO day ranges, for server-side queries that must match the bar's counts.
- Translatable relative-date words in chips ("today", "this month", "N days ago"): needs a `words` option in core `format.ts`. The menus already use `messages`.
- Calendar day labels for screen readers in the bar's locale (month and weekday names already follow `locale`).
- `setFilters` on the bar's imperative handle, as one undoable change with its own message.
- A dev-only warning when a field reads `undefined` for every row (usually a missing `accessor`).
- Chip dividers drawn without taking up width (a pseudo-element or shadow), so a theme can thin them to 0.5px in dark without making chips narrower.
- A way to anchor the suggestions list to the bar's start instead of under the input (a prop, or a data attribute to style). Theme 3 does it with `classNames.suggestions` and `!`, because the bar sets the list's `left` inline.
- Configurator between 768 and 1279px wide: the side panel lies over the right of the page (there's no room to push it aside), and everything it covers has its own control in the panel. A narrower panel or a bottom sheet on tablets could be tried.
- Theme 1's table headers are 11px uppercase mono (12px on phones), under the site's 15px phone floor. They're the theme's look, not the site's text; a bigger size for phones would be a theme change.
- Ship Theme 1's dark refinements (popup surface a step above the bar, a crisp focus ring instead of a soft halo, the selected, range and divider tones) as the bar's own dark defaults, keyed off shadcn's `.dark`. Then "Theme 1 is the bar as it ships" holds in dark with no extra CSS; today the Code tab prints them as a `.dark { … }` block.
- Theme 2's bar could look more unlike Theme 1's at rest (preset and chip treatment), still through CSS variables only. Today the theme caption under the toolbar says what each theme shows.
- A compact props table (name, type, default, one line) after Usage on the site, for developers who want the whole API without opening the code. The README has one (14 Dec 2026).
- TanStack Table v9 adapter (v9 is out; the adapter targets v8, and adding it to a v9 app would pull v8).
- When Harry says the remaining dials (Chip, Menus, Copy, Customize) are final, inline the values and drop the `useDialKit` hooks. DialKit's panel and styles already stay out of production, but its script (about 205 KB) still ships while the hooks remain.
