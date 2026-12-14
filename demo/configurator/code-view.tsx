"use client";

// The code for the setup on screen, live: the <FilterBar> call, the presets
// and classNames it refers to, then the CSS. Only what differs from the
// bar's defaults (demo/config/codegen.ts), each with a copy button.

import { useMemo } from "react";
import { codegen, usageSource } from "../config/codegen";
import { useDemoConfig, useDemoConfigEdited } from "../config/store";
import { CodeBlock } from "../site/code-block";
import type { ThemeId } from "../theme";

const AS_SHIPPED: Record<ThemeId, string> = {
  "theme-1": "Theme 1 is the bar as it ships, on your own shadcn colours: your fields, rows and presets. Dark mode adds a few variables.",
  "theme-2": "Theme 2 is the bar restyled with CSS variables only.",
  "theme-3": "Theme 3 changes how the bar works too: props, class names, CSS, and a few lines for the Custom tab.",
};

export function CodeView() {
  const config = useDemoConfig();
  const edited = useDemoConfigEdited();
  const code = useMemo(() => codegen(config), [config]);
  const toolbar = config.barStyle === "toolbar";
  const usage = useMemo(() => usageSource(code, { toolbar }), [code, toolbar]);
  const summary = edited ? (code.css ? "Only what differs from the bar’s defaults." : "Only what differs from the bar’s defaults. No CSS needed.") : AS_SHIPPED[config.base];

  return (
    <div className="flex flex-col gap-3 pt-4 pb-2">
      <p className="m-0 text-[13px] leading-5 text-site-muted pointer-coarse:text-[15px] pointer-coarse:leading-[22px]">{summary}</p>
      <CodeBlock code={usage} language="tsx" label="Usage" copyLabel="Copy usage" />
      {code.presets ? <CodeBlock code={code.presets} language="tsx" label="Presets" copyLabel="Copy presets" /> : null}
      {code.classNames ? <CodeBlock code={code.classNames} language="tsx" label="Class names" copyLabel="Copy class names" /> : null}
      {code.css ? <CodeBlock code={code.css} language="css" label="CSS" copyLabel="Copy CSS" /> : null}
    </div>
  );
}
