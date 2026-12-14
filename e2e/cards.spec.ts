import { expect, test, type Page } from "@playwright/test";
import { buildDeals } from "../demo/data";
import { dealFields } from "../demo/fields";
import { applyFilters, filtersFromSearch } from "../registry/filter-bar/core";

// The cards view: the same bar over a plain list (the core's applyFilters,
// no table library), and the table and cards trading places under the bar
// without touching it.

const deals = buildDeals();
const expectedCount = (search: string) => applyFilters(deals, filtersFromSearch(search, dealFields), dealFields, { now: new Date() }).length;

function watchConsole(page: Page) {
  const problems: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") problems.push(`${msg.type()}: ${msg.text()}`);
  });
  page.on("pageerror", (err) => problems.push(`pageerror: ${err.message}`));
  return problems;
}

async function fresh(page: Page, url = "/") {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("seeded")) return;
    localStorage.clear();
    localStorage.setItem("filter-bar-demo-mode", "light");
    sessionStorage.setItem("seeded", "1");
  });
  await page.goto(url);
  await expect(page.getByTestId("result-count")).toBeVisible();
}

const viewSwitch = (page: Page) => page.locator("[data-slot=demo-toolbar]").getByRole("group", { name: "View" });
const cards = (page: Page) => page.locator("[data-slot=deal-card]");
const count = (page: Page) => page.getByTestId("result-count");
const input = (page: Page) => page.getByRole("combobox", { name: "Filters" });
const chips = (page: Page) => page.locator("[data-slot=filter-bar-chip]");
const label = (n: number) => (n === 1 ? "1 deal" : `${n} deals`);

async function showCards(page: Page) {
  await viewSwitch(page).getByRole("radio", { name: "Cards" }).check({ force: true });
  await expect(page.locator("[data-slot=deals-cards]")).toBeVisible();
}

test("cards follow the bar: the first 24, then all of them, and back to 24 when the filters change", async ({ page }) => {
  const problems = watchConsole(page);
  await fresh(page);
  await showCards(page);
  await expect(page.locator("[data-slot=deals-table]")).toHaveCount(0);
  await expect(count(page)).toHaveText("200 deals");
  await expect(cards(page)).toHaveCount(24);

  // Show all: every deal, and focus on the first new card, where the button was.
  await page.getByRole("button", { name: "Show all 200 deals" }).click();
  await expect(cards(page)).toHaveCount(200);
  await expect(cards(page).nth(24)).toBeFocused();
  await expect(page.getByRole("button", { name: /^Show all/ })).toHaveCount(0);

  // Typing filters the cards, with the same count as the table would give.
  await input(page).click();
  await page.keyboard.type("stage is negotiation");
  await expect(page.getByRole("option", { name: /Stage is Negotiation/ })).toBeVisible();
  await page.keyboard.press("Enter");
  const negotiation = expectedCount("?stage=is:Negotiation");
  await expect(count(page)).toHaveText(label(negotiation));
  await expect(cards(page)).toHaveCount(Math.min(24, negotiation));
  for (const stage of await page.locator("[data-slot=deal-stage]").allInnerTexts()) expect(stage).toBe("Negotiation");

  expect(problems).toEqual([]);
});

test("nothing matches: the empty state's buttons go through the bar, so they can be undone", async ({ page }) => {
  const problems = watchConsole(page);
  await fresh(page, "/?stage=is:Won&value=gt:260000");
  await showCards(page);
  expect(expectedCount("?stage=is:Won&value=gt:260000")).toBe(0);

  const empty = page.getByTestId("empty-state");
  await expect(empty).toBeVisible();
  await expect(empty).toContainText("No deals match these filters");
  await expect(count(page)).toHaveText("0 deals");

  await empty.getByRole("button", { name: "Remove last filter" }).click();
  await expect(chips(page)).toHaveCount(1);
  await expect(count(page)).toHaveText(label(expectedCount("?stage=is:Won")));
  await expect(empty).toHaveCount(0);
  // Focus lands in the bar's input, and Undo brings the filter back.
  await expect(input(page)).toBeFocused();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(chips(page)).toHaveCount(2);
  await expect(page.getByTestId("empty-state")).toBeVisible();

  await page.getByTestId("empty-state").getByRole("button", { name: "Clear all" }).click();
  await expect(chips(page)).toHaveCount(0);
  await expect(count(page)).toHaveText("200 deals");

  expect(problems).toEqual([]);
});

test("switching between table and cards keeps the bar as it is, an open Undo included, and the view stays after a reload", async ({ page }) => {
  const problems = watchConsole(page);
  await fresh(page, "/?stage=is:Negotiation&value=gt:50000");
  const before = expectedCount("?stage=is:Negotiation&value=gt:50000");
  await expect(count(page)).toHaveText(label(before));

  // Remove a chip: Undo shows.
  await page.getByRole("button", { name: /^Remove filter Value/ }).click();
  await expect(chips(page)).toHaveCount(1);
  const undo = page.getByRole("button", { name: "Undo" });
  await expect(undo).toBeVisible();

  // Cards: the bar didn't move, the Undo offer is still there, and it still works.
  const bar = (await page.locator("[data-slot=filter-bar-bar]").boundingBox())!;
  await showCards(page);
  expect((await page.locator("[data-slot=filter-bar-bar]").boundingBox())!.y).toBe(bar.y);
  await expect(undo).toBeVisible();
  await undo.click();
  await expect(chips(page)).toHaveCount(2);
  await expect(count(page)).toHaveText(label(before));
  await expect(cards(page)).toHaveCount(Math.min(24, before));

  // The view is saved: a reload opens on the cards.
  await page.reload();
  await expect(page.locator("[data-slot=deals-cards]")).toBeVisible();
  await expect(viewSwitch(page).getByRole("radio", { name: "Cards" })).toBeChecked();

  // And back to the table.
  await viewSwitch(page).getByRole("radio", { name: "Table" }).check({ force: true });
  await expect(page.locator("[data-slot=deals-table]")).toBeVisible();
  await expect(chips(page)).toHaveCount(2);

  expect(problems).toEqual([]);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("the table stops at 24 rows too, so the docs stay a short scroll away", async ({ page }) => {
    const problems = watchConsole(page);
    await fresh(page);
    const rows = page.locator("[data-slot=deals-table] tbody tr");
    await expect(rows).toHaveCount(24);

    const showAll = page.getByRole("button", { name: "Show all 200 deals" });
    await showAll.scrollIntoViewIfNeeded();
    await showAll.tap();
    await expect(rows).toHaveCount(200);
    await expect(rows.nth(24)).toBeFocused();

    // New filters start over at the first 24.
    await page.locator("#demo").evaluate((el) => el.scrollIntoView({ block: "start" }));
    await page.getByRole("button", { name: /^Closing this month/ }).tap();
    const closing = Number((await count(page).innerText()).split(" ")[0]);
    await expect(rows).toHaveCount(Math.min(24, closing));

    expect(problems).toEqual([]);
  });

  test("cards stack one to a row, edge to edge in the window", async ({ page }) => {
    const problems = watchConsole(page);
    await fresh(page);
    await showCards(page);
    const [first, second] = [(await cards(page).nth(0).boundingBox())!, (await cards(page).nth(1).boundingBox())!];
    expect(second.y).toBeGreaterThan(first.y + first.height - 1);
    expect(Math.round(first.width)).toBe(Math.round(second.width));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    expect(problems).toEqual([]);
  });
});
