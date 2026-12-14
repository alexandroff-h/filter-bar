import type { NextConfig } from "next";
import { withDialKit } from "dialkit/next";

const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

// DialKit's "Save changes" writes tuned values back into the source. Dev only;
// it adds nothing to production builds.
export default withDialKit(nextConfig);
