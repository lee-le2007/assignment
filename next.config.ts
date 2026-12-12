import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Static site: the app has no server code, so it can be hosted from any file server or CDN.
  output: "export",
  // Static exports do not support Cache Components or Partial Prefetching yet.
  cacheComponents: false,
  partialPrefetching: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
