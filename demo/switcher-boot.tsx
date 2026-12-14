// Checks the theme, mode and view switchers rendered above it to the saved
// choice, before the page paints (switcherBootScript in ./theme.ts). The
// demo window's own boot script already does this for every switcher above
// the window; drop this right after any switcher that renders below it.
// Server-rendered only: render it from a server component.

import { switcherBootScript } from "./theme";

export function SwitcherBoot() {
  return <script dangerouslySetInnerHTML={{ __html: switcherBootScript }} />;
}
