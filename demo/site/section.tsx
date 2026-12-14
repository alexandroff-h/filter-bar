// A section of the page and Harry's heading: a navy first sentence with a
// muted or blue second half.

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { GUTTER } from "./blueprint";

/** A section, named by its heading. The scroll margin keeps anchored headings clear of the sticky nav. */
export function Section({ id, children, className }: { id: string; children: ReactNode; className?: string }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={cn("scroll-mt-14 md:scroll-mt-12", className)}>
      {children}
    </section>
  );
}

/** Space around a section's content. */
export const SECTION_PAD = cn(GUTTER, "py-14 md:py-20");

export function Heading({
  id,
  lead,
  rest,
  tone = "muted",
  newLine = false,
  as: Tag = "h2",
  className,
}: {
  /** The section's id: the heading becomes `<id>-title`. */
  id: string;
  lead: ReactNode;
  rest?: ReactNode;
  /** The second half: muted grey (a question, an aside) or blue (the point). */
  tone?: "muted" | "accent";
  /** Put the second half on its own line. */
  newLine?: boolean;
  as?: "h2" | "h3";
  className?: string;
}) {
  return (
    <Tag
      id={`${id}-title`}
      className={cn(
        "font-medium text-site-heading",
        Tag === "h2"
          ? "text-[30px] leading-[36px] tracking-[-0.035em] md:text-[40px] md:leading-[46px]"
          : "text-[22px] leading-[28px] tracking-[-0.025em]",
        className,
      )}
    >
      {lead}
      {rest ? (
        <>
          {newLine ? null : " "}
          <span className={cn(tone === "accent" ? "text-site-heading-accent" : "text-site-heading-muted", newLine && "block")}>{rest}</span>
        </>
      ) : null}
    </Tag>
  );
}

/** The line under a heading. */
export function Lead({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("mt-4 max-w-[36rem] text-site-muted", className)}>{children}</p>;
}

/** Code inside running text: one chip style for the whole page. */
export function InlineCode({ children }: { children: ReactNode }) {
  return (
    <code className="rounded-[5px] bg-site-tile px-1 py-px font-mono text-[0.875em] tracking-normal whitespace-nowrap text-site-heading">
      {children}
    </code>
  );
}
