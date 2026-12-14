// What a deal card says, as plain functions: the cards view (./deals-cards.tsx)
// renders them, the table borrows the date and owner formats, and the tests
// check them without a browser.

import { OWNERS, type Deal } from "./data";

/** Cards shown before "Show all": a full last row at 4, 3, 2 or 1 columns. */
export const CARD_LIMIT = 24;

/** How many cards to show: the first CARD_LIMIT until "Show all" is pressed. */
export function shownCount(total: number, expanded: boolean): number {
  return expanded ? total : Math.min(total, CARD_LIMIT);
}

/**
 * The card's title. Deal names repeat their company ("Riverstone Group ·
 * Renewal") and the card already shows the company under it, so the title
 * is the rest. A name that doesn't start with its company stays whole.
 */
export function dealTitle(deal: Pick<Deal, "name" | "company">): string {
  const prefix = `${deal.company} · `;
  const rest = deal.name.startsWith(prefix) ? deal.name.slice(prefix.length).trim() : "";
  return rest || deal.name;
}

const ownerById = new Map<string, (typeof OWNERS)[number]>(OWNERS.map((owner) => [owner.id, owner]));

/** Owners by first name, in order: "Carla, Dmitri". Unknown ids are skipped. */
export function ownerNames(ids: readonly string[]): string {
  return ids
    .map((id) => ownerById.get(id)?.name.split(" ")[0])
    .filter(Boolean)
    .join(", ");
}

/** ISO date (YYYY-MM-DD) as a local calendar date, with no timezone shift. */
function localDay(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

const withYear = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });
const withoutYear = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });

/** "Jan 18, 2027": the table's dates. */
export function formatDay(iso: string): string {
  return withYear.format(localDay(iso));
}

/** Half a year either side of today, where "Mar 5" can't be mistaken for another year's. */
const NEAR_DAYS = 183;

/** "Mar 5" within half a year of `now`, "Jan 18, 2027" further away. */
export function formatShortDay(iso: string, now: Date): string {
  const day = localDay(iso);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.abs(Math.round((day.getTime() - today.getTime()) / 86_400_000));
  return (days <= NEAR_DAYS ? withoutYear : withYear).format(day);
}

/** The card's date line: won and lost deals closed on it, open ones are due to close on it. */
export function closeLabel(deal: Pick<Deal, "stage" | "closeDate">, now: Date): string {
  const closed = deal.stage === "Won" || deal.stage === "Lost";
  return `${closed ? "Closed" : "Closes"} ${formatShortDay(deal.closeDate, now)}`;
}
