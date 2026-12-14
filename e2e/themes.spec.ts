import { expect, test, type Page } from "@playwright/test";

function watchConsole(page: Page) {
  const problems: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") problems.push(`${msg.type()}: ${msg.text()}`);
  });
  page.on("pageerror", (err) => problems.push(`pageerror: ${err.message}`));
  return problems;
}

const scope = (page: Page) => page.locator("#demo-theme");
const html = (page: Page) => page.locator("html");
const switcher = (page: Page) => page.getByRole("group", { name: "Theme" });
const modeSwitcher = (page: Page) => page.getByRole("group", { name: "Appearance" });
const pageBackground = (page: Page) => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
const windowBackground = (page: Page) => scope(page).evaluate((el) => getComputedStyle(el).backgroundColor);

// The site's own page colours: the mode is page-wide, the theme only dresses the demo window.
const PAGE = { light: "rgb(255, 255, 255)", dark: "rgb(8, 24, 41)" } as const;

/** The table's count shows every deal. (Theme 3's "All deals" tab also says "200 deals" to screen readers, so look at the count itself.) */
async function seesAllDeals(page: Page) {
  const count = page.getByTestId("result-count");
  await expect(count).toBeVisible();
  await expect(count).toHaveText("200 deals");
}

test("the theme switcher picks a theme and keeps it after a reload", async ({ page }) => {
  const problems = watchConsole(page);
  await page.goto("/");
  await seesAllDeals(page);

  const radios = switcher(page).getByRole("radio");
  await expect(radios).toHaveCount(3);
  await expect(switcher(page)).toHaveText(/Theme 1\s*Theme 2\s*Theme 3/);
  await expect(scope(page)).toHaveAttribute("data-theme", "theme-1");
  await expect(page.getByRole("radio", { name: "Theme 1" })).toBeChecked();

  await page.getByText("Theme 3", { exact: true }).click();
  await expect(scope(page)).toHaveAttribute("data-theme", "theme-3");
  // The window takes the theme's warm ground; the page around it stays the site's.
  await expect.poll(() => windowBackground(page)).toBe("rgb(245, 243, 238)");
  expect(await pageBackground(page)).toBe(PAGE.light);
  // data-theme lives on the window only.
  await expect(html(page)).not.toHaveAttribute("data-theme", /./);

  await page.reload();
  await seesAllDeals(page);
  await expect(scope(page)).toHaveAttribute("data-theme", "theme-3");
  await expect(page.getByRole("radio", { name: "Theme 3" })).toBeChecked();

  expect(problems).toEqual([]);
});

for (const [saved, expected] of [
  ["neutral", "theme-1"],
  ["alexandroff", "theme-2"],
  ["saas", "theme-3"],
  ["something-else", "theme-1"],
] as const) {
  test(`a theme saved as "${saved}" by an older version opens as ${expected}`, async ({ page }) => {
    const problems = watchConsole(page);
    await page.addInitScript((value) => {
      if (!sessionStorage.getItem("seeded")) {
        localStorage.setItem("filter-bar-demo-theme", value);
        sessionStorage.setItem("seeded", "1");
      }
    }, saved);
    await page.goto("/");
    await seesAllDeals(page);
    await expect(scope(page)).toHaveAttribute("data-theme", expected);
    await expect(page.getByRole("radio", { name: `Theme ${expected.slice(-1)}` })).toBeChecked();
    expect(problems).toEqual([]);
  });
}

for (const { saved, system, theme, mode, background: windowGround } of [
  { saved: { theme: "theme-2", mode: "dark" }, system: "light", theme: "theme-2", mode: "dark", background: "rgb(14, 31, 50)" },
  { saved: { theme: "theme-1", mode: null }, system: "dark", theme: "theme-1", mode: "dark", background: "rgb(18, 18, 18)" },
  { saved: { theme: "theme-2", mode: "light" }, system: "dark", theme: "theme-2", mode: "light", background: "rgb(238, 241, 244)" },
  { saved: { theme: "theme-3", mode: "dark" }, system: "light", theme: "theme-3", mode: "dark", background: "rgb(22, 21, 19)" },
  { saved: { theme: "theme-3", mode: null }, system: "light", theme: "theme-3", mode: "light", background: "rgb(245, 243, 238)" },
] as const) {
  test(`before React loads, ${theme} in ${mode} is already on the page and in the switchers (saved mode: ${saved.mode}, system: ${system})`, async ({ page }) => {
    // Only the inline boot scripts run: every JavaScript bundle is blocked, so React never loads.
    await page.route(/\/_next\/static\/.*\.js(\?|$)/, (route) => route.abort());
    await page.emulateMedia({ colorScheme: system });
    await page.addInitScript(({ theme, mode }) => {
      localStorage.setItem("filter-bar-demo-theme", theme);
      if (mode) localStorage.setItem("filter-bar-demo-mode", mode);
    }, saved);
    await page.goto("/");
    await page.waitForLoadState("load");
    // React never ran: the bar (rendered only in the browser) isn't there.
    await expect(page.locator("[data-slot=filter-bar]")).toHaveCount(0);
    await expect(scope(page)).toHaveAttribute("data-theme", theme);
    await expect(html(page)).toHaveAttribute("data-mode", mode);
    await expect(page.getByRole("radio", { name: `Theme ${theme.slice(-1)}` })).toBeChecked();
    await expect(page.getByRole("radio", { name: "Theme 1" })).toBeChecked({ checked: theme === "theme-1" });
    await expect(page.getByRole("radio", { name: mode === "dark" ? "Dark" : "Light" })).toBeChecked();
    await expect(page.getByRole("radio", { name: mode === "dark" ? "Light" : "Dark" })).not.toBeChecked();
    await expect(html(page)).toHaveCSS("color-scheme", mode);
    await expect(scope(page)).toHaveCSS("color-scheme", mode);
    expect(await windowBackground(page)).toBe(windowGround);
    expect(await pageBackground(page)).toBe(PAGE[mode]);
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe(PAGE[mode]);
    // Nothing was saved on the way: the system still decides when no mode is saved.
    expect(await page.evaluate(() => localStorage.getItem("filter-bar-demo-mode"))).toBe(saved.mode);
  });
}

test("the mode switcher picks dark and keeps it after a reload", async ({ page }) => {
  const problems = watchConsole(page);
  await page.goto("/");
  await seesAllDeals(page);

  // Two icon-only options, named for screen readers.
  await expect(modeSwitcher(page).getByRole("radio")).toHaveCount(2);
  await expect(page.getByRole("radio", { name: "Light" })).toBeChecked();
  await expect(html(page)).toHaveAttribute("data-mode", "light");
  await expect.poll(() => pageBackground(page)).toBe(PAGE.light);
  await expect.poll(() => windowBackground(page)).toBe("rgb(252, 252, 252)");

  await modeSwitcher(page).locator("label").nth(1).click();
  await expect(html(page)).toHaveAttribute("data-mode", "dark");
  await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();
  expect(await page.evaluate(() => localStorage.getItem("filter-bar-demo-mode"))).toBe("dark");
  // The whole page turns dark, native parts too: no white flash on overscroll.
  await expect(html(page)).toHaveCSS("color-scheme", "dark");
  await expect.poll(() => pageBackground(page)).toBe(PAGE.dark);
  await expect.poll(() => windowBackground(page)).toBe("rgb(18, 18, 18)");

  await page.reload();
  await seesAllDeals(page);
  await expect(html(page)).toHaveAttribute("data-mode", "dark");
  await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();

  // Each theme's dark ground is the window's; the page stays the site's.
  await page.getByText("Theme 2", { exact: true }).click();
  await expect(scope(page)).toHaveAttribute("data-theme", "theme-2");
  // Theme 2's ground is a step above the site's page, so the window still reads as an app on it.
  await expect.poll(() => windowBackground(page)).toBe("rgb(14, 31, 50)");
  expect(await pageBackground(page)).toBe(PAGE.dark);
  await modeSwitcher(page).locator("label").first().click();
  await expect(html(page)).toHaveAttribute("data-mode", "light");
  await expect.poll(() => windowBackground(page)).toBe("rgb(238, 241, 244)");
  expect(await pageBackground(page)).toBe(PAGE.light);

  expect(problems).toEqual([]);
});

test("the mode and theme switchers work from the keyboard", async ({ page }) => {
  const problems = watchConsole(page);
  await page.goto("/");
  await seesAllDeals(page);

  // The arrow keys move and pick; the focus ring shows on the segment.
  await page.getByRole("radio", { name: "Light" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Dark" })).toBeFocused();
  await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();
  await expect(html(page)).toHaveAttribute("data-mode", "dark");
  await expect(modeSwitcher(page).locator("label").nth(1)).toHaveCSS("box-shadow", /0px 0px 0px 2px/);
  await expect(modeSwitcher(page).locator("label").first()).toHaveCSS("box-shadow", "none");

  // Each switcher is one Tab stop: Tab leaves the group.
  await page.keyboard.press("Tab");
  await expect(modeSwitcher(page).locator("input:focus")).toHaveCount(0);

  await page.getByRole("radio", { name: "Theme 1" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Theme 2" })).toBeFocused();
  await expect(scope(page)).toHaveAttribute("data-theme", "theme-2");
  await expect(switcher(page).locator("label").nth(1)).toHaveCSS("box-shadow", /0px 0px 0px 2px/);

  expect(problems).toEqual([]);
});

for (const scheme of ["dark", "light"] as const) {
  test.describe(`with nothing saved and the system ${scheme}`, () => {
    test.use({ colorScheme: scheme });

    test(`the page opens ${scheme}`, async ({ page }) => {
      const problems = watchConsole(page);
      await page.goto("/", { waitUntil: "domcontentloaded" });
      // Set before the first paint, by the boot script.
      await expect(html(page)).toHaveAttribute("data-mode", scheme);
      await seesAllDeals(page);
      await expect(page.getByRole("radio", { name: scheme === "dark" ? "Dark" : "Light" })).toBeChecked();
      await expect.poll(() => pageBackground(page)).toBe(PAGE[scheme]);
      await expect.poll(() => windowBackground(page)).toBe(scheme === "dark" ? "rgb(18, 18, 18)" : "rgb(252, 252, 252)");
      expect(await page.evaluate(() => localStorage.getItem("filter-bar-demo-mode"))).toBeNull();
      expect(problems).toEqual([]);
    });
  });
}

test("with nothing saved, the page follows the system as it flips; once picked, the pick wins", async ({ page }) => {
  const problems = watchConsole(page);
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await seesAllDeals(page);
  await expect(html(page)).toHaveAttribute("data-mode", "light");

  await page.emulateMedia({ colorScheme: "dark" });
  await expect(html(page)).toHaveAttribute("data-mode", "dark");
  await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();
  await expect.poll(() => pageBackground(page)).toBe(PAGE.dark);

  await page.emulateMedia({ colorScheme: "light" });
  await expect(html(page)).toHaveAttribute("data-mode", "light");
  await expect(page.getByRole("radio", { name: "Light" })).toBeChecked();

  // Picking Light while the system is light saves it, so a later flip to dark doesn't move the page.
  await modeSwitcher(page).locator("label").first().click();
  expect(await page.evaluate(() => localStorage.getItem("filter-bar-demo-mode"))).toBe("light");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.waitForTimeout(100);
  await expect(html(page)).toHaveAttribute("data-mode", "light");
  await page.reload();
  await seesAllDeals(page);
  await expect(html(page)).toHaveAttribute("data-mode", "light");

  expect(problems).toEqual([]);
});

test("Theme 3 reshapes the bar into a workspace view; Theme 1 gets its defaults back", async ({ page }) => {
  const problems = watchConsole(page);
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("seeded")) {
      localStorage.setItem("filter-bar-demo-theme", "theme-3");
      localStorage.setItem("filter-bar-demo-mode", "light");
      sessionStorage.setItem("seeded", "1");
    }
  });
  await page.goto("/");
  await seesAllDeals(page);
  const chips = page.locator("[data-slot=filter-bar-chip]");
  const count = page.getByTestId("result-count");

  // The bar, the table and the count's footer are one card.
  const card = page.locator("[data-slot=deals][data-layout=workspace]");
  await expect(card.locator("[data-slot=filter-bar]")).toBeVisible();
  await expect(card.locator("[data-slot=deals-footer]").getByTestId("result-count")).toBeVisible();

  // The presets are view tabs. "All deals" is the open one while nothing is filtered.
  const views = page.getByRole("group", { name: "Views" });
  const all = views.getByRole("button", { name: /^All deals/ });
  const stalled = views.getByRole("button", { name: /^Stalled/ });
  await expect(all).toHaveAttribute("aria-pressed", "true");
  await all.click();
  await seesAllDeals(page);

  await stalled.click();
  await expect(stalled).toHaveAttribute("aria-pressed", "true");
  await expect(all).toHaveAttribute("aria-pressed", "false");
  await expect(chips).toHaveCount(2);
  await expect(page).toHaveURL(/activity=older_than(%3A|:)14/);
  const stalledCount = (await count.textContent())!;

  // Pressing the open tab again, by mouse or keyboard, keeps the view.
  await stalled.click();
  await expect(stalled).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Enter");
  await expect(stalled).toHaveAttribute("aria-pressed", "true");
  await expect(chips).toHaveCount(2);
  await expect(count).toHaveText(stalledCount);

  // Conditions read as plain words.
  await expect(page.getByRole("button", { name: "Last activity more than 14 days ago, edit" })).toBeVisible();

  // "All deals" goes back to everything, and can be undone.
  await all.click();
  await seesAllDeals(page);
  await expect(chips).toHaveCount(0);
  await page.getByRole("button", { name: /^Undo/ }).click();
  await expect(stalled).toHaveAttribute("aria-pressed", "true");
  await expect(count).toHaveText(stalledCount);

  // Suggestions open over the table, whole: the card doesn't clip them. (The demo at the top of
  // the screen, as from the nav's "Demo" link, so the whole list is on screen to check.)
  await page.locator("#demo").evaluate((el) => el.scrollIntoView({ block: "start" }));
  const input = page.getByRole("combobox", { name: "Filters" });
  await input.fill("neg");
  const list = page.locator("[data-slot=filter-bar-suggestions]");
  await expect(page.getByRole("option", { name: /^Stage is Negotiation/ })).toBeVisible();
  const toolbar = (await page.locator("[data-slot=filter-bar-bar]").boundingBox())!;
  const popup = (await list.boundingBox())!;
  expect(popup.y).toBeGreaterThanOrEqual(toolbar.y + toolbar.height);
  // They drop from the toolbar's inner edge, under the filter icon, not from the input after the chips.
  const icon = (await page.locator("[data-slot=filter-bar-add]").boundingBox())!;
  expect(Math.abs(popup.x - icon.x)).toBeLessThanOrEqual(1);
  expect(
    await list.evaluate((el) => {
      const box = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(box.left + box.width / 2, box.bottom - 6));
    }),
  ).toBe(true);
  await page.keyboard.press("Escape");
  await expect(list).toHaveCount(0);

  // Back to Theme 1: none of Theme 3's props or layout carry over.
  await page.getByText("Theme 1", { exact: true }).click();
  await expect(scope(page)).toHaveAttribute("data-theme", "theme-1");
  await expect(page.locator("[data-slot=deals][data-layout=workspace]")).toHaveCount(0);
  await expect(page.locator("[data-slot=deals][data-layout=stack]")).toHaveCount(1);
  await expect(page.getByRole("group", { name: "Presets" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^All deals/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Last activity is more than 14 days ago, edit$/ })).toBeVisible();
  await expect(page.locator("[data-slot=filter-bar-chip-divider]").first()).toBeVisible();
  // Pressing the pressed preset clears it again, as the bar does by default.
  await page.getByRole("button", { name: /^Clear$/ }).click();
  await expect(chips).toHaveCount(0);
  await page.getByRole("button", { name: /^Stalled/ }).click();
  await expect(chips).toHaveCount(2);
  await page.getByRole("button", { name: /^Stalled/ }).click();
  await expect(chips).toHaveCount(0);

  expect(problems).toEqual([]);
});

/** Opens the demo in Theme 3, light. */
async function openWorkspace(page: Page, url = "/") {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("seeded")) {
      localStorage.setItem("filter-bar-demo-theme", "theme-3");
      localStorage.setItem("filter-bar-demo-mode", "light");
      sessionStorage.setItem("seeded", "1");
    }
  });
  await page.goto(url);
  await expect(page.getByTestId("result-count")).toBeVisible();
}

const tab = (page: Page, name: string) => page.getByRole("group", { name: "Views" }).getByRole("button", { name: new RegExp(`^${name}`) });
const pressedTabs = (page: Page) => page.getByRole("group", { name: "Views" }).locator('[aria-pressed="true"]');

test("Theme 3: filters that match no view open a Custom tab, last in the row, until a view matches again", async ({ page }) => {
  const problems = watchConsole(page);
  // A shared link with filters no view has.
  await openWorkspace(page, "/?value=between:10000..20000&stage=is_not:Won");
  const count = page.getByTestId("result-count");
  const custom = tab(page, "Custom");
  const stalled = tab(page, "Stalled");
  const big = tab(page, "Big in negotiation");
  const chips = page.locator("[data-slot=filter-bar-chip]");

  // One tab is open, and it's the last one, with the table's count.
  await expect(pressedTabs(page)).toHaveCount(1);
  await expect(custom).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("group", { name: "Views" }).locator("[data-slot=filter-bar-preset]").last()).toHaveText(/^Custom/);
  const n = (await count.textContent())!.split(" ")[0];
  await expect(custom).toHaveAccessibleName(new RegExp(`^Custom\\s*, ${n} deals$`));
  // The link as opened stays as it is.
  await expect(page).toHaveURL(/\?value=between(%3A|:)10000\.\.20000&stage=is_not(%3A|:)Won$/);
  const bigAt = (await big.boundingBox())!.x;

  // Pressing it does nothing: it's already the open view.
  await custom.click();
  await expect(custom).toHaveAttribute("aria-pressed", "true");
  await expect(chips).toHaveCount(2);

  // A real view replaces it; the other tabs don't move.
  await stalled.click();
  await expect(stalled).toHaveAttribute("aria-pressed", "true");
  await expect(custom).toHaveCount(0);
  await expect(page).toHaveURL(/activity=older_than(%3A|:)14/);
  expect((await big.boundingBox())!.x).toBe(bigAt);

  // Undo brings the custom view back, with its filters and link.
  await page.getByRole("button", { name: /^Undo/ }).click();
  await expect(custom).toHaveAttribute("aria-pressed", "true");
  await expect(count).toHaveText(`${n} deals`);
  await expect(page).toHaveURL(/\?value=between(%3A|:)10000\.\.20000&stage=is_not(%3A|:)Won$/);

  // Changing a view (one chip fewer) makes it custom too.
  await stalled.click();
  await expect(chips).toHaveCount(2);
  await page.getByRole("button", { name: "Remove filter Last activity more than 14 days ago" }).click();
  await expect(custom).toHaveAttribute("aria-pressed", "true");
  await expect(stalled).toHaveAttribute("aria-pressed", "false");
  await expect(pressedTabs(page)).toHaveCount(1);

  // ⌘Z while the custom tab has focus: the tab goes, and focus moves to the view that's open again.
  await custom.focus();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(custom).toHaveCount(0);
  await expect(stalled).toHaveAttribute("aria-pressed", "true");
  await expect(stalled).toBeFocused();

  // Clearing everything opens "All deals", not a custom view.
  await page.getByRole("button", { name: /^Clear$/ }).click();
  await expect(tab(page, "All deals")).toHaveAttribute("aria-pressed", "true");
  await expect(custom).toHaveCount(0);

  expect(problems).toEqual([]);
});

test("switching theme keeps the bar as it is: an open Undo offer, its focus, and the table's sorting", async ({ page }) => {
  const problems = watchConsole(page);
  await page.goto("/?value=between:10000..20000&stage=is_not:Won");
  const chips = page.locator("[data-slot=filter-bar-chip]");
  await expect(chips).toHaveCount(2);
  // Tag the bar and the table, to tell whether they're the same elements afterwards.
  await page.evaluate(() => {
    for (const slot of ["filter-bar", "deals-table"]) document.querySelector(`[data-slot=${slot}]`)!.setAttribute("data-e2e-tag", "kept");
  });
  await page.getByRole("columnheader", { name: /Value/ }).getByRole("button").click();
  await expect(page.getByRole("columnheader", { name: /Value/ })).not.toHaveAttribute("aria-sort", "none");
  const sorted = await page.getByRole("columnheader", { name: /Value/ }).getAttribute("aria-sort");

  await page.getByRole("button", { name: /^Remove filter Stage/ }).click();
  await expect(chips).toHaveCount(1);
  const undo = page.getByRole("button", { name: /^Undo/ });
  await expect(undo).toBeVisible();

  // To Theme 3 by keyboard: focus stays on the switcher, and nothing in the bar resets.
  await page.getByRole("radio", { name: "Theme 1" }).focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(scope(page)).toHaveAttribute("data-theme", "theme-3");
  await expect(page.getByRole("radio", { name: "Theme 3" })).toBeFocused();
  await expect(page.locator('[data-slot=filter-bar][data-e2e-tag="kept"]')).toHaveCount(1);
  await expect(page.locator('[data-slot=deals-table][data-e2e-tag="kept"]')).toHaveCount(1);
  await expect(page.getByRole("columnheader", { name: /Value/ })).toHaveAttribute("aria-sort", sorted!);
  await expect(undo).toBeVisible();

  // The offer still works after the switch.
  await undo.click();
  await expect(chips).toHaveCount(2);
  await expect(tab(page, "Custom")).toHaveAttribute("aria-pressed", "true");

  // And back to Theme 1: still the same bar.
  await page.getByText("Theme 1", { exact: true }).click();
  await expect(scope(page)).toHaveAttribute("data-theme", "theme-1");
  await expect(page.locator('[data-slot=filter-bar][data-e2e-tag="kept"]')).toHaveCount(1);
  // (The site's "Customize" button is outside the bar: look for the tab only.)
  await expect(page.locator("[data-slot=filter-bar-preset]", { hasText: /^Custom/ })).toHaveCount(0);

  expect(problems).toEqual([]);
});

test.describe("Theme 3 on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("the open tab scrolls into view, and suggestions take over the card below the toolbar", async ({ page }) => {
    const problems = watchConsole(page);
    await openWorkspace(page, "/?value=between:10000..20000&stage=is_not:Won");
    const row = page.locator("[data-slot=filter-bar-presets]");
    const custom = tab(page, "Custom");

    // The custom view is last in a row wider than the phone: it's scrolled to, whole.
    await expect(custom).toHaveAttribute("aria-pressed", "true");
    const inView = async () => {
      const [r, t] = [(await row.boundingBox())!, (await custom.boundingBox())!];
      return t.x >= r.x && t.x + t.width <= r.x + r.width;
    };
    await expect.poll(inView).toBe(true);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);

    // The filter icon lines up with the chips and the table's first column.
    const icon = page.locator("[data-slot=filter-bar-add] svg");
    const chip = page.locator("[data-slot=filter-bar-chip]").first();
    const iconX = (await icon.boundingBox())!.x;
    expect(Math.abs(iconX - (await chip.boundingBox())!.x)).toBeLessThanOrEqual(1.5);

    // Typing: the list spans the card under the toolbar, and the table steps out of sight, so its edge cuts no row.
    const table = page.locator("[data-slot=deals-table]");
    await page.getByRole("combobox", { name: "Filters" }).tap();
    await page.keyboard.type("stage");
    const list = page.locator("[data-slot=filter-bar-suggestions]");
    await expect(page.getByRole("option", { name: /^Stage/ }).first()).toBeVisible();
    const [card, toolbar, popup] = [
      (await page.locator("[data-slot=deals]").boundingBox())!,
      (await page.locator("[data-slot=filter-bar-bar]").boundingBox())!,
      (await list.boundingBox())!,
    ];
    expect(popup.x).toBe(card.x);
    expect(popup.width).toBe(card.width);
    expect(Math.abs(popup.y - (toolbar.y + toolbar.height))).toBeLessThanOrEqual(0.5);
    await expect(table).toBeHidden();
    await expect(page.getByTestId("result-count")).toBeVisible();

    // Done typing: the table is back.
    await page.keyboard.press("Escape");
    await expect(list).toHaveCount(0);
    await expect(table).toBeVisible();

    expect(problems).toEqual([]);
  });
});
