import { expect, test, type Locator, type Page } from "@playwright/test";
import { buildDeals } from "../demo/data";
import { dealFields } from "../demo/fields";
import { applyFilters, filtersFromSearch } from "../registry/filter-bar/core";

const deals = buildDeals();

/** How many demo deals a query string should leave, worked out from the core. */
function expected(search: string) {
  const n = applyFilters(deals, filtersFromSearch(search, dealFields), dealFields, { now: new Date() }).length;
  return n === 1 ? "1 deal" : `${n} deals`;
}

function watchConsole(page: Page) {
  const problems: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") problems.push(`${msg.type()}: ${msg.text()}`);
  });
  page.on("pageerror", (err) => problems.push(`pageerror: ${err.message}`));
  return problems;
}

const input = (page: Page) => page.getByRole("combobox", { name: "Filters" });
const count = (page: Page) => page.getByTestId("result-count");
const search = (page: Page) => new URL(page.url()).search;
// The menu moves focus into its search field a frame after it opens; type only once it has.
const menuSearch = (page: Page) => page.getByRole("combobox", { name: "Filter by…" });

/**
 * Scrolls the demo to the top of the screen, under the nav, the way a visitor
 * gets there from the nav's "Demo" link. On a phone the hero fills the first
 * screen, and a tap at a point measured off-screen lands on nothing.
 */
async function showDemo(page: Page) {
  await page.locator("#demo").evaluate((el) => el.scrollIntoView({ block: "start" }));
}

test("add a filter by typing", async ({ page }) => {
  const problems = watchConsole(page);
  await page.goto("/");
  await expect(count(page)).toHaveText("200 deals");

  // "/" focuses the bar from anywhere on the page.
  await page.keyboard.press("/");
  await expect(input(page)).toBeFocused();
  await expect(input(page)).toHaveValue("");

  await page.keyboard.type("stage is negotiation");
  await expect(page.getByRole("option", { name: /Stage is Negotiation/ })).toBeVisible();
  await page.keyboard.press("Enter");

  await expect(page.getByRole("button", { name: "Stage is Negotiation, edit" })).toBeVisible();
  await expect(input(page)).toHaveValue("");
  await expect(input(page)).toBeFocused();
  await expect.poll(() => search(page)).toBe("?stage=is:Negotiation");
  await expect(count(page)).toHaveText(expected("?stage=is:Negotiation"));

  // A second filter, typed the short way.
  await page.keyboard.type("value > 50k");
  await page.keyboard.press("Enter");
  await expect.poll(() => search(page)).toBe("?stage=is:Negotiation&value=gt:50000");
  await expect(count(page)).toHaveText(expected("?stage=is:Negotiation&value=gt:50000"));

  expect(problems).toEqual([]);
});

test("edit a chip's value from its menu", async ({ page }) => {
  const problems = watchConsole(page);
  await page.goto("/?stage=is:Negotiation");
  await page.getByRole("button", { name: "Stage is Negotiation, edit" }).click();

  const won = page.getByRole("option", { name: /^Won/ });
  await expect(won).toBeVisible();
  await won.click();

  // Two values: "is" becomes "is any of" on its own.
  await expect.poll(() => search(page)).toBe("?stage=any_of:Negotiation,Won");
  await expect(count(page)).toHaveText(expected("?stage=any_of:Negotiation,Won"));

  await page.keyboard.press("Escape");
  await expect(won).toBeHidden();
  await expect(page.getByRole("button", { name: /Stage is any of Negotiation, Won, edit/ })).toBeFocused();

  expect(problems).toEqual([]);
});

test("a range typed high to low in the value menu reads low to high", async ({ page }) => {
  const problems = watchConsole(page);
  await page.goto("/?value=between:20000..30000");
  await page.getByRole("button", { name: /^Value is between .*, edit$/ }).click();
  await page.getByRole("textbox", { name: "Min" }).fill("50k");
  await page.getByRole("textbox", { name: "Max" }).fill("10k");

  // The chip, the link and onChange all get 10k–50k, as if typed "value between 50k and 10k".
  await expect(page.getByRole("button", { name: "Value is between $10,000 – $50,000, edit" })).toBeVisible();
  await expect.poll(() => search(page)).toBe("?value=between:10000..50000");
  await expect(count(page)).toHaveText(expected("?value=between:10000..50000"));
  await expect(page.locator("[data-slot=filter-bar-result]")).toHaveText(expected("?value=between:10000..50000"));

  expect(problems).toEqual([]);
});

test("remove a chip, then undo", async ({ page }) => {
  const problems = watchConsole(page);
  const start = "?stage=none_of:Won,Lost&value=gt:50000";
  await page.goto("/" + start);
  await expect(count(page)).toHaveText(expected(start));

  await page.getByRole("button", { name: "Remove filter Value > $50,000" }).click();
  await expect.poll(() => search(page)).toBe("?stage=none_of:Won,Lost");
  await expect(count(page)).toHaveText(expected("?stage=none_of:Won,Lost"));

  // The undo button, then the shortcut.
  await page.getByRole("button", { name: /^Undo/ }).click();
  await expect.poll(() => search(page)).toBe(start);

  await page.getByRole("button", { name: "Remove filter Value > $50,000" }).click();
  await expect.poll(() => search(page)).toBe("?stage=none_of:Won,Lost");
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => search(page)).toBe(start);
  await expect(count(page)).toHaveText(expected(start));

  expect(problems).toEqual([]);
});

test("keyboard only: preset, step into the chips, remove, undo", async ({ page }) => {
  const problems = watchConsole(page);
  await page.goto("/");
  await expect(count(page)).toHaveText("200 deals");

  // From the first preset, Tab to the second and press it.
  await page.getByRole("button", { name: /^Closing this month/ }).focus();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: /^Stalled/ })).toBeFocused();
  await page.keyboard.press("Enter");
  const stalled = "?stage=none_of:Won,Lost&activity=older_than:14";
  await expect.poll(() => search(page)).toBe(stalled);
  await expect(count(page)).toHaveText(expected(stalled));

  // F jumps to the input; Backspace on an empty input steps onto the last chip.
  await page.keyboard.press("f");
  await expect(input(page)).toBeFocused();
  await page.keyboard.press("Backspace");
  await expect(page.getByRole("button", { name: /^Last activity .*, edit$/ })).toBeFocused();

  // Left and Right move between chips; Tab moves between the parts of one chip.
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByRole("button", { name: /^Stage is none of .*, edit$/ })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("button", { name: /^Last activity .*, edit$/ })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(page.getByRole("button", { name: /^Last activity .*, change condition$/ })).toBeFocused();

  // Backspace removes the chip and returns to the input.
  await page.keyboard.press("Backspace");
  await expect(input(page)).toBeFocused();
  await expect.poll(() => search(page)).toBe("?stage=none_of:Won,Lost");

  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => search(page)).toBe(stalled);

  // Escape closes the suggestions first, then leaves the bar.
  await page.keyboard.press("f");
  await page.keyboard.type("own");
  await expect(page.getByRole("listbox")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox")).toBeHidden();
  await expect(input(page)).toBeFocused();

  expect(problems).toEqual([]);
});

test("a shared link restores the view, and the empty state recovers", async ({ page }) => {
  const problems = watchConsole(page);
  await page.goto("/?stage=is:Negotiation&value=gt:100000000&utm=keep");
  await expect(page.getByTestId("empty-state")).toBeVisible();
  await expect(count(page)).toHaveText("0 deals");

  await page.getByRole("button", { name: "Remove last filter" }).click();
  // Other parameters in the address survive.
  await expect.poll(() => search(page)).toBe("?utm=keep&stage=is:Negotiation");
  await expect(count(page)).toHaveText(expected("?stage=is:Negotiation"));
  // It went through the bar: focus is in the input, and it can be undone.
  await expect(input(page)).toBeFocused();
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => search(page)).toBe("?utm=keep&stage=is:Negotiation&value=gt:100000000");
  await expect(page.getByTestId("empty-state")).toBeVisible();

  await page.goto("/?value=gt:100000000");
  await page.getByRole("button", { name: "Clear all" }).click();
  await expect(count(page)).toHaveText("200 deals");
  await expect.poll(() => search(page)).toBe("");

  expect(problems).toEqual([]);
});

test("add a date filter from + Filter, by keyboard and by mouse", async ({ page }) => {
  const problems = watchConsole(page);
  await page.goto("/");

  // Keyboard: pick the field, then "Today". The chip stays and the URL follows.
  await page.getByRole("button", { name: "Add filter" }).click();
  await expect(menuSearch(page)).toBeFocused();
  await page.keyboard.type("close");
  await page.keyboard.press("Enter");
  // A chip without a value stays inside the bar: the URL doesn't change yet.
  await expect.poll(() => search(page)).toBe("");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Close date is today, edit" })).toBeVisible();
  await expect.poll(() => search(page)).toBe("?close=today");

  // Mouse: a quick pick on a second date field.
  await page.getByRole("button", { name: "Add filter" }).click();
  await page.getByRole("option", { name: /^Last activity/ }).click();
  await page.getByRole("option", { name: /^This month/ }).click();
  await expect.poll(() => search(page)).toBe("?close=today&activity=this_month");

  expect(problems).toEqual([]);
});

test("opening a menu with the mouse leaves the page where it is", async ({ page }) => {
  const problems = watchConsole(page);
  await page.goto("/?stage=is:Negotiation&name=contains:renewal");
  await expect(page.locator("[data-slot=filter-bar-chip]")).toHaveCount(2);
  await showDemo(page);
  const scrollY = () => page.evaluate(() => Math.round(window.scrollY));
  const before = await scrollY();

  // A menu with a search field, a value menu with a text field, and + Filter.
  for (const name of ["Stage is Negotiation, change field", "Deal name contains renewal, edit", "Add filter"]) {
    await page.getByRole("button", { name }).click();
    const menu = page.locator("[data-slot=filter-bar-menu]");
    await expect(menu).toBeVisible();
    await expect(menu.locator("input").first()).toBeFocused();
    expect(await scrollY()).toBe(before);
    await expect(menu).toBeInViewport();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
  }

  expect(problems).toEqual([]);
});

test("closing an edit without a value keeps the filter", async ({ page }) => {
  const problems = watchConsole(page);
  await page.goto("/?stage=is:Negotiation");

  // Change the field, which asks for a new value, then press Escape.
  await page.getByRole("button", { name: "Stage is Negotiation, change field" }).click();
  await expect(menuSearch(page)).toBeFocused();
  await page.keyboard.type("value");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("textbox", { name: "Value" })).toBeFocused();
  await page.keyboard.press("Escape");

  await expect(page.getByRole("button", { name: "Stage is Negotiation, edit" })).toBeFocused();
  await expect.poll(() => search(page)).toBe("?stage=is:Negotiation");

  // A new chip closed without a value goes, and focus returns to the input.
  await page.getByRole("button", { name: "Add filter" }).click();
  await expect(menuSearch(page)).toBeFocused();
  await page.keyboard.type("company");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(input(page)).toBeFocused();
  await expect(page.locator("[data-slot=filter-bar-chip]")).toHaveCount(1);

  expect(problems).toEqual([]);
});

/**
 * Where the chips, the input and Clear/Undo sit in the bar, and anything wrong
 * with it on a phone: a chip running out of the bar, the input over a chip,
 * the chips scrolling sideways, or a chip's × covered by something else.
 */
async function phoneLayout(page: Page) {
  return page.evaluate(() => {
    const box = (el: Element) => el.getBoundingClientRect();
    const bar = document.querySelector("[data-slot=filter-bar-bar]")!;
    const row = document.querySelector<HTMLElement>("[data-slot=filter-bar-chips]")!;
    // The input's line. On touch phones its box reaches past it, a 44px tap area held in by negative margins.
    const field = document.querySelector("[data-slot=filter-bar-input]")!;
    const [above, below] = [parseFloat(getComputedStyle(field).marginTop), parseFloat(getComputedStyle(field).marginBottom)];
    const input = new DOMRect(box(field).x, box(field).y - above, box(field).width, box(field).height + above + below);
    const trailing = box(document.querySelector("[data-slot=filter-bar-trailing]")!);
    const style = getComputedStyle(bar);
    const left = box(bar).left + parseFloat(style.paddingLeft);
    const right = box(bar).right - parseFloat(style.paddingRight);
    const problems: string[] = [];
    if (row.scrollWidth > row.clientWidth + 1) problems.push("the chips scroll sideways");
    if (document.documentElement.scrollWidth > window.innerWidth + 1) problems.push("the page scrolls sideways");
    const chips = [...document.querySelectorAll("[data-slot=filter-bar-chip]")];
    chips.forEach((chip) => {
      const name = chip.getAttribute("aria-label");
      const b = box(chip);
      if (b.left < left - 0.5 || b.right > right + 0.5) problems.push(`${name}: runs out of the bar`);
      if (b.bottom > input.top + 0.5) problems.push(`${name}: not above the input`);
      const remove = box(chip.querySelector("[data-slot=filter-bar-chip-remove]")!);
      const hit = document.elementFromPoint(remove.left + remove.width / 2, remove.top + remove.height / 2);
      if (!chip.contains(hit)) problems.push(`${name}: its × is covered`);
    });
    const round = (r: DOMRect) => ({ top: Math.round(r.top), right: Math.round(r.right), width: Math.round(r.width), height: Math.round(r.height) });
    return { problems, chips: chips.length, input: round(input), trailing: round(trailing) };
  });
}

/**
 * Waits until an element has stopped gliding. A person taps a still target;
 * Playwright instead retries a moving one and, on its fourth try, scrolls it to
 * the top of the screen, which pushes the bar out of view.
 */
async function stopsMoving(locator: Locator) {
  let last = "";
  await expect
    .poll(
      async () => {
        const now = JSON.stringify(await locator.boundingBox());
        const still = now === last;
        last = now;
        return still;
      },
      { intervals: [50] },
    )
    .toBe(true);
}

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("tapping a chip right after typing opens its menu", async ({ page }) => {
    const problems = watchConsole(page);
    await page.goto("/");

    await input(page).tap();
    await page.keyboard.type("$10000 -$20000");
    await page.keyboard.press("Enter");
    await page.keyboard.type("stage is not won");
    await page.keyboard.press("Enter");
    await expect.poll(() => search(page)).toBe("?value=between:10000..20000&stage=is_not:Won");

    // The first tap moves focus off the input. The chips must not shift under it.
    await page.getByRole("button", { name: "Stage is not Won, edit" }).tap();
    await expect(page.getByRole("option", { name: /^Lead/ })).toBeVisible();

    expect(problems).toEqual([]);
  });

  test("the first tap on a chip opens its menu, and the first tap on × removes it", async ({ page }) => {
    const problems = watchConsole(page);
    await page.goto("/?stage=is:Lead,Qualified");

    // Nothing in the bar has focus: nothing may move under the chip mid-tap.
    await page.getByRole("button", { name: "Stage is Lead, Qualified, edit" }).tap();
    await expect(page.getByRole("option", { name: /^Proposal/ })).toBeVisible();
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: /^Remove filter Stage is Lead, Qualified/ }).tap();
    await expect(page.locator("[data-slot=filter-bar-chip]")).toHaveCount(0);

    expect(problems).toEqual([]);
  });

  test("a shared link shows every chip whole, with the input on a line below them", async ({ page }) => {
    const problems = watchConsole(page);
    await page.goto("/?value=between:10000..20000&stage=is_not:Won");
    await expect(page.locator("[data-slot=filter-bar-chip]")).toHaveCount(2);
    await showDemo(page);

    const layout = await phoneLayout(page);
    expect(layout.problems).toEqual([]);
    // Clear shares the input's line.
    expect(layout.trailing.top).toBe(layout.input.top);
    await expect(page.getByRole("button", { name: "Clear" })).toBeInViewport();

    expect(problems).toEqual([]);
  });

  test("a preset and more chips by typing: all show whole, on as many lines as they need", async ({ page }) => {
    const problems = watchConsole(page);
    await page.goto("/");
    await page.getByRole("button", { name: /^Closing this month/ }).tap();
    await expect(page.locator("[data-slot=filter-bar-chip]")).toHaveCount(2);
    // The theme caption's line puts the new chips just under the fold: bring them up to look.
    await showDemo(page);
    expect((await phoneLayout(page)).problems).toEqual([]);

    await input(page).tap();
    for (const query of ["value > 50k", "source is inbound", "owner is anna"]) {
      await page.keyboard.type(query);
      await page.keyboard.press("Enter");
    }
    await expect(page.locator("[data-slot=filter-bar-chip]")).toHaveCount(5);
    // No "+N more" on phones: every chip shows.
    await expect(page.locator("[data-slot=filter-bar-more]")).toHaveCount(0);
    expect((await phoneLayout(page)).problems).toEqual([]);

    expect(problems).toEqual([]);
  });

  test("while typing, the input covers no chip and every × still works", async ({ page }) => {
    const problems = watchConsole(page);
    await page.goto("/?value=between:10000..20000&stage=is_not:Won");

    await input(page).tap();
    await page.keyboard.type("sta");
    await expect(page.getByRole("listbox")).toBeVisible();
    expect((await phoneLayout(page)).problems).toEqual([]);

    await page.getByRole("button", { name: /^Remove filter Value/ }).tap();
    await expect.poll(() => search(page)).toBe("?stage=is_not:Won");
    await expect(input(page)).toHaveValue("sta");

    expect(problems).toEqual([]);
  });

  test("removing a chip leaves the rest whole, and Undo takes Clear's place", async ({ page }) => {
    const problems = watchConsole(page);
    await page.goto("/?value=between:10000..20000&stage=is_not:Won");
    await expect(page.locator("[data-slot=filter-bar-chip]")).toHaveCount(2);
    const before = await phoneLayout(page);

    await page.getByRole("button", { name: /^Remove filter Value/ }).tap();
    await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
    await expect(page.locator("[data-slot=filter-bar-chip]")).toHaveCount(1);
    // The emptied line closes and the input line glides up with Undo on it.
    await stopsMoving(page.getByRole("button", { name: "Undo" }));
    const after = await phoneLayout(page);
    expect(after.problems).toEqual([]);
    // Same size and right edge as Clear, on the input's line: the input keeps its width.
    expect(after.trailing.right).toBe(before.trailing.right);
    expect(after.trailing.width).toBe(before.trailing.width);
    expect(after.input.width).toBe(before.input.width);
    expect(after.trailing.top).toBe(after.input.top);

    await page.getByRole("button", { name: "Undo" }).tap();
    await expect.poll(() => search(page)).toBe("?value=between:10000..20000&stage=is_not:Won");
    expect((await phoneLayout(page)).problems).toEqual([]);

    expect(problems).toEqual([]);
  });

  test("a tap just under a chip lands on that chip, never the one below or Clear", async ({ page }) => {
    const problems = watchConsole(page);
    await page.goto("/?stage=none_of:Won,Lost&activity=older_than:14");
    await expect(page.locator("[data-slot=filter-bar-chip]")).toHaveCount(2);
    await showDemo(page);

    // 2px under the top chip's condition: its own menu, not the chip below's.
    const op = (await page.locator('[data-chip-index="0"][data-part="op"]').boundingBox())!;
    await page.touchscreen.tap(op.x + op.width / 2, op.y + op.height + 2);
    await expect(page.locator("[data-slot=filter-bar-menu]")).toHaveAttribute("aria-label", /^Stage .*, change condition$/);
    await page.keyboard.press("Escape");
    await expect(page.locator("[data-slot=filter-bar-menu]")).toHaveCount(0);

    // 2px under the bottom chip's ×, right above Clear: only that chip goes.
    const remove = (await page.locator('[data-chip-index="1"][data-part="remove"]').boundingBox())!;
    await page.touchscreen.tap(remove.x + remove.width / 2, remove.y + remove.height + 2);
    await expect(page.locator("[data-slot=filter-bar-chip]")).toHaveCount(1);
    await expect(page.getByRole("button", { name: /^Remove filter Stage/ })).toBeVisible();

    expect(problems).toEqual([]);
  });

  test("the input takes a tap anywhere in its 44px line, and the bar keeps its height", async ({ page }) => {
    const problems = watchConsole(page);
    await page.goto("/?stage=is:Won");
    await expect(page.locator("[data-slot=filter-bar-chip]")).toHaveCount(1);
    await showDemo(page);
    const bar = page.locator("[data-slot=filter-bar-bar]");
    const before = (await bar.boundingBox())!;
    const line = await phoneLayout(page);
    const x = (await input(page).boundingBox())!.x + 40;

    // Inside the 44px band above and below the 28px input: the input, not the bar around it or the chip above.
    for (const y of [line.input.top - 6, line.input.top + line.input.height + 6]) {
      await page.touchscreen.tap(x, y);
      await expect(input(page)).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(input(page)).not.toBeFocused();
    }
    // Further up is the chip's own touch area.
    await page.touchscreen.tap(x, line.input.top - 12);
    await expect(page.locator("[data-slot=filter-bar-menu]")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("[data-slot=filter-bar-menu]")).toHaveCount(0);

    // Removing the chip: the bar shrinks to the input's line, no taller.
    await page.getByRole("button", { name: /^Remove filter Stage/ }).tap();
    await expect(page.locator("[data-slot=filter-bar-chip]")).toHaveCount(0);
    await stopsMoving(bar);
    const after = (await bar.boundingBox())!;
    expect(after.height).toBeLessThan(before.height);
    expect(Math.round(after.height)).toBe(line.input.height + 12);

    expect(problems).toEqual([]);
  });

  test("tapping ×, Undo or Clear leaves focus out of the input, so the keyboard stays down", async ({ page }) => {
    const problems = watchConsole(page);
    await page.goto("/?value=between:10000..20000&stage=is_not:Won");
    await expect(page.locator("[data-slot=filter-bar-chip]")).toHaveCount(2);

    await page.getByRole("button", { name: /^Remove filter Value/ }).tap();
    await expect(page.locator("[data-slot=filter-bar-chip]")).toHaveCount(1);
    await expect(input(page)).not.toBeFocused();
    await page.getByRole("button", { name: "Undo" }).tap();
    await expect(page.locator("[data-slot=filter-bar-chip]")).toHaveCount(2);
    await expect(input(page)).not.toBeFocused();
    await page.getByRole("button", { name: "Clear" }).tap();
    await expect(page.locator("[data-slot=filter-bar-chip]")).toHaveCount(0);
    await expect(input(page)).not.toBeFocused();

    expect(problems).toEqual([]);
  });

  test("the keyboard still steps through the chips", async ({ page }) => {
    const problems = watchConsole(page);
    await page.goto("/?value=between:10000..20000&stage=is_not:Won");

    await input(page).focus();
    await page.keyboard.press("Backspace");
    await expect(page.getByRole("button", { name: "Stage is not Won, edit" })).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(page.getByRole("button", { name: /^Value is between .*, edit$/ })).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("button", { name: "Stage is not Won, edit" })).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(input(page)).toBeFocused();

    expect(problems).toEqual([]);
  });
});
