// Records the link preview video: the real bar in the share picture's frame
// (demo/site/og/video-stage.tsx) typing "anna", the suggestions with their
// counts, a click on "Owner is Anna Kovalenko", the rows filtering, the chip
// removed again with its ×, then a short crossfade to the first frame (only
// "Undo ⌘Z" turning back into "Clear") so it loops without a seam.
//
// Frame by frame on a virtual clock, not a screen recording: timers,
// requestAnimationFrame and Date run on Playwright's fake clock, and every
// CSS transition and Web Animation is paused and set to the clock's time
// before each screenshot. So every frame is exact, the bar's own motion
// (Motion springs, Base UI transitions) plays as it really does, and two
// runs give the same video, give or take a pixel's rounding.
//
//   OG_CAPTURE=1 pnpm build && pnpm start --port 3160
//   node scripts/og-video.mjs [--url http://localhost:3160/og-video] [--out public/og/filter-bar.mp4] [--fps 60]
//
// Needs ffmpeg on PATH.

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "@playwright/test";

const { values: args } = parseArgs({
  options: {
    url: { type: "string", default: "http://localhost:3160/og-video" },
    out: { type: "string", default: "public/og/filter-bar.mp4" },
    fps: { type: "string", default: "60" },
    frames: { type: "string" }, // keep the PNGs here instead of a temp folder
  },
});
const FPS = Number(args.fps);

/* ── The script, in seconds ───────────────────────────────────────────── */

const QUERY = "anna";
const T = {
  firstKey: 0.6,
  // The gaps between keys: uneven, like a person typing.
  keyGaps: [0.12, 0.1, 0.13],
  fadeStart: 5.6, // crossfade to the first frame, so the loop has no seam
  end: 5.9,
};

// The pointer rests in the margin, clear of the suggestions, and goes back there before the loop.
const REST = { x: 704, y: 386 };

// Where the pointer goes, and when. Each target is found on the page as the move starts.
const MOVES = [
  // After a beat to read the counts: to the first suggestion, over its words, where a hand would aim.
  { start: 1.95, end: 2.5, to: async () => aim(page.locator("[role=option]").first(), (b) => ({ x: b.x + Math.min(150, b.width * 0.42), y: b.y + b.height * 0.55 })) },
  // After a look at the result: to the new chip's ×.
  { start: 3.9, end: 4.35, to: async () => aim(page.locator("[data-chip-key]").last().getByRole("button").last(), (b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 })) },
  // Back to rest, before the loop.
  { start: 4.85, end: 5.45, to: async () => REST },
];
const CLICKS = [
  { press: 2.6, release: 2.7 }, // pick "Owner is Anna Kovalenko"
  { press: 4.45, release: 4.55 }, // remove it
];

async function aim(locator, point) {
  const box = await locator.boundingBox();
  if (!box) throw new Error("The pointer's target isn't on screen.");
  return point(box);
}

/* ── Easing ───────────────────────────────────────────────────────────── */

function bezier(x1, y1, x2, y2) {
  const sample = (a, b, t) => 3 * a * (1 - t) ** 2 * t + 3 * b * (1 - t) * t ** 2 + t ** 3;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (sample(x1, x2, mid) < x) lo = mid;
      else hi = mid;
    }
    return sample(y1, y2, (lo + hi) / 2);
  };
}
// On-screen movement: the strong ease-in-out. Fades: the strong ease-out.
const easeInOut = bezier(0.77, 0, 0.175, 1);
const easeOut = bezier(0.23, 1, 0.32, 1);
const progress = (t, a, b) => Math.min(1, Math.max(0, (t - a) / (b - a)));

/** A hand's path: eased, with a slight bow so it isn't a ruler line. */
function along(from, to, p) {
  const e = easeInOut(p);
  const bow = Math.sin(Math.PI * e) * Math.min(18, Math.hypot(to.x - from.x, to.y - from.y) * 0.08);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  return { x: from.x + dx * e + (-dy / len) * bow, y: from.y + dy * e + (dx / len) * bow };
}

/* ── The page ─────────────────────────────────────────────────────────── */

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 800, height: 420 }, deviceScaleFactor: 1.5, reducedMotion: "no-preference" });
const page = await context.newPage();
const problems = [];
page.on("console", (m) => {
  if (m.type() === "error" || m.type() === "warning") problems.push(m.text());
});
page.on("pageerror", (e) => problems.push(String(e)));

// The fake clock first, so the page's first script already sees it. Paused:
// it only moves when the recording moves it.
await page.clock.install({ time: new Date("2026-12-14T10:00:00Z") });
await page.clock.pauseAt(new Date("2026-12-14T10:00:01Z"));
await page.addInitScript(() => {
  // Every Web Animation remembers when (on the fake clock) it started.
  const animate = Element.prototype.animate;
  Element.prototype.animate = function (...a) {
    const animation = animate.apply(this, a);
    animation.__start = performance.now();
    return animation;
  };
  window.__og = {
    /** Pause every animation at the clock's time; finish the ones that are over, so their promises resolve. */
    sync() {
      const now = performance.now();
      for (const a of document.getAnimations()) {
        if (a.__done) continue;
        // CSS transitions and animations are made by a style change: first seen now.
        a.__start ??= now;
        const timing = a.effect?.getComputedTiming();
        const elapsed = (now - a.__start) * (a.playbackRate || 1);
        if (a.playState !== "paused") a.pause();
        if (timing && Number.isFinite(timing.endTime) && elapsed >= timing.endTime) {
          a.__done = true;
          a.finish();
        } else {
          a.currentTime = Math.max(0, elapsed);
        }
      }
    },
  };
});

await page.goto(args.url);
// CSS transitions and Web Animations run on the browser's own clock: stop it,
// so none of them moves between frames. sync() sets each one's time instead.
const devtools = await context.newCDPSession(page);
await devtools.send("Animation.enable");
await devtools.send("Animation.setPlaybackRate", { playbackRate: 0 });
// Let the page boot on the fake clock until the stage says it's ready.
for (let i = 0; !(await page.evaluate(() => document.documentElement.dataset.ogReady)); i++) {
  if (i > 200) throw new Error("The stage never got ready. Is the server a build with OG_CAPTURE=1?");
  await page.clock.runFor(50);
  await page.waitForTimeout(10);
}

// The pointer, the caret and the loop's crossfade are drawn over the page,
// and the native caret is hidden: it blinks on the real clock.
await page.evaluate(() => {
  const style = document.createElement("style");
  style.textContent = `[data-slot=og-stage] input { caret-color: transparent !important; }`;
  document.head.append(style);

  const pointer = document.createElement("div");
  pointer.id = "og-pointer";
  // The system arrow: black with a white edge, its tip on the hotspot.
  pointer.innerHTML = `<svg width="22" height="22" viewBox="0 0 22 22"><path d="M5 2.5v15.3l3.9-3.7 2.5 5.9 2.6-1.1-2.5-5.8h5.4z" fill="#111" stroke="#fff" stroke-width="1.3" stroke-linejoin="round"/></svg>`;
  Object.assign(pointer.style, {
    position: "fixed",
    left: "0",
    top: "0",
    width: "22px",
    height: "22px",
    zIndex: "2147483646",
    pointerEvents: "none",
    transformOrigin: "5px 2.5px",
    filter: "drop-shadow(0 1px 1.5px rgb(0 0 0 / 0.28))",
  });
  document.body.append(pointer);

  const caret = document.createElement("div");
  caret.id = "og-caret";
  Object.assign(caret.style, { position: "fixed", width: "1.5px", borderRadius: "1px", zIndex: "2147483645", pointerEvents: "none" });
  document.body.append(caret);

  const loop = document.createElement("img");
  loop.id = "og-loop";
  Object.assign(loop.style, { position: "fixed", left: "0", top: "0", width: "800px", height: "420px", zIndex: "2147483647", pointerEvents: "none", opacity: "0" });
  document.body.append(loop);

  const measure = document.createElement("canvas").getContext("2d");
  window.__og.draw = ({ x, y, press, caretOn, fade }) => {
    pointer.style.transform = `translate(${x - 5}px, ${y - 2.5}px) scale(${1 - 0.1 * press})`;
    const input = document.querySelector("[data-slot=og-stage] input");
    const focused = input && document.activeElement === input;
    caret.style.display = focused && caretOn ? "block" : "none";
    if (focused) {
      const cs = getComputedStyle(input);
      measure.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      measure.letterSpacing = cs.letterSpacing;
      const box = input.getBoundingClientRect();
      const size = parseFloat(cs.fontSize);
      const height = Math.round(size * 1.25);
      const left = box.left + parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth) + measure.measureText(input.value).width - input.scrollLeft;
      Object.assign(caret.style, { left: `${left}px`, top: `${box.top + (box.height - height) / 2}px`, height: `${height}px`, background: cs.color });
    }
    loop.style.opacity = String(fade);
  };
});

// The pointer starts at rest, then focus goes to the input, as if it was clicked a moment ago.
await page.mouse.move(REST.x, REST.y);
const input = page.locator("[data-slot=og-stage] input").first();
await input.focus();

/** Let the page's own queued work (React's scheduler) run. */
async function settle() {
  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => new Promise((done) => {
      const channel = new MessageChannel();
      channel.port1.onmessage = () => done();
      channel.port2.postMessage(0);
    }));
  }
}

/* ── Record ───────────────────────────────────────────────────────────── */

const keyTimes = [T.firstKey];
for (const gap of T.keyGaps) keyTimes.push(keyTimes.at(-1) + gap);

const framesDir = args.frames ? resolve(args.frames) : mkdtempSync(join(tmpdir(), "og-video-"));
mkdirSync(framesDir, { recursive: true });
const total = Math.round(T.end * FPS);
let typed = 0;
let lastKey = -Infinity;
let elapsedMs = 0;
let last = REST; // a real pointer only sends moves when it moves

for (let frame = 0; frame < total; frame++) {
  const t = frame / FPS;

  // Keys due by now.
  while (typed < QUERY.length && keyTimes[typed] <= t + 1e-9) {
    await page.keyboard.type(QUERY[typed]);
    typed++;
    lastKey = t;
    await settle();
  }

  // The pointer: resting, or on its way somewhere.
  for (const move of MOVES) {
    if (!move.path && t >= move.start) move.path = { from: last, to: await move.to() };
  }
  const moving = [...MOVES].reverse().find((move) => move.path);
  const at = moving ? along(moving.path.from, moving.path.to, progress(t, moving.start, moving.end)) : REST;
  if (last.x !== at.x || last.y !== at.y) await page.mouse.move(at.x, at.y);
  last = at;

  for (const click of CLICKS) {
    if (!click.down && t >= click.press) {
      await page.mouse.down();
      click.down = true;
    }
    if (click.down && !click.up && t >= click.release) {
      await page.mouse.up();
      click.up = true;
    }
  }
  await settle();

  // Press: in quickly, out with the release.
  const click = [...CLICKS].reverse().find((c) => t >= c.press);
  const press = !click ? 0 : t < click.release ? easeOut(progress(t, click.press, click.press + 0.08)) : 1 - easeOut(progress(t, click.release, click.release + 0.12));

  // The caret holds still while typing, then blinks (about a second per cycle, like macOS).
  const sinceKey = t - lastKey;
  const idle = Math.max(0, t < keyTimes[0] ? t : sinceKey - 0.5);
  const caretOn = t >= T.fadeStart || (sinceKey >= 0 && sinceKey < 0.5) || idle % 1.06 < 0.53;

  const fade = easeOut(progress(t, T.fadeStart, T.end - 1 / FPS));

  await page.evaluate(() => window.__og.sync());
  await page.evaluate((d) => window.__og.draw(d), { x: at.x, y: at.y, press, caretOn, fade });
  const shot = await page.screenshot({ type: "png", caret: "hide", animations: "allow" });
  writeFileSync(join(framesDir, `${String(frame).padStart(4, "0")}.png`), shot);

  // The loop ends on the first frame: hand it to the crossfade.
  if (frame === 0) {
    await page.evaluate((src) => { document.getElementById("og-loop").src = src; }, `data:image/png;base64,${shot.toString("base64")}`);
  }

  // On to the next frame.
  const next = Math.round(((frame + 1) * 1000) / FPS);
  await page.clock.runFor(next - elapsedMs);
  elapsedMs = next;
  await settle();
  if (frame % 30 === 0) process.stdout.write(`\rframe ${frame + 1}/${total}`);
}
process.stdout.write(`\rframe ${total}/${total}\n`);
await browser.close();

/* ── Encode ───────────────────────────────────────────────────────────── */

// H.264 High, 4:2:0 in BT.709, moov at the front so a preview can start before it's all downloaded. No sound.
const out = resolve(args.out);
mkdirSync(dirname(out), { recursive: true });
execFileSync(
  "ffmpeg",
  [
    "-y", "-loglevel", "error",
    "-framerate", String(FPS), "-i", join(framesDir, "%04d.png"),
    "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
    "-c:v", "libx264", "-profile:v", "high", "-preset", "veryslow", "-crf", "20", "-tune", "animation",
    "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv",
    "-movflags", "+faststart", "-an",
    out,
  ],
  { stdio: "inherit" },
);
if (!args.frames) rmSync(framesDir, { recursive: true, force: true });

console.log(`Wrote ${out}`);
if (problems.length) {
  console.log(`Console problems (${problems.length}):\n${problems.join("\n")}`);
  process.exitCode = 1;
}
