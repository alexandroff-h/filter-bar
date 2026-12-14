// What a view of the deals gets from DealsDemo: the table (./deals-table.tsx)
// and the cards (./deals-cards.tsx) take the same props, so the demo can
// swap one for the other while the bar stays as it is.

import type { ReactNode } from "react";
import type { Filter } from "@/registry/filter-bar";
import type { Deal } from "./data";

export type DealsViewProps = {
  /** Every deal. The view filters them itself (the table with TanStack, the cards with applyFilters). */
  deals: Deal[];
  filters: Filter[];
  /** "Today" for relative dates, the same one the bar uses. */
  now: Date;
  /** The empty state's actions. They go through the bar, so they're undoable and announced. */
  onRemoveLast: () => void;
  onClearAll: () => void;
  /**
   * Bar style "toolbar": the view sits in a card made by DealsDemo, with no
   * frame of its own, and the count moves into a footer that closes the card.
   * Otherwise the view has its own frame and the count sits above it.
   */
  workspace: boolean;
  /** The link to this view (the filters as a query string), on the count's line. */
  link: ReactNode;
};
