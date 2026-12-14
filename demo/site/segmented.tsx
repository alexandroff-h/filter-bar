"use client";

// The site's segmented control (Harry's site: a grey track, the chosen
// segment raised in white; in dark, a step-lighter segment with a solid
// edge). For the theme, view, mode and install tabs, and for every choice in
// the configurator.
//
// Native radio buttons in a fieldset: one Tab stop, the arrow keys move and
// pick, screen readers hear "<legend>, radio group, 2 of 3". Labels never
// change weight when chosen, so nothing shifts under the pointer.

import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export type SegmentedOption<T extends string> = {
  value: T;
  /** What the segment says, and what screen readers hear. */
  label: string;
  /** Shown before the label, or alone with `iconOnly` (the label is still the radio's name). */
  icon?: ReactNode;
  iconOnly?: boolean;
  disabled?: boolean;
};

export type SegmentedProps<T extends string> = {
  /** The group's name for screen readers ("Theme", "View"). Hidden unless `showLegend`. */
  legend: string;
  showLegend?: boolean;
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** sm: 28px tall, for toolbars and the configurator. md: 36px, for page-level tabs. */
  size?: "sm" | "md";
  /** Every segment as wide as the widest, so picking one never resizes the control. */
  equal?: boolean;
  /** Fill the container's width (segments share it equally). */
  block?: boolean;
  /**
   * A click on the segment that's already chosen still calls onChange. For
   * light/dark: with nothing saved, clicking Light on a light system saves Light.
   */
  reselect?: boolean;
  /**
   * Marks the radios for the boot script (switcherBootScript in demo/theme.ts),
   * which checks the saved option before React loads. Only for the theme,
   * mode and view switchers.
   */
  sync?: "theme" | "mode" | "view";
  /** The id of a line that explains the choices (aria-describedby on the group). */
  describedBy?: string;
  className?: string;
};

const SIZES = {
  sm: {
    track: "rounded-[9px] p-0.5 gap-0.5",
    // Phones: never under 15px text.
    segment: "h-6 rounded-[7px] px-2.5 text-[13px] leading-5 max-sm:text-[15px] [&_svg]:size-3.5",
    icon: "w-8 px-0",
  },
  md: {
    track: "rounded-[11px] p-[3px] gap-[3px]",
    segment: "h-[30px] rounded-[8px] px-3.5 text-[14px] leading-5 max-sm:text-[15px] [&_svg]:size-4",
    icon: "w-10 px-0",
  },
} as const;

export function Segmented<T extends string>({
  legend,
  showLegend = false,
  options,
  value,
  onChange,
  size = "sm",
  equal = false,
  block = false,
  reselect = false,
  sync,
  describedBy,
  className,
}: SegmentedProps<T>) {
  const name = useId();
  const sizes = SIZES[size];
  return (
    <fieldset data-slot="segmented" aria-describedby={describedBy} className={cn("m-0 min-w-0 shrink-0 border-0 p-0", block ? "block w-full" : "inline-block align-middle", className)}>
      {/* Floated, so it lays out as a normal line above the track instead of on a fieldset border. */}
      <legend className={showLegend ? "float-left mb-1.5 w-full p-0 text-[13px] leading-5 font-medium text-site-muted" : "sr-only"}>{legend}</legend>
      <div
        className={cn(
          "clear-left items-center bg-(--site-segment-track)",
          sizes.track,
          equal || block ? "grid auto-cols-fr grid-flow-col" : "flex",
          block ? "w-full" : "w-max",
        )}
      >
        {options.map((option) => (
          <label
            key={option.value}
            className={cn(
              "relative flex min-w-0 cursor-default items-center justify-center gap-1.5 font-medium whitespace-nowrap text-(--site-segment-ink) select-none",
              sizes.segment,
              option.iconOnly && sizes.icon,
              // Touch screens: a 44px tall hit area that stays inside the segment's own width.
              "pointer-coarse:before:absolute pointer-coarse:before:inset-x-0 pointer-coarse:before:-inset-y-2.5 pointer-coarse:before:content-['']",
              size === "md" && "pointer-coarse:before:-inset-y-[7px]",
              "transition-[color,background-color,box-shadow] duration-150 ease-[cubic-bezier(.23,1,.32,1)]",
              "[@media(hover:hover)_and_(pointer:fine)]:hover:text-(--site-segment-ink-active)",
              "has-checked:bg-(--site-segment-fill) has-checked:text-(--site-segment-ink-active) has-checked:shadow-(--site-segment-shadow)",
              "has-focus-visible:shadow-[0_0_0_2px_var(--site-focus)] has-checked:has-focus-visible:shadow-[0_0_0_2px_var(--site-focus)]",
              "has-disabled:opacity-50",
            )}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              disabled={option.disabled}
              data-sync={sync}
              onChange={() => onChange(option.value)}
              onClick={reselect ? () => value === option.value && onChange(option.value) : undefined}
              className="sr-only"
            />
            {option.icon}
            {option.iconOnly ? <span className="sr-only">{option.label}</span> : <span className="truncate">{option.label}</span>}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
