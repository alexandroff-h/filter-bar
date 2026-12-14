"use client";

// Table or Cards for the demo window, bound to config.view (the
// configurator's View control is the same setting). Switching view
// isn't an edit (the configurator's "edited" mark ignores it) and it
// survives a theme change and Reset.

import { LayoutGrid, Table2 } from "lucide-react";
import { update, useDemoConfig } from "./config/store";
import type { ViewId } from "./config/options";
import { Segmented, type SegmentedOption } from "./site/segmented";

const VIEW_OPTIONS: SegmentedOption<ViewId>[] = [
  { value: "table", label: "Table", icon: <Table2 aria-hidden /> },
  { value: "cards", label: "Cards", icon: <LayoutGrid aria-hidden /> },
];

export function ViewSwitch({ className }: { className?: string }) {
  const { view } = useDemoConfig();
  return <Segmented legend="View" options={VIEW_OPTIONS} value={view} onChange={(next) => update({ view: next })} sync="view" className={className} />;
}
