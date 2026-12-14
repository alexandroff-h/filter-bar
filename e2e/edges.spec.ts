import { expect, test, type Page } from "@playwright/test";

// The Phase 7 edge-case pass, on the narrowest phone the site supports (320px):
// the longest preset name the configurator allows, the empty state, and taps
// on the nav’s mark. Plus the "Works with anything" panels on a phone and a desktop.

function watchConsole(page: Page) {
  const problems: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") problems.push(`${msg.type()}: ${msg.text()}`);
  });
  page.on("pageerror", (err) => problems.push(`pageerror: ${err.message}`));
  return problems;
}

/** A clean start: light mode, Theme 1, nothing customised. */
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

const presets = (page: Page) => page.locator("[data-slot=deals] [data-slot=filter-bar-preset]");

test.describe("at 320 wide", () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });

  test("a preset with the longest name stays on one line and shortens with “…”", async ({ page }) => {
    const problems = watchConsole(page);
    await fresh(page);
    await page.locator("[data-slot=demo-toolbar]").getByRole("button", { name: "Customize" }).tap();
    const panel = page.getByRole("dialog", { name: "Customize" });
    await expect(panel).toBeVisible();
    const name = "Enterprise renewals closing before Q1 en";
    const field = panel.getByRole("textbox", { name: "Preset 2 name" });
    await field.fill(name);
    await expect(field).toHaveValue(name);
    // Enter keeps the name (Escape would undo it); then close the sheet.
    await page.keyboard.press("Enter");
    await panel.getByRole("button", { name: "Close" }).first().tap();
    await expect(panel).toHaveCount(0);

    const long = presets(page).filter({ hasText: name });
    await expect(long).toHaveCount(1);
    const shape = await long.evaluate((el) => {
      const label = el.firstElementChild as HTMLElement;
      const row = el.parentElement!.getBoundingClientRect();
      const first = el.parentElement!.firstElementChild!.getBoundingClientRect();
      const box = el.getBoundingClientRect();
      return { height: box.height, firstHeight: first.height, right: box.right, rowRight: row.right, shortened: label.scrollWidth > label.clientWidth };
    });
    expect(shape.height).toBe(shape.firstHeight);
    expect(shape.right).toBeLessThanOrEqual(shape.rowRight + 0.5);
    expect(shape.shortened).toBe(true);
    // Its count stays whole beside it.
    await expect(long.locator("[data-slot=filter-bar-preset-count]")).toBeVisible();

    expect(problems).toEqual([]);
  });

  test("the empty state's buttons both fit, one under the other, their touch areas apart", async ({ page }) => {
    const problems = watchConsole(page);
    await fresh(page, "/?name=contains:zzzz");
    const empty = page.getByTestId("empty-state");
    await expect(empty).toBeVisible();
    const remove = (await empty.getByRole("button", { name: "Remove last filter" }).boundingBox())!;
    const clear = (await empty.getByRole("button", { name: "Clear all" }).boundingBox())!;
    for (const box of [remove, clear]) {
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(320);
    }
    // 44px touch areas around each: the gap between the two is at least what they reach out.
    const reach = (box: { height: number }) => Math.max(0, (44 - box.height) / 2);
    expect(clear.y - (remove.y + remove.height)).toBeGreaterThanOrEqual(reach(remove) + reach(clear));

    await empty.getByRole("button", { name: "Clear all" }).tap();
    await expect(page.getByTestId("result-count")).toHaveText("200 deals");

    expect(problems).toEqual([]);
  });

  test("the nav's mark takes taps 44px wide", async ({ page }) => {
    const problems = watchConsole(page);
    await fresh(page);
    const mark = page.getByRole("link", { name: "Harry Alexandroff" }).first();
    const box = (await mark.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    const width = await mark.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const y = r.top + r.height / 2;
      let w = 0;
      for (let x = Math.floor(r.left) - 12; x <= Math.ceil(r.right) + 12; x++) if (el.contains(document.elementFromPoint(x, y))) w++;
      return w;
    });
    expect(width).toBeGreaterThanOrEqual(44);

    expect(problems).toEqual([]);
  });
});

/** The open "Works with anything" panel: its text column and code column, and the cell they share. */
async function worksWithPanel(page: Page) {
  return page.evaluate(() => {
    const panel = document.querySelector("#works-with [role=tabpanel]:not([aria-hidden=true])")!;
    const [text, code] = [...panel.children].map((el) => el.getBoundingClientRect());
    return { gap: Math.round(code.top - text.bottom), sideBySide: code.top < text.bottom, cell: Math.round(panel.parentElement!.getBoundingClientRect().height) };
  });
}

const WAYS = ["shadcn data table", "Any list", "Your server"];

test.describe("“Works with anything” on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("every tab's code sits right under its text, with no gap left by a taller tab", async ({ page }) => {
    const problems = watchConsole(page);
    await fresh(page);
    for (const way of WAYS) {
      await page.getByRole("tab", { name: new RegExp(way) }).tap();
      const { gap, sideBySide } = await worksWithPanel(page);
      expect(sideBySide).toBe(false);
      expect(gap, way).toBe(32);
    }
    expect(problems).toEqual([]);
  });
});

test.describe("“Works with anything” on a desktop", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("switching tabs keeps the section's height, so the page below never moves", async ({ page }) => {
    const problems = watchConsole(page);
    await fresh(page);
    const heights = new Set<number>();
    for (const way of WAYS) {
      await page.getByRole("tab", { name: new RegExp(way) }).click();
      const { sideBySide, cell } = await worksWithPanel(page);
      expect(sideBySide).toBe(true);
      heights.add(cell);
    }
    expect(heights.size).toBe(1);
    expect(problems).toEqual([]);
  });
});
