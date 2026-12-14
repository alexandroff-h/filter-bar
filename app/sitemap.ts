import type { MetadataRoute } from "next";
import { SITE } from "@/demo/site/constants";

// One page. The registry files under /r/ are for the shadcn CLI, not for search.
export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: SITE.url, lastModified: new Date(), changeFrequency: "monthly", priority: 1 }];
}
