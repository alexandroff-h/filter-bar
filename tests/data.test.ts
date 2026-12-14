import { describe, expect, it } from "vitest";
import { buildDeals, OWNERS, SOURCES, STAGES } from "@/demo/data";

// A fixed "today" so the tests never depend on the real date.
const TODAY = new Date(2026, 11, 10); // 10 Dec 2026

function daysBetween(iso: string, from: Date) {
  const [y, m, d] = iso.split("-").map(Number);
  return Math.round((from.getTime() - new Date(y, m - 1, d).getTime()) / 86400000);
}

describe("demo data", () => {
  const deals = buildDeals(TODAY);

  it("is deterministic: same day, same rows", () => {
    expect(buildDeals(TODAY)).toEqual(deals);
  });

  it("has about 200 deals with unique ids", () => {
    expect(deals).toHaveLength(200);
    expect(new Set(deals.map((d) => d.id)).size).toBe(200);
  });

  it("never repeats a deal name", () => {
    expect(new Set(deals.map((d) => d.name)).size).toBe(deals.length);
  });

  it("keeps every field inside its allowed values", () => {
    const ownerIds: string[] = OWNERS.map((o) => o.id);
    for (const deal of deals) {
      expect(STAGES).toContain(deal.stage);
      expect(SOURCES).toContain(deal.source);
      expect(deal.value).toBeGreaterThanOrEqual(1000);
      expect(deal.value).toBeLessThanOrEqual(250000);
      expect(deal.owners.length).toBeGreaterThanOrEqual(1);
      for (const id of deal.owners) expect(ownerIds).toContain(id);
      expect(deal.closeDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(deal.lastActivity).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("skews low: the median is well under the midpoint", () => {
    const sorted = deals.map((d) => d.value).sort((a, b) => a - b);
    expect(sorted[100]).toBeLessThan(50000);
  });

  it("tells the stories the presets need", () => {
    const open = deals.filter((d) => d.stage !== "Won" && d.stage !== "Lost");
    const stalled = open.filter((d) => daysBetween(d.lastActivity, TODAY) > 14);
    const closingThisMonth = open.filter((d) => d.closeDate.startsWith("2026-12"));
    const bigInNegotiation = deals.filter(
      (d) => d.stage === "Negotiation" && d.value > 50000,
    );
    expect(stalled.length).toBeGreaterThanOrEqual(10);
    expect(closingThisMonth.length).toBeGreaterThanOrEqual(8);
    expect(bigInNegotiation.length).toBeGreaterThanOrEqual(3);
  });
});
