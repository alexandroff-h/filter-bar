// Harry's nav: his mark, a slash and the name, then section links on the left; GitHub (once the
// repo is public), light or dark, and who made it on the right. It stays at
// the top while the page scrolls, on a frosted strip of the page colour,
// and its bottom edge is a blueprint rule.
//
// The light/dark switch must render before the demo window: the window's
// boot script checks the saved mode in switchers above it.

import { cn } from "@/lib/utils";
import { ModeSwitcher } from "../theme-switcher";
import { COLUMN, GUTTER, Rule } from "./blueprint";
import { ConfiguratorAction } from "./configurator-action";
import { SITE } from "./constants";
import { GitHubMark, HarryMark } from "./icons";

/**
 * Install and Usage carry their sections' headings. "Customize" isn't a
 * link: it opens the panel, like every other "Customize" on the page.
 */
const NAV_ITEMS: { label: string; href?: string }[] = [
  { label: "Demo", href: "#demo" },
  { label: "Customize" },
  { label: "Install", href: "#install" },
  { label: "Usage", href: "#usage" },
];

/** Focus ring and press for the nav's text links. */
const LINK = cn(
  "relative rounded-md text-[14px] leading-[21px] font-medium text-site-heading outline-none",
  "transition-colors duration-150 ease-[cubic-bezier(.23,1,.32,1)] [@media(hover:hover)_and_(pointer:fine)]:hover:text-site-link",
  "focus-visible:shadow-[0_0_0_2px_var(--site-page),0_0_0_4px_var(--site-focus)]",
);

/** Room for the focus ring beside the words, without moving them. */
const ROOMY = "-mx-1 px-1";

export function SiteNav() {
  return (
    <header className="sticky top-0 z-30 bg-(--site-nav) backdrop-blur-md">
      <div className={cn(COLUMN, "relative")}>
        <nav aria-label="Main" className={cn(GUTTER, "flex h-14 items-center gap-8 md:h-12")}>
          {/* Harry's mark goes home to his site; the name goes to the top of this page. */}
          <div className="-ml-1 flex items-center">
            {/* Touch: 44px wide to tap too, reaching into the gutter and over the slash. */}
            <a
              href={SITE.authorUrl}
              aria-label={SITE.author}
              className={cn(
                LINK,
                "grid h-8 place-items-center px-1 pointer-coarse:h-11",
                "pointer-coarse:before:absolute pointer-coarse:before:inset-y-0 pointer-coarse:before:-inset-x-[5.5px] pointer-coarse:before:content-['']",
              )}
            >
              <HarryMark className="h-[18px] w-[25px]" />
            </a>
            <svg viewBox="0 0 10 20" aria-hidden className="mx-0.5 h-5 w-2.5 text-site-icon-muted">
              <path d="M7.5 2.5 2.5 17.5" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
            </svg>
            <a
              href="#top"
              className={cn(
                LINK,
                "px-1 py-1 text-[15px] tracking-[-0.02em] whitespace-nowrap",
                "pointer-coarse:before:absolute pointer-coarse:before:inset-x-0 pointer-coarse:before:-inset-y-1.5 pointer-coarse:before:content-['']",
              )}
            >
              Filter bar
            </a>
          </div>
          <ul className="flex items-center gap-6 max-md:hidden">
            {NAV_ITEMS.map((item) => (
              <li key={item.label}>
                {item.href ? (
                  <a href={item.href} className={cn(LINK, ROOMY)}>
                    {item.label}
                  </a>
                ) : (
                  <ConfiguratorAction reveal className={cn(LINK, ROOMY, "cursor-pointer")}>
                    {item.label}
                  </ConfiguratorAction>
                )}
              </li>
            ))}
          </ul>
          <div className="ml-auto flex items-center gap-4">
            {SITE.github ? (
              <a
                href={SITE.github}
                className={cn(LINK, "grid size-8 place-items-center text-site-heading pointer-coarse:size-11")}
                aria-label="GitHub"
              >
                <GitHubMark className="size-[18px]" />
              </a>
            ) : null}
            <ModeSwitcher />
            {/* From lg: on a tablet the section links, GitHub and the mode switch fill the line. */}
            <a href={SITE.authorUrl} className={cn(LINK, ROOMY, "whitespace-nowrap max-lg:hidden")}>
              <span className="font-normal text-site-muted">by </span>
              {SITE.author}
            </a>
          </div>
        </nav>
        <Rule className="absolute inset-x-0 bottom-0" />
      </div>
    </header>
  );
}
