"use client";

// The dotted grid, drawn the way alexandroff.design draws it (values read
// off Harry's site, 14 Dec 2026): 3px squares 9px apart, each at its own
// random strength up to a low cap; in dark, about one in twenty is blue. A few
// squares pick a new strength every second, so the grid shimmers slowly.
//
// In the hero the middle is clear and the dots only build up toward the
// edges, so they frame the words instead of sitting under them. On the blue
// band the squares are white and screened in at a low opacity.
//
// Colours and caps come from --site-* tokens, so light and dark follow the
// page. Only the squares that change are repainted, it stops while off
// screen, and with reduced motion it is drawn once and holds still. A resize
// keeps every square that stays on the canvas as it was.

import { useEffect, useRef, type CSSProperties } from "react";
import { cn } from "@/lib/utils";

const SQUARE = 3; // px
const PITCH = 9; // px from one square to the next (a 6px gap)

const VARIANTS = {
  hero: {
    ink: "--site-grid-dot",
    accentInk: "--site-grid-accent",
    /** Multiplies both caps: 1 in light, lower in dark. */
    alpha: "--site-grid-alpha",
    /** Multiplies the accent cap only: 0 in light, where Harry's site shows no blue squares. */
    accentAlpha: "--site-grid-accent-alpha",
    max: 0.2,
    accentShare: 0.05,
    accentMax: 0.62,
    style: {
      maskImage: "radial-gradient(122% 80% at 50% 46%, transparent 22%, black 76%)",
      WebkitMaskImage: "radial-gradient(122% 80% at 50% 46%, transparent 22%, black 76%)",
    },
  },
  band: {
    ink: "--site-band-dot",
    accentInk: "--site-band-dot",
    alpha: "",
    accentAlpha: "",
    max: 1,
    accentShare: 0,
    accentMax: 0,
    style: {
      maskImage: "radial-gradient(ellipse 160% 160% at 50% 50%, black 40%, transparent 80%)",
      WebkitMaskImage: "radial-gradient(ellipse 160% 160% at 50% 50%, black 40%, transparent 80%)",
      mixBlendMode: "screen",
      opacity: "var(--site-band-grid-opacity)",
    },
  },
} satisfies Record<string, { ink: string; accentInk: string; alpha: string; accentAlpha: string; max: number; accentShare: number; accentMax: number; style: CSSProperties }>;

/** Chance per second that a square picks a new strength. */
const FLICKER = 0.14;

/** A fixed number per square, so the accent squares stay put when the grid resizes. */
function hash(x: number, y: number) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function FlickerGrid({ variant = "hero", className }: { variant?: keyof typeof VARIANTS; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const v = VARIANTS[variant];

    let cols = 0;
    let rows = 0;
    let dpr = 1;
    let ox = 0;
    let oy = 0;
    let strength = new Float32Array(0); // 0..1, times the cap when painted
    let accent = new Uint8Array(0);
    let keys = new Float64Array(0);
    // Every square's strength, by its place from the middle of the canvas. A
    // resize (the configurator narrowing the page, say) keeps the squares it
    // already had and only rolls the new ones at the edges.
    const kept = new Map<number, number>();
    let ink = "#000";
    let accentInk = "#000";
    let cap = v.max;
    let accentCap = v.accentMax;

    const readColours = () => {
      const s = getComputedStyle(canvas);
      ink = s.getPropertyValue(v.ink).trim() || ink;
      accentInk = s.getPropertyValue(v.accentInk).trim() || ink;
      const factor = (name: string) => {
        const n = name ? Number.parseFloat(s.getPropertyValue(name)) : 1;
        return Number.isFinite(n) ? n : 1;
      };
      cap = v.max * factor(v.alpha);
      accentCap = v.accentMax * factor(v.alpha) * factor(v.accentAlpha);
    };

    const paint = (i: number) => {
      const x = Math.round((ox + (i % cols) * PITCH) * dpr);
      const y = Math.round((oy + Math.floor(i / cols) * PITCH) * dpr);
      const size = Math.round(SQUARE * dpr);
      ctx.clearRect(x, y, size, size);
      const a = strength[i] * (accent[i] ? accentCap : cap);
      if (a <= 0) return;
      ctx.globalAlpha = a;
      ctx.fillStyle = accent[i] ? accentInk : ink;
      ctx.fillRect(x, y, size, size);
    };

    const paintAll = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < strength.length; i++) paint(i);
    };

    const resize = () => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      cols = Math.max(0, Math.floor((w - SQUARE) / PITCH) + 1);
      rows = Math.max(0, Math.floor((h - SQUARE) / PITCH) + 1);
      // Centred, so the squares stop the same gap short of both rails.
      ox = Math.floor((w - ((cols - 1) * PITCH + SQUARE)) / 2);
      oy = Math.floor((h - ((rows - 1) * PITCH + SQUARE)) / 2);
      strength = new Float32Array(cols * rows);
      accent = new Uint8Array(cols * rows);
      keys = new Float64Array(cols * rows);
      for (let i = 0; i < strength.length; i++) {
        // Steps from the middle square (or the left of the two middle ones).
        const c = (i % cols) - Math.floor(cols / 2);
        const r = Math.floor(i / cols) - Math.floor(rows / 2);
        const key = c * 65536 + r;
        let value = kept.get(key);
        if (value === undefined) {
          value = Math.random();
          kept.set(key, value);
        }
        keys[i] = key;
        strength[i] = value;
        accent[i] = hash(c, r) < v.accentShare ? 1 : 0;
      }
      paintAll();
    };

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let raf = 0;
    let last = 0;
    let visible = false;

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      // Same as giving every square its own FLICKER-per-second chance, for a
      // handful of picks a frame instead of a pass over thousands.
      const expected = FLICKER * dt * strength.length;
      let picks = Math.floor(expected + Math.random());
      while (picks-- > 0) {
        const i = Math.floor(Math.random() * strength.length);
        strength[i] = Math.random();
        kept.set(keys[i], strength[i]);
        paint(i);
      }
      raf = requestAnimationFrame(tick);
    };

    const sync = () => {
      const run = visible && !reduce.matches;
      if (run && !raf) {
        last = performance.now();
        raf = requestAnimationFrame(tick);
      } else if (!run && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    };

    readColours();
    resize();

    const sizes = new ResizeObserver(resize);
    sizes.observe(canvas);
    const seen = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    seen.observe(canvas);
    // Light and dark live on <html>.
    const mode = new MutationObserver(() => {
      readColours();
      paintAll();
    });
    mode.observe(document.documentElement, { attributes: true, attributeFilter: ["data-mode"] });
    reduce.addEventListener("change", sync);

    return () => {
      cancelAnimationFrame(raf);
      sizes.disconnect();
      seen.disconnect();
      mode.disconnect();
      reduce.removeEventListener("change", sync);
    };
  }, [variant]);

  return (
    <div aria-hidden data-slot="site-dot-grid" className={cn("pointer-events-none absolute inset-0", className)} style={VARIANTS[variant].style}>
      <canvas ref={ref} className="block size-full" />
    </div>
  );
}
