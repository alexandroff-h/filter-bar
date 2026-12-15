// The stage scripts/og-video.mjs records the link preview video from
// (demo/site/og/video-stage.tsx). It exists only in a build made for that,
// OG_CAPTURE=1 pnpm build; everywhere else this path is a 404.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { VideoStage } from "@/demo/site/og/video-stage";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function OgVideoPage() {
  if (process.env.OG_CAPTURE !== "1") notFound();
  return <VideoStage />;
}
