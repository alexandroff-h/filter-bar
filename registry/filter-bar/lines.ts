// Chips and presets wrap onto more lines when they don't fit. On touch
// screens each one's hit area reaches above and below it to make it 44px
// tall. Where two lines meet, the lower one comes later in the page, so it
// would win taps on the upper one's bottom edge. Instead, only the first line
// reaches all the way up; the others reach halfway to the line above, so the
// gap between lines splits down the middle.

type Line = Pick<HTMLElement, "offsetTop" | "toggleAttribute">;

/** Sets `data-first-line` on the elements on the first line, and clears it on the rest. */
export function markFirstLine(elements: readonly Line[]) {
  const top = Math.min(...elements.map((el) => el.offsetTop));
  for (const el of elements) el.toggleAttribute("data-first-line", el.offsetTop < top + 1);
}
