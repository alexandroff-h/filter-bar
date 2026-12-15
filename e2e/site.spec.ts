import { expect, test, type Page } from "@playwright/test";
import { INSTALL, PROMPT } from "../demo/site/snippets";

// The page around the demo: install tabs and their copy buttons, the hero's
// install command, the light/dark switch, the code tabs, and a page that
// never scrolls sideways at any size. Plus the link preview video's tags.

function watchConsole(page: Page) {
  const problems: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error" || msg.type() === "warning") problems.push(`${msg.type()}: ${msg.text()}`);
  });
  page.on("pageerror", (err) => problems.push(`pageerror: ${err.message}`));
  return problems;
}

async function fresh(page: Page) {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("seeded")) return;
    localStorage.clear();
    localStorage.setItem("filter-bar-demo-mode", "light");
    sessionStorage.setItem("seeded", "1");
  });
  await page.goto("/");
  await expect(page.getByTestId("result-count")).toBeVisible();
}

const install = (page: Page) => page.locator("#install");
const clipboard = (page: Page) => page.evaluate(() => navigator.clipboard.readText());

test.describe("copying", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });

  test("install tabs: each package manager's command, and a prompt for an AI coding tool, each with its own copy", async ({ page }) => {
    const problems = watchConsole(page);
    await fresh(page);
    const tabs = install(page).getByRole("group", { name: "Install with" });
    await expect(tabs.getByRole("radio")).toHaveCount(5);
    await expect(tabs.getByRole("radio", { name: "npm", exact: true })).toBeChecked();
    await expect(install(page).getByText(INSTALL.npm, { exact: true })).toBeVisible();

    for (const manager of ["pnpm", "yarn", "bun"] as const) {
      await tabs.getByText(manager, { exact: true }).click();
      await expect(install(page).getByText(INSTALL[manager], { exact: true })).toBeVisible();
    }
    await install(page).getByRole("button", { name: "Copy install command" }).click();
    await expect.poll(() => clipboard(page)).toBe(INSTALL.bun);

    // The prompt: one plain sentence, copied whole.
    await tabs.getByText("AI prompt", { exact: true }).click();
    await expect(install(page).getByText(PROMPT, { exact: true })).toBeVisible();
    const copyPrompt = install(page).getByRole("button", { name: "Copy prompt" });
    await copyPrompt.click();
    await expect.poll(() => clipboard(page)).toBe(PROMPT);
    // Screen readers hear it worked.
    await expect(install(page).getByText("Copied", { exact: true })).toBeAttached();

    // The arrow keys move between the tabs.
    await tabs.getByRole("radio", { name: "AI prompt" }).focus();
    await page.keyboard.press("ArrowLeft");
    await expect(tabs.getByRole("radio", { name: "bun" })).toBeChecked();

    expect(problems).toEqual([]);
  });

  test("the hero's copy button: a tick at once, the command on the clipboard, then back to the copy icon", async ({ page }) => {
    const problems = watchConsole(page);
    await fresh(page);
    const hero = page.locator("section[aria-labelledby=hero-title]");
    const button = hero.getByRole("button", { name: "Copy install command" });
    const tick = button.locator("svg").nth(1);

    await expect(tick).toHaveCSS("opacity", "0");
    await button.click();
    await expect(tick).toHaveCSS("opacity", "1");
    await expect(hero.getByText("Copied", { exact: true })).toBeAttached();
    await expect.poll(() => clipboard(page)).toBe(INSTALL.npm);
    // It goes back on its own.
    await expect(tick).toHaveCSS("opacity", "0", { timeout: 5000 });
    await expect(hero.getByText("Copied", { exact: true })).toHaveCount(0);

    expect(problems).toEqual([]);
  });
});

test("when the clipboard refuses, the button says “Copy failed” instead of a tick", async ({ page }) => {
  const problems = watchConsole(page);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("denied")) } });
  });
  await fresh(page);
  const hero = page.locator("section[aria-labelledby=hero-title]");
  await hero.getByRole("button", { name: "Copy install command" }).click();
  await expect(hero.getByText("Copy failed").first()).toBeVisible();

  expect(problems).toEqual([]);
});

test("the nav's light/dark switch turns the page, the demo window and the configurator dark together", async ({ page }) => {
  const problems = watchConsole(page);
  await fresh(page);
  const nav = page.getByRole("navigation", { name: "Main" });
  const modes = nav.getByRole("group", { name: "Appearance" });
  const background = (selector: string) => page.locator(selector).evaluate((el) => getComputedStyle(el).backgroundColor);

  await expect(page.locator("html")).toHaveAttribute("data-mode", "light");
  const lightWindow = await background("#demo-theme");

  await modes.getByRole("radio", { name: "Dark" }).check({ force: true });
  await expect(page.locator("html")).toHaveAttribute("data-mode", "dark");
  expect(await background("html")).toBe("rgb(8, 24, 41)");
  expect(await background("#demo-theme")).not.toBe(lightWindow);

  // The configurator is the site's, so it's in the site's dark too.
  await page.locator("[data-slot=demo-toolbar]").getByRole("button", { name: "Customize" }).click();
  const panel = page.getByRole("dialog", { name: "Customize" });
  await expect(panel).toBeVisible();
  expect(await panel.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(18, 36, 58)");

  // Back to light, live.
  await modes.getByRole("radio", { name: "Light" }).check({ force: true });
  await expect(page.locator("html")).toHaveAttribute("data-mode", "light");
  expect(await background("#demo-theme")).toBe(lightWindow);

  expect(problems).toEqual([]);
});

test("“Works with anything”: the arrow keys switch the code tabs without moving the page", async ({ page }) => {
  const problems = watchConsole(page);
  await fresh(page);
  const tabs = page.getByRole("tablist", { name: "Where your rows live" });
  await tabs.scrollIntoViewIfNeeded();
  const first = tabs.getByRole("tab").first();
  await first.focus();
  const scrolled = await page.evaluate(() => window.scrollY);

  await page.keyboard.press("ArrowRight");
  const second = tabs.getByRole("tab").nth(1);
  await expect(second).toBeFocused();
  await expect(second).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("End");
  await expect(tabs.getByRole("tab").last()).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Home");
  await expect(first).toHaveAttribute("aria-selected", "true");
  expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);

  expect(problems).toEqual([]);
});

for (const [width, height] of [
  [1440, 900],
  [1280, 800],
  [1024, 768],
  [768, 1024],
  [390, 844],
  [360, 780],
] as const) {
  test.describe(`at ${width}×${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: width < 1024, isMobile: width < 768 });

    test("nothing runs past the screen's edge, and the demo's controls sit inside it", async ({ page }) => {
      const problems = watchConsole(page);
      await fresh(page);
      const overflow = await page.evaluate(() => {
        const edge = document.documentElement.clientWidth;
        const out: string[] = [];
        if (document.documentElement.scrollWidth > edge) out.push(`the page scrolls sideways (${document.documentElement.scrollWidth} > ${edge})`);
        // The parts that were ever at risk: the hero's actions and the demo's toolbar and bar.
        const parts = document.querySelectorAll(
          "section[aria-labelledby=hero-title] code, section[aria-labelledby=hero-title] button, [data-slot=demo-toolbar] label, [data-slot=demo-toolbar] button, [data-slot=filter-bar-bar]",
        );
        for (const el of parts) {
          const box = el.getBoundingClientRect();
          if (box.width && (box.left < -0.5 || box.right > edge + 0.5)) out.push(`${el.tagName.toLowerCase()} “${el.textContent?.trim().slice(0, 30)}” runs from ${Math.round(box.left)} to ${Math.round(box.right)}`);
        }
        // The hero's command shows whole wherever there's room for it (it shortens only on phones).
        const code = document.querySelector<HTMLElement>("section[aria-labelledby=hero-title] code")!;
        return { out, clipped: code.scrollWidth > code.clientWidth };
      });
      expect(overflow.out).toEqual([]);
      if (width >= 768) expect(overflow.clipped).toBe(false);

      expect(problems).toEqual([]);
    });
  });
}

test("link preview: the video tags point at an MP4 this build serves, the picture stays, and the recording stage isn't public", async ({ page, request }) => {
  await page.goto("/");
  const meta = (property: string) => page.locator(`meta[property="${property}"]`).getAttribute("content");
  const video = await meta("og:video");
  expect(video).toMatch(/^https:\/\/.+\/og\/filter-bar\.mp4$/);
  expect(await meta("og:video:secure_url")).toBe(video);
  expect(await meta("og:video:type")).toBe("video/mp4");
  expect(await meta("og:video:width")).toBe("1200");
  expect(await meta("og:video:height")).toBe("630");
  // Everywhere the video doesn't play, the picture is still the preview.
  expect(await meta("og:image")).toMatch(/\/opengraph-image/);
  expect(await page.locator('meta[name="twitter:card"]').getAttribute("content")).toBe("summary_large_image");
  // The tag names the live site; the same file comes from this build.
  const file = await request.get(new URL(video!).pathname);
  expect(file.status()).toBe(200);
  expect(file.headers()["content-type"]).toBe("video/mp4");
  // scripts/og-video.mjs records on /og-video, which only a build with OG_CAPTURE=1 has.
  expect((await request.get("/og-video")).status()).toBe(404);
});
