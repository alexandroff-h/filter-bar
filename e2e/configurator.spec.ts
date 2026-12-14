import { expect, test, type Page } from "@playwright/test";

// The configurator ("Customize"): a side panel on desktop that restyles the
// demo live, prints the code for the setup on screen, and keeps it after a
// reload. Desktop Chrome's 1280×720 viewport gets the side panel, and the
// page makes room for it.

function watchConsole(page: Page) {
  const problems: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") problems.push(`${msg.type()}: ${msg.text()}`);
  });
  page.on("pageerror", (err) => problems.push(`pageerror: ${err.message}`));
  return problems;
}

/** A clean start: light mode, Theme 1, nothing customised. Once per test, so reloads keep what the test saved. */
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

const panel = (page: Page) => page.getByRole("dialog", { name: "Customize" });
const toolbar = (page: Page) => page.locator("[data-slot=demo-toolbar]");
const toolbarButton = (page: Page) => toolbar(page).getByRole("button", { name: "Customize" });
const deals = (page: Page) => page.locator("[data-slot=deals]");
const chips = (page: Page) => deals(page).locator("[data-slot=filter-bar-chip]");
const presets = (page: Page) => deals(page).locator("[data-slot=filter-bar-preset]");
/** A radio in one of the panel's groups. They're visually hidden, so check them directly. */
const pick = (page: Page, group: string, name: string) =>
  panel(page).getByRole("group", { name: group, exact: true }).getByRole("radio", { name, exact: true }).check({ force: true });
const panelSwitch = (page: Page, name: string) => panel(page).getByRole("switch", { name, exact: true });
const scopeVar = (page: Page, name: string) => page.locator("#demo-theme").evaluate((el, name) => el.style.getPropertyValue(name), name);

/** Every code block in the Code tab, as one string. Leaves the panel on Options. */
async function code(page: Page) {
  await pick(page, "Show", "Code");
  const blocks = panel(page).locator("[data-slot=code-block]");
  await expect(blocks.first()).toBeVisible();
  const text = (await blocks.allInnerTexts()).join("\n");
  await pick(page, "Show", "Options");
  return text;
}

async function openFromToolbar(page: Page) {
  await toolbarButton(page).click();
  await expect(panel(page)).toBeVisible();
}

test("opens from the demo's toolbar and from “Make it yours”, and closes with ×, Escape or its button", async ({ page }) => {
  const problems = watchConsole(page);
  await fresh(page);

  // The toolbar's button: the panel opens with focus inside, and the button says so.
  await openFromToolbar(page);
  await expect(toolbarButton(page)).toHaveAttribute("aria-expanded", "true");
  expect(await panel(page).evaluate((el) => el.contains(document.activeElement))).toBe(true);
  // Non-modal: the demo stays usable while it's open.
  await deals(page).getByRole("button", { name: /^Stalled/ }).click();
  await expect(chips(page)).toHaveCount(2);
  await expect(panel(page)).toBeVisible();
  // On a wide screen the page makes room for the panel: the whole demo window is beside it, not under it.
  const panelBox = (await panel(page).boundingBox())!;
  const windowBox = (await page.locator("#demo-theme").boundingBox())!;
  expect(windowBox.x + windowBox.width).toBeLessThanOrEqual(panelBox.x);

  // ×: closed, and focus is back on the button that opened it.
  await panel(page).getByRole("button", { name: "Close" }).click();
  await expect(panel(page)).toBeHidden();
  await expect(toolbarButton(page)).toBeFocused();
  await expect(toolbarButton(page)).toHaveAttribute("aria-expanded", "false");

  // The band in “Make it yours” brings the demo into view as it opens the panel.
  const band = page.getByRole("button", { name: "Open the configurator" });
  await band.scrollIntoViewIfNeeded();
  await band.click();
  await expect(panel(page)).toBeVisible();
  await expect(page.locator("#demo-theme")).toBeInViewport();
  // Escape, with focus in the panel, closes it.
  await panel(page).focus();
  await page.keyboard.press("Escape");
  await expect(panel(page)).toBeHidden();
  await expect(band).toBeFocused();

  // The hero's Customize toggles it.
  await page.evaluate(() => window.scrollTo(0, 0));
  const hero = page.locator("section[aria-labelledby=hero-title]").getByRole("button", { name: "Customize" });
  await hero.click();
  await expect(panel(page)).toBeVisible();
  await expect(hero).toHaveAttribute("aria-expanded", "true");
  await hero.click();
  await expect(panel(page)).toBeHidden();

  expect(problems).toEqual([]);
});

test("Escape in the demo's own menus closes the menu, not the panel", async ({ page }) => {
  const problems = watchConsole(page);
  await fresh(page, "/?stage=is:Negotiation");
  await openFromToolbar(page);

  await page.getByRole("button", { name: "Stage is Negotiation, edit" }).click();
  await expect(page.getByRole("option", { name: /^Proposal/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("option", { name: /^Proposal/ })).toHaveCount(0);
  await expect(panel(page)).toBeVisible();

  expect(problems).toEqual([]);
});

test("the controls change the demo's bar and the code, and Reset brings the theme back", async ({ page }) => {
  const problems = watchConsole(page);
  await fresh(page, "/?value=gt:50000");
  await openFromToolbar(page);

  // Untouched Theme 1: the bar as it ships.
  expect(await code(page)).toContain("<FilterBar\n  fields={fields}\n  rows={rows}\n  presets={presets}\n/>");
  await expect(panel(page).getByText("Edited", { exact: true })).toHaveCount(0);

  // Accent: a CSS variable on the demo window, and in the code.
  await pick(page, "Accent", "Violet");
  expect(await scopeVar(page, "--filter-bar-accent")).not.toBe("");
  await expect(panel(page).getByText("Edited", { exact: true })).toBeVisible();

  // Chip shape: a class name on the chips.
  await pick(page, "Chip shape", "Pill");
  await expect(chips(page).first()).toHaveClass(/rounded-full/);

  // Wording: the chip reads in plain words.
  await expect(page.getByRole("button", { name: /^Value > \$50,000, edit$/ })).toBeVisible();
  await pick(page, "Wording", "Plain words");
  await expect(page.getByRole("button", { name: /^Value over \$50,000, edit$/ })).toBeVisible();

  // Presets off: no preset row.
  await panelSwitch(page, "Show presets").click();
  await expect(presets(page)).toHaveCount(0);

  const edited = await code(page);
  expect(edited).toContain("--filter-bar-accent:");
  expect(edited).toContain('chip: "rounded-full"');
  expect(edited).toContain("operatorLabels");
  expect(edited).not.toContain("presets={presets}");

  // Reset: Theme 1 as it ships, everywhere.
  await panel(page).getByRole("button", { name: "Reset" }).click();
  await expect(panel(page).getByText("Edited", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Value > \$50,000, edit$/ })).toBeVisible();
  await expect(presets(page)).toHaveCount(3);
  await expect(chips(page).first()).not.toHaveClass(/rounded-full/);
  expect(await scopeVar(page, "--filter-bar-accent")).toBe("");
  expect(await code(page)).toContain("<FilterBar\n  fields={fields}\n  rows={rows}\n  presets={presets}\n/>");

  expect(problems).toEqual([]);
});

test("Start from and the demo's theme switcher are one choice", async ({ page }) => {
  const problems = watchConsole(page);
  await fresh(page);
  await openFromToolbar(page);
  const scope = page.locator("#demo-theme");

  await pick(page, "Theme", "Theme 3");
  await expect(scope).toHaveAttribute("data-theme", "theme-3");
  await expect(toolbar(page).getByRole("radio", { name: "Theme 3" })).toBeChecked();
  await expect(deals(page)).toHaveAttribute("data-layout", "workspace");

  await toolbar(page).getByRole("radio", { name: "Theme 2" }).check({ force: true });
  await expect(scope).toHaveAttribute("data-theme", "theme-2");
  await expect(panel(page).getByRole("group", { name: "Theme", exact: true }).getByRole("radio", { name: "Theme 2" })).toBeChecked();

  // The view is the toolbar's Table/Cards too.
  await pick(page, "View", "Cards");
  await expect(toolbar(page).getByRole("radio", { name: "Cards" })).toBeChecked();
  await expect(page.locator("[data-slot=deals-cards]")).toBeVisible();

  expect(problems).toEqual([]);
});

test("a theme switch keeps the presets list, and offers the other edits back with Undo", async ({ page }) => {
  const problems = watchConsole(page);
  await fresh(page, "/?stage=is:Won");
  await openFromToolbar(page);
  await pick(page, "Accent", "Violet");
  await panel(page).getByRole("textbox", { name: "Preset 2 name" }).fill("Gone quiet");

  await toolbar(page).getByRole("radio", { name: "Theme 2" }).check({ force: true });
  await expect(page.locator("#demo-theme")).toHaveAttribute("data-theme", "theme-2");
  // The renamed preset stays; the accent was Theme 1's, so it goes, and Undo is offered.
  await expect(presets(page).filter({ hasText: "Gone quiet" })).toHaveCount(1);
  expect(await scopeVar(page, "--filter-bar-accent")).toBe("");
  await expect(toolbar(page).getByText("Your Theme 1 edits were cleared.")).toBeVisible();

  await toolbar(page).getByRole("button", { name: "Undo" }).click();
  await expect(page.locator("#demo-theme")).toHaveAttribute("data-theme", "theme-1");
  expect(await scopeVar(page, "--filter-bar-accent")).not.toBe("");
  await expect(toolbar(page).getByText("Your Theme 1 edits were cleared.")).toHaveCount(0);
  // Focus lands on the theme it went back to, not on the page.
  await expect(toolbar(page).getByRole("radio", { name: "Theme 1" })).toBeFocused();

  expect(problems).toEqual([]);
});

test("the first open on an empty bar presses a preset, so the chip settings have chips to change", async ({ page }) => {
  const problems = watchConsole(page);
  await fresh(page);
  await expect(chips(page)).toHaveCount(0);
  await openFromToolbar(page);
  await expect(deals(page).getByRole("button", { name: /^Big in negotiation/ })).toHaveAttribute("aria-pressed", "true");
  await expect(chips(page)).toHaveCount(2);
  await expect(panel(page).getByText("Pressed “Big in negotiation” in the demo, so the chip settings show")).toBeAttached();

  // Only once a visit: clear the bar, close and open again, and it stays empty.
  await page.getByRole("button", { name: "Clear" }).click();
  await panel(page).getByRole("button", { name: "Close" }).click();
  await openFromToolbar(page);
  await page.waitForTimeout(500);
  await expect(chips(page)).toHaveCount(0);

  expect(problems).toEqual([]);
});

test("presets editor: save the current filters, rename, delete, and it all stays after a reload", async ({ page }) => {
  const problems = watchConsole(page);
  await fresh(page, "/?stage=is:Won");
  await openFromToolbar(page);

  // Save the filters on screen under a name.
  await expect(panel(page).getByText("Stage is Won", { exact: true })).toBeVisible();
  await panel(page).getByRole("textbox", { name: "Save current filters as a preset" }).fill("Won deals");
  await panel(page).getByRole("button", { name: "Save", exact: true }).click();
  await expect(presets(page).filter({ hasText: "Won deals" })).toHaveCount(1);
  // It's pressed: it's what's on screen. Saving the same filters twice is refused.
  await expect(deals(page).getByRole("button", { name: /^Won deals/ })).toHaveAttribute("aria-pressed", "true");
  await expect(panel(page).getByText("Already saved as “Won deals”.")).toBeVisible();
  await expect(panel(page).getByRole("button", { name: "Save", exact: true })).toBeDisabled();
  // The Save button went disabled under the pointer: focus moved on to the new preset's name, not to the page.
  await expect(panel(page).getByRole("textbox", { name: "Preset 4 name" })).toBeFocused();

  // Rename: the demo follows as you type.
  await panel(page).getByRole("textbox", { name: "Preset 1 name" }).fill("Closing soon");
  await expect(presets(page).filter({ hasText: "Closing soon" })).toHaveCount(1);
  await expect(presets(page).filter({ hasText: "Closing this month" })).toHaveCount(0);

  // Delete.
  await panel(page).getByRole("button", { name: "Delete “Stalled”" }).click();
  await expect(presets(page).filter({ hasText: "Stalled" })).toHaveCount(0);

  const printed = await code(page);
  expect(printed).toContain('label: "Won deals"');
  expect(printed).toContain('label: "Closing soon"');
  expect(printed).not.toContain('label: "Stalled"');

  // A reload keeps the list, and the panel still calls it edited.
  await page.reload();
  await expect(page.getByTestId("result-count")).toBeVisible();
  expect(await presets(page).allInnerTexts()).toEqual([expect.stringContaining("Closing soon"), expect.stringContaining("Big in negotiation"), expect.stringContaining("Won deals")]);
  await openFromToolbar(page);
  await expect(panel(page).getByText("Edited", { exact: true })).toBeVisible();

  expect(problems).toEqual([]);
});

test("settings stay after a reload, and before React loads", async ({ page }) => {
  const problems = watchConsole(page);
  await fresh(page);
  await openFromToolbar(page);
  await pick(page, "Corners", "Large");
  await pick(page, "Bar style", "Toolbar");
  expect(await scopeVar(page, "--filter-bar-radius")).toBe("14px");

  // The saved overrides are on the window in the server's HTML pass, before any script of React's runs.
  await page.route("**/_next/static/chunks/**", (route) => route.abort());
  await page.reload();
  expect(await scopeVar(page, "--filter-bar-radius")).toBe("14px");
  await page.unroute("**/_next/static/chunks/**");

  await page.reload();
  await expect(page.getByTestId("result-count")).toBeVisible();
  await expect(deals(page)).toHaveAttribute("data-bar", "toolbar");
  expect(await scopeVar(page, "--filter-bar-radius")).toBe("14px");

  expect(problems.filter((p) => !p.includes("ERR_FAILED") && !p.includes("Failed to load resource"))).toEqual([]);
});

test("from the keyboard: it opens at once, sits right after its button in the Tab order, and Escape brings focus back", async ({ page }) => {
  const problems = watchConsole(page);
  await fresh(page);

  await toolbarButton(page).focus();
  await page.keyboard.press("Enter");
  await expect(panel(page)).toBeVisible();
  // Opened from the keyboard: no slide, it's there at once.
  await expect(panel(page)).toHaveAttribute("data-instant");
  expect(await panel(page).evaluate((el) => el.contains(document.activeElement))).toBe(true);

  // Shift+Tab from the top of the panel: back to the button that opened it.
  await page.keyboard.press("Shift+Tab");
  await expect(toolbarButton(page)).toBeFocused();
  // Tab from that button: into the panel.
  await page.keyboard.press("Tab");
  await expect(panel(page).getByRole("button", { name: "Reset" })).toBeFocused();

  // Tab past the panel's last control: on to what follows the button, the demo's first preset.
  const last = panel(page).getByRole("group", { name: "Undo stays for", exact: true }).getByRole("radio", { checked: true });
  await last.focus();
  await page.keyboard.press("Tab");
  await expect(deals(page).getByRole("button", { name: /^Closing this month/ })).toBeFocused();
  await expect(panel(page)).toBeVisible();
  // And back: Shift+Tab from there goes into the panel, to its last control.
  await page.keyboard.press("Shift+Tab");
  await expect(last).toBeFocused();

  // Escape with focus back in the panel: closed, focus on the button.
  await last.focus();
  await page.keyboard.press("Escape");
  await expect(panel(page)).toBeHidden();
  await expect(toolbarButton(page)).toBeFocused();

  expect(problems).toEqual([]);
});
