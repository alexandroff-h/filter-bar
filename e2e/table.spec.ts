import { expect, test } from "@playwright/test";
import { buildDeals } from "../demo/data";

const usd = (n: number) => `$${n.toLocaleString("en-US")}`;

test("demo table renders and sorts by value, with a clean console", async ({
  page,
}) => {
  const problems: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") {
      problems.push(`${msg.type()}: ${msg.text()}`);
    }
  });
  page.on("pageerror", (err) => problems.push(`pageerror: ${err.message}`));

  await page.goto("/");
  // It's shadcn's Table (components/ui/table.tsx), driven by TanStack Table.
  await expect(page.locator("[data-slot=table-container] > table[data-slot=table]")).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Deal name" })).toBeVisible();
  await expect(page.getByText("200 deals")).toBeVisible();

  const values = buildDeals().map((d) => d.value);
  const valueHeader = page.getByRole("columnheader", { name: "Value" });
  await expect(valueHeader).toHaveAttribute("data-column", "value");
  const firstValue = page.locator("tbody tr").first().locator("td").nth(4);
  await expect(firstValue).toHaveAttribute("data-column", "value");

  // Numbers sort largest first on the first click, then flip.
  await valueHeader.getByRole("button").click();
  await expect(valueHeader).toHaveAttribute("aria-sort", "descending");
  await expect(firstValue).toHaveText(usd(Math.max(...values)));

  await valueHeader.getByRole("button").click();
  await expect(valueHeader).toHaveAttribute("aria-sort", "ascending");
  await expect(firstValue).toHaveText(usd(Math.min(...values)));

  expect(problems).toEqual([]);
});

test("columns stay where they are when the filters change", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("200 deals")).toBeVisible();
  const lefts = () =>
    page.locator("thead th").evaluateAll((cells) => cells.map((cell) => Math.round(cell.getBoundingClientRect().left)));
  const atRest = await lefts();

  await page.getByRole("button", { name: /^Closing this month/ }).click();
  await expect(page.getByText("200 deals")).toBeHidden();
  expect(await lefts()).toEqual(atRest);

  // The empty state keeps the header too.
  await page.goto("/?stage=is:Won&value=gt:249000");
  await expect(page.getByTestId("empty-state")).toBeVisible();
  expect(await lefts()).toEqual(atRest);

  // At the common desktop widths, the table fits its card: shadcn's container doesn't scroll.
  const box = page.locator("[data-slot=deals-table] > [data-slot=table-container]");
  expect(await box.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
});
