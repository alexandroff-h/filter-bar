// The page, as Harry's site (alexandroff.design): the nav, the hero on its
// dotted grid, the live demo window, then the docs in one calm column, all
// inside the blueprint rails. The page is the docs; the window is your app.
//
// Order matters for two boot scripts: the light/dark switch (in the nav)
// renders before <DemoWindow />, whose boot script checks the saved mode in
// switchers above it. The configurator panel is mounted in app/layout.tsx.

import { DemoWindow } from "@/demo/demo-window";
import { GUTTER, Rails, Rule } from "@/demo/site/blueprint";
import { SiteFooter } from "@/demo/site/footer";
import { Hero } from "@/demo/site/hero";
import { Install, Usage } from "@/demo/site/install";
import { Keyboard } from "@/demo/site/keyboard";
import { MakeItYours } from "@/demo/site/make-it-yours";
import { SiteNav } from "@/demo/site/nav";
import { WorksWith } from "@/demo/site/works-with";
import { cn } from "@/lib/utils";

export default function Home() {
  return (
    // Clip sideways: the rules' dashes run to the window's edges.
    // data-slot: the page makes room for the configurator's side panel on wide screens (app/site.css).
    <div id="top" data-slot="site-page" className="flex min-h-full flex-col overflow-x-clip">
      <SiteNav />
      <Rails className="flex flex-1 flex-col">
        <main className="flex-1">
          <Hero />
          <Rule />
          {/* "demo": the nav's link, and where "Open the configurator" scrolls to (demo/site/configurator-action.tsx). */}
          <div id="demo" className={cn(GUTTER, "scroll-mt-14 pt-6 pb-14 md:scroll-mt-12 md:pt-8 md:pb-20")}>
            <DemoWindow />
          </div>
          <Rule />
          <WorksWith />
          <Rule />
          <MakeItYours />
          <Rule />
          <Install />
          <Rule />
          <Usage />
          <Rule />
          <Keyboard />
        </main>
        <Rule />
        <SiteFooter />
      </Rails>
    </div>
  );
}
