"use client";

// Code on the site: Geist Mono 13/20, never wrapped (long lines scroll
// sideways), quietly coloured, with an optional label and a copy button.
// CopyButton is exported on its own for one-line commands (the hero's
// install chip).

import { Check, Copy } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { cn } from "@/lib/utils";
import { useCopyMotion } from "./dials";
import { tokenize, type CodeLanguage, type TokenKind } from "./highlight";

const KIND_CLASS: Record<TokenKind, string | undefined> = {
  plain: undefined,
  comment: "text-(--site-code-muted)",
  punctuation: "text-(--site-code-muted)",
  string: "text-(--site-code-string)",
  keyword: "text-(--site-code-keyword)",
};

export type CodeBlockProps = {
  code: string;
  language?: CodeLanguage;
  /** A filename or a short label, shown above the code with the copy button. */
  label?: string;
  /** The copy button's accessible name. Defaults to "Copy code" (or "Copy <label>"). */
  copyLabel?: string;
  /** Something for the header's right side, before the copy button (tabs, a note). */
  actions?: ReactNode;
  className?: string;
};

export function CodeBlock({ code, language = "tsx", label, copyLabel, actions, className }: CodeBlockProps) {
  const pre = useRef<HTMLPreElement>(null);
  const overflows = useOverflow(pre, code);
  const header = label !== undefined || actions !== undefined;
  const copy = <CopyButton text={code} label={copyLabel ?? (label ? `Copy ${label}` : "Copy code")} />;
  return (
    <figure
      data-slot="code-block"
      className={cn(
        "relative m-0 min-w-0 overflow-hidden rounded-xl bg-(--site-code-bg) text-(--site-code-ink) shadow-[inset_0_0_0_1px_var(--site-hairline)]",
        className,
      )}
    >
      {header ? (
        <figcaption className="flex h-10 items-center justify-between gap-3 py-0 pr-1.5 pl-4 shadow-[inset_0_-1px_0_var(--site-hairline)]">
          <span className="truncate text-[13px] leading-5 font-medium text-site-muted max-sm:text-[15px]">{label}</span>
          <span className="flex shrink-0 items-center gap-1">
            {actions}
            {copy}
          </span>
        </figcaption>
      ) : null}
      <pre
        ref={pre}
        // A scrolling block takes focus, so the keyboard can scroll it too.
        tabIndex={overflows ? 0 : undefined}
        className={cn(
          "m-0 overflow-x-auto px-4 py-3.5 font-mono text-[13px] leading-5 tracking-normal whitespace-pre outline-none [scrollbar-width:thin]",
          "focus-visible:shadow-[inset_0_0_0_2px_var(--site-focus)]",
          !header && "pr-12",
        )}
      >
        <code>
          {tokenize(code, language).map((token, i) => (
            <span key={i} className={KIND_CLASS[token.kind]}>
              {token.text}
            </span>
          ))}
        </code>
      </pre>
      {header ? null : <span className="absolute top-1.5 right-1.5">{copy}</span>}
    </figure>
  );
}

/** Whether the element is wider inside than out. Measured again when it resizes or the text changes. */
function useOverflow(ref: RefObject<HTMLElement | null>, text: string) {
  const [overflows, setOverflows] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setOverflows(el.scrollWidth > el.clientWidth + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, text]);
  return overflows;
}

type CopyState = "idle" | "copied" | "failed";

/**
 * Copies `text`. The icon turns into a tick on the click, before the
 * clipboard answers, and back after a moment; if the clipboard refuses, it
 * says "Copy failed" instead. No toast. Screen readers hear the result.
 */
export function CopyButton({ text, label = "Copy", className }: { text: string; label?: string; className?: string }) {
  const [state, setState] = useState<CopyState>("idle");
  const motion = useCopyMotion();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const settle = (next: CopyState, seconds: number) => {
    clearTimeout(timer.current);
    setState(next);
    timer.current = setTimeout(() => setState("idle"), seconds * 1000);
  };

  const onClick = () => {
    settle("copied", motion.hold);
    const fail = () => settle("failed", Math.max(motion.hold, 2));
    try {
      navigator.clipboard.writeText(text).catch(fail);
    } catch {
      fail();
    }
  };

  const copied = state === "copied";
  const swap = (shown: boolean): CSSProperties => ({
    opacity: shown ? 1 : 0,
    transform: shown ? "none" : `scale(${motion.scale})`,
    filter: shown ? "none" : `blur(${motion.blur}px)`,
    transitionDuration: `${motion.duration}s`,
  });

  return (
    <span className={cn("inline-flex items-center gap-1", className)}>
      {state === "failed" ? <span className="text-[13px] leading-5 text-site-muted">Copy failed</span> : null}
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        className={cn(
          "relative grid size-7 shrink-0 place-items-center rounded-lg text-site-muted outline-none",
          "transition-[color,background-color,scale] duration-150 ease-[cubic-bezier(.23,1,.32,1)] active:scale-[.92]",
          "[@media(hover:hover)_and_(pointer:fine)]:hover:bg-[color-mix(in_srgb,var(--site-heading)_6%,transparent)] [@media(hover:hover)_and_(pointer:fine)]:hover:text-site-heading",
          "focus-visible:shadow-[0_0_0_2px_var(--site-focus)]",
          // Touch screens: a 44px hit area.
          "pointer-coarse:before:absolute pointer-coarse:before:-inset-2 pointer-coarse:before:content-['']",
        )}
      >
        <Copy
          aria-hidden
          className="col-start-1 row-start-1 size-4 transition-[opacity,transform,filter] ease-[cubic-bezier(.23,1,.32,1)] motion-reduce:transform-none! motion-reduce:filter-none!"
          style={swap(!copied)}
        />
        <Check
          aria-hidden
          className="col-start-1 row-start-1 size-4 text-site-accent transition-[opacity,transform,filter] ease-[cubic-bezier(.23,1,.32,1)] motion-reduce:transform-none! motion-reduce:filter-none!"
          style={swap(copied)}
        />
      </button>
      <span className="sr-only" aria-live="polite">
        {copied ? "Copied" : state === "failed" ? "Copy failed" : ""}
      </span>
    </span>
  );
}
