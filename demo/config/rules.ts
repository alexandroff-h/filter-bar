// CSS rules for two layouts, written once for the demo and for the code a
// developer copies. `scope` is what they hang from: in the demo, the deals
// section with the matching data attribute (./themes.ts); in generated code,
// nothing, so they apply to every filter bar on the page.
//
// They read only the bar's public variables, each with the shadcn token the
// bar itself falls back to, so they work with or without a theme.

const ink = "var(--filter-bar-ink, var(--foreground))";
const muted = "var(--filter-bar-muted, var(--muted-foreground))";
const accent = "var(--filter-bar-accent, var(--primary))";
const ring = "var(--filter-bar-ring, var(--ring))";
const line = "var(--filter-bar-divider, var(--border))";
const lineWidth = "var(--filter-bar-divider-width, 1px)";

const at = (scope: string, selector: string) => (scope ? `${scope} ${selector}` : selector);

/**
 * Presets as view tabs: plain text in a row over a hairline; the open view
 * is ink with an accent underline on it, the others muted with a quiet
 * underline on hover. Each count is a small badge; the open tab's takes the
 * chips' fill. Pair with the tab classNames in ./resolve.ts.
 */
export function tabsRules(scope: string): string {
  const preset = at(scope, '[data-slot="filter-bar-preset"]');
  const pressed = `${preset}[aria-pressed="true"]`;
  const count = at(scope, '[data-slot="filter-bar-preset-count"]');
  return `/* Presets as tabs: the row's hairline, the open tab's underline. These
   rules win over the bar's own classes in every state (hover, focus). */
${at(scope, '[data-slot="filter-bar-presets"]')} {
  box-shadow: inset 0 calc(-1 * ${lineWidth}) 0 ${line};
}
${preset} {
  background-color: transparent;
  color: ${muted};
  box-shadow: none;
}
${pressed} {
  color: ${ink};
  box-shadow: inset 0 -2px 0 ${accent};
}
@media (hover: hover) and (pointer: fine) {
  ${preset}:not([aria-pressed="true"]):hover {
    color: ${ink};
    box-shadow: inset 0 -2px 0 color-mix(in srgb, ${ink} 16%, transparent);
  }
}
/* A tab is already 44px tall: no extra touch area reaching past it. */
${preset}::before {
  content: none;
}
/* The focus ring hugs the label, inside the row's scroll box, so it's never cut off. */
${preset}::after {
  content: "";
  position: absolute;
  inset: 8px 0;
  border-radius: 6px;
  pointer-events: none;
}
${preset}:focus-visible::after {
  box-shadow: 0 0 0 2px ${ring};
}
/* Counts as small badges. */
${count} {
  display: inline-flex;
  min-width: 20px;
  height: 18px;
  align-items: center;
  justify-content: center;
  padding-inline: 6px;
  border-radius: 9999px;
  background-color: color-mix(in srgb, ${ink} 6%, transparent);
  color: ${muted};
  font-size: 12px;
  line-height: 16px;
}
${at(scope, '[aria-pressed="true"] > [data-slot="filter-bar-preset-count"]')} {
  background-color: var(--filter-bar-fill, color-mix(in srgb, ${ink} 8%, transparent));
  color: var(--filter-bar-chip-muted, ${muted});
}
@media (max-width: 639.98px) {
  ${count} {
    height: 20px;
    font-size: 13px;
  }
}`;
}

/**
 * The bar as a card's toolbar: flush, no box, its only edge the hairline
 * under it, which turns to the ring colour while you type. On phones the
 * suggestions are a panel joined to the toolbar, edged along the bottom
 * only. Pair with the toolbar classNames in ./resolve.ts.
 */
export function toolbarRules(scope: string): string {
  const bar = at(scope, '[data-slot="filter-bar-bar"]');
  return `/* The bar as a toolbar: one hairline under it, the ring colour while typing. */
${bar} {
  box-shadow: inset 0 calc(-1 * ${lineWidth}) 0 ${line};
}
${bar}:has([data-slot="filter-bar-input"]:focus) {
  box-shadow: inset 0 -1px 0 ${ring};
}
@media (max-width: 639.98px) {
  ${at(scope, '[data-slot="filter-bar-suggestions"]')} {
    box-shadow:
      0 ${lineWidth} 0 0 var(--filter-bar-border, var(--border)),
      0 3px 3px -3px color-mix(in srgb, var(--filter-bar-shadow-color, #000000) 16%, transparent);
  }
}`;
}
