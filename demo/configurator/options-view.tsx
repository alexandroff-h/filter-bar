"use client";

// The configurator's settings, in ART's order: Start from, Look, Chips,
// Presets, Layout, Behaviour. Each writes through the store (setBase,
// update), and the demo follows at once.

import { useId } from "react";
import { cn } from "@/lib/utils";
import type { Filter } from "@/registry/filter-bar";
import {
  ACCENT_IDS,
  ACCENTS,
  BAR_STYLE_IDS,
  BAR_STYLES,
  CHIP_SHAPE_IDS,
  CORNERS,
  CORNERS_IDS,
  DENSITIES,
  DENSITY_IDS,
  FONT_IDS,
  FONTS,
  MAX_VISIBLE_CHIPS,
  PRESET_STYLE_IDS,
  PRESET_STYLES,
  UNDO_TIMEOUTS,
  VIEW_IDS,
  VIEWS,
  WORDING_IDS,
  WORDINGS,
  type ChipShapeId,
  type WordingId,
} from "../config/options";
import { filterLabel } from "../config/preset-editor";
import { setBase, update, useDemoConfig } from "../config/store";
import { DiscardedNotice } from "../discarded-notice";
import { Segmented, type SegmentedOption } from "../site/segmented";
import { THEMES, type ThemeId } from "../theme";
import { useDemoMode } from "../theme-store";
import { Group, HINT, Row, Stepper, Swatches, Switch } from "./controls";
import { PresetsEditor } from "./presets-editor";

const options = <T extends string>(ids: readonly T[], label: (id: T) => string): SegmentedOption<T>[] => ids.map((id) => ({ value: id, label: label(id) }));

const THEME_OPTIONS = options(
  THEMES.map((theme) => theme.id),
  (id) => THEMES.find((theme) => theme.id === id)!.label,
);
const CORNER_OPTIONS = options(CORNERS_IDS, (id) => CORNERS[id].label);
const DENSITY_OPTIONS = options(DENSITY_IDS, (id) => DENSITIES[id].label);
const FONT_OPTIONS = options(FONT_IDS, (id) => FONTS[id].label);
// "Segmented" names the control the chips sit beside; to a visitor they're divided boxes.
const SHAPE_LABELS: Record<ChipShapeId, string> = { segmented: "Divided", pill: "Pill" };
const SHAPE_OPTIONS = options(CHIP_SHAPE_IDS, (id) => SHAPE_LABELS[id]);
const WORDING_OPTIONS = options(WORDING_IDS, (id) => WORDINGS[id].label);
const PRESET_STYLE_OPTIONS = options(PRESET_STYLE_IDS, (id) => PRESET_STYLES[id].label);
const BAR_STYLE_OPTIONS = options(BAR_STYLE_IDS, (id) => BAR_STYLES[id].label);
const VIEW_OPTIONS = options(VIEW_IDS, (id) => VIEWS[id].label);
const UNDO_OPTIONS = UNDO_TIMEOUTS.map((ms) => ({ value: String(ms), label: `${ms / 1000}s` }));

/** Two chips that read differently in each wording. */
const WORDING_SAMPLES: Filter[] = [
  { field: "value", op: "gt", value: 50000 },
  { field: "stage", op: "is_not", value: ["Lost"] },
];
const wordingSample = (wording: WordingId) => WORDING_SAMPLES.map((filter) => `“${filterLabel(filter, wording)}”`).join(" · ");

export function OptionsView({ desktop, announce }: { desktop: boolean; announce: (message: string) => void }) {
  const config = useDemoConfig();
  const mode = useDemoMode();
  const id = useId();
  const size = desktop ? "sm" : "md";
  // Phones: segmented controls take the full width under their label, as on an iPhone.
  const stack = !desktop;
  const ids = {
    icons: `${id}-icons`,
    counts: `${id}-counts`,
    countsHint: `${id}-counts-hint`,
    chips: `${id}-chips`,
    presets: `${id}-presets`,
    presetCounts: `${id}-preset-counts`,
    hotkey: `${id}-hotkey`,
    hotkeyHint: `${id}-hotkey-hint`,
    wordingHint: `${id}-wording-hint`,
    chipsHint: `${id}-chips-hint`,
  };
  // Each accent as the demo will show it in this mode: in dark, Navy and Black turn over to pale fills.
  // Their focus ring tells them apart, as it does in the demo: blue for Navy, grey for Black.
  const swatches = ACCENT_IDS.map((accent) => ({ value: accent, label: ACCENTS[accent].label, color: ACCENTS[accent][mode].solid, ring: ACCENTS[accent][mode].ring }));

  return (
    <>
      <Group legend="Start from">
        <div data-undo-scope className="pt-1.5 pb-1">
          <Segmented legend="Theme" options={THEME_OPTIONS} value={config.base} onChange={(theme: ThemeId) => setBase(theme)} size={size} block />
          <DiscardedNotice className={cn(HINT, "mt-1.5")} />
        </div>
      </Group>

      <Group legend="Look">
        {/* Phones: the swatches don't fit beside the label, so they stack under it like the other controls
            instead of wrapping to the right edge. */}
        <Row
          label={
            <>
              Accent <span className="text-site-muted">{ACCENTS[config.accent].label}</span>
            </>
          }
          stack={stack}
        >
          <Swatches legend="Accent" options={swatches} value={config.accent} onChange={(accent) => update({ accent })} />
        </Row>
        <Row label="Corners" stack={stack}>
          <Segmented legend="Corners" options={CORNER_OPTIONS} value={config.corners} onChange={(corners) => update({ corners })} size={size} block={stack} />
        </Row>
        <Row label="Density" stack={stack}>
          <Segmented legend="Density" options={DENSITY_OPTIONS} value={config.density} onChange={(density) => update({ density })} size={size} block={stack} />
        </Row>
        <Row label="Font" stack={stack}>
          <Segmented legend="Font" options={FONT_OPTIONS} value={config.font} onChange={(font) => update({ font })} size={size} block={stack} />
        </Row>
      </Group>

      <Group legend="Chips">
        <Row label="Shape" stack={stack}>
          <Segmented legend="Chip shape" options={SHAPE_OPTIONS} value={config.chipShape} onChange={(chipShape) => update({ chipShape })} size={size} block={stack} equal />
        </Row>
        <Row label="Field icons" htmlFor={ids.icons}>
          <Switch id={ids.icons} checked={config.fieldIcons} onChange={(fieldIcons) => update({ fieldIcons })} />
        </Row>
        <Row label="Wording" stack={stack} hint={wordingSample(config.wording)} hintId={ids.wordingHint}>
          <Segmented
            legend="Wording"
            options={WORDING_OPTIONS}
            value={config.wording}
            onChange={(wording) => update({ wording })}
            size={size}
            block={stack}
            describedBy={ids.wordingHint}
          />
        </Row>
        <Row label="Live counts" htmlFor={ids.counts} hint="How many deals each suggestion and option gives." hintId={ids.countsHint}>
          <Switch id={ids.counts} checked={config.showCounts} onChange={(showCounts) => update({ showCounts })} describedBy={ids.countsHint} />
        </Row>
        {/* Phones never fold the chips: the setting would do nothing there. */}
        <Row label="Chips before “+N more”" htmlFor={ids.chips} hint="Only once the chips need more than two lines." hintId={ids.chipsHint} className="max-sm:hidden">
          <Stepper
            id={ids.chips}
            describedBy={ids.chipsHint}
            value={config.maxVisibleChips}
            min={MAX_VISIBLE_CHIPS.min}
            max={MAX_VISIBLE_CHIPS.max}
            onChange={(maxVisibleChips) => update({ maxVisibleChips })}
            decrementLabel="Fewer chips"
            incrementLabel="More chips"
          />
        </Row>
      </Group>

      <Group legend="Presets">
        <Row label="Show presets" htmlFor={ids.presets}>
          <Switch id={ids.presets} checked={config.presets.enabled} onChange={(enabled) => update({ presets: { enabled } })} />
        </Row>
        {config.presets.enabled ? (
          <>
            <Row label="Style" stack={stack}>
              <Segmented
                legend="Preset style"
                options={PRESET_STYLE_OPTIONS}
                value={config.presets.style}
                onChange={(style) => update({ presets: { style } })}
                size={size} block={stack}
                equal
              />
            </Row>
            <Row label="Counts on presets" htmlFor={ids.presetCounts}>
              <Switch id={ids.presetCounts} checked={config.presets.showCounts} onChange={(showCounts) => update({ presets: { showCounts } })} />
            </Row>
            <PresetsEditor announce={announce} />
          </>
        ) : null}
      </Group>

      <Group legend="Layout">
        <Row label="Bar" stack={stack}>
          <Segmented legend="Bar style" options={BAR_STYLE_OPTIONS} value={config.barStyle} onChange={(barStyle) => update({ barStyle })} size={size} block={stack} equal />
        </Row>
        <Row label="View" stack={stack}>
          <Segmented legend="View" options={VIEW_OPTIONS} value={config.view} onChange={(view) => update({ view })} size={size} block={stack} equal />
        </Row>
      </Group>

      <Group legend="Behaviour">
        <Row label="“/” jumps to the bar" htmlFor={ids.hotkey} hint="And “F”. Turn it off if your app uses these keys." hintId={ids.hotkeyHint}>
          <Switch id={ids.hotkey} checked={config.hotkey} onChange={(hotkey) => update({ hotkey })} describedBy={ids.hotkeyHint} />
        </Row>
        <Row label="Undo stays for" stack={stack}>
          <Segmented
            legend="Undo stays for"
            options={UNDO_OPTIONS}
            value={String(config.undoTimeout)}
            onChange={(ms) => update({ undoTimeout: Number(ms) })}
            size={size} block={stack}
            equal
          />
        </Row>
      </Group>
    </>
  );
}
