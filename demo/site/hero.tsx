// The hero, centred on the dotted grid like Harry's: a badge, the headline
// with a blue second half, one sentence, then the install command with a
// copy button and a way into the configurator. Kept short, so at 1440×900
// the live bar and the top of its table sit in the first screen.

import { SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { DotGrid, GUTTER } from "./blueprint";
import { CopyButton } from "./code-block";
import { ConfiguratorAction } from "./configurator-action";
import { SITE } from "./constants";
import { DotsMark, GitHubMark } from "./icons";
import { ScrollCode } from "./scroll-code";
import { INSTALL } from "./snippets";

export function Hero() {
  return (
    <section aria-labelledby="hero-title" className={cn(GUTTER, "relative isolate flex flex-col items-center pt-10 pb-11 text-center md:pt-14 md:pb-14")}>
      <DotGrid className="-z-10" />

      <p className="flex h-7 items-center gap-2 rounded-[8px] bg-site-card px-2.5 text-[14px] leading-5 text-site-muted shadow-site-button max-sm:text-[15px]">
        <DotsMark className="size-2.5 text-site-icon" />
        Open source · MIT
      </p>

      <h1
        id="hero-title"
        className="mt-5 max-w-[22ch] text-[32px] leading-[38px] font-medium tracking-[-0.035em] text-site-heading sm:max-w-none sm:text-[46px] sm:leading-[52px] sm:tracking-[-0.04em]"
      >
        A filter bar for data tables, <br className="max-sm:hidden" />
        {/* Its own balanced box from sm up, so a narrow screen breaks it in the middle, not before its last word. */}
        <span className="text-site-heading-accent sm:inline-block sm:text-balance">with a count on every suggestion.</span>
      </h1>

      <p className="mt-4 max-w-[34rem] text-[17px] leading-[26px] text-balance text-site-muted sm:text-[18px]">
        Type “anna” or “value &gt; 50k”, and each suggestion shows how many rows it leaves before you pick it.
      </p>

      {/* Stacked on phones. On a tablet the action wraps under the command. From lg up it's always one
          line: beside the configurator the command scrolls instead, so opening the panel never moves the
          page down. GitHub joins the line only from xl, where the whole command still fits beside it;
          narrower, the nav's GitHub icon is the way there. */}
      <div className="mt-7 flex w-full flex-col items-center gap-3 sm:flex-row sm:flex-wrap sm:justify-center sm:gap-x-6 lg:flex-nowrap">
        <InstallChip />
        {SITE.github ? (
          <a href={SITE.github} className={cn(SECONDARY, "max-xl:hidden")}>
            <GitHubMark className="size-4" />
            GitHub
          </a>
        ) : null}
        <ConfiguratorAction toggle className={SECONDARY}>
          <SlidersHorizontal aria-hidden />
          Customize
        </ConfiguratorAction>
      </div>
    </section>
  );
}

/** Harry's text action: blue words, the icon in the same blue, 44px tall to a finger. */
const SECONDARY = cn(
  "relative inline-flex h-11 items-center gap-2 rounded-[10px] px-1 text-[16px] leading-6 font-medium text-site-link outline-none",
  "transition-[color,scale] duration-150 ease-[cubic-bezier(.23,1,.32,1)] active:scale-[.97]",
  "[@media(hover:hover)_and_(pointer:fine)]:hover:text-site-heading",
  "focus-visible:shadow-[0_0_0_2px_var(--site-focus)]",
  "shrink-0 [&_svg]:size-[18px] [&_svg]:text-current",
);

/** The install command on a raised chip, input-otp style. Where it doesn't fit it scrolls; the copy is always whole. */
function InstallChip() {
  const command = INSTALL.npm;
  return (
    <div className="flex h-11 w-full max-w-full min-w-0 items-center gap-2.5 rounded-[12px] bg-site-card pr-2 pl-3.5 text-left shadow-site-card sm:w-auto sm:shrink">
      <span aria-hidden className="font-mono text-[13px] leading-5 text-site-muted">
        $
      </span>
      <ScrollCode className="text-site-ink">{command}</ScrollCode>
      <CopyButton text={command} label="Copy install command" />
    </div>
  );
}
