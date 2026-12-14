"use client";

// Install: the shadcn CLI through npm, pnpm, yarn or bun, or a prompt for an
// AI coding tool (COBE's "Copy prompt"). Then Usage: the smallest real code.

import { useState } from "react";
import { cn } from "@/lib/utils";
import { CodeBlock, CopyButton } from "./code-block";
import { ScrollCode } from "./scroll-code";
import { Segmented, type SegmentedOption } from "./segmented";
import { Heading, Lead, Section, SECTION_PAD } from "./section";
import { DATA_SHAPE, INSTALL, PROMPT, USAGE, type PackageManager } from "./snippets";

type Choice = PackageManager | "prompt";

const CHOICES: SegmentedOption<Choice>[] = [
  { value: "npm", label: "npm" },
  { value: "pnpm", label: "pnpm" },
  { value: "yarn", label: "yarn" },
  { value: "bun", label: "bun" },
  { value: "prompt", label: "AI prompt" },
];

/** Left: what it is. Right: the code. Stacks below the large breakpoint. */
const SPLIT = cn(SECTION_PAD, "grid gap-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-14");

export function Install() {
  return (
    <Section id="install">
      <div className={SPLIT}>
        <div>
          <Heading id="install" lead="Install." rest="One command, and it’s yours." newLine />
          <Lead>
            It’s a shadcn registry item: the CLI copies the files into your project, so you can read and change all of it. Needs React 19.2 and
            Tailwind CSS v4.
          </Lead>
        </div>
        <InstallBlock />
      </div>
    </Section>
  );
}

function InstallBlock() {
  const [choice, setChoice] = useState<Choice>("npm");
  const prompt = choice === "prompt";
  return (
    <div className="min-w-0 self-start overflow-hidden rounded-xl lg:self-center bg-(--site-code-bg) shadow-[inset_0_0_0_1px_var(--site-hairline)]">
      {/* Tabs scroll sideways if a phone is too narrow for all five. */}
      <div className="overflow-x-auto p-1.5 shadow-[inset_0_-1px_0_var(--site-hairline)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <Segmented legend="Install with" options={CHOICES} value={choice} onChange={setChoice} className="max-sm:[&_label]:text-[15px]" />
      </div>
      {prompt ? (
        <div className="flex min-w-0 items-start gap-3 py-2 pr-2 pl-4">
          <p className="min-w-0 flex-1 py-1 text-[14px] leading-[22px] text-(--site-code-ink) max-sm:text-[15px] max-sm:leading-6">{PROMPT}</p>
          <CopyButton text={PROMPT} label="Copy prompt" />
        </div>
      ) : (
        <div className="flex min-w-0 items-center gap-3 py-2 pr-2 pl-4">
          <span aria-hidden className="font-mono text-[13px] leading-5 text-site-muted">
            $
          </span>
          <ScrollCode className="py-1 text-(--site-code-ink)">{INSTALL[choice]}</ScrollCode>
          <CopyButton text={INSTALL[choice]} label="Copy install command" />
        </div>
      )}
    </div>
  );
}

export function Usage() {
  return (
    <Section id="usage">
      <div className={SPLIT}>
        <div>
          <Heading id="usage" lead="Usage." rest="Fields in, filters out." newLine />
          <Lead>Describe what can be filtered and pass your rows. The bar counts from them and hands back the filters as plain data:</Lead>
          <p className="mt-3">
            <code className="inline-block rounded-[6px] bg-site-tile px-2 py-1 font-mono text-[12px] leading-5 tracking-normal text-site-heading">
              {/* 12px, so it's one line in the column on desktop and on a phone. Where it can't be
                  (a tablet), it breaks only after a comma, never inside a pair. */}
              {DATA_SHAPE.replace(/([:{]) /g, "$1\u00a0").replace(/ \}/g, "\u00a0}")}
            </code>
          </p>
          <p className="mt-3 max-w-[36rem] text-site-muted">Keep them in state or in the URL, or send them to your API.</p>
        </div>
        <CodeBlock code={USAGE} label="deals-filters.tsx" className="self-start" />
      </div>
    </Section>
  );
}
