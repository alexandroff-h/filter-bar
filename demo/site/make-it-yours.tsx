// "Make it yours": the three levels a developer can use, in Harry's services
// grid (icon, title, one line), then his blue band with the one action:
// open the configurator.

import { Braces, Palette, SlidersHorizontal, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { DotGrid, GUTTER, Rule } from "./blueprint";
import { ConfiguratorAction } from "./configurator-action";
import { Heading, InlineCode, Lead, Section, SECTION_PAD } from "./section";

const Code = InlineCode;

const LEVELS: { icon: LucideIcon; title: string; text: ReactNode }[] = [
  {
    icon: Palette,
    title: "CSS variables",
    text: (
      <>
        Colours, corners, sizes and shadows. Set <Code>--filter-bar-*</Code> on any wrapper and the menus follow.
      </>
    ),
  },
  {
    icon: Braces,
    title: "Class names and slots",
    text: (
      <>
        A class name for every part, and a <Code>data-slot</Code> on each for CSS that needs more.
      </>
    ),
  },
  {
    icon: SlidersHorizontal,
    title: "Props",
    text: (
      <>
        Presets, wording, counts, hotkeys and undo time. Any text through <Code>messages</Code>.
      </>
    ),
  },
];

export function MakeItYours() {
  return (
    <Section id="customize">
      <div className={cn(SECTION_PAD, "pb-12 md:pb-14")}>
        <Heading id="customize" lead="Make it yours." rest="Without touching its code." tone="accent" />
        <Lead>Three levels, from a few variables to a new layout. The bar’s look in every theme comes from these.</Lead>
      </div>
      <Rule />
      <ul className="grid md:grid-cols-3">
        {LEVELS.map((level, i) => (
          <li
            key={level.title}
            className={cn(
              GUTTER,
              "flex gap-4 py-8 md:py-10",
              i > 0 && "shadow-[inset_0_1px_0_var(--site-rail)] md:shadow-[inset_1px_0_0_var(--site-rail)]",
            )}
          >
            <span className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-site-tile">
              <level.icon aria-hidden className="size-5 text-site-icon" />
            </span>
            <span className="flex min-w-0 flex-col gap-1">
              <span className="text-[16px] leading-6 font-medium text-site-heading">{level.title}</span>
              <span className="text-[14px] leading-[21px] text-site-muted max-sm:text-[15px] max-sm:leading-[22px]">{level.text}</span>
            </span>
          </li>
        ))}
      </ul>
      <Rule />
      <div className="relative isolate bg-site-band text-site-band-ink">
        <DotGrid fade={false} className="-z-10" />
        <div className={cn(GUTTER, "flex flex-col items-start gap-5 py-8 md:flex-row md:items-center md:justify-between md:gap-10 md:py-9")}>
          <div>
            <p className="text-[20px] leading-7 font-medium tracking-[-0.02em]">Try it on the demo</p>
            <p className="mt-1 text-[15px] leading-[22px] text-site-band-muted">
              Pick a theme, change the chips and presets, then copy the code for that setup.
            </p>
          </div>
          <ConfiguratorAction
            reveal
            className={cn(
              "relative inline-flex h-11 shrink-0 items-center gap-2 rounded-[10px] bg-(--site-band-button) px-4 text-[16px] leading-6 font-medium text-(--site-band-button-ink) shadow-(--site-band-button-shadow) outline-none",
              "transition-[scale] duration-150 ease-[cubic-bezier(.23,1,.32,1)] active:scale-[.97]",
              "focus-visible:shadow-[0_0_0_2px_var(--site-band),0_0_0_4px_var(--site-band-ink)]",
              "[&_svg]:size-[18px] [&_svg]:text-site-accent max-md:w-full max-md:justify-center",
            )}
          >
            <SlidersHorizontal aria-hidden />
            Open the configurator
          </ConfiguratorAction>
        </div>
      </div>
    </Section>
  );
}
