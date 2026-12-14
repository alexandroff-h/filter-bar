"use client";

// The configurator's building blocks, in Harry's site style: a group (a
// fieldset with its legend as the heading), a row (label left, control
// right), an iOS-style switch, a stepper, accent swatches, and the small
// buttons. Every control has a visible label and an accessible name.

import { NumberField } from "@base-ui/react/number-field";
import { Minus, Plus } from "lucide-react";
import { motion } from "motion/react";
import { useId, useState, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useConfiguratorMotion } from "./dials";
import { lastInputWasKeyboard, useReducedMotion } from "./env";

const EASE = "ease-[cubic-bezier(.23,1,.32,1)]";
const FOCUS = "outline-none focus-visible:shadow-[0_0_0_2px_var(--site-focus)]";
/** A short line under a control. Touch screens: never under 15px. */
export const HINT = "mt-0.5 mb-1 text-[12px] leading-4 text-site-muted pointer-coarse:text-[15px] pointer-coarse:leading-[22px]";
/** A 44px tall hit area on touch screens, without changing the look. */
const TOUCH_HIT = "pointer-coarse:before:absolute pointer-coarse:before:-inset-y-2 pointer-coarse:before:inset-x-0 pointer-coarse:before:content-['']";

/* ── Layout ──────────────────────────────────────────────────────────── */

/** A group of settings: a fieldset whose legend is the heading. Groups are split by a hairline. */
export function Group({ legend, children }: { legend: string; children: ReactNode }) {
  return (
    <fieldset className="m-0 min-w-0 border-0 px-0 pt-4 pb-4 not-first:shadow-[inset_0_1px_0_var(--site-hairline)]">
      {/* Floated, so it lays out as a line of its own instead of on the fieldset's border. */}
      <legend className="float-left mb-1 w-full p-0 text-[14px] leading-5 font-medium tracking-[-0.01em] text-site-heading pointer-coarse:text-[16px] pointer-coarse:leading-6">
        {legend}
      </legend>
      <div className="clear-left flex flex-col">{children}</div>
    </fieldset>
  );
}

type RowProps = {
  /** The visible label. */
  label: ReactNode;
  /** Ties the label to a control by id (a switch, a field). Without it the label is only visual: the control names itself. */
  htmlFor?: string;
  id?: string;
  /** A short line under the row, full width. */
  hint?: ReactNode;
  hintId?: string;
  /** Label on its own line and the control under it, full width (segmented controls on phones). */
  stack?: boolean;
  className?: string;
  children: ReactNode;
};

/** Label left, control right; 36px tall, 44px on touch screens. A hint goes under it, full width. */
export function Row({ label, htmlFor, id, hint, hintId, stack = false, className, children }: RowProps) {
  const labelClass = "min-w-0 text-[13px] leading-5 text-site-ink pointer-coarse:text-[15px] pointer-coarse:leading-[22px]";
  return (
    <div className={cn("py-1", className)}>
      <div
        className={cn(
          "flex min-h-8 items-center gap-x-3 pointer-coarse:min-h-11",
          stack ? "flex-col items-stretch gap-y-2 pt-1 pointer-coarse:min-h-0" : "flex-wrap justify-between gap-y-1.5",
        )}
      >
        {htmlFor ? (
          <label htmlFor={htmlFor} id={id} className={labelClass}>
            {label}
          </label>
        ) : (
          // The control carries the same name for screen readers (a segmented's legend, a swatch group's legend).
          <span id={id} aria-hidden className={labelClass}>
            {label}
          </span>
        )}
        <div className={stack ? "flex" : "ml-auto flex shrink-0 items-center"}>{children}</div>
      </div>
      {hint ? (
        <p id={hintId} className={HINT}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/* ── Switch ──────────────────────────────────────────────────────────── */

/**
 * An iOS-style switch: 36×22 with a mouse, an iPhone's 51×31 on touch
 * screens. The knob sits at either end by flex and springs across as a
 * layout animation; flipped from the keyboard (or with reduced motion) it
 * moves at once. Name it with a <label htmlFor> (Row does).
 */
export function Switch({ id, checked, onChange, describedBy }: { id: string; checked: boolean; onChange: (next: boolean) => void; describedBy?: string }) {
  const { knob } = useConfiguratorMotion();
  const reduced = useReducedMotion();
  const [instant, setInstant] = useState(false);
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-describedby={describedBy}
      onClick={() => {
        setInstant(lastInputWasKeyboard());
        onChange(!checked);
      }}
      className={cn(
        "relative flex h-[22px] w-9 shrink-0 items-center rounded-full p-[3px]",
        "pointer-coarse:h-[31px] pointer-coarse:w-[51px] pointer-coarse:p-1",
        checked ? "justify-end bg-site-accent-fill" : "justify-start bg-(--cfg-switch-off)",
        "transition-[background-color] duration-150 motion-reduce:transition-none",
        EASE,
        // A gap in the panel's colour first: the ring is the accent, and so is the track when it's on.
        "outline-none focus-visible:shadow-[0_0_0_2px_var(--site-overlay),0_0_0_4px_var(--site-focus)]",
        // 31px tall on touch screens: 8px above and below makes 47.
        TOUCH_HIT,
      )}
    >
      <motion.span
        layout
        transition={instant || reduced ? { duration: 0 } : knob}
        className="block size-4 rounded-full bg-white shadow-(--cfg-knob-shadow) pointer-coarse:size-[23px]"
      />
    </button>
  );
}

/* ── Stepper ─────────────────────────────────────────────────────────── */

/**
 * A whole number with − and +, on the segmented control's track. The field
 * takes typing and the arrow keys; the buttons repeat while held. Name it
 * with a <label htmlFor> (Row does).
 */
export function Stepper({
  id,
  value,
  min,
  max,
  onChange,
  decrementLabel,
  incrementLabel,
  describedBy,
}: {
  id: string;
  describedBy?: string;
  value: number;
  min: number;
  max: number;
  onChange: (next: number) => void;
  decrementLabel: string;
  incrementLabel: string;
}) {
  const button = cn(
    "relative grid size-6 place-items-center rounded-[7px] text-site-muted",
    "transition-[color,background-color,scale] duration-150 active:scale-[.92] disabled:opacity-40 disabled:active:scale-100",
    "[@media(hover:hover)_and_(pointer:fine)]:enabled:hover:bg-(--site-segment-fill) [@media(hover:hover)_and_(pointer:fine)]:enabled:hover:text-site-heading",
    "pointer-coarse:size-8 [&_svg]:size-3.5",
    EASE,
    TOUCH_HIT,
    "pointer-coarse:before:-inset-x-1.5 pointer-coarse:before:-inset-y-1.5",
  );
  return (
    <NumberField.Root id={id} value={value} min={min} max={max} step={1} onValueChange={(next) => next !== null && onChange(next)}>
      <NumberField.Group className="flex items-center gap-0.5 rounded-[9px] bg-(--site-segment-track) p-0.5">
        <NumberField.Decrement aria-label={decrementLabel} className={button}>
          <Minus aria-hidden />
        </NumberField.Decrement>
        <NumberField.Input
          aria-describedby={describedBy}
          className={cn(
            "h-6 w-8 rounded-[7px] border-0 bg-transparent p-0 text-center text-[13px] leading-5 font-medium text-site-heading tabular-nums",
            "pointer-coarse:h-8 pointer-coarse:w-10 pointer-coarse:text-[16px]",
            FOCUS,
          )}
        />
        <NumberField.Increment aria-label={incrementLabel} className={button}>
          <Plus aria-hidden />
        </NumberField.Increment>
      </NumberField.Group>
    </NumberField.Root>
  );
}

/* ── Swatches ────────────────────────────────────────────────────────── */

/** `ring`, when given, is drawn as a thin edge inside the colour (the accent's focus ring), so two pale accents still differ. */
export type Swatch<T extends string> = { value: T; label: string; color: string; ring?: string };

/**
 * Colours as radios: one tab stop, arrow keys move and pick. The chosen one
 * wears a ring in the heading colour with a gap (a ring in its own colour
 * would vanish for navy on a dark panel); the focus ring goes outside it.
 */
export function Swatches<T extends string>({ legend, options, value, onChange }: { legend: string; options: readonly Swatch<T>[]; value: T; onChange: (next: T) => void }) {
  const name = useId();
  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      <legend className="sr-only">{legend}</legend>
      <div className="flex items-center gap-1 pointer-coarse:gap-2">
        {options.map((option) => (
          <label
            key={option.value}
            style={{ "--swatch": option.color, "--swatch-ring": option.ring ?? "transparent" } as CSSProperties}
            className={cn(
              "relative grid size-7 cursor-default place-items-center rounded-full pointer-coarse:size-9",
              "transition-[box-shadow] duration-150",
              EASE,
              "has-checked:shadow-[inset_0_0_0_2px_var(--site-heading)]",
              "has-focus-visible:shadow-[0_0_0_2px_var(--site-focus)] has-checked:has-focus-visible:shadow-[inset_0_0_0_2px_var(--site-heading),0_0_0_2px_var(--site-focus)]",
              // 44px to a finger.
              "pointer-coarse:before:absolute pointer-coarse:before:-inset-1 pointer-coarse:before:content-['']",
            )}
          >
            <input type="radio" name={name} value={option.value} checked={value === option.value} onChange={() => onChange(option.value)} className="sr-only" />
            <span
              aria-hidden
              className="size-5 rounded-full bg-(--swatch) shadow-[inset_0_0_0_1px_var(--cfg-swatch-edge),inset_0_0_0_3px_var(--swatch-ring)] pointer-coarse:size-[26px]"
            />
            <span className="sr-only">{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/* ── Buttons ─────────────────────────────────────────────────────────── */

/** A ghost icon button: 28px, 44px to a finger. Name it with `label`. */
export function IconButton({ label, className, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      {...props}
      className={cn(
        "relative grid size-7 shrink-0 place-items-center rounded-[8px] text-site-muted [&_svg]:size-4",
        "transition-[color,background-color,scale] duration-150 active:scale-[.92] disabled:opacity-40 disabled:active:scale-100",
        "[@media(hover:hover)_and_(pointer:fine)]:enabled:hover:text-site-heading",
        "[@media(hover:hover)_and_(pointer:fine)]:enabled:hover:bg-[color-mix(in_srgb,var(--site-heading)_6%,transparent)]",
        "pointer-coarse:size-9",
        EASE,
        FOCUS,
        "pointer-coarse:before:absolute pointer-coarse:before:-inset-1 pointer-coarse:before:content-['']",
        className,
      )}
    >
      {children}
    </button>
  );
}

/** Harry's secondary: white with a fine ring and a small drop (in dark, a step lighter with a solid edge). */
export function SecondaryButton({ className, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        "relative inline-flex h-7 shrink-0 items-center justify-center gap-1.5 rounded-[8px] bg-site-card px-2.5 text-[13px] leading-5 font-medium text-site-heading shadow-site-button",
        "transition-[scale,background-color,opacity] duration-150 active:scale-[.97] disabled:opacity-50 disabled:active:scale-100",
        "pointer-coarse:h-9 pointer-coarse:px-3.5 pointer-coarse:text-[15px] [&_svg]:size-3.5 [&_svg]:text-site-muted",
        EASE,
        FOCUS,
        TOUCH_HIT,
        "pointer-coarse:before:-inset-y-1",
        className,
      )}
    >
      {children}
    </button>
  );
}

/** A text field as a well: sunk into the panel, no border. 16px text on touch screens, so phones don't zoom. */
export const FIELD = cn(
  "h-8 min-w-0 rounded-[8px] border-0 bg-(--site-segment-track) px-2.5 text-[13px] leading-5 text-site-ink placeholder:text-site-muted",
  "transition-[background-color,box-shadow] duration-150 disabled:opacity-60",
  "focus:bg-(--cfg-well-focus) focus-visible:shadow-[0_0_0_2px_var(--site-focus)] outline-none",
  "pointer-coarse:h-11 pointer-coarse:text-[16px]",
  EASE,
);
