// The link preview (Open Graph and X), drawn with next/og at build time: the
// page's hero as a product shot. Harry's nav strip, the blueprint rails and
// rule, the dotted grid building up toward the edges, the two-tone headline,
// and the bar as it looks in Theme 1 with a chip, a typed query and its
// suggestions, each with a count. The counts are the demo's real ones.
//
// Geist comes from fonts/: next/og reads TTF, not the WOFF2 that next/font
// serves. They're the official static files (geist 1.7.2, SIL Open Font
// License, fonts/OFL.txt) cut down to basic Latin, with the kerning table
// left out: next/og sizes each word without kerning but draws it with
// kerning, which leaves uneven gaps between words. Made with
//   pyftsubset Geist-Medium.ttf --unicodes="U+0020-007E,U+00A0,U+00B7,U+2018,U+2019,U+201C,U+201D,U+2026" \
//     --layout-features='*' --drop-tables+=GPOS,meta --output-file=Geist-Medium-subset.ttf

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import type { ReactNode } from "react";

export const SHARE_SIZE = { width: 1200, height: 630 };
export const SHARE_ALT = "Filter bar by Harry Alexandroff: a filter bar for data tables, with a count on every suggestion.";
export const SHARE_TYPE = "image/png";

const W = SHARE_SIZE.width;
const H = SHARE_SIZE.height;

// The page's colours (app/site.css, light).
const NAVY = "#0e2c4d"; // --site-heading
const BLUE = "#0376f4"; // --site-heading-accent
const MUTED = "#56687c"; // --site-muted
const RAIL = "#dfe3e8"; // --site-rail
const TICK = "#6b7b8c"; // --site-tick
const DOT = "#0e2c4d"; // --site-grid-dot

// Theme 1, the bar as it ships.
const INK = "#202020";
const SOFT = "#6f6f6f";
const RING = "#0275f4";

// The frame: rails left and right, the nav's rule along the top.
const LEFT = 80;
const RIGHT = W - 80;
const TOP = 72;

/** Harry's HA mark, one path (from alexandroff.design's favicon), 28×20. */
const MARK =
  "M0 15.2893V11.4876H4.25L8.16667 0H12.1667L8.25 11.4876H12.5L16.75 0H20.5833L23.8333 8.84297H19.8333L18.6667 5.86777L16.5833 11.4876H24.8333L28 20H23.9167L22.1667 15.2893H15.1667L13.4167 20H9.33333L11.0833 15.2893H7L5.41667 20H1.33333L3 15.2893H0Z";

/* ── The dotted grid ──────────────────────────────────────────────────── */

// Drawn like the hero's (flicker-grid.tsx): 3px squares 9px apart, each at
// its own strength up to 20%, clear in the middle and building up toward the
// edges. Seeded, so the image is the same on every build. Squares of the same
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

function gridPaths() {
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

/* ── Small parts ──────────────────────────────────────────────────────── */

/** A lucide icon at the bar's stroke. */
function Icon({ size, color, children, width = 2 }: { size: number; color: string; children: ReactNode; width?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}

function Divider() {
  return <div style={{ width: 1, alignSelf: "stretch", margin: "1px 0", background: "rgba(32,32,32,0.07)" }} />;
}

/** One suggestion row: icon, words, count. */
function Suggestion({ icon, children, count, active }: { icon: ReactNode; children: ReactNode; count: number; active?: boolean }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        height: 50,
        padding: "0 14px",
        gap: 12,
        borderRadius: 10,
        background: active ? "#f4f4f4" : "transparent",
      }}
    >
      <div style={{ display: "flex", width: 24, height: 24, alignItems: "center", justifyContent: "center" }}>{icon}</div>
      <div style={{ display: "flex", flex: 1, gap: 6 }}>{children}</div>
      {active ? (
        <Icon size={20} color={SOFT}>
          <path d="M20 4v7a4 4 0 0 1-4 4H4" />
          <path d="m9 10-5 5 5 5" />
        </Icon>
      ) : null}
      <div style={{ display: "flex", width: 34, justifyContent: "flex-end", color: SOFT }}>{count}</div>
    </div>
  );
}

/** The avatar the demo draws for an owner. */
function Avatar({ initials, color, size = 24 }: { initials: string; color: string; size?: number }) {
  return (
    <div
      style={{
        display: "flex",
        width: size,
        height: size,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: size,
        background: color,
        color: "#ffffff",
        fontSize: size * 0.44,
        fontWeight: 500,
      }}
    >
      {initials}
    </div>
  );
}

/** The table under the bar, filtered to Negotiation: its first rows, fading out. */
const ROWS = [
  { name: "Riverstone Group · Renewal", owner: "Farid", initials: "FA", color: "#0f766e", value: "$185,000" },
  { name: "Thistle Labs · Pilot", owner: "Anna", initials: "AK", color: "#c2410c", value: "$142,000" },
  { name: "Lumio Works · Enterprise rollout", owner: "Anna", initials: "AK", color: "#c2410c", value: "$98,000" },
];

function TableHint({ left, top, width }: { left: number; top: number; width: number }) {
  const cell = { display: "flex", alignItems: "center", gap: 10 } as const;
  const columns = (name: ReactNode, stage: ReactNode, owner: ReactNode, value: ReactNode, header?: boolean) => (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        height: header ? 44 : 52,
        padding: "0 22px",
        borderTop: header ? "none" : "1px solid rgba(32,32,32,0.07)",
        background: header ? "rgba(32,32,32,0.02)" : "transparent",
      }}
    >
      <div style={{ ...cell, width: 280 }}>{name}</div>
      <div style={{ ...cell, width: 150 }}>{stage}</div>
      <div style={{ ...cell, width: 140 }}>{owner}</div>
      <div style={{ ...cell, flex: 1, justifyContent: "flex-end" }}>{value}</div>
    </div>
  );
  return (
    <div
      style={{
        position: "absolute",
        left,
        top,
        width,
        height: H - top + 2,
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
        borderRadius: 12,
        background: "#ffffff",
        boxShadow: "0 0 0 1px rgba(32,32,32,0.09)",
        fontSize: 17,
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", color: SOFT, fontSize: 15 }}>
        {columns("Deal name", "Stage", "Owner", "Value", true)}
      </div>
      {ROWS.map((row) => (
        <div key={row.name} style={{ display: "flex", flexDirection: "column" }}>
          {columns(
            row.name,
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div style={{ width: 10, height: 10, borderRadius: 10, background: "#e5a01a" }} />
              <div style={{ display: "flex" }}>Negotiation</div>
            </div>,
            <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
              <Avatar initials={row.initials} color={row.color} size={22} />
              <div style={{ display: "flex" }}>{row.owner}</div>
            </div>,
            row.value,
          )}
        </div>
      ))}
      {/* The fade: rows dissolve into the page toward the bottom edge. */}
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: 80,
          background: "linear-gradient(to bottom, rgba(255,255,255,0), #ffffff 90%)",
        }}
      />
    </div>
  );
}

/* ── The image ────────────────────────────────────────────────────────── */

async function fonts() {
  // Whole paths, so the deploy's file tracing can find them.
  const [regular, medium] = await Promise.all([
    readFile(join(process.cwd(), "demo/site/og/fonts/Geist-Regular-subset.ttf")),
    readFile(join(process.cwd(), "demo/site/og/fonts/Geist-Medium-subset.ttf")),
  ]);
  return [
    { name: "Geist", data: regular, weight: 400 as const, style: "normal" as const },
    { name: "Geist", data: medium, weight: 500 as const, style: "normal" as const },
  ];
}

export async function renderShareImage() {
  const grid = gridPaths();
  // The bar, centred under the headline.
  const barWidth = 840;
  const barLeft = (W - barWidth) / 2;
  const barTop = 318;
  const barHeight = 64;
  // The list opens under the input, where "anna" starts, as in the bar.
  const listLeft = barLeft + 431;

  return new ImageResponse(
    (
      <div style={{ display: "flex", position: "relative", width: W, height: H, background: "#ffffff", fontFamily: "Geist", color: INK }}>
        {/* Grid, rails, rule and ticks in one layer. */}
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", top: 0, left: 0 }}>
          {grid.map((g) => (
            <path key={g.opacity} d={g.d} fill={DOT} fillOpacity={g.opacity} />
          ))}
          <path d={`M${LEFT - 0.5} ${TOP}V${H}M${RIGHT + 0.5} ${TOP}V${H}`} stroke={RAIL} strokeWidth={1} />
          <path d={`M${LEFT} ${TOP + 0.5}H${RIGHT}`} stroke={RAIL} strokeWidth={1} />
          <path d={`M0 ${TOP + 0.5}H${LEFT - 1}M${RIGHT + 1} ${TOP + 0.5}H${W}`} stroke={RAIL} strokeWidth={1} strokeDasharray="2 2" />
          <path d={`M${LEFT - 2} ${TOP + 0.5}h3M${RIGHT - 1} ${TOP + 0.5}h3`} stroke={TICK} strokeWidth={1} />
        </svg>

        {/* The nav: Harry's mark, a slash and the name; who made it on the right. */}
        <div style={{ position: "absolute", top: 0, left: LEFT + 32, right: W - RIGHT + 32, height: TOP, display: "flex", alignItems: "center" }}>
          <svg width={34} height={24} viewBox="0 0 28 20">
            <path d={MARK} fill={NAVY} />
          </svg>
          <svg width={14} height={28} viewBox="0 0 10 20" style={{ margin: "0 6px" }}>
            <path d="M7.5 2.5 2.5 17.5" stroke="#9aa7b4" strokeWidth={1.25} strokeLinecap="round" />
          </svg>
          <div style={{ fontSize: 23, fontWeight: 500, letterSpacing: "-0.02em", color: NAVY }}>Filter bar</div>
          <div style={{ display: "flex", marginLeft: "auto", fontSize: 20, color: MUTED, letterSpacing: "-0.01em" }}>
            by<span style={{ marginLeft: 6, fontWeight: 500, color: NAVY }}>Harry Alexandroff</span>
          </div>
        </div>

        {/* The headline, as in the hero. */}
        <div
          style={{
            position: "absolute",
            top: 128,
            left: LEFT,
            right: W - RIGHT,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            fontSize: 62,
            lineHeight: "70px",
            fontWeight: 500,
            letterSpacing: "-0.04em",
          }}
        >
          <div style={{ color: NAVY }}>A filter bar for data tables,</div>
          <div style={{ color: BLUE }}>with a count on every suggestion.</div>
        </div>

        {/* The bar, focused: a chip, then "anna" being typed. */}
        <div
          style={{
            position: "absolute",
            top: barTop,
            left: barLeft,
            width: barWidth,
            height: barHeight,
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "0 10px",
            borderRadius: 13,
            background: "#ffffff",
            boxShadow: `0 0 0 1.5px ${RING}, 0 0 0 6px rgba(2,117,244,0.14), 0 12px 32px -6px rgba(14,44,77,0.12)`,
            fontSize: 21,
          }}
        >
          <div style={{ display: "flex", width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
            <Icon size={24} color={SOFT}>
              <path d="M2 5h20" />
              <path d="M6 12h12" />
              <path d="M9 19h6" />
            </Icon>
          </div>
          <div
            style={{
              display: "flex",
              height: 44,
              alignItems: "center",
              borderRadius: 10,
              background: "rgba(32,32,32,0.04)",
              boxShadow: "inset 0 0 0 1px rgba(32,32,32,0.065)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 9, padding: "0 13px" }}>
              <Icon size={20} color={SOFT}>
                <path d="M10.1 2.182a10 10 0 0 1 3.8 0" />
                <path d="M13.9 21.818a10 10 0 0 1-3.8 0" />
                <path d="M17.609 3.721a10 10 0 0 1 2.69 2.7" />
                <path d="M2.182 13.9a10 10 0 0 1 0-3.8" />
                <path d="M20.279 17.609a10 10 0 0 1-2.7 2.69" />
                <path d="M21.818 10.1a10 10 0 0 1 0 3.8" />
                <path d="M3.721 6.391a10 10 0 0 1 2.7-2.69" />
                <path d="M6.391 20.279a10 10 0 0 1-2.69-2.7" />
              </Icon>
              Stage
            </div>
            <Divider />
            <div style={{ display: "flex", padding: "0 13px", color: SOFT }}>is</div>
            <Divider />
            <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "0 13px" }}>
              <div style={{ width: 11, height: 11, borderRadius: 11, background: "#e5a01a" }} />
              Negotiation
            </div>
            <Divider />
            <div style={{ display: "flex", padding: "0 11px" }}>
              <Icon size={18} color={SOFT}>
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </Icon>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", marginLeft: 6 }}>
            anna
            <div style={{ width: 2, height: 26, marginLeft: 2, borderRadius: 1, background: INK }} />
          </div>
          <div style={{ display: "flex", marginLeft: "auto", padding: "0 12px", color: SOFT }}>Clear</div>
        </div>

        {/* What the chip leaves, and the table it filters. */}
        <div style={{ position: "absolute", top: barTop + barHeight + 26, left: barLeft + 4, fontSize: 18, color: SOFT }}>31 deals</div>
        {/* Its rows fall so the list's edge passes between them, not through a line of text. */}
        <TableHint left={barLeft} top={barTop + barHeight + 72} width={barWidth} />

        {/* The suggestions, each with how many deals it leaves. */}
        <div
          style={{
            position: "absolute",
            top: barTop + barHeight + 10,
            left: listLeft,
            width: 404,
            display: "flex",
            flexDirection: "column",
            gap: 2,
            padding: 6,
            borderRadius: 14,
            background: "#ffffff",
            boxShadow: "0 0 0 1px rgba(32,32,32,0.09), 0 1px 2px rgba(0,0,0,0.06), 0 16px 32px -8px rgba(14,44,77,0.16)",
            fontSize: 20,
          }}
        >
          <Suggestion
            active
            count={10}
            icon={<Avatar initials="AK" color="#c2410c" />}
          >
            <span style={{ color: SOFT }}>Owner is</span>
            <span>Anna Kovalenko</span>
          </Suggestion>
          <Suggestion
            count={0}
            icon={
              <Icon size={20} color={SOFT}>
                <path d="M12 4v16" />
                <path d="M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2" />
                <path d="M9 20h6" />
              </Icon>
            }
          >
            <span style={{ color: SOFT }}>Deal name contains anna</span>
          </Suggestion>
          <Suggestion
            count={0}
            icon={
              <Icon size={20} color={SOFT}>
                <path d="M10 12h4" />
                <path d="M10 8h4" />
                <path d="M14 21v-3a2 2 0 0 0-4 0v3" />
                <path d="M6 10H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-2" />
                <path d="M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16" />
              </Icon>
            }
          >
            <span style={{ color: SOFT }}>Company contains anna</span>
          </Suggestion>
        </div>
      </div>
    ),
    { ...SHARE_SIZE, fonts: await fonts() },
  );
}
