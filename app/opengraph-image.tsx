// The link preview for Open Graph (Slack, LinkedIn, iMessage, …). Drawn in
// demo/site/og/share-image.tsx and rendered once at build time.

import { renderShareImage, SHARE_ALT, SHARE_SIZE, SHARE_TYPE } from "@/demo/site/og/share-image";

export const alt = SHARE_ALT;
export const size = SHARE_SIZE;
export const contentType = SHARE_TYPE;

export default function OpengraphImage() {
  return renderShareImage();
}
