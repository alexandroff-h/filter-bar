// The same preview for X, so its large card never depends on the Open Graph fallback.

import { renderShareImage, SHARE_ALT, SHARE_SIZE, SHARE_TYPE } from "@/demo/site/og/share-image";

export const alt = SHARE_ALT;
export const size = SHARE_SIZE;
export const contentType = SHARE_TYPE;

export default function TwitterImage() {
  return renderShareImage();
}
