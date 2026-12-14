"use client";

// Tools for working on the page, development only:
// - DialKit's panel, to tune feel values. The parts' dials (useDialKit) run in
//   every build and return their defaults; only the panel is dev-only.
// - Agentation (agentation.com): click any part of the page, leave a note,
//   and hand the notes to a coding agent.
// In a production build this renders nothing, and neither tool's code nor
// DialKit's stylesheet is ever loaded.

import dynamic from "next/dynamic";

const DialPanel = dynamic(() => import("./dial-panel").then((m) => m.DialPanel), { ssr: false });
const Agentation = dynamic(() => import("agentation").then((m) => m.Agentation), { ssr: false });

export function DevTools() {
  if (process.env.NODE_ENV !== "development") return null;
  return (
    <>
      <DialPanel />
      <Agentation />
    </>
  );
}
