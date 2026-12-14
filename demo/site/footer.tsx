// The footer: the license, who made it, and GitHub once the repo is public.

import { cn } from "@/lib/utils";
import { GUTTER } from "./blueprint";
import { SITE } from "./constants";
import { GitHubMark } from "./icons";

const LINK = cn(
  // -mx-1 px-1: room for the focus ring beside the words, without moving them.
  "relative -mx-1 inline-flex items-center gap-1.5 rounded-md px-1 text-site-link outline-none",
  "transition-colors duration-150 ease-[cubic-bezier(.23,1,.32,1)] [@media(hover:hover)_and_(pointer:fine)]:hover:text-site-heading",
  "focus-visible:shadow-[0_0_0_2px_var(--site-page),0_0_0_4px_var(--site-focus)]",
  // Touch screens: a 44px tall hit area.
  "pointer-coarse:before:absolute pointer-coarse:before:inset-x-0 pointer-coarse:before:-inset-y-3 pointer-coarse:before:content-['']",
);

export function SiteFooter() {
  return (
    <footer className={cn(GUTTER, "flex min-h-16 flex-wrap items-center justify-between gap-x-6 gap-y-2 py-5 text-[14px] leading-5 text-site-muted max-sm:text-[15px]")}>
      <p>
        {SITE.github ? (
          <a href={`${SITE.github}/blob/main/LICENSE`} className={LINK}>
            MIT License
          </a>
        ) : (
          "MIT License"
        )}
      </p>
      <div className="flex items-center gap-6">
        {SITE.github ? (
          <a href={SITE.github} className={LINK}>
            <GitHubMark className="size-4" />
            GitHub
          </a>
        ) : null}
        <p>
          Made by{" "}
          <a href={SITE.authorUrl} className={LINK}>
            {SITE.author}
          </a>
        </p>
      </div>
    </footer>
  );
}
