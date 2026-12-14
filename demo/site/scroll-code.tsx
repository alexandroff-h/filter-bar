"use client";

// A one-line command that scrolls sideways when its box is too narrow, with
// no scrollbar and a short fade at the right edge while more is hidden. Used
// by the hero and Install, so the command is never cut with "…": the part
// that names the component is the end of it.

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

export function ScrollCode({ children, className }: { children: string; className?: string }) {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => el.toggleAttribute("data-more", el.scrollWidth - el.clientWidth - el.scrollLeft > 1);
    update();
    el.addEventListener("scroll", update, { passive: true });
    const resize = new ResizeObserver(update);
    resize.observe(el);
    return () => {
      el.removeEventListener("scroll", update);
      resize.disconnect();
    };
  }, [children]);

  return (
    <code
      ref={ref}
      className={cn(
        "min-w-0 flex-1 overflow-x-auto font-mono text-[13px] leading-5 tracking-normal whitespace-nowrap",
        "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
        "data-more:[mask-image:linear-gradient(to_right,#000_calc(100%-24px),transparent)]",
        className,
      )}
    >
      {children}
    </code>
  );
}
