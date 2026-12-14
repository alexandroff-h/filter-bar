"use client";

// The site's switchers for the demo: which theme the window starts from
// (Theme 1, 2, 3) and light or dark for the whole page. Both are the site's
// segmented control; their radios are marked for the boot script, so a
// reload shows the saved choice before React loads.

import { Moon, Sun } from "lucide-react";
import type { ReactNode } from "react";
import { setBase, useDemoTheme } from "./config/store";
import { Segmented, type SegmentedOption } from "./site/segmented";
import { MODES, THEMES, type Mode, type ThemeId } from "./theme";
import { setDemoMode, useDemoMode } from "./theme-store";

const THEME_OPTIONS: SegmentedOption<ThemeId>[] = THEMES.map((theme) => ({ value: theme.id, label: theme.label }));

/** Theme 1, 2 or 3. Picking one resets every configurator choice to that theme's. */
export function ThemeSwitcher({ className }: { className?: string }) {
  const theme = useDemoTheme();
  return <Segmented legend="Theme" options={THEME_OPTIONS} value={theme} onChange={setBase} equal sync="theme" className={className} />;
}

const MODE_ICONS: Record<Mode, ReactNode> = {
  light: <Sun aria-hidden />,
  dark: <Moon aria-hidden />,
};

const MODE_OPTIONS: SegmentedOption<Mode>[] = MODES.map((mode) => ({ value: mode.id, label: mode.label, icon: MODE_ICONS[mode.id], iconOnly: true }));

/** Light or dark, for the whole page. Until one is picked, it shows the system's. */
export function ModeSwitcher({ className }: { className?: string }) {
  const mode = useDemoMode();
  return <Segmented legend="Appearance" options={MODE_OPTIONS} value={mode} onChange={setDemoMode} reselect sync="mode" className={className} />;
}
