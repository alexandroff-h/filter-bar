import { describe, expect, it } from "vitest";
import { buildDeals } from "@/demo/data";
import { CARD_LIMIT, closeLabel, dealTitle, formatDay, formatShortDay, ownerNames, shownCount } from "@/demo/deal-card";

// A fixed "today" so the tests never depend on the real date.
const TODAY = new Date(2026, 11, 14, 15, 30); // 14 Dec 2026, mid-afternoon

describe("shownCount", () => {
  it("shows the first CARD_LIMIT until Show all", () => {
    expect(shownCount(200, false)).toBe(CARD_LIMIT);
    expect(shownCount(200, true)).toBe(200);
  });

  it("shows every card when there are fewer than the limit", () => {
    expect(shownCount(5, false)).toBe(5);
    expect(shownCount(0, false)).toBe(0);
    expect(shownCount(CARD_LIMIT, false)).toBe(CARD_LIMIT);
  });

  it("keeps the limit a full last row at 4, 3, 2 and 1 columns", () => {
    for (const columns of [1, 2, 3, 4]) expect(CARD_LIMIT % columns).toBe(0);
  });
});

describe("dealTitle", () => {
  it("drops the company the card already shows", () => {
    expect(dealTitle({ name: "Riverstone Group · Renewal", company: "Riverstone Group" })).toBe("Renewal");
  });

  it("keeps a name that doesn't start with its company", () => {
    expect(dealTitle({ name: "Q3 expansion", company: "Riverstone Group" })).toBe("Q3 expansion");
    expect(dealTitle({ name: "Riverstone Renewal", company: "Riverstone Group" })).toBe("Riverstone Renewal");
  });

  it("keeps the whole name when nothing follows the company", () => {
    expect(dealTitle({ name: "Riverstone Group · ", company: "Riverstone Group" })).toBe("Riverstone Group · ");
  });

  it("gives every demo deal a non-empty title", () => {
    for (const deal of buildDeals(TODAY)) expect(dealTitle(deal).trim()).not.toBe("");
  });
});

describe("ownerNames", () => {
  it("lists first names in order", () => {
    expect(ownerNames(["carla", "dmitri"])).toBe("Carla, Dmitri");
    expect(ownerNames(["anna"])).toBe("Anna");
  });

  it("skips unknown ids and handles none", () => {
    expect(ownerNames(["nobody", "ben"])).toBe("Ben");
    expect(ownerNames([])).toBe("");
  });
});

describe("dates", () => {
  it("formats the table's dates with the year", () => {
    expect(formatDay("2027-01-18")).toBe("Jan 18, 2027");
  });

  it("reads ISO dates as local calendar days, with no timezone shift", () => {
    // new Date("2026-12-01") is UTC midnight, the day before west of Greenwich.
    expect(formatDay("2026-12-01")).toBe("Dec 1, 2026");
    expect(formatShortDay("2026-12-01", TODAY)).toBe("Dec 1");
  });

  it("drops the year within half a year of today", () => {
    expect(formatShortDay("2026-12-14", TODAY)).toBe("Dec 14");
    expect(formatShortDay("2027-03-05", TODAY)).toBe("Mar 5");
    expect(formatShortDay("2026-07-01", TODAY)).toBe("Jul 1");
  });

  it("keeps the year further away, either side", () => {
    expect(formatShortDay("2027-08-01", TODAY)).toBe("Aug 1, 2027");
    expect(formatShortDay("2026-03-01", TODAY)).toBe("Mar 1, 2026");
  });

  it("says Closed for won and lost deals, Closes for open ones", () => {
    expect(closeLabel({ stage: "Won", closeDate: "2026-11-19" }, TODAY)).toBe("Closed Nov 19");
    expect(closeLabel({ stage: "Lost", closeDate: "2026-12-08" }, TODAY)).toBe("Closed Dec 8");
    expect(closeLabel({ stage: "Negotiation", closeDate: "2027-01-25" }, TODAY)).toBe("Closes Jan 25");
  });
});
