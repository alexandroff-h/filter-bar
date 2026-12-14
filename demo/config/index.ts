// The demo's configuration: types, Theme 1/2/3 presets, the live store,
// resolve() for the demo, codegen() for the code a developer copies.
// See each module for details.

export * from "./types";
export * from "./options";
export { ALL_DEALS, CUSTOM_VIEW, DEFAULT_CONFIG, DEFAULT_PRESET_ITEMS, PLACEHOLDER, THEME_PRESETS, VIEW_MESSAGES, VIEW_PLACEHOLDER } from "./presets";
export { applyPatch, cleanLabel, isEdited, sameConfig, validateConfig, validPresetItem } from "./validate";
export { classNamesFor, dealFieldsWithoutIcons, overrideVars, resolve, resolveBarProps, resolveCssVars, resolveLayout, toCssText } from "./resolve";
export type { DemoBarProps, DemoLayout, ResolvedDemo } from "./resolve";
export { codegen, usageSource, type GeneratedCode } from "./codegen";
export { getConfig, getEdited, reset, setBase, subscribeConfig, update, useDemoConfig, useDemoConfigEdited, useDemoTheme } from "./store";
export { getCurrentFilters, publishFilters, useCurrentFilters } from "./current-filters";
export {
  addPreset,
  checkSave,
  filterLabel,
  movePreset,
  newPresetId,
  removePreset,
  renamePreset,
  sameFilterSet,
  savableFilters,
  suggestLabel,
  type SaveCheck,
} from "./preset-editor";
