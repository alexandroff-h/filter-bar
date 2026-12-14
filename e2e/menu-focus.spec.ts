import { expect, test, type Locator, type Page } from "@playwright/test";

// A menu fades out for a moment after it closes, and Base UI sends focus back
// to its chip only once it's gone. A click in the input during that moment
// must win: the typing goes to the input, not to the chip (where Space would
// reopen the menu and letters with Enter would pick "Today").

function watchConsole(page: Page) {
  const problems: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") problems.push(`${msg.type()}: ${msg.text()}`);
  });
  page.on("pageerror", (err) => problems.push(`pageerror: ${err.message}`));
  return problems;
}

const input = (page: Page) => page.getByRole("combobox", { name: "Filters" });
const menu = (page: Page) => page.locator("[data-slot=filter-bar-menu]");
const search = (page: Page) => new URL(page.url()).search;

/** Clicks the bar's input at once, without waiting for the closing menu, then types. */
async function clickInputAndType(page: Page, text: string) {
  const box = await input(page).boundingBox();
  if (!box) throw new Error("The input isn't on screen");
  await page.mouse.click(box.x + 20, box.y + box.height / 2);
  await page.keyboard.type(text, { delay: 20 });
}

/** The menu has finished closing, and focus and the typing stayed in the input. */
async function expectTypingKept(page: Page, text: string) {
  await expect(menu(page)).toHaveCount(0);
  // Focus would come back a frame after the menu goes: give it the chance.
  await page.waitForTimeout(300);
  await expect(input(page)).toBeFocused();
  await expect(input(page)).toHaveValue(text);
}

async function openMenu(page: Page, trigger: Locator) {
  await trigger.click();
  await expect(menu(page)).toBeVisible();
  // Let the opening finish, so the click below lands while it closes.
  await page.waitForTimeout(250);
}

test("picking a day, then clicking the input at once, keeps the typing", async ({ page }) => {
  const problems = watchConsole(page);
  await page.goto("/?close=this_month");
  await openMenu(page, page.getByRole("button", { name: "Close date is this month, edit" }));
  await page.locator("[data-slot=filter-bar-menu] [data-slot=calendar] button", { hasText: /^15$/ }).first().click();
  await clickInputAndType(page, "deal");

  await expectTypingKept(page, "deal");
  await expect.poll(() => search(page)).toMatch(/^\?close=is:\d{4}-\d{2}-15$/);
  expect(problems).toEqual([]);
});

test("picking a condition, then clicking the input at once, keeps the typing", async ({ page }) => {
  const problems = watchConsole(page);
  await page.goto("/?stage=is:Negotiation");
  await openMenu(page, page.getByRole("button", { name: "Stage is Negotiation, change condition" }));
  await menu(page).getByRole("option", { name: /^is not/ }).click();
  await clickInputAndType(page, "deal");

  await expectTypingKept(page, "deal");
  await expect.poll(() => search(page)).toBe("?stage=is_not:Negotiation");
  expect(problems).toEqual([]);
});

for (const [name, trigger] of [
  ["field", (page: Page) => page.getByRole("button", { name: "Stage is Negotiation, change field" })],
  ["condition", (page: Page) => page.getByRole("button", { name: "Stage is Negotiation, change condition" })],
  ["value", (page: Page) => page.getByRole("button", { name: "Stage is Negotiation, edit" })],
  ["add filter", (page: Page) => page.getByRole("button", { name: "Add filter" })],
] as const) {
  test(`clicking the input while the ${name} menu is open keeps the typing`, async ({ page }) => {
    const problems = watchConsole(page);
    await page.goto("/?stage=is:Negotiation");
    await openMenu(page, trigger(page));
    // The click outside closes the menu, which then fades out.
    await clickInputAndType(page, "deal");

    await expectTypingKept(page, "deal");
    await expect.poll(() => search(page)).toBe("?stage=is:Negotiation");
    expect(problems).toEqual([]);
  });
}

test("closing a menu from the keyboard still puts focus back on its chip", async ({ page }) => {
  await page.goto("/?close=this_month");
  const value = page.getByRole("button", { name: "Close date is this month, edit" });
  await value.focus();
  await page.keyboard.press("Enter");
  await expect(menu(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu(page)).toHaveCount(0);
  await expect(value).toBeFocused();
});
