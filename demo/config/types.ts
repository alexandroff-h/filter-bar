// The demo's whole configuration: one plain, serialisable object. The
// configurator edits it; resolve() turns it into the bar's props, inline CSS
// variables and the layout; codegen() turns it into the code a developer
// copies. Theme 1, 2 and 3 are presets of it (./presets.ts).

import type { Filter } from "@/registry/filter-bar";
import type { ThemeId } from "../theme";
import type {
  AccentId,
  BarStyleId,
  ChipShapeId,
  CornersId,
  DensityId,
  FontId,
  PresetStyleId,
  ViewId,
  WordingId,
} from "./options";

/** A preset as the configurator edits it. The label is plain text, so it can be saved. */
export type PresetItem = {
  /** Stable and unique within the list. Used as the React key and in tests. */
  id: string;
  label: string;
  /** Replace the current filters. Checked against the deal fields when loaded. */
  filters: Filter[];
};

export type PresetsConfig = {
  /** Off: no presets at all (the bar gets `presets={[]}`). */
  enabled: boolean;
  style: PresetStyleId;
  /** How many deals each preset gives, beside its label. */
  showCounts: boolean;
  /** The developer's presets, in order. Tabs add an “All deals” tab before them. */
  items: PresetItem[];
};

export type DemoConfig = {
  /** Start from: the theme whose CSS styles the window. */
  base: ThemeId;

  // Look
  accent: AccentId;
  corners: CornersId;
  density: DensityId;
  font: FontId;

  // Chips
  chipShape: ChipShapeId;
  /** Each field's icon in menus and chips. */
  fieldIcons: boolean;
  wording: WordingId;
  /** Live counts beside suggestions and in menus. */
  showCounts: boolean;
  /** Chips shown before the rest collapse into “+N more”. */
  maxVisibleChips: number;

  presets: PresetsConfig;

  // Layout
  barStyle: BarStyleId;
  /** Table or cards. Not a look: it doesn't count as an edit, and it survives a theme change and Reset. */
  view: ViewId;

  // Behaviour
  /** The “/” and “F” keys focus the bar from anywhere on the page. */
  hotkey: boolean;
  /** How long Undo stays after a removal, in ms. */
  undoTimeout: number;
};

/** What update() takes: any knob but the base (use setBase), presets merged one level deep. */
export type DemoConfigPatch = Partial<Omit<DemoConfig, "base" | "presets">> & {
  presets?: Partial<PresetsConfig>;
};
