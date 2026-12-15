// The share frame, shared by the link preview picture (share-image.tsx) and
// the preview video's stage (video-stage.tsx), so the video's poster frame and
// the picture line up exactly: the page's colours, the blueprint rails and
// rule, Harry's mark and the seeded dotted grid. Plain data, no fonts or
// files, so it loads in the browser as well as at build time.

export const SHARE_SIZE = { width: 1200, height: 630 };

export const W = SHARE_SIZE.width;
export const H = SHARE_SIZE.height;

// The page's colours (app/site.css, light).
export const NAVY = "#0e2c4d"; // --site-heading
export const BLUE = "#0376f4"; // --site-heading-accent
export const MUTED = "#56687c"; // --site-muted
export const RAIL = "#dfe3e8"; // --site-rail
export const TICK = "#6b7b8c"; // --site-tick
export const DOT = "#0e2c4d"; // --site-grid-dot
export const SLASH = "#9aa7b4";

// The frame: rails left and right, the nav's rule along the top.
export const LEFT = 80;
export const RIGHT = W - 80;
export const TOP = 72;

/** Harry's HA mark, one path (from alexandroff.design's favicon), 28×20. */
export const MARK =
  "M0 15.2893V11.4876H4.25L8.16667 0H12.1667L8.25 11.4876H12.5L16.75 0H20.5833L23.8333 8.84297H19.8333L18.6667 5.86777L16.5833 11.4876H24.8333L28 20H23.9167L22.1667 15.2893H15.1667L13.4167 20H9.33333L11.0833 15.2893H7L5.41667 20H1.33333L3 15.2893H0Z";

/** The rails, the rule and its ticks, as SVG path data in the 1200×630 frame. */
export const FRAME_LINES = {
  rails: `M${LEFT - 0.5} ${TOP}V${H}M${RIGHT + 0.5} ${TOP}V${H}`,
  rule: `M${LEFT} ${TOP + 0.5}H${RIGHT}`,
  ruleOut: `M0 ${TOP + 0.5}H${LEFT - 1}M${RIGHT + 1} ${TOP + 0.5}H${W}`,
  ticks: `M${LEFT - 2} ${TOP + 0.5}h3M${RIGHT - 1} ${TOP + 0.5}h3`,
};

/* ── The dotted grid ──────────────────────────────────────────────────── */

// Drawn like the hero's (flicker-grid.tsx): 3px squares 9px apart, each at
// its own strength up to 20%, clear in the middle and building up toward the
// edges. Seeded, so it's the same on every build. Squares of the same
// strength share one path, which keeps the SVG small.
const SQUARE = 3;
const PITCH = 9;
const MAX = 0.2;

function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gridPaths() {
  const w = RIGHT - LEFT;
  const h = H - TOP;
  const cols = Math.floor((w - SQUARE) / PITCH) + 1;
  const rows = Math.floor((h - SQUARE) / PITCH) + 1;
  const ox = LEFT + Math.floor((w - ((cols - 1) * PITCH + SQUARE)) / 2);
  const oy = TOP + Math.floor((h - ((rows - 1) * PITCH + SQUARE)) / 2);
  // The clear middle: an ellipse around the headline and the bar.
  const cx = W / 2;
  const cy = TOP + h * 0.5;
  const rx = w * 0.56;
  const ry = h * 0.62;
  const random = seeded(20261214);
  const buckets = new Map<number, string[]>();
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = ox + c * PITCH;
      const y = oy + r * PITCH;
      const d = Math.hypot((x + 1.5 - cx) / rx, (y + 1.5 - cy) / ry);
      const t = Math.min(1, Math.max(0, (d - 0.62) / 0.5));
      const fade = t * t * (3 - 2 * t);
      const alpha = Math.round(random() * MAX * fade * 100);
      if (alpha < 1) continue;
      const list = buckets.get(alpha) ?? [];
      list.push(`M${x} ${y}h${SQUARE}v${SQUARE}h-${SQUARE}z`);
      buckets.set(alpha, list);
    }
  }
  return [...buckets].map(([alpha, parts]) => ({ opacity: alpha / 100, d: parts.join("") }));
}
