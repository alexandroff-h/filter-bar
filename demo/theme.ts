// Light/dark mode (the whole page) and the demo window's theme. Plain data
// and pure helpers, so the server, the boot scripts and the tests can all
// use them. The live stores are ./theme-store.ts (mode) and
// ./config/store.ts (theme and every other configurator choice).
//
// Mode: data-mode on <html>, set in <head> before the first paint. Theme:
// data-theme on the demo window's wrapper (#demo-theme), set by a script
// that is the wrapper's first child (./theme-scope.tsx).

import { VIEW_IDS } from "./config/options";

export const THEMES = [
  { id: "theme-1", label: "Theme 1" },
  { id: "theme-2", label: "Theme 2" },
  { id: "theme-3", label: "Theme 3" },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];

export const THEME_STORAGE_KEY = "filter-bar-demo-theme";
export const THEME_SCOPE_ID = "demo-theme";
export const DEFAULT_THEME: ThemeId = "theme-1";

/** The configurator's choices (./config/store.ts). Its `base` always matches the saved theme. */
export const CONFIG_STORAGE_KEY = "filter-bar-demo-config";
/** Bump when DemoConfig changes shape: an older saved configuration then falls back to its theme's preset. */
export const CONFIG_VERSION = 1;

/** Ids saved by earlier versions of the demo, and the theme each one became. */
const RENAMED: Record<string, ThemeId> = { neutral: "theme-1", alexandroff: "theme-2", saas: "theme-3" };

export const isTheme = (value: unknown): value is ThemeId => THEMES.some((theme) => theme.id === value);

/** A saved value as a theme: old ids map to their new name, anything else is the default. */
export function themeFromStorage(value: string | null): ThemeId {
  if (isTheme(value)) return value;
  return (value !== null && Object.hasOwn(RENAMED, value) && RENAMED[value]) || DEFAULT_THEME;
}

export const MODES = [
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
] as const;

export type Mode = (typeof MODES)[number]["id"];

export const MODE_STORAGE_KEY = "filter-bar-demo-mode";
/** What the server renders, before the boot script reads the saved mode or the system's. */
export const DEFAULT_MODE: Mode = "light";
export const SYSTEM_DARK_QUERY = "(prefers-color-scheme: dark)";

export const isMode = (value: unknown): value is Mode => MODES.some((mode) => mode.id === value);

/** A saved mode, or null when nothing valid is saved (then the system decides). */
export function modeFromStorage(value: string | null): Mode | null {
  return isMode(value) ? value : null;
}

/** The mode to show: a saved choice wins, else the system's. */
export function resolveMode(saved: string | null, systemDark: boolean): Mode {
  return modeFromStorage(saved) ?? (systemDark ? "dark" : "light");
}

/**
 * The browser's bar (theme-color) in each mode: the page's own colour,
 * --site-page in app/site.css, as on alexandroff.design.
 */
export const THEME_COLORS: Record<Mode, string> = { light: "#ffffff", dark: "#081829" };

const THEME_COLOR_SELECTOR = 'meta[name="theme-color"]';

/**
 * Points the browser's bar at the mode on screen, not the system's setting.
 * The page has two theme-color tags, one per system setting (app/layout.tsx,
 * for visitors without JavaScript); both get the mode's colour, so whichever
 * the browser picks is right.
 */
export function applyThemeColor(mode: Mode) {
  for (const meta of document.querySelectorAll<HTMLMetaElement>(THEME_COLOR_SELECTOR)) {
    if (meta.content !== THEME_COLORS[mode]) meta.setAttribute("content", THEME_COLORS[mode]);
  }
}

const json = JSON.stringify;

/**
 * In <head> (app/layout.tsx): puts the mode on <html> before anything
 * paints, so the page, its overscroll and native controls are never the
 * wrong colour, and gives the browser's bar the mode's colour. Mirrors
 * resolveMode and applyThemeColor.
 */
export const modeBootScript = `(function(){var m;try{m=localStorage.getItem(${json(MODE_STORAGE_KEY)})}catch(e){m=null}if(${json(
  MODES.map((mode) => mode.id),
)}.indexOf(m)<0){try{m=matchMedia(${json(SYSTEM_DARK_QUERY)}).matches?"dark":"light"}catch(e){m=${json(DEFAULT_MODE)}}}document.documentElement.setAttribute("data-mode",m);var c=${json(
  THEME_COLORS,
)}[m],t=document.querySelectorAll(${json(THEME_COLOR_SELECTOR)});for(var i=0;i<t.length;i++)t[i].setAttribute("content",c)})()`;

/**
 * Checks the switchers' radios (inputs marked data-sync="mode" | "theme" |
 * "view", see demo/site/segmented.tsx) that are already in the page, from
 * the attributes the boot scripts set. The server renders Theme 1, Light
 * and Table; this runs before the page paints, so a reload in Theme 2 or
 * Dark never shows the wrong option until React loads. React keeps a
 * radio's checked state while it hydrates, then renders the same choice
 * from its store.
 */
export const switcherBootScript = `(function(){var s=document.getElementById(${json(THEME_SCOPE_ID)}),v={mode:document.documentElement.getAttribute("data-mode"),theme:s&&s.getAttribute("data-theme"),view:s&&s.getAttribute("data-view")},o=document.querySelectorAll("input[data-sync]");for(var i=0;i<o.length;i++){var k=o[i].getAttribute("data-sync");if(v[k])o[i].checked=o[i].value===v[k]}})()`;

/**
 * The demo window wrapper's first child (./theme-scope.tsx): puts the saved
 * theme on it (re-saving an old id under its new name), the saved
 * configurator overrides for the current mode as its inline style, and the
 * saved view, then checks the switchers above it. Mirrors themeFromStorage
 * and the config store's read (./config/store.ts).
 */
export const themeBootScript = `(function(){var s=document.getElementById(${json(THEME_SCOPE_ID)});if(!s)return;function g(k){try{return localStorage.getItem(k)}catch(e){return null}}var t=g(${json(
  THEME_STORAGE_KEY,
)}),r=${json(RENAMED)};if(t&&Object.prototype.hasOwnProperty.call(r,t)){t=r[t];try{localStorage.setItem(${json(THEME_STORAGE_KEY)},t)}catch(e){}}if(${json(
  THEMES.map((theme) => theme.id),
)}.indexOf(t)<0)t=${json(DEFAULT_THEME)};s.setAttribute("data-theme",t);var m=document.documentElement.getAttribute("data-mode")==="dark"?"dark":"light";try{var c=JSON.parse(g(${json(
  CONFIG_STORAGE_KEY,
)}));if(c&&c.version===${CONFIG_VERSION}&&c.config&&c.config.base===t){if(c.css&&typeof c.css[m]==="string")s.style.cssText=c.css[m];if(${json(
  VIEW_IDS,
)}.indexOf(c.config.view)>-1)s.setAttribute("data-view",c.config.view)}}catch(e){}${switcherBootScript}})()`;
