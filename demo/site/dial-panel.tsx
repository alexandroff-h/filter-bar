"use client";

// DialKit's panel and its stylesheet, in their own module so they load only
// when <DevTools /> (./dev-tools.tsx) asks for them, in development. The
// stylesheet is large and pulls Geist Mono from Google Fonts: the public page
// must never load it.

import { DialRoot } from "dialkit";
import "dialkit/styles.css";

export function DialPanel() {
  // Collapsed and out of the way.
  return <DialRoot position="bottom-right" defaultOpen={false} />;
}
